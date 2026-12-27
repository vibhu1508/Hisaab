import { neon } from '@neondatabase/serverless';
import { randomUUID, randomBytes } from 'node:crypto';
import * as webpush from 'web-push';

const sql = neon(process.env.DATABASE_URL);
if (process.env.VAPID_PRIVATE_KEY) webpush.setVapidDetails('https://hisaab-split.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
const CATEGORIES = ['food', 'cafe', 'drinks', 'groceries', 'taxi', 'bus', 'train', 'flight', 'rental', 'fuel', 'stay', 'tickets', 'activities', 'shopping', 'rent', 'bills', 'household', 'other', 'settle'];

let ready;
const init = () =>
  (ready ??= (async () => {
    await sql`create table if not exists users(id text primary key, token text unique not null, name text not null, created_at timestamptz default now())`;
    await sql`alter table users add column if not exists google_id text unique`;
    await sql`create table if not exists trips(id text primary key, name text not null, emoji text not null, invite text unique not null, created_by text not null, created_at timestamptz default now())`;
    await sql`create table if not exists members(trip_id text references trips(id) on delete cascade, user_id text references users(id), joined_at timestamptz default now(), primary key(trip_id, user_id))`;
    await sql`create table if not exists expenses(id text primary key, trip_id text references trips(id) on delete cascade, title text not null, category text not null, amount bigint not null, paid_by text not null, splits jsonb not null, split_mode text not null, note text, created_by text not null, created_at timestamptz default now())`;
    await sql`alter table expenses add column if not exists payers jsonb`; // null = paid_by paid it all
    await sql`create table if not exists push_subs(endpoint text primary key, user_id text not null references users(id) on delete cascade, sub jsonb not null)`;
  })().catch((e) => { ready = null; throw e; }));

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const str = (v, max, name) => {
  if (typeof v !== 'string' || !v.trim()) bad(`${name} is required`);
  if (v.trim().length > max) bad(`${name} is too long`);
  return v.trim();
};

async function requireMember(tripId, userId) {
  const [m] = await sql`select 1 from members where trip_id = ${tripId} and user_id = ${userId}`;
  if (!m) throw new HttpError(404, 'Group not found');
}

async function validateExpense(b, tripId) {
  const title = str(b.title, 80, 'Title');
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) : '';
  if (!CATEGORIES.includes(b.category)) bad('Bad category');
  if (!['equal', 'percent', 'custom'].includes(b.splitMode)) bad('Bad split mode');
  const amount = b.amount;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e11) bad('Amount must be positive');
  const members = new Set((await sql`select user_id from members where trip_id = ${tripId}`).map((r) => r.user_id));
  if (!members.has(b.paidBy)) bad('Payer is not in this group');
  const splits = b.splits && typeof b.splits === 'object' ? b.splits : bad('Splits required');
  let sum = 0;
  for (const [uid, v] of Object.entries(splits)) {
    if (!members.has(uid)) bad('Split includes someone outside the group');
    if (!Number.isSafeInteger(v) || v < 0) bad('Bad split amount');
    sum += v;
  }
  if (sum !== amount) bad('Split does not add up to the total');
  let payers = null, paidBy = b.paidBy;
  if (b.payers && typeof b.payers === 'object') {
    const paid = Object.entries(b.payers).filter(([, v]) => v !== 0);
    if (paid.some(([uid]) => !members.has(uid))) bad('Payer is not in this group');
    if (paid.some(([, v]) => !Number.isSafeInteger(v) || v < 0)) bad('Bad paid amount');
    if (paid.reduce((a, [, v]) => a + v, 0) !== amount) bad('Paid amounts do not add up to the total');
    paidBy = paid.sort((x, y) => y[1] - x[1])[0][0];
    if (paid.length > 1) payers = Object.fromEntries(paid);
  }
  return { title, note, category: b.category, amount, paidBy, payers, splits, splitMode: b.splitMode };
}

/** A date the app sent, if believable: within the last year and not in the future. */
const when = (v) => {
  const t = Date.parse(v);
  return Number.isFinite(t) && t <= Date.now() + 5 * 60e3 && t > Date.now() - 366 * 864e5 ? new Date(t).toISOString() : null;
};

const inr = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
async function notify(tripId, me, e, did = 'added') {
  if (!process.env.VAPID_PRIVATE_KEY) return;
  const subs = await sql`select p.endpoint, p.sub, t.name as trip from push_subs p join members m on m.user_id = p.user_id and m.trip_id = ${tripId}
    join trips t on t.id = ${tripId} where p.user_id <> ${me.id}`;
  const settle = e.category === 'settle';
  await Promise.allSettled(subs.map(async (s) => {
    const payload = JSON.stringify({
      title: `${me.name} ${settle ? (did === 'added' ? 'settled up' : `${did} a settlement of`) : did} ${inr(e.amount)}`,
      body: settle ? s.trip : `${e.title} · ${s.trip}`,
      url: `/t/${tripId}`, tag: tripId,
    });
    try { await webpush.sendNotification(s.sub, payload, { TTL: 86400 }); }
    catch (err) { if (err.statusCode === 404 || err.statusCode === 410) await sql`delete from push_subs where endpoint = ${s.endpoint}`; }
  }));
}

// Google sign-in runs through Neon Auth, proxied here because Brave blocks its third-party cookie.
const COOKIE = 'hisaab_oauth';
const originOf = (req) => `${/^localhost(:|$)/.test(req.headers.host) ? 'http' : 'https'}://${req.headers.host}`;
const authUrl = (path) => `${process.env.NEON_AUTH_BASE_URL}/${path}`;

const actions = {
  async googleStart(b, _, req, res) {
    const path = typeof b.path === 'string' && /^\/(?!\/)[\w/-]*$/.test(b.path) ? b.path : '/';
    const origin = originOf(req);
    const r = await fetch(authUrl('sign-in/social'), {
      method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ provider: 'google', callbackURL: origin + path }),
    });
    const { url } = await r.json().catch(() => ({}));
    const challenge = r.headers.getSetCookie().join(';').match(/session_challenge=([^;]+)/)?.[1];
    if (!r.ok || !url || !challenge) throw new HttpError(502, 'Google sign-in is not available right now');
    res.setHeader('Set-Cookie', `${COOKIE}=${challenge}; Max-Age=600; Path=/api; HttpOnly; Secure; SameSite=Lax`);
    return { url };
  },
  async googleFinish(b, me, req, res) {
    // Strict characters only: this goes into a Cookie header, where a ';' could smuggle in someone else's session.
    const challenge = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w.%~+/=-]+)(?:;|$)`))?.[1];
    if (!challenge || typeof b.code !== 'string') bad('Google sign-in expired. Try again.');
    res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; Path=/api; HttpOnly; Secure; SameSite=Lax`);
    const r = await fetch(authUrl(`get-session?neon_auth_session_verifier=${encodeURIComponent(b.code)}`), {
      headers: { origin: originOf(req), cookie: `__Secure-neon-auth.session_challenge=${challenge}; __Secure-neon-auth.session_challange=${challenge}` },
    });
    const g = r.ok ? (await r.json().catch(() => null))?.user : null;
    if (!g?.id) bad('Google sign-in did not finish. Try again.');
    const [known] = await sql`select id, token, name from users where google_id = ${g.id}`;
    if (known) {
      if (me && me.id !== known.id) bad('This Google account already belongs to another Hisaab profile');
      return { ...known, google: true };
    }
    if (me) { // keep the profile and trips already on this phone
      const [u] = await sql`update users set google_id = ${g.id} where id = ${me.id} and google_id is null returning id, token, name`;
      if (!u) bad('Your profile is already linked to a different Google account');
      return { ...u, google: true };
    }
    const u = { id: randomUUID(), token: randomBytes(24).toString('base64url'), name: String(g.name || 'Friend').trim().slice(0, 40) || 'Friend' };
    await sql`insert into users(id, token, name, google_id) values (${u.id}, ${u.token}, ${u.name}, ${g.id})`;
    return { ...u, google: true };
  },
  async register(b) {
    const user = { id: randomUUID(), token: randomBytes(24).toString('base64url'), name: str(b.name, 40, 'Name') };
    await sql`insert into users(id, token, name) values (${user.id}, ${user.token}, ${user.name})`;
    return user;
  },
  async rename(b, me) {
    const name = str(b.name, 40, 'Name');
    await sql`update users set name = ${name} where id = ${me.id}`;
    return { ...me, name };
  },
  async trips(_, me) {
    return sql`
      select t.id, t.name, t.emoji, t.created_at,
        (select count(*)::int from members m2 where m2.trip_id = t.id) as member_count,
        (select coalesce(sum(amount), 0)::bigint from expenses e where e.trip_id = t.id and e.category <> 'settle') as total
      from trips t join members m on m.trip_id = t.id and m.user_id = ${me.id}
      order by t.created_at desc`;
  },
  async createTrip(b, me) {
    const trip = { id: randomUUID(), name: str(b.name, 60, 'Group name'), emoji: typeof b.emoji === 'string' ? b.emoji.slice(0, 8) : '✈️', invite: randomBytes(6).toString('base64url') };
    await sql`insert into trips(id, name, emoji, invite, created_by) values (${trip.id}, ${trip.name}, ${trip.emoji}, ${trip.invite}, ${me.id})`;
    await sql`insert into members(trip_id, user_id) values (${trip.id}, ${me.id})`;
    return trip;
  },
  async trip(b, me) {
    await requireMember(b.tripId, me.id);
    const [[trip], members, expenses] = await Promise.all([
      sql`select id, name, emoji, invite, created_by from trips where id = ${b.tripId}`,
      sql`select u.id, u.name from members m join users u on u.id = m.user_id where m.trip_id = ${b.tripId} order by m.joined_at`,
      sql`select id, title, category, amount::float8 as amount, paid_by, payers, splits, split_mode, note, created_by, created_at from expenses where trip_id = ${b.tripId} order by created_at desc`,
    ]);
    return { trip, members, expenses };
  },
  async invitePreview(b) {
    const [trip] = await sql`select id, name, emoji from trips where invite = ${String(b.invite)}`;
    if (!trip) throw new HttpError(404, 'This invite link is invalid');
    const members = await sql`select u.name from members m join users u on u.id = m.user_id where m.trip_id = ${trip.id}`;
    return { name: trip.name, emoji: trip.emoji, members: members.map((m) => m.name) };
  },
  async join(b, me) {
    const [trip] = await sql`select id from trips where invite = ${String(b.invite)}`;
    if (!trip) throw new HttpError(404, 'This invite link is invalid');
    await sql`insert into members(trip_id, user_id) values (${trip.id}, ${me.id}) on conflict do nothing`;
    return { id: trip.id };
  },
  async addExpense(b, me) {
    await requireMember(b.tripId, me.id);
    const e = await validateExpense(b, b.tripId);
    // Offline-created expenses carry their own id + time; a resend after a flaky network is a no-op.
    const id = typeof b.id === 'string' && /^[\w-]{8,64}$/.test(b.id) ? b.id : randomUUID();
    const at = when(b.createdAt) || new Date().toISOString();
    const rows = await sql`insert into expenses(id, trip_id, title, category, amount, paid_by, payers, splits, split_mode, note, created_by, created_at)
      values (${id}, ${b.tripId}, ${e.title}, ${e.category}, ${e.amount}, ${e.paidBy}, ${e.payers && JSON.stringify(e.payers)}, ${JSON.stringify(e.splits)}, ${e.splitMode}, ${e.note}, ${me.id}, ${at})
      on conflict (id) do nothing returning id`;
    if (rows.length) await notify(b.tripId, me, e);
    return { id };
  },
  async updateExpense(b, me) {
    await requireMember(b.tripId, me.id);
    const e = await validateExpense(b, b.tripId);
    const at = b.createdAt === undefined ? null : when(b.createdAt) || bad('Pick a date within the last year');
    const rows = await sql`update expenses set title = ${e.title}, category = ${e.category}, amount = ${e.amount}, paid_by = ${e.paidBy}, payers = ${e.payers && JSON.stringify(e.payers)},
      splits = ${JSON.stringify(e.splits)}, split_mode = ${e.splitMode}, note = ${e.note}, created_at = coalesce(${at}::timestamptz, created_at)
      where id = ${b.id} and trip_id = ${b.tripId} returning id`;
    if (rows.length) await notify(b.tripId, me, e, 'edited');
    return { id: b.id };
  },
  async subscribe(b, me) {
    const sub = b.sub;
    if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) bad('Bad subscription');
    await sql`insert into push_subs(endpoint, user_id, sub) values (${sub.endpoint}, ${me.id}, ${JSON.stringify(sub)})
      on conflict (endpoint) do update set user_id = excluded.user_id, sub = excluded.sub`;
    return { ok: true, publicKey: process.env.VAPID_PUBLIC_KEY };
  },
  async pushKey() {
    return { publicKey: process.env.VAPID_PUBLIC_KEY };
  },
  async deleteExpense(b, me) {
    await requireMember(b.tripId, me.id);
    const [gone] = await sql`delete from expenses where id = ${b.id} and trip_id = ${b.tripId} returning title, category, amount::float8 as amount`;
    if (gone) await notify(b.tripId, me, gone, 'deleted');
    return { ok: true };
  },
};

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only');
    const b = req.body || {};
    const fn = Object.hasOwn(actions, b.action) ? actions[b.action] : null;
    if (!fn) bad('Unknown action');
    await init();
    let me = null;
    if (!['register', 'invitePreview', 'pushKey', 'googleStart'].includes(b.action)) {
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      [me] = token ? await sql`select id, name from users where token = ${token}` : [];
      if (!me && b.action !== 'googleFinish') throw new HttpError(401, 'Please set up your profile again');
    }
    res.status(200).json(await fn(b, me, req, res));
  } catch (e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong' });
  }
}

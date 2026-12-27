import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, animate, useDragControls } from 'framer-motion';
import {
  UtensilsCrossed, Coffee, Wine, ShoppingCart, CarTaxiFront, BusFront, TrainFront, Plane, Car, KeyRound, Fuel,
  BedDouble, Ticket, MountainSnow, ShoppingBag, Receipt, HandCoins, Plus, ArrowLeft, Share2, Trash2, Check,
  Users, StickyNote, ChevronRight, Bell, CloudOff, Smartphone, Download, Mountain, TreePalm, Tent, Building2, Sparkles, ArrowRight,
  House, Zap, Wrench, Dumbbell, Clapperboard, Briefcase, Gift,
} from 'lucide-react';
import { LOGO_PX, LOGO_SIZE, logoPath } from './logo.js';
import Analytics from './Analytics.jsx';
import { LEGS, legOf, phrases, withLeg, ymd } from './stats.js';
import { downloadStatement, statement } from './statement.js';
import { findPlace } from './place.js';
import { computeSplits, payersOf, balances, settlements, inr, toPaise } from './split.js';

/* ---------- data ---------- */
const USER_KEY = 'hisaab.user';
const getUser = () => { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; } };

async function api(action, body = {}) {
  const user = getUser();
  let res;
  try {
    res = await fetch('/api/rpc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(user ? { authorization: `Bearer ${user.token}` } : {}) },
      body: JSON.stringify({ action, ...body }),
    });
  } catch {
    throw Object.assign(new Error("You're offline. Try again when you have network."), { offline: true });
  }
  const data = await res.json().catch(() => {
    // A 200 whose body was cut off by a weak network is a connection failure, never data to show or cache.
    if (res.ok) throw Object.assign(new Error('Connection dropped. Check your network and try again.'), { offline: true });
    return { error: 'Network error' };
  });
  if (res.status === 401) { localStorage.removeItem(USER_KEY); location.reload(); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

/* ---------- Google sign-in ---------- */
// Google sends people back with a one-time code in the address; take it out at once so a reload can't resend it.
const googleCode = new URLSearchParams(location.search).get('neon_auth_session_verifier');
if (googleCode) history.replaceState(history.state, '', location.pathname);

function GoogleButton({ label, className = 'ghost big' }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { location.assign((await api('googleStart', { path: location.pathname })).url); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return <>{err && <p className="err">{err}</p>}<Btn type="button" className={className} disabled={busy} onClick={go}>{busy ? 'Opening…' : label}</Btn></>;
}

/* ---------- offline queue + push ---------- */
const synced = () => dispatchEvent(new Event('hisaab:synced'));
async function queueExpense(body) {
  const item = { createdAt: new Date().toISOString(), ...body, id: crypto.randomUUID() };
  await self.hq.add(item);
  const reg = await navigator.serviceWorker?.getRegistration();
  try { await reg?.sync?.register('flush'); } catch { /* no Background Sync: the page flushes on 'online' instead */ }
  self.hq.flush().finally(synced);
  return item;
}
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function enablePush() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: (await api('pushKey')).publicKey });
  await api('subscribe', { sub: sub.toJSON() });
}
function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    addEventListener('online', up); addEventListener('offline', down);
    return () => { removeEventListener('online', up); removeEventListener('offline', down); };
  }, []);
  return on;
}
const listNames = (ids, names, total) => {
  if (ids.length > 2 && ids.length === total) return 'everyone';
  const n = ids.map((id) => names[id] || 'someone');
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} & ${n.at(-1)}` : n[0] || '';
};
const isApp = () => matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://');

/* ---------- router (history-based so Android back closes sheets too) ---------- */
const readLoc = () => ({ path: location.pathname, sheet: history.state?.sheet, data: history.state?.data });
function useRouter() {
  const [loc, setLoc] = useState(readLoc);
  useEffect(() => { const f = () => setLoc(readLoc()); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  const go = useCallback((path, { replace, sheet, data } = {}) => {
    history[replace ? 'replaceState' : 'pushState']({ sheet, data }, '', path);
    setLoc(readLoc());
  }, []);
  return { ...loc, go, openSheet: (sheet, data) => go(location.pathname, { sheet, data }), back: () => history.back() };
}

/* ---------- categories ---------- */
const RentalIcon = ({ size = 22, strokeWidth = 1.8 }) => (
  <span className="combo" style={{ width: size, height: size }}>
    <Car size={size} strokeWidth={strokeWidth} />
    <span className="combo-badge"><KeyRound size={size * 0.5} strokeWidth={2.4} /></span>
  </span>
);
const CATS = {
  food: { label: 'Food', Icon: UtensilsCrossed, words: 'food lunch dinner breakfast meal restaurant dhaba thali biryani pizza zomato swiggy' },
  cafe: { label: 'Café', Icon: Coffee, words: 'cafe coffee tea chai starbucks snacks' },
  drinks: { label: 'Drinks', Icon: Wine, words: 'drinks beer bar wine pub alcohol' },
  groceries: { label: 'Groceries', Icon: ShoppingCart, words: 'grocery groceries blinkit zepto instamart bigbasket dmart kirana ration vegetables fruits milk doodh atta eggs water' },
  rent: { label: 'Rent', Icon: House, words: 'rent houserent' },
  bills: { label: 'Bills', Icon: Zap, words: 'housebill electricity bijli wifi broadband internet recharge gas cylinder lpg maintenance netflix spotify subscription' },
  household: { label: 'Household', Icon: Wrench, words: 'maid cook cleaning cleaner plumber electrician repair repairs furniture sofa mattress fridge detergent broom' },
  taxi: { label: 'Taxi', Icon: CarTaxiFront, words: 'taxi cab uber ola auto rickshaw rapido' },
  bus: { label: 'Bus', Icon: BusFront, words: 'bus volvo redbus' },
  train: { label: 'Train', Icon: TrainFront, words: 'train metro irctc railway local' },
  flight: { label: 'Flight', Icon: Plane, words: 'flight indigo airport plane air vistara' },
  rental: { label: 'Rental', Icon: RentalIcon, words: 'rental scooty bike activa zoomcar self drive car hire' },
  fuel: { label: 'Fuel', Icon: Fuel, words: 'fuel petrol diesel cng toll parking' },
  stay: { label: 'Stay', Icon: BedDouble, words: 'hotel stay hostel airbnb room resort oyo homestay' },
  tickets: { label: 'Tickets', Icon: Ticket, words: 'ticket tickets entry movie show museum pass' },
  activities: { label: 'Activities', Icon: MountainSnow, words: 'trek activity rafting paragliding tour scuba adventure turf badminton cricket football bowling gym concert arcade swimming' },
  shopping: { label: 'Shopping', Icon: ShoppingBag, words: 'shopping souvenir clothes market gift' },
  other: { label: 'Other', Icon: Receipt, words: '' },
  settle: { label: 'Settlement', Icon: HandCoins, words: '' },
};
const PICKABLE = Object.keys(CATS).filter((k) => k !== 'settle');
const guessCategory = (title) => {
  const w = phrases(title).split(/\W+/).filter(Boolean);
  // Rent last: "Bike rent" is a rental.
  return [...PICKABLE.filter((k) => k !== 'rent'), 'rent'].find((k) => w.some((x) => CATS[k].words.split(' ').includes(x)));
};
const CatIcon = ({ cat, size = 22 }) => { const C = (CATS[cat] || CATS.other).Icon; return <C size={size} strokeWidth={1.8} />; };

// What a group is for. The key is what the database stores; `eg` is the example name shown in the form.
const COVERS = {
  home: { label: 'Home', Icon: House, eg: 'Flat 302' },
  food: { label: 'Food', Icon: UtensilsCrossed, eg: 'Friday dinner' },
  party: { label: 'Party', Icon: Sparkles, eg: "Meera's birthday" },
  sport: { label: 'Sports', Icon: Dumbbell, eg: 'Sunday turf' },
  movie: { label: 'Movie', Icon: Clapperboard, eg: 'Movie night' },
  work: { label: 'Work', Icon: Briefcase, eg: 'Office lunches' },
  gift: { label: 'Gift', Icon: Gift, eg: 'Farewell gift' },
  other: { label: 'Other', Icon: Users, eg: 'Shared bills' },
  plane: { label: 'Trip', Icon: Plane, travel: true },
  road: { label: 'Drive', Icon: Car, travel: true },
  train: { label: 'Train', Icon: TrainFront, travel: true },
  mountain: { label: 'Hills', Icon: Mountain, travel: true },
  beach: { label: 'Beach', Icon: TreePalm, travel: true },
  camp: { label: 'Camp', Icon: Tent, travel: true },
  city: { label: 'City', Icon: Building2, travel: true },
};
const coverOf = (key) => COVERS[key] || COVERS.plane; // the oldest groups stored an emoji, and were all trips
const TripIcon = ({ icon, size = 22 }) => { const C = coverOf(icon).Icon; return <C size={size} strokeWidth={1.8} />; };

/* ---------- small UI ---------- */
const spring = { type: 'spring', stiffness: 420, damping: 34 };
const ease = [0.16, 1, 0.3, 1];

export function Logo({ size = 40, animated }) {
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${LOGO_SIZE + 2} ${LOGO_SIZE + 2}`} shapeRendering="crispEdges" aria-label="Hisaab logo">
      {animated
        ? LOGO_PX.map(([x, y]) => (
            <motion.rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="currentColor"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 + ((x * 7 + y * 13) % 17) * 0.035, duration: 0.15 }} />
          ))
        : <path d={logoPath} fill="currentColor" />}
    </svg>
  );
}

function Money({ value, className }) {
  const ref = useRef(null);
  const prev = useRef(0);
  useEffect(() => {
    const c = animate(prev.current, value, {
      duration: 0.9, ease,
      onUpdate: (v) => { if (ref.current) ref.current.textContent = inr(Math.round(v / 100) * 100); },
      onComplete: () => { if (ref.current) ref.current.textContent = inr(value); },
    });
    prev.current = value;
    return () => c.stop();
  }, [value]);
  return <span ref={ref} className={className}>{inr(value)}</span>;
}

const Btn = ({ children, className = '', ...p }) => (
  <motion.button whileTap={{ scale: 0.96 }} transition={spring} className={`btn ${className}`} {...p}>{children}</motion.button>
);

function Avatar({ name, size = 36 }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>{(name || '?').trim()[0]?.toUpperCase()}</span>;
}

function Sheet({ open, onClose, title, children }) {
  const drag = useDragControls();
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div className="sheet" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 500) onClose(); }}>
            <div className="sheet-head" onPointerDown={(e) => drag.start(e)}>
              <div className="grab" />
              <h2>{title}</h2>
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function useToast() {
  const [msg, setMsg] = useState(null);
  const t = useRef();
  const show = useCallback((m) => { setMsg(m); clearTimeout(t.current); t.current = setTimeout(() => setMsg(null), 2200); }, []);
  const el = (
    <AnimatePresence>
      {msg && <motion.div className="toast" initial={{ y: 40, opacity: 0, x: '-50%' }} animate={{ y: 0, opacity: 1, x: '-50%' }} exit={{ y: 40, opacity: 0, x: '-50%' }} transition={spring}>{msg}</motion.div>}
    </AnimatePresence>
  );
  return [el, show];
}

const Screen = ({ children, k }) => (
  <motion.main key={k} className="screen" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.35, ease }}>
    {children}
  </motion.main>
);

const listItem = (i) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, scale: 0.96 }, transition: { duration: 0.45, ease, delay: Math.min(i, 10) * 0.04 } });

function FloatingCoins() {
  return (
    <div className="coins" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span key={i} className="coin" style={{ left: `${22 + i * 28}%` }}
          animate={{ y: [0, -14, 0], rotate: [0, i % 2 ? 12 : -12, 0] }} transition={{ duration: 3 + i * 0.6, repeat: Infinity, ease: 'easeInOut', delay: i * 0.4 }}>
          ₹
        </motion.span>
      ))}
    </div>
  );
}

/* ---------- screens ---------- */
function Onboarding({ onDone, heading = 'Split any bill,\nfair and square.', cta = 'Get started' }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Enter your name');
    setBusy(true); setErr('');
    try { const u = await api('register', { name }); localStorage.setItem(USER_KEY, JSON.stringify(u)); onDone(u); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form className="onboard" onSubmit={submit}>
      <motion.div className="onboard-logo" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring, delay: 0.1 }}>
        <Logo size={72} animated />
      </motion.div>
      <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.6, ease }}>{heading}</motion.h1>
      <motion.p className="muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>For your flat, a night out, a game or a trip. All in ₹.</motion.p>
      <motion.div className="onboard-form" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.6, ease }}>
        <label className="field"><span>Your name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} />
        </label>
        {err && <p className="err">{err}</p>}
        <Btn className="primary big" disabled={busy}>{busy ? 'Setting up…' : cta} <ArrowRight size={18} /></Btn>
        <GoogleButton label="Continue with Google" />
      </motion.div>
    </form>
  );
}

function Home({ user, r, toast }) {
  const [trips, setTrips] = useState(() => { try { const t = JSON.parse(localStorage.getItem('hisaab.trips')); return Array.isArray(t) ? t : null; } catch { return null; } });
  const [err, setErr] = useState('');
  useEffect(() => {
    api('trips').then((t) => { setTrips(t); localStorage.setItem('hisaab.trips', JSON.stringify(t)); })
      .catch((e) => { if (!e.offline || !trips) setErr(e.message); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const total = (trips || []).reduce((a, t) => a + Number(t.total), 0);
  return (
    <Screen k="home">
      <header className="top">
        <div className="brand"><Logo size={30} /><span>Hisaab</span></div>
        <Avatar name={user.name} size={34} />
      </header>
      <motion.section className="hero" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
        <p className="muted">Hey {user.name.split(' ')[0]}, across all groups</p>
        <Money value={total} className="hero-amt" />
        <p className="muted small">{trips ? `${trips.length} group${trips.length === 1 ? '' : 's'}` : ' '}</p>
      </motion.section>
      <GetApp />
      {!user.google && (
        <div className="card save-card">
          <span className="grow"><b>Don't lose your groups</b><span className="muted small">Open them on any phone</span></span>
          <GoogleButton label="Link" className="primary" />
        </div>
      )}
      <h3 className="section-title">Your groups</h3>
      {err && <p className="err">{err}</p>}
      {!trips && !err && <div className="skeletons">{[0, 1, 2].map((i) => <div key={i} className="skeleton" />)}</div>}
      {trips?.length === 0 && (
        <motion.div className="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <FloatingCoins />
          <h3>No groups yet</h3>
          <p className="muted">Make one for your flat, a night out, a game or a trip, then share the invite link.</p>
        </motion.div>
      )}
      <div className="list">
        <AnimatePresence>
          {trips?.map((t, i) => (
            <motion.button key={t.id} className="card trip-card" {...listItem(i)} whileTap={{ scale: 0.98 }} onClick={() => r.go(`/t/${t.id}`)}>
              <span className="tile"><TripIcon icon={t.emoji} /></span>
              <span className="grow">
                <b>{t.name}</b>
                <span className="muted small"><Users size={12} /> {t.member_count} {t.member_count === 1 ? 'person' : 'people'}</span>
              </span>
              <span className="amt">{inr(Number(t.total))}</span>
              <ChevronRight size={18} className="muted" />
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <Fab onClick={() => r.openSheet('newTrip')} label="New group" />
      <NewTripSheet open={r.sheet === 'newTrip'} onClose={r.back} onCreated={(t) => { toast('Group created'); r.go(`/t/${t.id}`, { replace: true }); }} />
    </Screen>
  );
}

// Shown only in the browser. The installed app shares this browser's login, so it opens signed in.
function GetApp({ sub = 'Works offline · notifications' }) {
  if (isApp()) return null;
  return (
    <motion.a href="/hisaab.apk" className="card get-app" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
      <motion.span className="tile" animate={{ y: [0, -3, 0] }} transition={{ duration: 1.6, repeat: Infinity }}><Smartphone size={20} /></motion.span>
      <span className="grow"><b>Get the Android app</b><span className="muted small">{sub}</span></span>
      <Download size={18} />
    </motion.a>
  );
}

const Fab = ({ onClick, label }) => (
  <motion.button className="fab" onClick={onClick} initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...spring, delay: 0.25 }} whileTap={{ scale: 0.9 }}>
    <Plus size={22} strokeWidth={2.4} /><span>{label}</span>
  </motion.button>
);

function NewTripSheet({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('home');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Give your group a name');
    setBusy(true); setErr('');
    try { onCreated(await api('createTrip', { name, emoji: icon })); setName(''); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="New group">
      <form onSubmit={submit} className="stack">
        <div className="field"><span>What is it for?</span>
          <div className="cat-grid">
            {Object.entries(COVERS).map(([k, { label }]) => (
              <motion.button type="button" key={k} whileTap={{ scale: 0.9 }} className={`cat ${icon === k ? 'on' : ''}`} aria-pressed={icon === k} onClick={() => setIcon(k)}>
                {icon === k && <motion.span layoutId="tripIconSel" className="cat-bg" transition={spring} />}
                <span className="cat-icon"><TripIcon icon={k} /></span>
                <span className="cat-label">{label}</span>
              </motion.button>
            ))}
          </div>
        </div>
        <label className="field"><span>Group name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={COVERS[icon].eg || 'Goa with the gang'} maxLength={60} />
        </label>
        {err && <p className="err">{err}</p>}
        <Btn className="primary big" disabled={busy}>{busy ? 'Creating…' : 'Create group'}</Btn>
      </form>
    </Sheet>
  );
}

function dayLabel(d) {
  const date = new Date(d); const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === y.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function Trip({ id, user, r, toast }) {
  const cacheKey = `hisaab.trip.${id}`;
  const [server, setServer] = useState(() => { try { const d = JSON.parse(localStorage.getItem(cacheKey)); return Array.isArray(d?.expenses) ? d : null; } catch { return null; } });
  const [pending, setPending] = useState([]);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState('expenses');
  const [push, setPush] = useState(() => (pushSupported() ? Notification.permission : 'unsupported'));
  const load = useCallback(async () => {
    self.hq?.queue().then((q) => setPending(q.filter((x) => x.tripId === id))).catch(() => {});
    try {
      const d = await api('trip', { tripId: id });
      setServer(d); setErr(null);
      localStorage.setItem(cacheKey, JSON.stringify(d));
    } catch (e) { setErr(e); }
  }, [id, cacheKey]);
  useEffect(() => {
    load();
    const iv = setInterval(() => document.visibilityState === 'visible' && load(), 15000); // shortcut: polling while open; push covers the closed case
    addEventListener('focus', load); addEventListener('hisaab:synced', load);
    return () => { clearInterval(iv); removeEventListener('focus', load); removeEventListener('hisaab:synced', load); };
  }, [load]);
  // Offline-added expenses show right away (marked pending) until the server has them.
  const data = useMemo(() => server && {
    ...server,
    expenses: [
      ...pending.filter((p) => !server.expenses.some((e) => e.id === p.id)).map((p) => ({
        id: p.id, title: p.title, category: p.category, amount: p.amount, paid_by: p.paidBy, payers: p.payers, splits: p.splits,
        split_mode: p.splitMode, note: p.note, created_by: user.id, created_at: p.createdAt, pending: true,
      })),
      ...server.expenses,
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
  }, [server, pending, user.id]);
  const turnOnPush = async () => {
    try { if ((await Notification.requestPermission()) === 'granted') { await enablePush(); toast('Notifications on'); } }
    catch (e) { toast(e.message); }
    setPush(Notification.permission);
  };

  const names = useMemo(() => Object.fromEntries((data?.members || []).map((m) => [m.id, m.id === user.id ? 'You' : m.name])), [data, user.id]);
  const net = useMemo(() => (data ? balances(data.members, data.expenses) : {}), [data]);
  const spent = (data?.expenses || []).filter((e) => e.category !== 'settle');
  const total = spent.reduce((a, e) => a + e.amount, 0);
  const myShare = spent.reduce((a, e) => a + (e.splits[user.id] || 0), 0);

  const invite = async () => {
    const url = `${location.origin}/j/${data.trip.invite}`;
    const text = `Join "${data.trip.name}" on Hisaab to split expenses`;
    try {
      if (navigator.share) await navigator.share({ title: 'Hisaab invite', text, url });
      else { await navigator.clipboard.writeText(url); toast('Invite link copied'); }
    } catch { /* user cancelled share */ }
  };

  const groups = useMemo(() => {
    const g = [];
    for (const e of data?.expenses || []) {
      const l = dayLabel(e.created_at);
      if (g.at(-1)?.label !== l) g.push({ label: l, items: [] });
      g.at(-1).items.push(e);
    }
    return g;
  }, [data]);

  const editing = r.sheet === 'expense' ? data?.expenses.find((e) => e.id === r.data) : null;

  return (
    <Screen k={`trip-${id}`}>
      <header className="top">
        <motion.button whileTap={{ scale: 0.9 }} className="icon-btn" onClick={() => (history.state === null || history.length <= 1 ? r.go('/', { replace: true }) : r.back())} aria-label="Back"><ArrowLeft size={20} /></motion.button>
        <div className="top-title">{data && <><TripIcon icon={data.trip.emoji} size={18} /><span>{data.trip.name}</span></>}</div>
        <motion.button whileTap={{ scale: 0.9 }} className="icon-btn" onClick={invite} disabled={!data} aria-label="Invite"><Share2 size={19} /></motion.button>
      </header>
      {err && (!err.offline || !data) && <p className="err">{err.message}</p>}
      {!data && !err && <div className="skeletons"><div className="skeleton tall" /><div className="skeleton" /><div className="skeleton" /></div>}
      {data && (
        <>
          <motion.section className="summary" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
            <p className="muted small">Total spend</p>
            <Money value={total} className="hero-amt" />
            <div className="summary-row">
              <div><p className="muted small">Your share</p><Money value={myShare} className="sub-amt" /></div>
              <div><p className="muted small">{(net[user.id] || 0) >= 0 ? 'You get back' : 'You owe'}</p><Money value={Math.abs(net[user.id] || 0)} className="sub-amt" /></div>
              <button className="people" onClick={invite}>
                <span className="stack-avatars">{data.members.slice(0, 4).map((m) => <Avatar key={m.id} name={m.name} size={26} />)}</span>
                {data.members.length < 2 && <span className="small">Invite</span>}
              </button>
            </div>
          </motion.section>

          <GetApp sub="Opens right into this group · offline · alerts" />
          <AnimatePresence>
            {push === 'default' && data.members.length > 1 && (
              <motion.div className="card notify-card" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                <motion.span className="tile" animate={{ rotate: [0, -14, 12, -8, 0] }} transition={{ duration: 0.8, repeat: Infinity, repeatDelay: 2.5 }}><Bell size={20} /></motion.span>
                <span className="grow"><b>Get notified</b><span className="muted small">when someone adds, edits or deletes an expense</span></span>
                <Btn className="primary" onClick={turnOnPush}>Turn on</Btn>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="seg">
            {['expenses', 'balances', 'analytics'].map((t) => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {tab === t && <motion.span layoutId="tabPill" className="seg-pill" transition={spring} />}
                <span>{t[0].toUpperCase() + t.slice(1)}</span>
              </button>
            ))}
          </div>

          {tab !== 'expenses' && data.expenses.length > 0 && <Btn className="ghost big statement-btn" onClick={() => r.openSheet('statement')}><Download size={16} /> Statement PDF</Btn>}
          <AnimatePresence mode="wait">
            {tab === 'expenses' ? (
              <motion.div key="ex" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.25 }}>
                {data.expenses.length === 0 && (
                  <div className="empty"><FloatingCoins /><h3>No expenses yet</h3>
                    <p className="muted">{data.members.length < 2 ? 'Invite your friend with the share button, then add the first expense.' : 'Tap Add expense to log the first one.'}</p>
                  </div>
                )}
                {groups.map((g) => (
                  <div key={g.label}>
                    <h4 className="day">{g.label}</h4>
                    <div className="list">
                      <AnimatePresence>
                        {g.items.map((e, i) => {
                          const mine = (payersOf(e)[user.id] || 0) - (e.splits[user.id] || 0);
                          const settle = e.category === 'settle';
                          return (
                            <motion.button layout key={e.id} {...listItem(i)} whileTap={{ scale: 0.98 }} className={`card expense ${settle ? 'settle' : ''} ${e.pending ? 'pending' : ''}`}
                              onClick={() => (e.pending ? toast('Waiting for network to sync') : r.openSheet('expense', e.id))}>
                              <span className="tile"><CatIcon cat={e.category} /></span>
                              <span className="grow">
                                <b>{e.title}</b>
                                <span className="small paid-line">
                                  <b className="who">{listNames(Object.keys(payersOf(e)), names) || 'Someone'}</b> paid{' '}
                                  {settle ? <b className="who">{names[Object.keys(e.splits)[0]] || ''}</b>
                                    : <>for <b className="who">{listNames(Object.keys(e.splits).filter((k) => e.splits[k] > 0), names, data.members.length)}</b></>}
                                </span>
                                {e.note && <span className="muted small"><StickyNote size={11} /> {e.note}</span>}
                                {e.pending && <span className="small pending-tag"><CloudOff size={11} /> waiting for network</span>}
                              </span>
                              <span className="right">
                                <span className="amt">{inr(e.amount)}</span>
                                {!settle && mine !== 0 && <span className="muted small">{mine > 0 ? `you lent ${inr(mine)}` : `you owe ${inr(-mine)}`}</span>}
                              </span>
                            </motion.button>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  </div>
                ))}
              </motion.div>
            ) : tab === 'analytics' ? (
              <motion.div key="an" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.25 }}>
                <Analytics data={data} names={names} net={net} me={user.id} />
              </motion.div>
            ) : (
              <motion.div key="bal" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.25 }}>
                <Balances data={data} net={net} names={names} user={user} onSettled={() => { toast('Settlement recorded'); load(); }} />
              </motion.div>
            )}
          </AnimatePresence>
          <div className="trip-end"><PlaceBackdrop name={data.trip.name} travel={!!coverOf(data.trip.emoji).travel} /></div>
          <Fab onClick={() => r.openSheet('expense', null)} label="Add expense" />
          <ExpenseSheet key={r.data || 'new'} open={r.sheet === 'expense' && (r.data == null || !!editing)} onClose={r.back} trip={data} user={user} expense={editing}
            onSaved={(m) => { toast(m); load(); r.back(); }} />
          <StatementSheet open={r.sheet === 'statement'} onClose={r.back} data={data} me={user.id} onSaved={() => { toast('Statement downloaded'); r.back(); }} />
        </>
      )}
    </Screen>
  );
}

// Trips get a dim photo of the place; everything else, or no photo found, gets the name in big letters.
function PlaceBackdrop({ name, travel }) {
  const [place, setPlace] = useState(null);
  useEffect(() => { let on = true; (travel ? findPlace(name) : Promise.resolve({})).catch(() => ({})).then((p) => on && setPlace(p)); return () => { on = false; }; }, [name, travel]);
  return (
    <>
      {place?.img && <a href={place.page} target="_blank" rel="noreferrer">Photo: Wikipedia</a>}
      {createPortal(
        <div className="backdrop" aria-hidden="true">
          {place?.img ? <img src={place.img} alt="" onError={() => setPlace({})} /> : place && <span>{name}</span>}
        </div>, document.body)}
    </>
  );
}

function Balances({ data, net, names, user, onSettled }) {
  const max = Math.max(1, ...Object.values(net).map(Math.abs));
  const plan = settlements(net);
  const [busy, setBusy] = useState(null);
  const settle = async (s, i) => {
    setBusy(i);
    try {
      await queueExpense({ tripId: data.trip.id, title: 'Settled up', category: 'settle', amount: s.amount, paidBy: s.from, splits: { [s.to]: s.amount }, splitMode: 'custom', note: '' });
      onSettled();
    } catch (e) { alert(e.message); }
    setBusy(null);
  };
  return (
    <div className="stack">
      <div className="card bal-card">
        {data.members.map((m, i) => {
          const v = net[m.id] || 0;
          return (
            <div key={m.id} className="bal-row">
              <Avatar name={m.name} size={32} />
              <div className="grow">
                <div className="bal-top"><b>{names[m.id]}</b><span className={v < 0 ? 'neg' : ''}>{v === 0 ? 'settled' : `${v > 0 ? '+' : '−'}${inr(Math.abs(v))}`}</span></div>
                <div className="bar"><motion.span className={v < 0 ? 'neg' : ''} initial={{ width: 0 }} animate={{ width: `${(Math.abs(v) / max) * 100}%` }} transition={{ duration: 0.9, ease, delay: i * 0.08 }} /></div>
              </div>
            </div>
          );
        })}
      </div>
      <h3 className="section-title">Settle up</h3>
      {plan.length === 0 ? (
        <div className="card center-card"><motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring} className="check-badge"><Check size={20} /></motion.span><p>Everyone is settled up.</p></div>
      ) : plan.map((s, i) => (
        <motion.div key={`${s.from}-${s.to}`} className="card settle-row" {...listItem(i)}>
          <Avatar name={data.members.find((m) => m.id === s.from)?.name} size={30} />
          <span className="grow"><b>{names[s.from]}</b> <span className="muted">{s.from === user.id ? 'pay' : 'pays'}</span> <b>{names[s.to]}</b><br /><span className="amt">{inr(s.amount)}</span></span>
          <Btn className="ghost" disabled={busy !== null} onClick={() => settle(s, i)}><HandCoins size={16} /> {busy === i ? '…' : 'Mark paid'}</Btn>
        </motion.div>
      ))}
    </div>
  );
}

const yearAgo = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1); return ymd(d); };

function StatementSheet({ open, onClose, data, me, onSaved }) {
  const { trip, members, expenses } = data;
  const [who, setWho] = useState('');
  const [picked, setPicked] = useState({}); // untouched dates cover the whole group, first expense to last
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setPicked({}); setErr(''); } }, [open]);
  const days = expenses.map((e) => ymd(new Date(e.created_at))).sort();
  const from = picked.from || days[0], to = picked.to || days.at(-1);
  const s = statement(members, expenses, from, to, who);
  const save = async () => {
    setBusy(true); setErr('');
    try { await downloadStatement({ trip, members, expenses, from, to, who }); onSaved(); }
    catch (e) { console.error(e); setErr("Couldn't make the PDF. Try again, or pick fewer days."); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Statement PDF">
      <div className="stack">
        <p className="muted small">Who paid, for whom and for what, with the totals. Change the dates for just a part of it.</p>
        {members.length > 1 && (
          <div className="chips">
            {[['', 'Everyone'], [me, 'Just me']].map(([id, label]) => (
              <button type="button" key={id} className={`chip many ${who === id ? 'on' : ''}`} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>
            ))}
          </div>
        )}
        <div className="dates">
          {[['from', 'From', from], ['to', 'To', to]].map(([k, label, v]) => (
            <label key={k} className="field"><span>{label}</span><input type="date" value={v || ''} onChange={(e) => setPicked({ ...picked, [k]: e.target.value })} /></label>
          ))}
        </div>
        <p className="small">{from > to ? 'The From date is after the To date.' : s.items.length ? `${s.count} expense${s.count === 1 ? '' : 's'}, ${inr(s.total)} ${who ? 'spent by you' : 'in total'}` : 'Nothing was logged on these dates.'}</p>
        {err && <p className="err">{err}</p>}
        <Btn className="primary big" disabled={busy || !s.items.length} onClick={save}><Download size={16} /> {busy ? 'Making PDF…' : 'Download PDF'}</Btn>
      </div>
    </Sheet>
  );
}

function ExpenseSheet({ open, onClose, trip, user, expense, onSaved }) {
  const members = trip.members;
  const initial = useMemo(() => {
    if (!expense) return { amount: '', title: '', category: 'food', paidBy: user.id, paid: null, date: ymd(new Date()), mode: 'equal', included: members.map((m) => m.id), values: {}, note: '', picked: false };
    const ids = Object.keys(expense.splits).filter((id) => expense.split_mode !== 'equal' || expense.splits[id] > 0);
    const values = Object.fromEntries(ids.map((id) => [id, expense.split_mode === 'percent' ? +((expense.splits[id] / expense.amount) * 100).toFixed(2) + '' : expense.splits[id] / 100 + '']));
    return { amount: expense.amount / 100 + '', title: expense.title, category: expense.category, paidBy: expense.paid_by, date: ymd(new Date(expense.created_at)),
      paid: expense.payers && Object.fromEntries(Object.entries(expense.payers).map(([id, v]) => [id, v / 100 + ''])), mode: expense.split_mode, included: ids, values, note: expense.note || '', picked: true };
  }, [expense, members, user.id]);
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Fresh form on every open: picks up members who joined since, and drops values from the last save.
  useEffect(() => { if (open) { setF(initial); setBusy(false); setErr(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch) => { setF((s) => ({ ...s, ...patch })); setErr(''); };

  const total = toPaise(f.amount);
  const { splits, error } = computeSplits(total, f.mode, f.included, f.values);
  const isSettle = f.category === 'settle';
  // f.paid holds rupees per person when several people paid; null means paidBy paid it all.
  const paid = f.paid && computeSplits(total, 'custom', members.map((m) => m.id), f.paid);
  const sharePaid = () => set({ paid: Object.fromEntries(members.map((m) => [m.id, splits?.[m.id] ? splits[m.id] / 100 + '' : ''])) });

  const setMode = (mode) => {
    const n = f.included.length || 1;
    const values = mode === 'percent' ? Object.fromEntries(f.included.map((id, i) => [id, i === n - 1 ? +(100 - +(100 / n).toFixed(2) * (n - 1)).toFixed(2) + '' : +(100 / n).toFixed(2) + '']))
      : mode === 'custom' ? Object.fromEntries(Object.entries(computeSplits(total, 'equal', f.included).splits || {}).map(([k, v]) => [k, v ? v / 100 + '' : ''])) : {};
    set({ mode, values });
  };
  const toggle = (id) => set({ included: f.included.includes(id) ? f.included.filter((x) => x !== id) : members.map((m) => m.id).filter((x) => x === id || f.included.includes(x)) });

  const save = async () => {
    if (!f.title.trim()) return setErr('Add a title');
    if (error) return setErr(error);
    if (paid?.error) return setErr(`Paid by: ${paid.error}`);
    if (!f.date || f.date > ymd(new Date())) return setErr('Pick today or an earlier date');
    if (f.date !== initial.date && f.date < yearAgo()) return setErr('Pick a date within the last year');
    setBusy(true);
    try {
      const body = { tripId: trip.trip.id, title: f.title, category: f.category, amount: total, paidBy: f.paidBy, splits, splitMode: f.mode, note: f.note };
      if (paid) {
        body.payers = Object.fromEntries(Object.entries(paid.splits).filter(([, v]) => v));
        body.paidBy = Object.keys(body.payers).sort((a, b) => body.payers[b] - body.payers[a])[0];
      }
      if (f.date !== initial.date) { // new day, same time of day, never later than now
        const [y, m, d] = f.date.split('-').map(Number), at = new Date(expense?.created_at || Date.now());
        at.setFullYear(y, m - 1, d);
        body.createdAt = new Date(Math.min(at, Date.now())).toISOString();
      }
      if (expense) await api('updateExpense', { ...body, id: expense.id }); else await queueExpense(body);
      onSaved(expense ? 'Expense updated' : navigator.onLine ? 'Expense added' : 'Saved offline · syncs when online');
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  const del = async () => {
    if (!confirm('Delete this expense?')) return;
    setBusy(true);
    try { await api('deleteExpense', { tripId: trip.trip.id, id: expense.id }); onSaved('Expense deleted'); }
    catch (x) { setErr(x.message); setBusy(false); }
  };

  return (
    <Sheet open={open} onClose={onClose} title={expense ? 'Edit expense' : 'Add expense'}>
      <div className="stack">
        <label className="amount-input">
          <span>₹</span>
          <input inputMode="decimal" placeholder="0" value={f.amount} autoFocus={!expense}
            onChange={(e) => /^\d{0,9}(\.\d{0,2})?$/.test(e.target.value) && set({ amount: e.target.value })} />
        </label>
        <label className="field"><span>What was it for?</span>
          <input value={f.title} maxLength={80} placeholder="Dinner, rent, movie tickets"
            onChange={(e) => { const title = e.target.value; const g = !f.picked && guessCategory(title); set({ title, ...(g ? { category: g } : {}) }); }} />
        </label>
        {!isSettle && (
          <div className="field"><span>Category</span>
            <div className="cat-grid">
              {PICKABLE.map((k) => (
                <motion.button type="button" key={k} whileTap={{ scale: 0.9 }} className={`cat ${f.category === k ? 'on' : ''}`} onClick={() => set({ category: k, picked: true })}>
                  {f.category === k && <motion.span layoutId="catSel" className="cat-bg" transition={spring} />}
                  <motion.span className="cat-icon" animate={f.category === k ? { y: [0, -4, 0], rotate: [0, -8, 0] } : {}} transition={{ duration: 0.45 }}><CatIcon cat={k} /></motion.span>
                  <span className="cat-label">{CATS[k].label}</span>
                </motion.button>
              ))}
            </div>
          </div>
        )}
        {['bus', 'train', 'flight'].includes(f.category) && (
          <div className="field"><span>Direction</span>
            <div className="chips">
              {Object.entries(LEGS).map(([k, l]) => (
                <button type="button" key={k} className={`chip many ${legOf(f.title) === k ? 'on' : ''}`} aria-pressed={legOf(f.title) === k}
                  onClick={() => set({ title: withLeg(f.title.trim() || CATS[f.category].label, k), picked: true })}>{l}</button>
              ))}
            </div>
          </div>
        )}
        <label className="field"><span>Date</span>
          <input type="date" value={f.date} min={yearAgo()} max={ymd(new Date())} onChange={(e) => set({ date: e.target.value })} />
        </label>
        <div className="field"><span>Paid by</span>
          <div className="chips">
            {members.map((m) => (
              <button type="button" key={m.id} className={`chip ${!f.paid && f.paidBy === m.id ? 'on' : ''}`} onClick={() => set({ paidBy: m.id, paid: null })}>
                <Avatar name={m.name} size={22} />{m.id === user.id ? 'You' : m.name}
              </button>
            ))}
            {!isSettle && members.length > 1 && <button type="button" className={`chip many ${f.paid ? 'on' : ''}`} onClick={() => !f.paid && sharePaid()}><Users size={16} />Shared</button>}
          </div>
          {f.paid && (
            <>
              <div className="split-list">
                {members.map((m) => (
                  <label key={m.id} className="split-row">
                    <span className="grow">{m.id === user.id ? 'You' : m.name} paid</span>
                    <span className="mini-input"><i>₹</i>
                      <input inputMode="decimal" value={f.paid[m.id] ?? ''} placeholder="0" aria-label={`${m.id === user.id ? 'You' : m.name} paid`}
                        onChange={(e) => /^\d{0,9}(\.\d{0,2})?$/.test(e.target.value) && set({ paid: { ...f.paid, [m.id]: e.target.value } })} />
                    </span>
                  </label>
                ))}
              </div>
              {total > 0 && paid.error ? <p className="hint">{paid.error}</p> : null}
              <button type="button" className="link small" onClick={sharePaid}>Everyone paid their own part</button>
            </>
          )}
        </div>
        {!isSettle && (
          <div className="field"><span>Split</span>
            <div className="seg small-seg">
              {[['equal', 'Equally'], ['percent', 'By %'], ['custom', 'Exact ₹']].map(([k, l]) => (
                <button type="button" key={k} className={f.mode === k ? 'on' : ''} onClick={() => setMode(k)}>
                  {f.mode === k && <motion.span layoutId="modePill" className="seg-pill" transition={spring} />}<span>{l}</span>
                </button>
              ))}
            </div>
            <div className="split-list">
              {members.map((m) => {
                const on = f.included.includes(m.id);
                return (
                  <motion.div layout key={m.id} className={`split-row ${on ? '' : 'off'}`}>
                    <button type="button" className={`check ${on ? 'on' : ''}`} onClick={() => toggle(m.id)} aria-label={`Include ${m.name}`}>
                      <AnimatePresence>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring}><Check size={14} strokeWidth={3} /></motion.span>}</AnimatePresence>
                    </button>
                    <span className="grow">{m.id === user.id ? 'You' : m.name}</span>
                    {on && f.mode !== 'equal' && (
                      <label className="mini-input">
                        {f.mode === 'custom' && <i>₹</i>}
                        <input inputMode="decimal" value={f.values[m.id] ?? ''} placeholder="0"
                          onChange={(e) => /^\d{0,9}(\.\d{0,2})?$/.test(e.target.value) && set({ values: { ...f.values, [m.id]: e.target.value } })} />
                        {f.mode === 'percent' && <i>%</i>}
                      </label>
                    )}
                    {on && <span className="share">{splits ? inr(splits[m.id] || 0) : '—'}</span>}
                  </motion.div>
                );
              })}
            </div>
            <AnimatePresence>{error && total > 0 && f.mode !== 'equal' && <motion.p className="hint" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>{error}</motion.p>}</AnimatePresence>
          </div>
        )}
        <label className="field"><span>Notes</span>
          <textarea rows={2} value={f.note} maxLength={500} placeholder="Optional" onChange={(e) => set({ note: e.target.value })} />
        </label>
        {err && <p className="err">{err}</p>}
        <Btn className="primary big" disabled={busy} onClick={save}>{busy ? 'Saving…' : expense ? 'Save changes' : 'Add expense'}</Btn>
        {expense && <Btn className="ghost danger" disabled={busy} onClick={del}><Trash2 size={16} /> Delete expense</Btn>}
      </div>
    </Sheet>
  );
}

function Join({ code, user, setUser, r }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('invitePreview', { invite: code }).then(setInfo).catch((e) => setErr(e.message)); }, [code]);
  const join = async () => {
    setBusy(true);
    try { const t = await api('join', { invite: code }); r.go(`/t/${t.id}`, { replace: true }); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  useEffect(() => { if (user && info && !busy) join(); }, [user, info]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Screen k="join"><div className="empty"><h3>{err}</h3><Btn className="primary" onClick={() => r.go('/', { replace: true })}>Go home</Btn></div></Screen>;
  if (!info) return <Screen k="join"><div className="skeletons"><div className="skeleton tall" /></div></Screen>;
  if (!user) return <Onboarding heading={`You're invited to\n${info.name}`} cta="Join group" onDone={(u) => { setUser(u); join(); }} />;
  return (
    <Screen k="join">
      <div className="join">
        <motion.div className="join-icon" initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={spring}><TripIcon icon={info.emoji} size={36} /></motion.div>
        <p className="muted">You're invited to</p>
        <h1>{info.name}</h1>
        <div className="chips center">{info.members.map((n) => <span key={n} className="chip"><Avatar name={n} size={22} />{n}</span>)}</div>
        <Btn className="primary big" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join group'} <ArrowRight size={18} /></Btn>
      </div>
    </Screen>
  );
}

function Splash() {
  return (
    <motion.div className="splash" exit={{ opacity: 0, scale: 1.05 }} transition={{ duration: 0.4 }}>
      <Logo size={88} animated />
      <motion.span initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.25em' }} transition={{ delay: 0.4, duration: 0.8, ease }}>HISAAB</motion.span>
    </motion.div>
  );
}

export default function App() {
  const r = useRouter();
  const [user, setUser] = useState(getUser);
  const [splash, setSplash] = useState(true);
  const [toastEl, toast] = useToast();
  const online = useOnline();
  const [signingIn, setSigningIn] = useState(!!googleCode);
  useEffect(() => {
    if (!googleCode) return;
    api('googleFinish', { code: googleCode })
      .then((u) => { localStorage.setItem(USER_KEY, JSON.stringify(u)); setUser(u); toast('Signed in with Google'); })
      .catch((e) => toast(e.message))
      .finally(() => setSigningIn(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => setSplash(false), 1300); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!user) return;
    self.hq?.set('token', user.token).then(() => self.hq.flush()).then(synced).catch(() => {});
    if (pushSupported() && Notification.permission === 'granted') enablePush().catch(() => {});
  }, [user]);
  useEffect(() => { if (online) self.hq?.flush().then(synced).catch(() => {}); }, [online]);
  useEffect(() => {
    const onMsg = (e) => e.data === 'synced' && synced();
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, []);

  const join = r.path.match(/^\/j\/([\w-]+)/);
  const trip = r.path.match(/^\/t\/([\w-]+)/);
  let view;
  if (join) view = <Join key="join" code={join[1]} user={user} setUser={setUser} r={r} />;
  else if (!user) view = <Onboarding key="onb" onDone={setUser} />;
  else if (trip) view = <Trip key={trip[1]} id={trip[1]} user={user} r={r} toast={toast} />;
  else view = <Home key="home" user={user} r={r} toast={toast} />;

  return (
    <div className="app">
      <AnimatePresence mode="wait">{splash || signingIn ? <Splash key="splash" /> : view}</AnimatePresence>
      {toastEl}
      <AnimatePresence>
        {!online && !splash && (
          <motion.div className="offline-bar" initial={{ y: -40 }} animate={{ y: 0 }} exit={{ y: -40 }} transition={spring}>
            <CloudOff size={14} /> Offline · expenses sync later
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Check } from 'lucide-react';
import { GROUPS, LEGS, analyse, dayOf, journeys, people } from './stats.js';
import { inr, settlements } from './split.js';

const rs = (paise) => inr(Math.round(paise / 100) * 100);
const short = (paise) => (paise >= 1e6 ? `${+(paise / 1e5).toFixed(1)}k` : String(paise / 100));
const date = (d, o = { day: 'numeric', month: 'short' }) => d.toLocaleDateString('en-IN', o);
const pct = (v, total) => { const p = (v / total) * 100; return p < 1 ? '<1%' : `${Math.round(p)}%`; };
const grow = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: 'auto' }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.25 } };
const monthOf = (d) => `${d.getFullYear()}-${d.getMonth()}`;
const Dot = ({ id }) => <i className="dot" style={{ background: GROUPS[id].color }} />;

// Round axis top whose half is also a round number.
const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 4, 6, 8, 10].find((n) => n * p >= v) * p; };

export default function Analytics({ data, names, net, me }) {
  const [who, setWho] = useState('');
  const [pickedMonth, setMonth] = useState('');
  const [open, setOpen] = useState(null);
  const [picked, setPicked] = useState(null);
  const ppl = useMemo(() => people(data.members, data.expenses), [data]);
  const spent = useMemo(() => analyse(data.expenses), [data.expenses]);
  const months = useMemo(() => [...new Map(spent.days.filter((d) => d.total).map((d) => [monthOf(d.date), d.date]))].reverse(), [spent]); // newest first
  const month = months.some(([k]) => k === pickedMonth) ? pickedMonth : '';
  const shown = useMemo(() => (month ? data.expenses.filter((e) => e.category !== 'settle' && monthOf(dayOf(e)) === month) : data.expenses), [data.expenses, month]);
  const a = useMemo(() => analyse(shown, who), [shown, who]);
  if (!spent.total) return <div className="empty"><h3>Nothing to analyse yet</h3><p className="muted">Log an expense and the breakdown shows up here.</p></div>;

  const top = a.days.reduce((m, d) => (d.total > m.total ? d : m), a.days[0]);
  const day = a.days.find((d) => +d.date === picked) || top;
  const biggest = [...a.items].sort((x, y) => y.value - x.value).slice(0, 5);
  const max = niceMax(Math.max(1, top.total));
  const step = Math.ceil(a.days.length / 8);
  const trips = journeys(a.items);
  const moved = a.items.filter((e) => e.moved).length;
  const my = people(data.members, shown).find((p) => p.id === me);
  const alone = ppl.reduce((s, p) => s + p.alone, 0);
  const plan = settlements(net);

  return (
    <div className="stack an">
      {my && data.members.length > 1 && (
        <div>
          <p className="muted small an-label">{who ? 'Your own spending. Friends don\'t get this page about you.' : 'Everyone\'s spending together.'}</p>
          <div className="chips">
            {[['', 'Everyone'], [me, 'Just me']].map(([id, label]) => (
              <button key={id} className={`chip an-chip ${who === id ? 'on' : ''}`} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>
            ))}
          </div>
        </div>
      )}
      {months.length > 1 && (
        <div className="chips">
          {[['', 'All time'], ...months.map(([k, d]) => [k, date(d, { month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })])].map(([k, label]) => (
            <button key={k} className={`chip an-chip ${month === k ? 'on' : ''}`} aria-pressed={month === k} onClick={() => { setMonth(k); setPicked(null); }}>{label}</button>
          ))}
        </div>
      )}
      {!a.total ? <p className="muted">No spending here yet.</p> : (
        <>
          <div className="an-tiles">
            <div className="card"><span className="muted small">{who ? 'You spent' : 'Total'}</span><b className="num">{rs(a.total)}</b><span className="small">{a.items.length} expenses</span></div>
            <div className="card"><span className="muted small">Per day</span><b className="num">{rs(a.total / a.days.length)}</b><span className="small">{a.days.length} day{a.days.length > 1 ? 's' : ''}, {date(a.days[0].date)} – {date(a.days.at(-1).date)}</span></div>
            <div className="card"><span className="muted small">Costliest day</span><b>{date(top.date)}</b><span className="small">{rs(top.total)}</span></div>
            <div className="card"><span className="muted small">Most went on</span><b>{GROUPS[[...a.groups].sort((x, y) => y.total - x.total)[0].id].label}</b><span className="small">{pct(Math.max(...a.groups.map((g) => g.total)), a.total)} of it</span></div>
          </div>

          {who && (
            <section>
              <h3 className="section-title">Your money</h3>
              <div className="card an-card">
                <table>
                  <tbody>
                    {[['You paid for yourself', my.own], ['Others paid for you', my.share - my.own], ['You spent', my.share, 1], ['You paid for others', my.paid - my.own], ['Left your pocket', my.paid, 1],
                      ['Things only for you', my.alone], ['Your part of shared things', my.share - my.alone]]
                      .map(([l, v, t]) => <tr key={l} className={t ? 'total' : ''}><th scope="row">{l}</th><td>{inr(v)}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section>
            <h3 className="section-title">Where it went</h3>
            <div className="card an-card">
              <div className="an-split" aria-hidden="true">
                {a.groups.map((g) => <motion.i key={g.id} initial={{ flexGrow: 0 }} animate={{ flexGrow: g.total / a.total }} transition={{ duration: 0.7 }} style={{ background: GROUPS[g.id].color }} />)}
              </div>
              {[...a.groups].sort((x, y) => y.total - x.total).map((g) => (
                <div key={g.id} className="an-type">
                  <button className="an-row" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                    <Dot id={g.id} /><b>{GROUPS[g.id].label}</b><span className="muted small">{pct(g.total, a.total)}</span><span className="amt">{rs(g.total)}</span>
                    <ChevronDown size={16} className={`muted turn ${open === g.id ? 'up' : ''}`} />
                  </button>
                  <AnimatePresence>
                    {open === g.id && (
                      <motion.div {...grow} className="an-kinds">
                        {g.kinds.map((k) => (
                          <div key={k.kind}>
                            <div className="an-row"><b>{k.kind}</b><span className="muted small">{k.items.length}×</span><span className="amt">{rs(k.total)}</span></div>
                            {k.items.map((e) => <div key={e.id} className="an-row an-item"><span>{e.title}</span><span className="muted">{date(e.day)}</span><span>{inr(e.value)}</span></div>)}
                          </div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}
              <p className="muted small">Tap a type to see every expense in it.{moved > 0 && ` ${moved} sorted by name because the name didn't match the icon picked.`}</p>
            </div>
          </section>

          {trips.length > 0 && (
            <section>
              <h3 className="section-title">Going and return</h3>
              <div className="card an-card">
                <div className="an-scroll">
                  <table>
                    <thead><tr><th />{trips.map((t) => <th key={t.kind} scope="col">{t.kind}</th>)}</tr></thead>
                    <tbody>
                      {Object.entries({ ...LEGS, none: 'Not marked' }).map(([leg, label]) => (
                        <tr key={leg}><th scope="row">{label}</th>{trips.map((t) => <td key={t.kind}>{t[leg] ? inr(t[leg]) : '–'}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {trips.some((t) => t.none) && <p className="muted small">To mark one, open the expense and pick its direction.</p>}
              </div>
            </section>
          )}

          <section>
            <h3 className="section-title">Day by day</h3>
            <div className="card an-card">
              <div className="an-legend small">{a.groups.map((g) => <span key={g.id}><Dot id={g.id} />{GROUPS[g.id].label}</span>)}</div>
              <div className="an-chart">
                <div className="an-axis small muted" aria-hidden="true"><span>₹{short(max)}</span><span>₹{short(max / 2)}</span><span>0</span></div>
                <div className="an-plot">
                  <div className="an-cols" style={{ minWidth: a.days.length * 18 }}>
                    {a.days.map((d, i) => (
                      <button key={+d.date} className={`an-col ${d === day ? 'on' : ''}`} onClick={() => setPicked(+d.date)} aria-pressed={d === day} aria-label={`${date(d.date)}, ${rs(d.total)}`}
                        onPointerEnter={(e) => e.pointerType === 'mouse' && setPicked(+d.date)}>
                        <span className="an-bars">
                          <motion.span className="an-stack" initial={{ height: 0 }} animate={{ height: `${(d.total / max) * 100}%` }} transition={{ duration: 0.6, delay: Math.min(i * 0.03, 0.5) }}>
                            {d.groups.map((g) => <i key={g.id} style={{ flexGrow: g.total / d.total, background: GROUPS[g.id].color }} />)}
                          </motion.span>
                        </span>
                        <span className="an-tick">{i % step && d !== day ? '' : d.date.getDate()}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="an-day" aria-live="polite">
                <div className="an-row"><b>{date(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b><span className="muted small">{day.items.length} expenses</span><span className="amt">{rs(day.total)}</span></div>
                {day.items.map((e) => <div key={e.id} className="an-row an-item"><Dot id={e.group} /><span>{e.title}</span><span>{inr(e.value)}</span></div>)}
              </div>
            </div>
          </section>

          <section>
            <h3 className="section-title">Biggest expenses</h3>
            <div className="card an-card">
              {biggest.map((e) => <div key={e.id} className="an-row"><Dot id={e.group} /><b>{e.title}</b><span className="muted small">{date(e.day)}</span><span className="amt">{rs(e.value)}</span></div>)}
            </div>
          </section>
        </>
      )}

      {!who && !month && data.members.length > 1 && (
        <section>
          <h3 className="section-title">Who spent what</h3>
          <div className="card an-card">
            {plan.length === 0 ? <p className="an-even"><Check size={16} /> Everyone is even.</p>
              : plan.map((s) => <p key={s.from + s.to} className="an-even">To break even, <b>{names[s.from]}</b> pay{names[s.from] === 'You' ? '' : 's'} <b>{names[s.to] === 'You' ? 'you' : names[s.to]}</b> <span className="amt">{inr(s.amount)}</span></p>)}
            <div className="an-scroll">
              <table>
                <thead><tr><th />{ppl.map((p) => <th key={p.id} scope="col">{names[p.id]}</th>)}</tr></thead>
                <tbody>
                  <tr><th scope="row">Paid from pocket</th>{ppl.map((p) => <td key={p.id}>{inr(p.paid)}</td>)}</tr>
                  <tr><th scope="row">Own share</th>{ppl.map((p) => <td key={p.id}>{inr(p.share)}</td>)}</tr>
                  {ppl.some((p) => p.settled) && <tr><th scope="row">Already settled</th>{ppl.map((p) => <td key={p.id}>{p.settled > 0 ? '+' : p.settled < 0 ? '−' : ''}{inr(Math.abs(p.settled))}</td>)}</tr>}
                  <tr className="total"><th scope="row">Difference</th>{ppl.map((p) => <td key={p.id}>{p.net > 0 ? '+' : p.net < 0 ? '−' : ''}{inr(Math.abs(p.net))}</td>)}</tr>
                  <tr><th scope="row">Expenses logged</th>{ppl.map((p) => <td key={p.id}>{p.logged}</td>)}</tr>
                </tbody>
              </table>
            </div>
            <p className="muted small">{inr(spent.total - alone)} was shared, {inr(alone)} was for one person only.</p>
          </div>
        </section>
      )}
    </div>
  );
}

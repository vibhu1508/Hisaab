// All money is integer paise (₹1 = 100) so splits always add up exactly.
export const toPaise = (rupees) => Math.round(parseFloat(rupees || 0) * 100);

export const inr = (paise, decimals) => {
  const r = paise / 100;
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: decimals ?? (r % 1 ? 2 : 0), maximumFractionDigits: 2 });
};

// Spread `total` across ids by weights; leftover paise go to the largest remainders.
function byWeights(total, ids, weights) {
  const sumW = weights.reduce((a, b) => a + b, 0);
  if (!ids.length || sumW <= 0) return null;
  const raw = ids.map((id, i) => (total * weights[i]) / sumW);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return Object.fromEntries(ids.map((id, i) => [id, out[i]]));
}

/** Returns { splits, error }. values: percent numbers or rupee strings keyed by member id. */
export function computeSplits(total, mode, ids, values = {}) {
  if (!total || total <= 0) return { error: 'Enter an amount' };
  if (!ids.length) return { error: 'Pick at least one person' };
  if (mode === 'equal') return { splits: byWeights(total, ids, ids.map(() => 1)) };
  if (mode === 'percent') {
    const p = ids.map((id) => parseFloat(values[id]) || 0);
    const sum = p.reduce((a, b) => a + b, 0);
    if (p.some((v) => v < 0)) return { error: 'Percentages cannot be negative' };
    if (Math.abs(sum - 100) > 0.001) return { error: `Percentages add up to ${+sum.toFixed(2)}%, need 100%` };
    return { splits: byWeights(total, ids, p) };
  }
  const amounts = ids.map((id) => toPaise(values[id]));
  if (amounts.some((v) => v < 0)) return { error: 'Amounts cannot be negative' };
  const diff = total - amounts.reduce((a, b) => a + b, 0);
  if (diff !== 0) return { error: diff > 0 ? `${inr(diff)} still unassigned` : `${inr(-diff)} over the total` };
  return { splits: Object.fromEntries(ids.map((id, i) => [id, amounts[i]])) };
}

/** Who put in how much, by member id. `payers` is only set when more than one person paid. */
export const payersOf = (e) => e.payers || { [e.paid_by]: e.amount };

/** Net balance per member: positive = gets money back. */
export function balances(members, expenses) {
  const net = Object.fromEntries(members.map((m) => [m.id, 0]));
  for (const e of expenses) {
    for (const [id, v] of Object.entries(payersOf(e))) net[id] = (net[id] || 0) + v;
    for (const [id, v] of Object.entries(e.splits)) net[id] = (net[id] || 0) - v;
  }
  return net;
}

/** Fewest-ish payments to settle: greedy largest debtor → largest creditor. */
export function settlements(net) {
  const debt = Object.entries(net).filter(([, v]) => v < 0).map(([id, v]) => [id, -v]).sort((a, b) => b[1] - a[1]);
  const cred = Object.entries(net).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i][1], cred[j][1]);
    out.push({ from: debt[i][0], to: cred[j][0], amount: amt });
    debt[i][1] -= amt; cred[j][1] -= amt;
    if (!debt[i][1]) i++;
    if (!cred[j][1]) j++;
  }
  return out;
}

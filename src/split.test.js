// Run: node src/split.test.js
import assert from 'node:assert/strict';
import { computeSplits, balances, settlements, toPaise } from './split.js';

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

assert.deepEqual(computeSplits(1000, 'equal', ['a', 'b']).splits, { a: 500, b: 500 });
const three = computeSplits(10000, 'equal', ['a', 'b', 'c']).splits; // ₹100 / 3
assert.equal(sum(three), 10000);
assert.deepEqual(Object.values(three).sort(), [3333, 3333, 3334]);

const pct = computeSplits(99999, 'percent', ['a', 'b'], { a: 70, b: 30 }).splits;
assert.equal(sum(pct), 99999);
assert.equal(computeSplits(1000, 'percent', ['a', 'b'], { a: 60, b: 30 }).error.includes('90'), true);

assert.deepEqual(computeSplits(toPaise('250.50'), 'custom', ['a', 'b'], { a: '200', b: '50.5' }).splits, { a: 20000, b: 5050 });
assert.ok(computeSplits(1000, 'custom', ['a', 'b'], { a: '5' }).error);

const members = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const net = balances(members, [
  { paid_by: 'a', amount: 3000, splits: { a: 1000, b: 1000, c: 1000 } },
  { paid_by: 'b', amount: 600, splits: { a: 300, b: 300 } },
]);
assert.deepEqual(net, { a: 1700, b: -700, c: -1000 });
const s = settlements(net);
assert.equal(s.reduce((a, x) => a + x.amount, 0), 1700);
assert.ok(s.every((x) => x.to === 'a'));

// Two people paid one bill: each is credited only what they put in.
assert.deepEqual(balances([{ id: 'a' }, { id: 'b' }], [{ paid_by: 'a', payers: { a: 700, b: 300 }, amount: 1000, splits: { a: 500, b: 500 } }]), { a: 200, b: -200 });

console.log('split tests passed');

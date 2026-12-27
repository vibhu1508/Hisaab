// node src/statement.test.js
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { deflate, pdf, statement, whoPaid } from './statement.js';

const members = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cara' }];
const e = (d, amount, paid_by, splits, o) => ({ id: d + amount, title: 'x', category: 'food', amount, paid_by, splits, created_at: new Date(2026, 11, d, 23, 59).toISOString(), ...o });
const xs = [
  e(20, 900, 'a', { a: 300, b: 300, c: 300 }), e(18, 500, 'b', { b: 500, a: 0 }),
  e(21, 1000, 'b', { a: 500, b: 500 }, { payers: { a: 300, b: 700 } }), e(22, 100, 'c', { a: 100 }, { category: 'settle' }),
];
const all = statement(members, xs, '2026-12-18', '2026-12-22');
assert.deepEqual(all.items.map((x) => x.amount), [500, 900, 1000, 100]); // oldest first
assert.equal(all.total, 2400); assert.equal(all.count, 3); assert.equal(all.partial, false);
assert.equal(all.people.reduce((s, p) => s + p.net, 0), 0);

const part = statement(members, xs, '2026-12-20', '2026-12-20'); // both ends included, late evening too
assert.deepEqual(part.items.map((x) => x.amount), [900]); assert.equal(part.partial, true);
assert.deepEqual(part.plan.map((p) => [p.from, p.to, p.amount]), [['b', 'a', 300], ['c', 'a', 300]]);

const mine = statement(members, xs, '2026-12-18', '2026-12-22', 'a');
assert.deepEqual(mine.items.map((x) => x.amount), [900, 1000, 100]); // Ben's own expense is left out
assert.equal(mine.total, 800); assert.deepEqual(mine.people.map((p) => p.id), ['a']);
assert.equal(mine.people[0].net, all.people[0].net); assert.ok(mine.plan.every((p) => p.from === 'a' || p.to === 'a'));
assert.equal(statement(members, xs, '2026-12-22', '2026-12-18').items.length, 0);

const nameOf = (id) => members.find((m) => m.id === id).name;
assert.equal(whoPaid(xs[1], nameOf), 'Ben paid for Ben');
assert.equal(whoPaid(xs[2], nameOf), 'Asha\u00a0₹3 + Ben\u00a0₹7 paid for Asha\u00a0₹5, Ben\u00a0₹5');
assert.equal(whoPaid(xs[3], nameOf), 'Cara paid Asha');

const data = Uint8Array.from({ length: 12 }, (_, i) => i * 20);
const file = Buffer.from(await pdf([{ w: 4, h: 3, z: await deflate(data) }, { w: 4, h: 3, z: await deflate(data) }]).arrayBuffer()), str = file.toString('latin1');
const xref = Number(str.match(/startxref\n(\d+)/)[1]);
assert.ok(str.startsWith('xref', xref));
str.slice(xref).match(/\d{10} 00000 n/g).forEach((o, i) => assert.ok(str.startsWith(`${i + 1} 0 obj`, Number(o.slice(0, 10)))));
const img = str.indexOf('/Subtype /Image'), s = str.indexOf('stream\n', img) + 7;
assert.deepEqual([...inflateSync(file.subarray(s, s + Number(str.slice(img).match(/\/Length (\d+)/)[1])))], [...data]);
console.log('statement tests passed');

// Run: node src/stats.test.js
import assert from 'node:assert/strict';
import { classify, dayOf, analyse, people, legOf, withLeg, journeys } from './stats.js';

const type = (title, category) => { const c = classify({ title, category }); return `${c.group}/${c.kind}${c.moved ? '*' : ''}`; };
assert.equal(type('Bag', 'food'), 'shopping/Bags & gear*'); // name beats the icon
assert.equal(type('Metro snack', 'tickets'), 'food/Tea & snacks*');
assert.equal(type('Late night food in bus', 'food'), 'food/Meals'); // icon settles a name that fits two types
assert.equal(type('Cab to hotel', 'other'), 'travel/Cab & auto*');
assert.equal(type('Cloak Room', 'other'), 'travel/Luggage*');
assert.equal(type('Room heater', 'other'), 'stay/Room extras*');
assert.equal(type('Snow Dress & Shoes', 'rental'), 'fun/Gear on rent*');
assert.equal(type('To bandra', 'taxi'), 'travel/Cab & auto'); // name says nothing: use the icon
assert.equal(type('Xyz', 'other'), 'other/Other');
for (const [name, cat, want] of [['Room rent', 'food', 'home/Rent*'], ['December rent', 'rent', 'home/Rent'], ['Water bill', 'bills', 'home/Bills'], ['Water can', 'household', 'home/Household'], ['Electricity', 'other', 'home/Bills*'],
  ['Hotel room rent', 'stay', 'stay/Hotels'], ['Rent', 'rental', 'travel/Rentals'], ['Milk', 'other', 'food/Groceries*'], ['Badminton court', 'activities', 'fun/Activities']]) assert.equal(type(name, cat), want, name);

const at = (title, d) => dayOf({ title, created_at: new Date(2026, 11, d, 9).toISOString() }).getDate();
assert.equal(at('20th Dinner', 21), 20);
assert.equal(at('Dinner', 21), 21);
assert.equal(at('30th floor cafe', 21), 21);
assert.equal(dayOf({ title: '31st dinner', created_at: new Date(2027, 0, 1, 9).toISOString() }).getMonth(), 11);

const ex = (title, category, amount, paid_by, splits, d) => ({ title, category, amount, paid_by, created_by: paid_by, splits, created_at: new Date(2026, 11, d, 9).toISOString() });
const list = [
  ex('Bus', 'bus', 1000, 'a', { a: 500, b: 500 }, 14),
  ex('Cap', 'shopping', 300, 'a', { b: 300 }, 16),
  ex('Lunch', 'food', 201, 'b', { a: 101, b: 100 }, 16),
  ex('Settled up', 'settle', 200, 'b', { a: 200 }, 20),
];
const sum = (xs) => xs.reduce((a, x) => a + x.total, 0);
for (const [who, total] of [[undefined, 1501], ['a', 601], ['b', 900]]) {
  const r = analyse(list, who);
  assert.equal(r.total, total); assert.equal(sum(r.groups), total); assert.equal(sum(r.days), total);
  assert.equal(r.days.length, 3); // 14th to 16th, quiet day kept, settlement ignored
}
assert.deepEqual(analyse([]), { total: 0, items: [], groups: [], days: [] });
const [a, b] = people([{ id: 'a' }, { id: 'b' }], list);
assert.deepEqual([a.paid, a.share, a.settled, a.net], [1300, 601, -200, 499]);
assert.deepEqual([b.paid, b.share, b.alone, b.settled, b.net], [201, 900, 300, 200, -499]);
for (const [name, want] of [['topa', 'shopping/Clothes*'], ['Khana raat ka', 'food/Meals*'], ['pani puri', 'food/Tea & snacks*'], ['Pani', 'food/Water*'], ['चाय', 'food/Tea & snacks*'], ['कपड़े', 'shopping/Clothes*'], ['dawai', 'other/Health']]) assert.equal(type(name, 'other'), want);
const [p] = people([{ id: 'a' }], [{ ...ex('Hotel', 'stay', 1000, 'a', { a: 500, b: 500 }, 14), payers: { a: 700, b: 300 } }]);
assert.deepEqual([p.paid, p.share, p.own, p.net], [700, 500, 500, 200]);
for (const [name, leg] of [['Train Going + Return', 'both'], ['Train ticket too and fro', 'both'], ['Return bus from Manikaran', 'return'], ['Bus wapas', 'return'], ['Manali to delhi', null], ['Return bus (going)', 'going']]) assert.equal(legOf(name), leg, name);
assert.equal(withLeg('Manali to delhi', 'return'), 'Manali to delhi (return)');
assert.equal(withLeg('Manali to delhi (return)', 'both'), 'Manali to delhi (both ways)');
assert.equal(withLeg('Manali to delhi (return)', 'return'), 'Manali to delhi');
assert.equal(withLeg('x'.repeat(80), 'both').length, 80);
assert.deepEqual(journeys(analyse([ex('Bus (going)', 'bus', 300, 'a', { a: 300 }, 14), ex('Bus', 'bus', 100, 'a', { a: 100 }, 14)]).items), [{ kind: 'Bus', going: 300, return: 0, both: 0, none: 100 }]);
console.log('stats tests passed');

const { pickPlace } = await import('./place.js');
const page = (index, title, description, file, coordinates) => ({ index, pageid: index, title, description, coordinates, thumbnail: file && { source: file } });
const hits = [page(2, 'Manali, Himachal Pradesh', 'Town in India', 'm.jpg', [{}]), page(1, 'Manali', 'Topics referred to by the same term')];
assert.equal(pickPlace(hits, 'Manali').img, 'm.jpg');
assert.equal(pickPlace([page(1, 'Office Killer', 'American film set in a town', 'o.jpg')], 'Office lunch'), undefined);
assert.equal(pickPlace([page(1, 'Ladakh Marathon', 'Marathon', 'l.jpg')], 'Ladakh'), undefined);
console.log('place tests passed');

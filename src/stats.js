import { balances, payersOf } from './split.js';

// Fixed order = fixed colour (colour-blind-checked for neighbours on the app's near-black cards).
export const GROUPS = {
  travel: { label: 'Travel', color: '#338ced' },
  food: { label: 'Food & drinks', color: '#e76624' },
  stay: { label: 'Stay', color: '#00a888' },
  shopping: { label: 'Shopping', color: '#d28e05' },
  home: { label: 'Home & bills', color: '#8f7af0' },
  fun: { label: 'Activities', color: '#e24d8b' },
  other: { label: 'Other', color: '#8d8d8d' },
};

// What a name says the money went on: English, Hinglish and common Hindi words. Add words here to teach it more.
const KINDS = [
  ['Water', 'food', 'water neer bisleri pani paani पानी'],
  ['Breakfast', 'food', 'breakfast omelette omlette paratha poha idli dosa nashta nasta naashta नाश्ता'],
  ['Lunch', 'food', 'lunch'],
  ['Dinner', 'food', 'dinner'],
  ['Tea & snacks', 'food', 'tea chai coffee snack snacks pakode pakora momos maggi bakery softy icecream paan dessert chaat papad cake samosa kachori jalebi mithai golgappe panipuri bhel vadapav चाय'],
  ['Meals', 'food', 'khana khaana khaane roti sabzi sabji dal daal chawal chole paneer thukpa siddu खाना food meal biryani thali rice rajma chana pizza burger dominos sandwich dhaba restaurant'],
  ['Groceries', 'food', 'grocery groceries kirana ration milk doodh atta eggs vegetables fruits'],
  ['Drinks', 'food', 'booze beer wine alcohol juice lassi sharab daru daaru'],
  ['Bus', 'travel', 'bus volvo traveller बस'],
  ['Cab & auto', 'travel', 'cab taxi auto uber ola rapido rickshaw riksha gaadi gadi tempo'],
  ['Train & metro', 'travel', 'train metro railway rail ट्रेन'],
  ['Flights', 'travel', 'flight airport'],
  ['Rentals', 'travel', 'yulu scooty scooter bike cycle'],
  ['Fuel & tolls', 'travel', 'fuel petrol diesel toll parking'],
  ['Luggage', 'travel', 'cloakroom luggage locker'],
  ['Hotels', 'stay', 'hotel hostel homestay airbnb resort stay room kamra dharamshala होटल'],
  ['Room extras', 'stay', 'heater kettle'],
  ['Clothes', 'shopping', 'clothes jacket pajama pajamas pyjama pyjamas shawl socks cap topa topi windcheater windsheeter gloves muffler sweater dress shoes shirt kapde kapda kurta joote jute chappal moje dupatta कपड़े टोपी'],
  ['Gifts & souvenirs', 'shopping', 'gift gifts souvenir souvenirs magnet magnets chime incense flag book books tibetan tibetian'],
  ['Bags & gear', 'shopping', 'bag bags pillow pilow cover'],
  ['Rent', 'home', 'rent houserent'],
  ['Bills', 'home', 'housebill electricity bijli wifi broadband recharge netflix spotify cylinder lpg बिजली'],
  ['Household', 'home', 'maid plumber electrician furniture sofa mattress fridge detergent broom'],
  ['Activities', 'fun', 'trek rafting paragliding zipline skiing museum movie safari turf badminton cricket football bowling gym concert arcade swimming'],
  ['Health', 'other', 'medicine medicines pharmacy doctor dawai dawa दवाई'],
  ['Washroom', 'other', 'toilet washroom'],
];
const WORDS = new Map(KINDS.flatMap(([kind, group, words]) => words.normalize('NFC').split(' ').map((w) => [w, { kind, group }])));
const BY_TAG = {
  food: ['food', 'Meals'], cafe: ['food', 'Tea & snacks'], drinks: ['food', 'Drinks'], groceries: ['food', 'Groceries'],
  taxi: ['travel', 'Cab & auto'], bus: ['travel', 'Bus'], train: ['travel', 'Train & metro'], flight: ['travel', 'Flights'],
  rental: ['travel', 'Rentals'], fuel: ['travel', 'Fuel & tolls'], stay: ['stay', 'Hotels'],
  tickets: ['fun', 'Tickets'], activities: ['fun', 'Activities'], shopping: ['shopping', 'Shopping'],
  rent: ['home', 'Rent'], bills: ['home', 'Bills'], household: ['home', 'Household'],
};

/** Lower-cased name with two-word things joined up, so "room rent" isn't read as a hotel room or "water bill" as a drink. */
export const phrases = (title) => title.toLowerCase().replace(/cloak\s+room/g, 'cloakroom').replace(/pani\s+puri/g, 'panipuri')
  .replace(/\b(?:room|flat|house|pg)\s+rent\b/g, 'houserent').replace(/\b(?:water|gas|light|power|phone|internet)\s+bill\b/g, 'housebill');

const matches = (text) => text.normalize('NFC').split(/[^\p{L}\p{M}]+/u).map((w) => WORDS.get(w)).filter(Boolean);

/** Type of an expense from its name first, its chosen icon second. `moved`: the name disagreed with the icon. */
export function classify({ title, category }) {
  const [group, kind] = BY_TAG[category] || ['other', 'Other'];
  const name = phrases(title);
  const all = matches(name);
  const agrees = all.find((m) => m.group === group);
  if (agrees) return { ...agrees, moved: false };
  if (group === 'home') return { group, kind, moved: false }; // never the default icon, so it was picked on purpose
  // "Cab to hotel" is about the cab: look before to/at/from first.
  const m = matches(name.split(/\b(?:to|at|from|in|for)\b/)[0]).at(-1) || all.at(-1);
  if (!m || (m.group === 'home' && ['stay', 'rental'].includes(category))) return { group, kind, moved: false }; // "rent" of a hotel or a scooty
  if (category === 'rental' && m.group === 'shopping') return { group: 'fun', kind: 'Gear on rent', moved: true };
  return { ...m, moved: true };
}

export const LEGS = { going: 'Going', return: 'Return', both: 'Both ways' };
const TAG = /\s*\((going|return|both ways)\)$/i;
/** Direction of a journey, read from its name. The form's buttons add "(return)" etc. to the name, and that wins. */
export function legOf(title) {
  const t = title.toLowerCase(), tag = t.match(TAG)?.[1];
  if (tag) return tag === 'both ways' ? 'both' : tag;
  if (/\b(too? (and|&|n) fro|round ?trip|both ways|up ?down|aa?na jaa?na)\b/.test(t)) return 'both';
  const back = /\b(return|returning|wapas|wapsi)\b/.test(t), out = /\b(going|onward)\b/.test(t);
  return back && out ? 'both' : back ? 'return' : out ? 'going' : null;
}
/** Name with the direction set; choosing the one already tagged takes it off. */
export function withLeg(title, leg) {
  const base = title.replace(TAG, '').trim(), tag = ` (${LEGS[leg].toLowerCase()})`;
  return title.toLowerCase().endsWith(tag) ? base : base.slice(0, 80 - tag.length) + tag;
}

// Local calendar date, as <input type="date"> wants it.
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** The day it happened: "20th dinner" typed on the 21st belongs to the 20th. */
export function dayOf({ title, created_at }) {
  const logged = midnight(new Date(created_at));
  const n = Number(title.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/i)?.[1]);
  for (let back = 0; n && back <= 7; back++) {
    const d = new Date(logged.getFullYear(), logged.getMonth(), logged.getDate() - back);
    if (d.getDate() === n) return d;
  }
  return logged;
}

/** Totals by type and by day, first expense to last. With `who`, only that person's share counts. */
export function analyse(expenses, who) {
  const items = expenses.filter((e) => e.category !== 'settle')
    .map((e) => ({ ...e, ...classify(e), day: dayOf(e), value: who ? e.splits[who] || 0 : e.amount }));
  const mine = items.filter((e) => e.value > 0);
  const sum = (xs) => xs.reduce((a, e) => a + e.value, 0);
  const groups = Object.keys(GROUPS).map((id) => {
    const xs = mine.filter((e) => e.group === id).sort((a, b) => b.value - a.value);
    const kinds = [...new Set(xs.map((e) => e.kind))].map((kind) => {
      const list = xs.filter((e) => e.kind === kind);
      return { kind, total: sum(list), items: list };
    }).sort((a, b) => b.total - a.total);
    return { id, total: sum(xs), count: xs.length, kinds };
  }).filter((g) => g.total);
  const days = [];
  if (items.length) {
    const times = items.map((e) => +e.day), last = Math.max(...times);
    for (let d = new Date(Math.min(...times)); +d <= last; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const xs = mine.filter((e) => +e.day === +d);
      days.push({ date: d, total: sum(xs), items: xs, groups: Object.keys(GROUPS).map((id) => ({ id, total: sum(xs.filter((e) => e.group === id)) })).filter((g) => g.total) });
    }
  }
  return { total: sum(mine), items: mine, groups, days };
}

/** Bus, train and flight money by direction. `none` = the name doesn't say. */
export function journeys(items) {
  return ['Train & metro', 'Bus', 'Flights'].map((kind) => {
    const row = { kind, going: 0, return: 0, both: 0, none: 0 };
    const xs = items.filter((e) => e.kind === kind);
    for (const e of xs) row[legOf(e.title) || 'none'] += e.value;
    return xs.length && row;
  }).filter(Boolean);
}

/** Per person: what they paid, what was theirs, what already changed hands, and where that leaves them. */
export function people(members, expenses) {
  const net = balances(members, expenses);
  const spent = expenses.filter((e) => e.category !== 'settle');
  return members.map(({ id, name }) => {
    const paid = spent.reduce((a, e) => a + (payersOf(e)[id] || 0), 0);
    const own = spent.reduce((a, e) => a + Math.min(payersOf(e)[id] || 0, e.splits[id] || 0), 0); // paid by them, for them
    const share = spent.reduce((a, e) => a + (e.splits[id] || 0), 0);
    const alone = spent.reduce((a, e) => a + (e.splits[id] === e.amount ? e.amount : 0), 0);
    return { id, name, paid, share, own, alone, settled: net[id] - (paid - share), net: net[id], logged: spent.filter((e) => e.created_by === id).length };
  });
}

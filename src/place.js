// Finds a photo of the place a trip is named after. Only trips: the trip's name (nothing else) goes to Wikipedia.
const PLACE = /\b(town|village|city|hill station|state|valley|island|beach|region|district|capital|lake|municipality|country|territory|settlement|resort|metropolis)\b/i;
const words = (s) => s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2);

/** First search hit that is a place, has a photo and shares a word with the trip's name. */
export function pickPlace(pages, name) {
  const mine = new Set(words(name));
  const p = [...pages].sort((a, b) => a.index - b.index).find((x) => /\.jpe?g/i.test(x.thumbnail?.source || '')
    && !/\b(film|series|album|song|actor|actress)\b/i.test(x.description || '')
    && (x.coordinates || PLACE.test(x.description || '')) && words(x.title.split(',')[0]).some((w) => mine.has(w)));
  return p && { img: p.thumbnail.source, page: `https://en.wikipedia.org/?curid=${p.pageid}` };
}

export async function findPlace(name) {
  const key = `hisaab.place.${name}`;
  try { const hit = JSON.parse(localStorage.getItem(key)); if (hit) return hit; } catch { /* look it up again */ }
  const q = new URLSearchParams({
    action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrsearch: name.replace(/\d+/g, ' ').trim(), gsrlimit: 6,
    prop: 'pageimages|coordinates|description', piprop: 'thumbnail', pithumbsize: 960, colimit: 'max',
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${q}`);
  if (!res.ok) throw new Error('No photo');
  const place = pickPlace((await res.json()).query?.pages || [], name) || {};
  localStorage.setItem(key, JSON.stringify(place));
  return place;
}

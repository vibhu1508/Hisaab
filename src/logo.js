// Pixel-art logo: a ₹ coin sliced in two (right half dropped 1px). Shared by the app and scripts/icons.mjs.
const RUPEE = [
  '#########',
  '#########',
  '......##.',
  '#########',
  '#########',
  '.....##..',
  '#####....',
  '####.....',
  '.####....',
  '..####...',
  '...####..',
  '....####.',
];
const N = 22, C = 11;
export const LOGO_SIZE = N + 1;
export const LOGO_PX = (() => {
  const px = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x + 0.5 - C, y + 0.5 - C);
    const glyph = RUPEE[y - 5]?.[x - 6] === '#';
    if (d <= C && !glyph) px.push(x < C ? [x, y] : [x + 1, y + 1]);
  }
  return px;
})();
export const logoPath = LOGO_PX.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('');

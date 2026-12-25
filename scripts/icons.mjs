// node scripts/icons.mjs -> writes public/logo.svg and an icon SVG for sips to rasterize
import { writeFileSync } from 'node:fs';
import { logoPath, LOGO_SIZE } from '../src/logo.js';
const svg = (pad, px) => `<svg xmlns="http://www.w3.org/2000/svg"${px ? ` width="${px}" height="${px}"` : ''} viewBox="${-pad} ${-pad} ${LOGO_SIZE + pad * 2} ${LOGO_SIZE + pad * 2}" shape-rendering="crispEdges"><rect x="${-pad}" y="${-pad}" width="${LOGO_SIZE + pad * 2}" height="${LOGO_SIZE + pad * 2}" fill="#000"/><path d="${logoPath}" fill="#fff"/></svg>`;
writeFileSync('public/logo.svg', svg(2));
writeFileSync(process.argv[2], svg(6, 512)); // maskable-safe padding

import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const tank = `
  <g transform="translate(256 262)">
    <ellipse cx="0" cy="96" rx="120" ry="22" fill="rgba(2,6,23,.45)"/>
    <rect x="-118" y="-52" width="42" height="118" rx="18" fill="#0c1436" stroke="#35e0ff" stroke-width="6"/>
    <rect x="76" y="-52" width="42" height="118" rx="18" fill="#0c1436" stroke="#35e0ff" stroke-width="6"/>
    <rect x="-80" y="-64" width="160" height="126" rx="34" fill="#35e0ff"/>
    <rect x="-62" y="-46" width="124" height="38" rx="18" fill="rgba(255,255,255,.35)"/>
    <rect x="-15" y="-138" width="30" height="104" rx="13" fill="#eaf9ff"/>
    <circle cx="0" cy="0" r="44" fill="#0c1436"/>
    <circle cx="0" cy="0" r="30" fill="#35e0ff"/>
    <circle cx="0" cy="0" r="12" fill="#ffffff"/>
    <circle cx="-54" cy="-34" r="9" fill="#ff4fa3"/>
    <circle cx="54" cy="-34" r="9" fill="#ffd23f"/>
  </g>`;

const sparkle = (x, y, r, color) =>
  `<path d="M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z" fill="${color}"/>`;

function svg({ rounded, scale = 1 }) {
  const bg = rounded
    ? `<rect x="16" y="16" width="480" height="480" rx="112" fill="url(#bg)" stroke="rgba(126,232,255,.4)" stroke-width="8"/>`
    : `<rect x="0" y="0" width="512" height="512" fill="url(#bg)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%">
      <stop offset="0" stop-color="#1b3478"/>
      <stop offset="1" stop-color="#050817"/>
    </radialGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="12" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  ${bg}
  <g opacity=".35" stroke="#7ee8ff" stroke-width="3">
    <path d="M60 60h90M60 60v90M452 60h-90M452 60v90M60 452h90M60 452v-90M452 452h-90M452 452v-90"/>
  </g>
  ${sparkle(104, 132, 22, '#ffd23f')}
  ${sparkle(412, 164, 16, '#ff4fa3')}
  ${sparkle(388, 380, 13, '#6cff8f')}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)" filter="url(#glow)">
    ${tank}
  </g>
</svg>`;
}

const favicon = svg({ rounded: true, scale: 0.82 });
const maskable = svg({ rounded: false, scale: 0.66 });

await mkdir('public/icons', { recursive: true });
await sharp(Buffer.from(favicon)).resize(192, 192).png().toFile('public/icons/icon-192.png');
await sharp(Buffer.from(favicon)).resize(512, 512).png().toFile('public/icons/icon-512.png');
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile('public/icons/maskable-512.png');
await import('node:fs/promises').then(({ writeFile }) => writeFile('public/favicon.svg', favicon));
console.log('Generated PWA icons in public/icons');
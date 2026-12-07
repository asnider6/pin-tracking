// Renders the Home Screen icons from one drawing: a midnight-blue field with a gold four-point star.
// Run with `npm run icons`. The maskable icon keeps the star inside the central safe zone.
import { Buffer } from "node:buffer";
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const STAR = "M12 0c.9 6.4 3.6 10.1 12 12-8.4 1.9-11.1 5.6-12 12-.9-6.4-3.6-10.1-12-12C8.4 10.1 11.1 6.4 12 0z";

/** `starSize` is the star's width as a share of the 512-pixel square. */
const iconSvg = (starSize) => {
  const px = 512 * starSize;
  const offset = (512 - px) / 2;
  const small = px * 0.28;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="sky" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#2a3280"/><stop offset="1" stop-color="#14173a"/></radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6dd8c"/><stop offset="0.6" stop-color="#e8c15a"/><stop offset="1" stop-color="#d8aa3e"/></linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#sky)"/>
  <g transform="translate(${offset} ${offset}) scale(${px / 24})"><path d="${STAR}" fill="url(#gold)"/></g>
  <g transform="translate(${512 - offset - small * 1.1} ${offset - small * 0.2}) scale(${small / 24})"><path d="${STAR}" fill="#f6dd8c" opacity="0.85"/></g>
</svg>`;
};

const render = (svg, size, file) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(`public/${file}`);

writeFileSync("icon-source.svg", iconSvg(0.56));
await Promise.all([
  render(iconSvg(0.56), 192, "icon-192.png"),
  render(iconSvg(0.56), 512, "icon-512.png"),
  render(iconSvg(0.56), 180, "apple-touch-icon.png"),
  render(iconSvg(0.4), 512, "icon-maskable-512.png"),
]);

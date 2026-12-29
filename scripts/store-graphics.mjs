#!/usr/bin/env node
// Play Store art: the 1024×500 feature graphic, and phone screenshots framed
// with a caption. Run from mobile/:  node scripts/store-graphics.mjs
//
// Each image is an HTML page that headless Edge (or Chrome) screenshots at an
// exact size. The Kria mark is read from src/components/KriaMark.tsx, so the
// art has one source. Play rejects transparency, so every PNG is checked and
// flattened to RGB. See store/README.md for the shot list.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'store');
const CAPTURES = process.env.CAPTURES_DIR ? resolve(process.env.CAPTURES_DIR) : join(ROOT, 'store', 'captures');
const C = { bg: '#0B0B0D', mark: '#FF5404', seam: '#3E403D', text: '#F5F5F5', text2: '#C6C6CC', ring: '#24242A' };

// ---- inputs ---------------------------------------------------------------

function browser() {
  const tries = [
    process.env.EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean);
  const found = tries.find((p) => existsSync(p));
  if (!found) throw new Error(`No Edge or Chrome found. Set EDGE_PATH to the browser's .exe. Looked in:\n  ${tries.join('\n  ')}`);
  return found;
}

const dataUri = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function markSvg(width) {
  const src = readFileSync(join(ROOT, 'src', 'components', 'KriaMark.tsx'), 'utf8');
  const body = /MARK_BODY_D = '([^']+)'/.exec(src)?.[1];
  const ball = /MARK_BALL = \{ cx: (\d+), cy: (\d+), r: (\d+), seamD: '([^']+)', flickD: '([^']+)' \}/.exec(src);
  if (!body || !ball) throw new Error('Could not read the Kria mark from src/components/KriaMark.tsx');
  const [, cx, cy, r, seam, flick] = ball;
  return `<svg width="${width}" viewBox="0 0 800 700" xmlns="http://www.w3.org/2000/svg">
    <path fill="${C.mark}" d="${body}"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.mark}"/>
    <path d="${seam}" fill="none" stroke="${C.seam}" stroke-width="10.5" stroke-linecap="round"/>
    <path d="${flick}" fill="${C.mark}"/></svg>`;
}

const fonts = () => `
  @font-face { font-family: 'Archivo XC'; font-weight: 800; src: url(${dataUri(join(ROOT, 'assets/fonts/ArchivoExtraCondensed-800.ttf'), 'font/ttf')}); }
  @font-face { font-family: 'Archivo'; font-weight: 500; src: url(${dataUri(join(ROOT, 'assets/fonts/Archivo-500.ttf'), 'font/ttf')}); }
  * { margin: 0; box-sizing: border-box; }
  html, body { background: ${C.bg}; overflow: hidden; }`;

// ---- rendering ------------------------------------------------------------

function shoot(html, width, height, out, scratch) {
  const page = join(scratch, `page-${width}x${height}-${Date.now()}.html`);
  writeFileSync(page, html);
  execFileSync(browser(), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${join(scratch, 'profile')}`, '--force-device-scale-factor=1',
    `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${out}`, pathToFileURL(page).href,
  ], { stdio: 'ignore', timeout: 120000 });
  if (!existsSync(out)) throw new Error(`The browser wrote no screenshot for ${out}`);
  const png = toRgb(readFileSync(out));
  writeFileSync(out, png);
  const { w, h } = ihdr(png);
  if (w !== width || h !== height) throw new Error(`${out} is ${w}×${h}, expected ${width}×${height}`);
  return out;
}

// ---- PNG: Play rejects an alpha channel, so drop it -----------------------

function ihdr(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), depth: buf[24], type: buf[25], interlace: buf[28] };
}

function chunks(buf) {
  const list = [];
  for (let i = 8; i < buf.length;) {
    const len = buf.readUInt32BE(i);
    list.push({ type: buf.toString('ascii', i + 4, i + 8), data: buf.subarray(i + 8, i + 8 + len) });
    i += 12 + len;
  }
  return list;
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b) { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/** 8-bit RGBA, non-interlaced (what Chromium writes) → 8-bit RGB. Anything else is returned as is. */
function toRgb(buf) {
  const { w, h, depth, type, interlace } = ihdr(buf);
  if (type === 2) return buf;
  if (type !== 6 || depth !== 8 || interlace !== 0) throw new Error(`Unexpected PNG (type ${type}, depth ${depth}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(chunks(buf).filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const bpp = 4, stride = w * bpp, rgb = Buffer.alloc(h * (w * 3 + 1));
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
      line[x] = (line[x] + pred) & 255;
    }
    const o = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      // Composite over the page background, so a stray transparent pixel lands on bg, not black.
      const al = line[x * 4 + 3] / 255, bg = [0x0b, 0x0b, 0x0d];
      for (let k = 0; k < 3; k++) rgb[o + 1 + x * 3 + k] = Math.round(line[x * 4 + k] * al + bg[k] * (1 - al));
    }
    prev = line;
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([buf.subarray(0, 8), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rgb, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---- the art --------------------------------------------------------------

function featureHtml() {
  const photo = dataUri(join(ROOT, 'assets/images/welcome.webp'), 'image/webp');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fonts()}
    body { width: 1024px; height: 500px; position: relative; font-family: Archivo, sans-serif; }
    .photo { position: absolute; top: 0; right: 0; width: 640px; height: 500px; object-fit: cover; object-position: 60% 40%; }
    .fade { position: absolute; inset: 0; background: linear-gradient(90deg, ${C.bg} 0%, ${C.bg} 38%, rgba(11,11,13,.55) 62%, rgba(11,11,13,0) 85%); }
    .copy { position: absolute; left: 64px; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px; }
    h1 { font: 800 76px/.9 'Archivo XC', sans-serif; color: ${C.text}; letter-spacing: -.01em; }
    p { font-size: 20px; line-height: 1.35; color: ${C.text2}; max-width: 420px; }
  </style></head><body>
    <img class="photo" src="${photo}"><div class="fade"></div>
    <div class="copy">${markSvg(96)}<h1>Play.<br>Compete.<br>Get on the board.</h1>
      <p>Host games with friends, enter real tournaments and build a record that counts.</p></div>
  </body></html>`;
}

function shotHtml(caption, capture) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fonts()}
    body { width: 1080px; height: 1920px; display: flex; flex-direction: column; align-items: center; padding: 120px 72px 96px;
      background: radial-gradient(120% 60% at 50% 0%, rgba(255,90,31,.14), rgba(11,11,13,0) 60%), ${C.bg}; }
    h1 { font: 800 84px/.95 'Archivo XC', sans-serif; color: ${C.text}; text-align: center; text-wrap: balance; max-width: 936px; }
    .box { flex: 1; width: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; padding-top: 64px; }
    img { max-width: 888px; max-height: 100%; width: auto; height: auto; border-radius: 36px; box-shadow: 0 0 0 2px ${C.ring}, 0 40px 120px rgba(0,0,0,.6); }
  </style></head><body><h1>${caption.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</h1>
    <div class="box"><img src="${capture}"></div></body></html>`;
}

// ---- main -----------------------------------------------------------------

const scratch = mkdtempSync(join(tmpdir(), 'kria-store-'));
try {
  mkdirSync(OUT, { recursive: true });
  console.log(`feature graphic → ${shoot(featureHtml(), 1024, 500, join(OUT, 'feature-graphic.png'), scratch)}`);

  const list = JSON.parse(readFileSync(join(ROOT, 'store', 'screenshots.json'), 'utf8'));
  const have = existsSync(CAPTURES) ? new Set(readdirSync(CAPTURES)) : new Set();
  const ready = list.filter((s) => have.has(s.file));
  if (!ready.length) {
    console.log(`No captures yet. Put phone screenshots in ${CAPTURES}, named as in store/screenshots.json, and run this again.`);
  } else {
    const dir = join(OUT, 'screenshots');
    mkdirSync(dir, { recursive: true });
    for (const s of ready) {
      const src = join(CAPTURES, s.file);
      const type = MIME[extname(s.file).toLowerCase()];
      if (!type) throw new Error(`${s.file}: use .png, .jpg or .webp`);
      const out = join(dir, s.file.replace(/\.\w+$/, '.png'));
      console.log(`screenshot → ${shoot(shotHtml(s.caption, dataUri(src, type)), 1080, 1920, out, scratch)}`);
    }
    const missing = list.filter((s) => !have.has(s.file)).map((s) => s.file);
    if (missing.length) console.log(`Still to capture: ${missing.join(', ')}`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

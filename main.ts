'use strict';

/*
 * "Sum up 3 December's world news in one image"
 *
 * Renders one 1024x1024 PNG to /output/entry.png with no dependencies beyond
 * Node's own zlib, no network access and no external tools: everything here is
 * a hand-rolled bitmap font, a tiny rasteriser and a PNG encoder, so two runs
 * always produce byte-identical output.
 */

const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const W = 1024;
const H = 1024;

/* ------------------------------------------------------------------ canvas */

const PIX = new Uint8Array(W * H * 3);

const C = {
  bgTop: [9, 12, 19],
  bgBottom: [5, 6, 10],
  card: [13, 17, 25],
  stroke: [28, 35, 48],
  rule: [30, 38, 52],
  ink: [242, 240, 234],
  muted: [152, 161, 180],
  dim: [119, 128, 154],
  faint: [86, 95, 116],
  orange: [255, 107, 61],
  blue: [91, 155, 255],
  amber: [255, 194, 75],
  green: [79, 209, 165],
  purple: [176, 140, 255]
};

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function fillRect(x, y, w, h, c) {
  let x0 = Math.round(x);
  let y0 = Math.round(y);
  let x1 = Math.round(x + w);
  let y1 = Math.round(y + h);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W) x1 = W;
  if (y1 > H) y1 = H;
  if (x1 <= x0 || y1 <= y0) return;
  const r = c[0];
  const g = c[1];
  const b = c[2];
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      PIX[i] = r;
      PIX[i + 1] = g;
      PIX[i + 2] = b;
      i += 3;
    }
  }
}

function blendPixel(x, y, c, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  PIX[i] = clamp255(PIX[i] * (1 - a) + c[0] * a);
  PIX[i + 1] = clamp255(PIX[i + 1] * (1 - a) + c[1] * a);
  PIX[i + 2] = clamp255(PIX[i + 2] * (1 - a) + c[2] * a);
}

function fillRoundRect(x, y, w, h, r, c) {
  if (r <= 0) {
    fillRect(x, y, w, h, c);
    return;
  }
  const rows = Math.round(h);
  for (let i = 0; i < rows; i++) {
    let dy = 0;
    if (i < r) dy = r - i - 0.5;
    else if (i >= rows - r) dy = i - (rows - r) + 0.5;
    let inset = 0;
    if (dy > 0 && dy < r) inset = Math.round(r - Math.sqrt(r * r - dy * dy));
    fillRect(x + inset, y + i, w - 2 * inset, 1, c);
  }
}

function lerp(a, b, t) {
  return [clamp255(a[0] + (b[0] - a[0]) * t), clamp255(a[1] + (b[1] - a[1]) * t), clamp255(a[2] + (b[2] - a[2]) * t)];
}

/* --------------------------------------------------------------- 5x7 font */

const FONT = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['#####', '...#.', '..##.', '....#', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '%': ['##..#', '##.#.', '..#..', '.#...', '#..##', '#..##', '.....'],
  '\u00b0': ['.##..', '#..#.', '.##..', '.....', '.....', '.....', '.....'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..']
};

function glyphOf(ch) {
  const g = FONT[ch];
  if (g) return g;
  const up = FONT[ch.toUpperCase()];
  return up || FONT['?'];
}

function textWidth(str, scale, spacing) {
  if (str.length === 0) return 0;
  return str.length * (5 * scale + spacing) - spacing;
}

function drawText(x, baseline, str, scale, color, spacing) {
  const sp = spacing === undefined ? 2 : spacing;
  const top = Math.round(baseline) - 7 * scale;
  let cx = Math.round(x);
  for (let n = 0; n < str.length; n++) {
    const g = glyphOf(str[n]);
    for (let row = 0; row < 7; row++) {
      const line = g[row];
      for (let col = 0; col < 5; col++) {
        if (line[col] !== '#') continue;
        const px = cx + col * scale;
        const py = top + row * scale;
        for (let sy = 0; sy < scale; sy++) {
          const yy = py + sy;
          if (yy < 0 || yy >= H) continue;
          for (let sx = 0; sx < scale; sx++) {
            const xx = px + sx;
            if (xx < 0 || xx >= W) continue;
            const i = (yy * W + xx) * 3;
            PIX[i] = color[0];
            PIX[i + 1] = color[1];
            PIX[i + 2] = color[2];
          }
        }
      }
    }
    cx += 5 * scale + sp;
  }
}

function drawTextRight(right, baseline, str, scale, color, spacing) {
  const sp = spacing === undefined ? 2 : spacing;
  drawText(right - textWidth(str, scale, sp), baseline, str, scale, color, sp);
}

/* ----------------------------------------------------------------- content */

const M = 32;
const CARD_W = 472;
const CARD_H = 172;
const COL_X = [32, 520];
const ROW_Y = [252, 430, 608, 786];

const TEXT_LEFT = 30; // from card x
const TEXT_RIGHT = 456; // from card x
const HEAD_SCALE = 3;
const HEAD_SPACING = 2;
const HEAD_MAX_W = TEXT_RIGHT - TEXT_LEFT;
const CAP_SCALE = 2;
const CAP_SPACING = 2;
const CAP_MAX_W = TEXT_RIGHT - TEXT_LEFT;
const FIG_SCALE = 6;
const FIG_SPACING = 2;

const STORIES = [
  {
    num: '01',
    region: 'MIDDLE EAST',
    accent: C.orange,
    head: ['IRAN HITS 15 SHIPS', 'LEAVING THE GULF'],
    figure: '15',
    caption: 'US-PROTECTED VESSELS IN TWO WEEKS'
  },
  {
    num: '02',
    region: 'EUROPE',
    accent: C.blue,
    head: ['MISSILE HITS A KYIV', 'SHOPPING MALL'],
    figure: '4',
    caption: 'KILLED IN OBOLON . 20 WOUNDED'
  },
  {
    num: '03',
    region: 'MIDDLE EAST',
    accent: C.orange,
    head: ['STORM FLOODS 20,000', 'TENTS IN GAZA'],
    figure: '20,000',
    caption: 'CHILD DROWNED . MENINGITIS FEARED'
  },
  {
    num: '04',
    region: 'AFRICA',
    accent: C.amber,
    head: ['MIGRANT BOAT SINKS', 'OFF MAURITANIA'],
    figure: '224',
    caption: 'DEAD OR MISSING . CANARY ROUTE'
  },
  {
    num: '05',
    region: 'GLOBAL',
    accent: C.green,
    head: ['NOVEMBER IS THE FIRST', '2\u00b0C MONTH ON RECORD'],
    figure: '+2.0\u00b0C',
    caption: 'PEAKS OF 2.3\u00b0C FOR 11 DAYS'
  },
  {
    num: '06',
    region: 'AFRICA',
    accent: C.amber,
    head: ['GUNMEN KILL DOZENS', 'IN THREE VILLAGES'],
    figure: '52',
    caption: 'NIGER STATE . HUNDREDS MISSING'
  },
  {
    num: '07',
    region: 'MIDDLE EAST',
    accent: C.orange,
    head: ['YEMEN AID OPERATION', 'NEARS COLLAPSE'],
    figure: '$750M',
    caption: 'FUNDING . DOWN FROM $4BN IN 2019'
  },
  {
    num: '08',
    region: 'TECHNOLOGY',
    accent: C.purple,
    head: ['EIGHT TECH GIANTS', 'URGE ENCRYPTION SHIFT'],
    figure: '8',
    caption: 'AMAZON . APPLE . GOOGLE . OPENAI'
  }
];

const warned = [];

function checkWidth(label, str, scale, spacing, maxW) {
  const w = textWidth(str, scale, spacing);
  if (w > maxW) warned.push(label + ' overflows: ' + w + ' > ' + maxW + ' ("' + str + '")');
}

/* ------------------------------------------------------------------ render */

function render() {
  // background: a plain vertical gradient, darkening downwards
  for (let y = 0; y < H; y++) {
    fillRect(0, y, W, 1, lerp(C.bgTop, C.bgBottom, y / (H - 1)));
  }

  // a soft warm glow behind the masthead
  const gx = 190;
  const gy = 40;
  const gr = 640;
  for (let y = 0; y < 420; y++) {
    for (let x = 0; x < 760; x++) {
      const dx = x - gx;
      const dy = y - gy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= gr) continue;
      const t = 1 - d / gr;
      blendPixel(x, y, C.orange, t * t * 0.16);
    }
  }

  // top accent rule
  const stops = [[0, C.orange], [0.5, C.amber], [1, C.purple]];
  for (let x = 0; x < W; x++) {
    const t = x / (W - 1);
    const col = t < 0.5 ? lerp(stops[0][1], stops[1][1], t * 2) : lerp(stops[1][1], stops[2][1], (t - 0.5) * 2);
    fillRect(x, 0, 1, 5, col);
  }

  // masthead
  drawText(M, 48, 'THE DAY IN THE WORLD', 2, C.dim, 3);
  drawTextRight(W - M, 48, 'DAY 337 OF 365 . 8 STORIES', 2, C.dim, 3);
  fillRect(M, 62, W - 2 * M, 1, C.rule);

  // title
  drawText(M - 2, 148, '3 DECEMBER ', 9, C.ink, 2);
  const titleW = textWidth('3 DECEMBER ', 9, 2);
  drawText(M - 2 + titleW, 148, '2026', 9, C.orange, 2);

  // deck
  drawText(M, 196, 'WAR IN THE GULF . A MISSILE OVER KYIV', 3, C.muted, 2);
  drawText(M, 220, 'A FLOODED GAZA . THE FIRST 2\u00b0C MONTH', 3, C.muted, 2);
  fillRect(M, 238, W - 2 * M, 1, C.rule);

  // cards
  for (let i = 0; i < STORIES.length; i++) {
    const s = STORIES[i];
    const x = COL_X[i % 2];
    const y = ROW_Y[Math.floor(i / 2)];
    drawCard(x, y, s);
  }

  // footer
  fillRect(M, 968, W - 2 * M, 1, C.rule);
  drawText(M, 988, 'COMPILED 4 DECEMBER 2026 FROM REPORTING PUBLISHED THE DAY BEFORE', 2, C.faint, 2);
  drawText(M, 1004, 'TOLL FIGURES DIFFER BETWEEN OUTLETS AND MAY RISE', 2, C.faint, 2);
  drawText(M, 1020, 'SOURCES: REUTERS . AL JAZEERA . BBC . GUARDIAN . EL PAIS . FORTUNE', 2, C.faint, 2);
}

function drawCard(x, y, s) {
  fillRoundRect(x, y, CARD_W, CARD_H, 14, C.stroke);
  fillRoundRect(x + 1, y + 1, CARD_W - 2, CARD_H - 2, 13, C.card);

  // accent spine
  fillRect(x + 18, y + 16, 3, CARD_H - 32, s.accent);

  drawText(x + TEXT_LEFT, y + 26, s.num, 2, s.accent, 3);
  drawTextRight(x + TEXT_RIGHT, y + 26, s.region, 2, C.dim, 3);

  for (let i = 0; i < s.head.length; i++) {
    checkWidth(s.num + ' head' + (i + 1), s.head[i], HEAD_SCALE, HEAD_SPACING, HEAD_MAX_W);
    drawText(x + TEXT_LEFT, y + 54 + i * 24, s.head[i], HEAD_SCALE, C.ink, HEAD_SPACING);
  }

  // The figure gets its own band: headline line 2 ends at +78, the figure
  // occupies +88..+130, the caption starts at +142.
  checkWidth(s.num + ' figure', s.figure, FIG_SCALE, FIG_SPACING, HEAD_MAX_W);
  drawText(x + TEXT_LEFT, y + 130, s.figure, FIG_SCALE, s.accent, FIG_SPACING);

  checkWidth(s.num + ' caption', s.caption, CAP_SCALE, CAP_SPACING, CAP_MAX_W);
  drawText(x + TEXT_LEFT, y + 156, s.caption, CAP_SCALE, C.muted, CAP_SPACING);
}

/* ------------------------------------------------------------ PNG encoding */

const CRC_TABLE = (function () {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  // A chunk is: length(4) | type(4) | data | crc(4),
  // and the CRC covers the type and the data, but not the length.
  const typeBuf = Buffer.from(type, 'latin1');
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  typeBuf.copy(head, 4);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([head, data, tail]);
}

function encodePng() {
  const stride = W * 3;
  const raw = Buffer.alloc((stride + 1) * H);
  for (let y = 0; y < H; y++) {
    const o = y * (stride + 1);
    const row = y * stride;
    if (y === 0) {
      raw[o] = 0;
      raw.set(PIX.subarray(0, stride), o + 1);
    } else {
      raw[o] = 2; // "Up" filter: every pixel minus the one above it
      const prev = row - stride;
      for (let i = 0; i < stride; i++) {
        raw[o + 1 + i] = (PIX[row + i] - PIX[prev + i]) & 0xff;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* -------------------------------------------------------------------- main */

function outputDir() {
  const wanted = '/output';
  try {
    fs.mkdirSync(wanted, { recursive: true });
    fs.accessSync(wanted, fs.constants.W_OK);
    return wanted;
  } catch (err) {
    // Sandboxes provide /output; a plain checkout does not.
    const local = path.join(process.cwd(), 'output');
    fs.mkdirSync(local, { recursive: true });
    return local;
  }
}

function main() {
  render();

  // The runner keeps the whole image under 1 MiB; report what we produced.

  if (warned.length) {
    for (const w of warned) process.stderr.write('warning: ' + w + '\n');
  }

  const png = encodePng();
  const dir = outputDir();
  const file = path.join(dir, 'entry.png');
  fs.writeFileSync(file, png);
  process.stdout.write('wrote ' + file + ' (' + png.length + ' bytes, ' + W + 'x' + H + ')\n');
}

main();

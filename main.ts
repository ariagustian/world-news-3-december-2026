'use strict';

/*
 * "Sum up 3 December's world news in one image"
 *
 * Renders one 1024x1024 PNG to /output/entry.png with no dependencies beyond
 * Node's own zlib, no network access and no external tools: everything here is
 * a hand-rolled bitmap font, a tiny rasteriser and a PNG encoder, so two runs
 * always produce byte-identical output.
 *
 * Lay-out: masthead, three lead stories, then 38 dated stories in two columns
 * under coloured region chips, then the sources.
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
  purple: [176, 140, 255],
  rose: [255, 122, 184],
  steel: [143, 180, 217]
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
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '%': ['##..#', '##.#.', '..#..', '.#...', '#..##', '#..##', '.....'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '\u00b0': ['.##..', '#..#.', '.##..', '.....', '.....', '.....', '.....']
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

const M = 26;
const RIGHT = W - M;

const REGION_COLOR = {
  'M.EAST': C.orange,
  EUROPE: C.blue,
  ASIA: C.amber,
  AFRICA: C.green,
  'LAT.AM': C.purple,
  'N.AMER': C.rose,
  GLOBAL: C.steel
};

const LEADS = [
  {
    region: 'MIDDLE EAST',
    accent: C.orange,
    head: ['15 SHIPS IN', 'THE GULF'],
    figure: '15',
    caption: 'US-PROTECTED SHIPS'
  },
  {
    region: 'EUROPE',
    accent: C.blue,
    head: ['MISSILE ON', 'A KYIV MALL'],
    figure: '4',
    caption: 'KILLED . 20 WOUNDED'
  },
  {
    region: 'GLOBAL',
    accent: C.green,
    head: ['THE FIRST', '2\u00b0C MONTH'],
    figure: '+2.0\u00b0C',
    caption: 'ABOVE THE PARIS LIMIT'
  }
];

// 38 dated stories, in reading order: column one, then column two.
const STORIES = [
  { r: 'M.EAST', h: 'IRAN THREATENS AI DATA CENTRES' },
  { r: 'M.EAST', h: 'TRUMP: KICKING HELL OUT OF IRAN' },
  { r: 'M.EAST', h: 'STORM FLOODS 20,000 GAZA TENTS' },
  { r: 'M.EAST', h: '500 TROOPS TO DEPLOY TO GAZA' },
  { r: 'M.EAST', h: 'YEMEN: COUNTDOWN TO CATASTROPHE' },
  { r: 'M.EAST', h: 'UN CITES WAR CRIMES IN LEBANON' },
  { r: 'M.EAST', h: '4 SYRIAN SOLDIERS DIE IN SAUDI' },

  { r: 'EUROPE', h: 'GERMANY SUMMONS RUSSIAN ENVOY' },
  { r: 'EUROPE', h: 'DENMARK JOINS FRENCH DETERRENT' },
  { r: 'EUROPE', h: '8 GUILTY OVER UK DEFENCE RAID' },
  { r: 'EUROPE', h: 'LE PEN VOWS TO REVOKE PALESTINE' },
  { r: 'EUROPE', h: '21 KILLED ACROSS UKRAINE' },

  { r: 'ASIA', h: 'KIM ENDS BEIJING VISIT' },
  { r: 'ASIA', h: 'KIM KEON HEE: 5 YEARS FINAL' },
  { r: 'ASIA', h: 'NEPAL: 3,915 MISSING NOW DEAD' },
  { r: 'ASIA', h: 'MIN ZIN MOVED TO DETENTION' },
  { r: 'ASIA', h: 'HASINA RETURN MAY BE DELAYED' },
  { r: 'ASIA', h: 'INDIA PASSES DELIMITATION BILLS' },
  { r: 'ASIA', h: 'INDONESIA FINDS $200BN EARTHS' },

  { r: 'AFRICA', h: '224 DROWN OFF MAURITANIA' },
  { r: 'AFRICA', h: 'ABIY AHMED TO BECOME PRESIDENT' },
  { r: 'AFRICA', h: 'FAMINE WARNINGS RED IN SUDAN' },
  { r: 'AFRICA', h: 'NEW EBOLA VACCINE TESTED IN DRC' },

  { r: 'LAT.AM', h: 'HAITI, SALVADOR SEIZE BASE' },
  { r: 'LAT.AM', h: 'MEXICO DETAINS 13 OVER CARTELS' },
  { r: 'LAT.AM', h: 'VENEZUELA: QUAKE COST $21.95BN' },
  { r: 'LAT.AM', h: 'ILLICIT GROUPS GROW IN AMAZON' },

  { r: 'N.AMER', h: "NVIDIA'S HUANG RIDICULED" },
  { r: 'N.AMER', h: 'COURT SCEPTICAL OF AR-15 BANS' },
  { r: 'N.AMER', h: 'HASAN FIRING SQUAD CLEARED' },
  { r: 'N.AMER', h: 'FLORIDA 21ST EXECUTION OF 2026' },
  { r: 'N.AMER', h: 'SENATE 419-4 ON EPSTEIN FILES' },
  { r: 'N.AMER', h: 'US DEFINES ULTRA-PROCESSED FOOD' },

  { r: 'GLOBAL', h: '8 TECH GIANTS URGE ENCRYPTION' },
  { r: 'GLOBAL', h: 'BRENT CRUDE CLIMBS TO $96.13' },
  { r: 'GLOBAL', h: 'BITCOIN FALLS ON QUANTUM FEAR' },
  { r: 'GLOBAL', h: 'CHINA TESTED A SPACE WEAPON' },
  { r: 'GLOBAL', h: 'EUROPA CLIPPER 3,200KM FLYBY' }
];

/* --------------------------------------------------------------- guards */

// A line that does not fit is a layout bug, so make it fail loudly rather than
// render something cropped. Every overflow of a run is reported together.
const OVERFLOW = [];

function checkWidth(label, str, scale, spacing, maxW) {
  const w = textWidth(str, scale, spacing);
  if (w > maxW) OVERFLOW.push(label + ': ' + w + 'px > ' + maxW + 'px ("' + str + '")');
}

/* ------------------------------------------------------------------ render */

const LEAD_Y = 144;
const LEAD_H = 186;
const LEAD_W = 316;
const LEAD_X = [M, 354, 682];

const LIST_TOP = 352;
const LIST_STRIDE = 29;
const LIST_COL_X = [M, 524];
const LIST_COL_W = 474;
const LIST_PER_COL = 19;
// Region chip, a hairline divider, then the headline: three clear zones.
// The chip column is sized for the longest label, "M.EAST" / "EUROPE" at 70px.
const CHIP_RIGHT = 82;
const DIVIDER_X = 90;
const HEAD_X = 100;
// The headline column is the tightest space in the image, so it sets its own
// letter spacing: 1px buys the longest headline its room without shrinking type.
const HEAD_SPACING = 1;

function render() {
  for (let y = 0; y < H; y++) {
    fillRect(0, y, W, 1, lerp(C.bgTop, C.bgBottom, y / (H - 1)));
  }

  // a soft warm glow behind the masthead
  for (let y = 0; y < 300; y++) {
    for (let x = 0; x < 720; x++) {
      const dx = x - 150;
      const dy = y - 20;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 560) continue;
      const t = 1 - d / 560;
      blendPixel(x, y, C.orange, t * t * 0.15);
    }
  }

  // top accent rule
  for (let x = 0; x < W; x++) {
    const t = x / (W - 1);
    const col = t < 0.5 ? lerp(C.orange, C.amber, t * 2) : lerp(C.amber, C.purple, (t - 0.5) * 2);
    fillRect(x, 0, 1, 5, col);
  }

  // masthead
  drawText(M, 42, 'THE WORLD IN ONE DAY', 2, C.dim, 3);
  drawTextRight(RIGHT, 42, '41 STORIES . 7 REGIONS', 2, C.dim, 3);
  drawTextRight(RIGHT, 112, 'DAY 337 OF 365', 2, C.faint, 3);

  drawText(M - 3, 112, '3 DECEMBER ', 7, C.ink, 2);
  drawText(M - 3 + textWidth('3 DECEMBER ', 7, 2), 112, '2026', 7, C.orange, 2);

  fillRect(M, 130, W - 2 * M, 2, C.rule);

  // lead stories
  for (let i = 0; i < LEADS.length; i++) {
    drawLead(LEAD_X[i], LEAD_Y, LEADS[i], i);
  }

  fillRect(M, 342, W - 2 * M, 1, C.rule);

  // the day's other stories, two columns
  for (let i = 0; i < STORIES.length; i++) {
    const col = i < LIST_PER_COL ? 0 : 1;
    const row = i < LIST_PER_COL ? i : i - LIST_PER_COL;
    drawEntry(LIST_COL_X[col], LIST_TOP + 18 + row * LIST_STRIDE, STORIES[i]);
  }

  fillRect(M, 910, W - 2 * M, 1, C.rule);
  drawText(M, 934, 'COMPILED 4 DEC 2026 FROM REPORTING PUBLISHED THAT DAY', 2, C.faint, 2);
  drawText(M, 958, 'TOLL FIGURES DIFFER BETWEEN OUTLETS AND MAY RISE', 2, C.faint, 2);
  drawText(M, 982, 'SOURCES: REUTERS . AL JAZEERA . BBC . THE GUARDIAN . DW . DEMOCRACY NOW', 2, C.faint, 2);
}

function drawLead(x, y, s, index) {
  fillRoundRect(x, y, LEAD_W, LEAD_H, 12, C.stroke);
  fillRoundRect(x + 1, y + 1, LEAD_W - 2, LEAD_H - 2, 11, C.card);
  fillRect(x + 16, y + 14, 3, LEAD_H - 28, s.accent);

  const tx = x + 28;
  const avail = LEAD_W - 28 - 18;

  drawText(tx, y + 26, '0' + (index + 1), 2, s.accent, 3);
  drawTextRight(x + LEAD_W - 18, y + 26, s.region, 2, C.dim, 3);

  for (let i = 0; i < s.head.length; i++) {
    checkWidth('lead ' + index + ' headline ' + i, s.head[i], 3, 2, avail);
    drawText(tx, y + 58 + i * 24, s.head[i], 3, C.ink, 2);
  }

  checkWidth('lead ' + index + ' figure', s.figure, 5, 2, avail);
  drawText(tx, y + 140, s.figure, 5, s.accent, 2);

  checkWidth('lead ' + index + ' caption', s.caption, 2, 2, avail);
  drawText(tx, y + 166, s.caption, 2, C.muted, 2);
}

function drawEntry(x, baseline, s) {
  const color = REGION_COLOR[s.r] || C.dim;

  fillRect(x, baseline - 9, 6, 6, color);
  checkWidth('chip ' + s.r, s.r, 2, 2, CHIP_RIGHT - 10);
  drawTextRight(x + CHIP_RIGHT, baseline, s.r, 2, color, 2);

  fillRect(x + DIVIDER_X, baseline - 15, 1, 17, C.rule);

  checkWidth('story ' + s.h, s.h, 2, HEAD_SPACING, LIST_COL_W - HEAD_X - 6);
  drawText(x + HEAD_X, baseline, s.h, 2, C.ink, HEAD_SPACING);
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

  if (OVERFLOW.length) {
    for (const o of OVERFLOW) process.stderr.write('layout overflow ' + o + '\n');
    throw new Error(OVERFLOW.length + ' line(s) do not fit; the image was not written');
  }

  const png = encodePng();
  const dir = outputDir();
  const file = path.join(dir, 'entry.png');
  fs.writeFileSync(file, png);
  process.stdout.write(
    'wrote ' + file + ' (' + png.length + ' bytes, ' + W + 'x' + H + ', ' +
    (LEADS.length + STORIES.length) + ' stories)\n'
  );
}

main();

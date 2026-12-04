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

// Every primitive honours CLIP, so a scene can be drawn into a panel without
// spilling over the card it sits in.
const CLIP = { x0: 0, y0: 0, x1: W, y1: H };

function setClip(x, y, w, h) {
  CLIP.x0 = Math.max(0, Math.round(x));
  CLIP.y0 = Math.max(0, Math.round(y));
  CLIP.x1 = Math.min(W, Math.round(x + w));
  CLIP.y1 = Math.min(H, Math.round(y + h));
}

function clearClip() {
  CLIP.x0 = 0;
  CLIP.y0 = 0;
  CLIP.x1 = W;
  CLIP.y1 = H;
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function fillRect(x, y, w, h, c) {
  let x0 = Math.round(x);
  let y0 = Math.round(y);
  let x1 = Math.round(x + w);
  let y1 = Math.round(y + h);
  if (x0 < CLIP.x0) x0 = CLIP.x0;
  if (y0 < CLIP.y0) y0 = CLIP.y0;
  if (x1 > CLIP.x1) x1 = CLIP.x1;
  if (y1 > CLIP.y1) y1 = CLIP.y1;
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
  if (x < CLIP.x0 || x >= CLIP.x1 || y < CLIP.y0 || y >= CLIP.y1) return;
  const i = (y * W + x) * 3;
  PIX[i] = clamp255(PIX[i] * (1 - a) + c[0] * a);
  PIX[i + 1] = clamp255(PIX[i + 1] * (1 - a) + c[1] * a);
  PIX[i + 2] = clamp255(PIX[i + 2] * (1 - a) + c[2] * a);
}

// Straight-segment helper for masts, beams and radar sweeps.
function fillLine(x0, y0, x1, y1, thickness, c, alpha) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) return;
  const a = alpha === undefined ? 1 : alpha;
  for (let s = 0; s <= steps; s++) {
    const px = Math.round(x0 + (dx * s) / steps);
    const py = Math.round(y0 + (dy * s) / steps);
    if (a >= 1) {
      fillRect(px, py, thickness, thickness, c);
    } else {
      for (let i = 0; i < thickness; i++) {
        for (let j = 0; j < thickness; j++) {
          blendPixel(px + i, py + j, c, a);
        }
      }
    }
  }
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

function fillCircle(cx, cy, r, c, alpha) {
  const a = alpha === undefined ? 1 : alpha;
  const y0 = Math.floor(cy - r);
  const y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    const span = r * r - dy * dy;
    if (span <= 0) continue;
    const half = Math.sqrt(span);
    const x0 = Math.round(cx - half);
    const x1 = Math.round(cx + half);
    for (let x = x0; x <= x1; x++) {
      if (a >= 1) {
        if (x >= 0 && x < W && y >= 0 && y < H) {
          const i = (y * W + x) * 3;
          PIX[i] = c[0];
          PIX[i + 1] = c[1];
          PIX[i + 2] = c[2];
        }
      } else {
        blendPixel(x, y, c, a);
      }
    }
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

/* ----------------------------------------------------------------- scenes */

// Three small scenes, each drawn proportionally inside the band it is given
// (316 x 108) so they scale together. Only the type primitives are used: no
// bitmaps, no randomness, so every run is identical byte for byte.

function sceneShip(x, y, w, h, accent) {
  const water = y + Math.round(h * 0.66);
  const skyH = water - y;

  // evening sky: warm at the horizon, cold above
  for (let i = 0; i < skyH; i++) {
    fillRect(x, y + i, w, 1, lerp([18, 22, 33], [54, 34, 28], i / skyH));
  }
  fillCircle(x + Math.round(w * 0.78), y + Math.round(h * 0.24), 12, [255, 152, 100], 0.9);
  fillCircle(x + Math.round(w * 0.78), y + Math.round(h * 0.24), 26, [255, 130, 70], 0.18);

  // sea
  fillRect(x, water, w, y + h - water, [12, 20, 30]);
  for (let i = 0; i < 6; i++) {
    fillRect(x + 8 + i * 52, water + 10 + (i % 2) * 8, 26, 1, [40, 62, 82]);
  }

  // the struck tanker, listing, smoke pouring off it
  const hx = x + Math.round(w * 0.46);
  const hy = water + Math.round(h * 0.1);
  fillRect(hx - 46, hy - 6, 92, 13, [22, 27, 36]);
  fillRect(hx - 46, hy - 6, 92, 3, [58, 42, 36]);
  fillRect(hx - 34, hy - 11, 26, 5, [18, 23, 31]);
  fillRect(hx + 30, hy - 16, 14, 11, [22, 27, 36]);
  fillRect(hx + 35, hy - 26, 3, 10, [44, 50, 62]);

  // smoke column, thinning as it climbs out of the top of the band
  const smokeSteps = Math.round(h * 0.22);
  for (let i = 0; i < smokeSteps; i++) {
    const t = i / Math.max(1, smokeSteps - 1);
    const r = 5 + t * 13;
    const cx = hx + 36 - t * 30;
    const cy = hy - 28 - t * (y + 6 - (hy - 28));
    fillCircle(cx, cy, r, [64, 62, 68], 0.36 * (1 - t * 0.7));
  }

  // escorts further out, small on the horizon
  for (let i = 0; i < 3; i++) {
    const sx = x + 24 + i * 32;
    fillRect(sx, water - 3, 20, 4, [34, 40, 52]);
    fillRect(sx + 7, water - 8, 6, 5, [34, 40, 52]);
  }

  fillRect(x, y + h - 1, Math.round(w * 0.34), 1, accent);
}

function sceneCity(x, y, w, h, accent) {
  const ground = y + h - 12;
  const skyH = ground - y;

  for (let i = 0; i < skyH; i++) {
    fillRect(x, y + i, w, 1, lerp([11, 15, 24], [20, 27, 42], i / skyH));
  }

  // a night skyline, sized to the band
  const columns = 10;
  const colW = Math.floor(w / columns);
  for (let i = 0; i < columns; i++) {
    const bx = x + i * colW;
    const bh = Math.round(skyH * (0.5 + ((i * 7) % 5) * 0.09));
    const tone = i % 2 ? [17, 22, 33] : [21, 27, 40];
    fillRect(bx, ground - bh, colW - 3, bh, tone);
    for (let wy = ground - bh + 6; wy < ground - 10; wy += 10) {
      for (let wx = bx + 4; wx < bx + colW - 8; wx += 8) {
        const lit = (wx * 3 + wy * 5) % 11 < 4;
        fillRect(wx, wy, 3, 4, lit ? [62, 70, 88] : [33, 40, 55]);
      }
    }
  }

  // the mall: a dark shell with a hole in its roof and embers inside
  const mx = x + Math.round(w * 0.28);
  const mw = Math.round(w * 0.46);
  const mh = Math.round(skyH * 0.52);
  fillRect(mx, ground - mh, mw, mh, [12, 15, 22]);
  fillRect(mx + 6, ground - mh + 5, mw - 12, 2, [64, 44, 38]);
  fillRect(mx + 6, ground - mh + 5, Math.round((mw - 12) * 0.4), 2, accent);

  for (let i = 0; i < 9; i++) {
    const fx = mx + 8 + Math.round((i * (mw - 24)) / 9);
    const fy = ground - mh + 11 + (i % 3) * 8;
    fillRect(fx, fy, 7, 5, [122, 62, 34]);
    fillRect(fx + 1, fy + 1, 5, 3, [255, 160, 74]);
  }

  // glow and smoke above the roof
  fillCircle(mx + mw * 0.5, ground - mh - 4, 22, [255, 126, 62], 0.18);
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    fillCircle(
      mx + mw * 0.5 + Math.sin(i * 1.1) * 9,
      ground - mh - 6 - t * (mh * 0.62),
      4 + t * 10,
      [60, 58, 64],
      0.3 * (1 - t * 0.6)
    );
  }

  fillRect(x, y + h - 12, w, 1, [38, 46, 60]);
  fillRect(x, y + h - 1, Math.round(w * 0.34), 1, accent);
}

function sceneThermo(x, y, w, h, accent) {
  const bulbR = Math.round(h * 0.15);
  const cx = x + Math.round(w * 0.22);
  const top = y + 10;
  const bottom = y + h - 14 - bulbR;

  for (let i = 0; i < h; i++) {
    fillRect(x, y + i, w, 1, lerp([11, 15, 24], [17, 24, 36], i / h));
  }

  // a warming planet on the right
  const px = x + Math.round(w * 0.68);
  const py = y + Math.round(h * 0.5);
  const pr = Math.round(h * 0.29);
  fillCircle(px, py, pr + 7, [255, 120, 60], 0.12);
  fillCircle(px, py, pr, [42, 74, 62]);
  fillCircle(px - 7, py - 6, Math.round(pr * 0.44), [60, 112, 88]);
  fillCircle(px + 8, py + 5, Math.round(pr * 0.34), [52, 96, 78]);
  // the hot band across it
  for (let i = -pr; i <= pr; i++) {
    if (Math.abs(i) >= pr * 0.3) continue;
    const halfSpan = Math.sqrt(Math.max(0, pr * pr - i * i));
    fillRect(px + i, py - Math.round(halfSpan * 0.42), 1, Math.round(halfSpan * 0.84), [255, 140, 70]);
  }
  // ring around the globe
  for (let a = 0; a < 360; a += 3) {
    const rad = (a * Math.PI) / 180;
    blendPixel(Math.round(px + Math.cos(rad) * (pr + 5)), Math.round(py + Math.sin(rad) * (pr + 5)), accent, 0.5);
  }

  // the thermometer: its column runs past the 2 C mark
  fillRect(cx - 5, top, 10, bottom - top, [30, 38, 52]);
  fillRect(cx - 2, top + 3, 4, bottom - top - 3, [18, 24, 34]);
  fillCircle(cx, bottom + bulbR - 3, bulbR, [30, 38, 52]);
  fillCircle(cx, bottom + bulbR - 3, bulbR - 3, accent);
  fillRect(cx - 2, bottom - 40, 4, 40, accent);
  fillRect(cx - 2, bottom - 24, 4, 24, [255, 168, 96]);

  // scale ticks, with the 2 C limit marked and the mercury past it
  const span = bottom - top - 12;
  for (let i = 0; i <= 6; i++) {
    const ty = top + 6 + Math.round((i * span) / 6);
    fillRect(cx + 12, ty, i % 3 === 0 ? 8 : 5, 1, [72, 82, 100]);
  }
  const limitY = top + 6 + Math.round((2 * span) / 6);
  fillRect(cx + 5, limitY, 30, 1, C.ink);
  drawText(cx + 40, limitY + 4, '2\u00b0C', 1, C.muted, 1);
  fillRect(cx + 5, limitY + 3, 20, 1, accent);
}

function drawScene(index, x, y, w, h, accent) {
  if (index === 0) sceneShip(x, y, w, h, accent);
  else if (index === 1) sceneCity(x, y, w, h, accent);
  else sceneThermo(x, y, w, h, accent);
}

/* ------------------------------------------------------------------ render */

const LEAD_Y = 136;
const LEAD_H = 280;
const LEAD_W = 316;
const LEAD_X = [M, 354, 682];
// Inside a lead card, measured from its top edge: kicker, scene, two headline
// lines, the figure, then the caption. Each band clears the one above it.
const LEAD_SCENE_TOP = 32;
const LEAD_SCENE_H = 108;
const LEAD_HEAD_1 = 162;
const LEAD_HEAD_LEADING = 24;
const LEAD_FIG = 232;
const LEAD_CAP = 256;

const LIST_FIRST = 452;
const LIST_STRIDE = 25;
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

  fillRect(M, 430, W - 2 * M, 1, C.rule);
  // the day's other stories, two columns
  for (let i = 0; i < STORIES.length; i++) {
    const col = i < LIST_PER_COL ? 0 : 1;
    const row = i < LIST_PER_COL ? i : i - LIST_PER_COL;
    drawEntry(LIST_COL_X[col], LIST_FIRST + row * LIST_STRIDE, STORIES[i]);
  }

  fillRect(M, 920, W - 2 * M, 1, C.rule);
  drawText(M, 944, 'COMPILED 4 DEC 2026 FROM REPORTING PUBLISHED THAT DAY', 2, C.faint, 2);
  drawText(M, 966, 'TOLL FIGURES DIFFER BETWEEN OUTLETS AND MAY RISE', 2, C.faint, 2);
  drawText(M, 988, 'SOURCES: REUTERS . AL JAZEERA . BBC . THE GUARDIAN . DW . DEMOCRACY NOW', 2, C.faint, 2);
}

function drawLead(x, y, s, index) {
  fillRoundRect(x, y, LEAD_W, LEAD_H, 12, C.stroke);
  fillRoundRect(x + 1, y + 1, LEAD_W - 2, LEAD_H - 2, 11, C.card);
  fillRect(x + 16, y + 14, 3, LEAD_H - 28, s.accent);

  const tx = x + 28;
  const avail = LEAD_W - 28 - 18;

  drawText(tx, y + 24, '0' + (index + 1), 2, s.accent, 3);
  drawTextRight(x + LEAD_W - 18, y + 24, s.region, 2, C.dim, 3);

  // the scene sits in its own band so it never fights the type
  setClip(x + 1, y + LEAD_SCENE_TOP, LEAD_W - 2, LEAD_SCENE_H);
  drawScene(index, x, y + LEAD_SCENE_TOP, LEAD_W, LEAD_SCENE_H, s.accent);
  clearClip();

  for (let i = 0; i < s.head.length; i++) {
    checkWidth('lead ' + index + ' headline ' + i, s.head[i], 3, 2, avail);
    drawText(tx, y + LEAD_HEAD_1 + i * LEAD_HEAD_LEADING, s.head[i], 3, C.ink, 2);
  }

  // Figure and caption stack, each on the full card width, so neither has to
  // squeeze past the other.
  checkWidth('lead ' + index + ' figure', s.figure, 4, 2, avail);
  drawText(tx, y + LEAD_FIG, s.figure, 4, s.accent, 2);

  checkWidth('lead ' + index + ' caption', s.caption, 2, 2, avail);
  drawText(tx, y + LEAD_CAP, s.caption, 2, C.muted, 2);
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

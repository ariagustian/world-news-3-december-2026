'use strict';

// Runs the entry program and checks the PNG it wrote, using only Node built-ins.
// Used by CI in place of the shell pipeline, so the checks also work on a plain
// checkout with no /output and no cmp.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = '/output';

// main.ts writes to /output when it can, and falls back to ./output otherwise,
// so look in the same two places.
function entryFile() {
  const sandbox = path.join(OUT, 'entry.png');
  if (fs.existsSync(sandbox)) return sandbox;
  return path.join(process.cwd(), 'output', 'entry.png');
}

function run() {
  execFileSync(process.execPath, ['--experimental-strip-types', 'main.ts'], { stdio: 'inherit' });
  const file = entryFile();
  const buf = fs.readFileSync(file);
  return buf;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function fail(msg) {
  process.stderr.write('FAIL: ' + msg + '\n');
  process.exit(1);
}

function verify(buf) {
  if (buf.length > 1024 * 1024) fail('file is ' + buf.length + ' bytes, over the 1 MiB limit');
  if (!buf.subarray(0, 8).equals(SIGNATURE)) fail('bad PNG signature');

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  let sawIend = false;

  while (offset < buf.length) {
    if (offset + 8 > buf.length) fail('truncated chunk header at byte ' + offset);
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('latin1', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) fail('chunk ' + type + ' runs past the end of the file');

    const data = buf.subarray(dataStart, dataEnd);
    if (buf.readUInt32BE(dataEnd) !== crc32(buf.subarray(offset + 4, dataEnd))) {
      fail('CRC mismatch in chunk ' + type);
    }

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      sawIend = true;
    }

    offset = dataEnd + 4;
  }

  if (!sawIend) fail('no IEND chunk');
  if (width !== 1024 || height !== 1024) fail('image is ' + width + 'x' + height + ', expected 1024x1024');
  if (bitDepth !== 8) fail('bit depth is ' + bitDepth + ', expected 8');
  if (colorType !== 2 && colorType !== 6) fail('colour type is ' + colorType + ', expected 2 or 6');

  const channels = colorType === 2 ? 3 : 4;
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  if (raw.length !== (stride + 1) * height) {
    fail('inflated IDAT is ' + raw.length + ' bytes, expected ' + (stride + 1) * height);
  }
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    if (f > 4) fail('row ' + y + ' has filter type ' + f + ', which is not valid');
  }
}

const first = run();
verify(first);

const second = run();
verify(second);

if (!first.equals(second)) fail('the two runs wrote different bytes');

fs.writeFileSync(path.join(process.cwd(), 'output', 'entry.png'), second);
process.stdout.write(
  'OK: ' + first.length + ' bytes, 1024x1024, CRCs valid, both runs identical\n'
);

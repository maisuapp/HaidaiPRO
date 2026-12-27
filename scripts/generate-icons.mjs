import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Minimal zero-dependency PNG generator for clean industrial PWA icons (192, 512, maskable-512)
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function makeIcon(size, maskable = false) {
  const bg = [15, 23, 42, 255]; // #0f172a
  const accent = [14, 165, 233, 255]; // #0ea5e9
  const white = [248, 250, 252, 255]; // #f8fafc
  const raw = Buffer.alloc(size * (size * 4 + 1));

  const pad = maskable ? Math.round(size * 0.16) : Math.round(size * 0.08);
  const inner = size - pad * 2;
  const r = Math.round(inner * 0.18);

  const inRoundedRect = (x, y, x0, y0, w, h, rad) => {
    if (x < x0 || x >= x0 + w || y < y0 || y >= y0 + h) return false;
    const cx = Math.min(Math.max(x, x0 + rad), x0 + w - rad - 1);
    const cy = Math.min(Math.max(y, y0 + rad), y0 + h - rad - 1);
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      let col = bg;
      const nx = (x - pad) / inner;
      const ny = (y - pad) / inner;

      if (inRoundedRect(x, y, pad, pad, inner, inner, r)) {
        // Subtle 2x2 grid badge + bold "H" emblem
        const isBorder =
          !inRoundedRect(
            x,
            y,
            pad + Math.max(4, Math.round(size * 0.015)),
            pad + Math.max(4, Math.round(size * 0.015)),
            inner - Math.max(8, Math.round(size * 0.03)),
            inner - Math.max(8, Math.round(size * 0.03)),
            Math.max(4, r - Math.round(size * 0.015)),
          );
        if (isBorder) {
          col = accent;
        } else {
          // Crisp "H" letterform centered inside
          const leftBar = nx >= 0.24 && nx <= 0.37 && ny >= 0.22 && ny <= 0.78;
          const rightBar = nx >= 0.63 && nx <= 0.76 && ny >= 0.22 && ny <= 0.78;
          const midBar = nx >= 0.24 && nx <= 0.76 && ny >= 0.44 && ny <= 0.56;
          // Small 4x2 accent dot indicator below H crossbar
          const accentStrip = nx >= 0.39 && nx <= 0.61 && ny >= 0.70 && ny <= 0.78;
          if (leftBar || rightBar || midBar) col = white;
          else if (accentStrip) col = accent;
        }
      }

      const off = rowStart + 1 + x * 4;
      raw[off] = col[0];
      raw[off + 1] = col[1];
      raw[off + 2] = col[2];
      raw[off + 3] = col[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve('public', 'icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), makeIcon(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), makeIcon(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), makeIcon(512, true));
console.log('Generated PWA icons in public/icons/');

import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function png(width, height, pixels) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    pixels.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function fillCircle(pixels, size, cx, cy, radius, color) {
  const r2 = radius * radius;
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(size, Math.ceil(cy + radius));
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(size, Math.ceil(cx + radius));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r2) continue;
      const i = (y * size + x) * 4;
      pixels[i] = color[0];
      pixels[i + 1] = color[1];
      pixels[i + 2] = color[2];
      pixels[i + 3] = color[3];
    }
  }
}

function inRound(px, py, x, y, w, h, rad) {
  if (px < x || py < y || px >= x + w || py >= y + h) return false;
  const right = x + w - 1;
  const bottom = y + h - 1;
  let cx = px;
  let cy = py;
  let corner = false;
  if (px < x + rad && py < y + rad) {
    cx = x + rad;
    cy = y + rad;
    corner = true;
  } else if (px > right - rad && py < y + rad) {
    cx = right - rad;
    cy = y + rad;
    corner = true;
  } else if (px < x + rad && py > bottom - rad) {
    cx = x + rad;
    cy = bottom - rad;
    corner = true;
  } else if (px > right - rad && py > bottom - rad) {
    cx = right - rad;
    cy = bottom - rad;
    corner = true;
  }
  if (!corner) return true;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= rad * rad;
}

function draw(size, maskable) {
  const pixels = Buffer.alloc(size * size * 4, 0);
  const coral = [255, 107, 61, 255];
  const plate = [255, 250, 243, 255];
  const apple = [239, 69, 69, 255];
  const leaf = [60, 175, 85, 255];
  const radius = Math.round(size * 0.18);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!maskable && !inRound(x, y, 0, 0, size, size, radius)) continue;
      const i = (y * size + x) * 4;
      pixels[i] = coral[0];
      pixels[i + 1] = coral[1];
      pixels[i + 2] = coral[2];
      pixels[i + 3] = 255;
    }
  }
  const plateR = size * (maskable ? 0.26 : 0.3);
  fillCircle(pixels, size, size / 2, size * 0.56, plateR, plate);
  fillCircle(pixels, size, size / 2, size * 0.5, size * (maskable ? 0.13 : 0.15), apple);
  fillCircle(pixels, size, size * 0.62, size * 0.36, size * 0.045, leaf);
  return png(size, size, pixels);
}

writeFileSync("public/apple-touch-icon.png", draw(180, false));
writeFileSync("public/icon-192.png", draw(192, false));
writeFileSync("public/icon-512.png", draw(512, false));
writeFileSync("public/icon-512-maskable.png", draw(512, true));

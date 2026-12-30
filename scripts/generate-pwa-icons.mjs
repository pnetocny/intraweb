import { deflateSync } from "node:zlib";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "icons");
const targets = [path.join(outDir, "icon-192.png"), path.join(outDir, "icon-512.png")];
const forcePlaceholder = process.argv.includes("--force-placeholder");

if (!forcePlaceholder && targets.some((file) => existsSync(file))) {
  console.error(
    "Odmítnuto: soubory public/icons/icon-192.png nebo icon-512.png už existují (brandové ikony MONET +).",
  );
  console.error(
    "Tento skript generuje jen nouzové geometrické zástupce. Pro vynucené přepsání předejte parametr --force-placeholder.",
  );
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = row + 1 + x * 4;
      const margin = Math.floor(size * 0.18);
      const barY1 = Math.floor(size * 0.28);
      const barY2 = Math.floor(size * 0.46);
      const barY3 = Math.floor(size * 0.58);
      const barY4 = Math.floor(size * 0.70);
      let r = 0x1b;
      let g = 0x36;
      let b = 0x5d;
      if (y >= barY1 && y < barY1 + Math.floor(size * 0.08) && x >= margin && x < size - margin) {
        r = 0xff;
        g = 0xff;
        b = 0xff;
      } else if (y >= barY2 && y < barY2 + Math.floor(size * 0.06) && x >= margin && x < margin + Math.floor(size * 0.44)) {
        r = 0xd5;
        g = 0xdb;
        b = 0xe1;
      } else if (y >= barY3 && y < barY3 + Math.floor(size * 0.06) && x >= margin && x < margin + Math.floor(size * 0.56)) {
        r = 0xd5;
        g = 0xdb;
        b = 0xe1;
      } else if (y >= barY4 && y < barY4 + Math.floor(size * 0.06) && x >= margin && x < margin + Math.floor(size * 0.38)) {
        r = 0x0f;
        g = 0x5c;
        b = 0x6b;
      }
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

writeFileSync(path.join(outDir, "icon-192.png"), png(192));
writeFileSync(path.join(outDir, "icon-512.png"), png(512));

import { open, type FileHandle } from "node:fs/promises";
import { MAX_VIDEO_DURATION_SECONDS, formatVideoDuration } from "@/lib/video-format";

export { MAX_VIDEO_DURATION_SECONDS, formatVideoDuration };

const MAX_CONTAINER_BOXES = 1024;
const MAX_WEBM_INFO_BYTES = 65_536;

async function readExact(handle: FileHandle, offset: number, length: number): Promise<Buffer | null> {
  if (offset < 0 || length <= 0) {
    return null;
  }
  const buf = Buffer.allocUnsafe(length);
  const { bytesRead } = await handle.read(buf, 0, length, offset);
  if (bytesRead < length) {
    return null;
  }
  return buf;
}

async function readMp4BoxHeader(
  handle: FileHandle,
  offset: number,
  limitEnd: number,
): Promise<{ type: string; boxSize: number; headerSize: number } | null> {
  if (offset + 8 > limitEnd) {
    return null;
  }
  const header = await readExact(handle, offset, 8);
  if (!header) {
    return null;
  }
  const size32 = header.readUInt32BE(0);
  const type = header.toString("ascii", 4, 8);
  let headerSize = 8;
  let boxSize = size32;

  if (size32 === 1) {
    if (offset + 16 > limitEnd) {
      return null;
    }
    const large = await readExact(handle, offset + 8, 8);
    if (!large) {
      return null;
    }
    const big = large.readBigUInt64BE(0);
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) {
      return null;
    }
    boxSize = Number(big);
    headerSize = 16;
  } else if (size32 === 0) {
    boxSize = limitEnd - offset;
  }

  if (!Number.isSafeInteger(boxSize) || boxSize < headerSize || offset + boxSize > limitEnd) {
    return null;
  }
  return { type, boxSize, headerSize };
}

async function parseMvhdBox(handle: FileHandle, payloadOffset: number, payloadSize: number): Promise<number | null> {
  if (payloadSize < 20) {
    return null;
  }
  const readLen = Math.min(payloadSize, 40);
  const payload = await readExact(handle, payloadOffset, readLen);
  if (!payload) {
    return null;
  }
  const version = payload[0];
  let timescale = 0;
  let duration = 0;

  if (version === 0) {
    if (payload.length < 20) {
      return null;
    }
    timescale = payload.readUInt32BE(12);
    duration = payload.readUInt32BE(16);
  } else if (version === 1) {
    if (payload.length < 32) {
      return null;
    }
    timescale = payload.readUInt32BE(20);
    const durationBig = payload.readBigUInt64BE(24);
    if (durationBig > BigInt(Number.MAX_SAFE_INTEGER)) {
      return null;
    }
    duration = Number(durationBig);
  } else {
    return null;
  }

  if (timescale <= 0 || duration <= 0) {
    return null;
  }
  const seconds = duration / timescale;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function probeMp4DurationSeconds(filePath: string): Promise<number | null> {
  let handle: FileHandle | null = null;
  try {
    handle = await open(filePath, "r");
    const stat = await handle.stat();
    const fileSize = stat.size;
    if (fileSize < 16) {
      return null;
    }

    let offset = 0;
    let sawFtyp = false;
    for (let i = 0; i < MAX_CONTAINER_BOXES && offset + 8 <= fileSize; i += 1) {
      const box = await readMp4BoxHeader(handle, offset, fileSize);
      if (!box) {
        return null;
      }
      if (i === 0 && box.type === "ftyp") {
        sawFtyp = true;
      }
      if (box.type === "moov") {
        if (!sawFtyp) {
          return null;
        }
        const moovEnd = offset + box.boxSize;
        let childOffset = offset + box.headerSize;
        for (let j = 0; j < MAX_CONTAINER_BOXES && childOffset + 8 <= moovEnd; j += 1) {
          const child = await readMp4BoxHeader(handle, childOffset, moovEnd);
          if (!child) {
            return null;
          }
          if (child.type === "mvhd") {
            return parseMvhdBox(handle, childOffset + child.headerSize, child.boxSize - child.headerSize);
          }
          childOffset += child.boxSize;
        }
        return null;
      }
      offset += box.boxSize;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (handle) {
      await handle.close().catch(() => undefined);
    }
  }
}

function readEbmlElementId(buf: Buffer, pos: number): { id: number; length: number } | null {
  if (pos >= buf.length) {
    return null;
  }
  const first = buf[pos];
  if (first === undefined || first === 0) {
    return null;
  }
  let length = 1;
  let mask = 0x80;
  while (length <= 4 && (first & mask) === 0) {
    length += 1;
    mask >>= 1;
  }
  if (length > 4 || pos + length > buf.length) {
    return null;
  }
  let id = 0;
  for (let i = 0; i < length; i += 1) {
    id = id * 256 + (buf[pos + i] ?? 0);
  }
  return { id, length };
}

function readEbmlSize(buf: Buffer, pos: number): { size: number | null; length: number } | null {
  if (pos >= buf.length) {
    return null;
  }
  const first = buf[pos];
  if (first === undefined || first === 0) {
    return null;
  }
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && (first & mask) === 0) {
    length += 1;
    mask >>= 1;
  }
  if (length > 8 || pos + length > buf.length) {
    return null;
  }
  const shift8 = BigInt(8);
  const byteMask = BigInt(0xff);
  let value = BigInt(first & (mask - 1));
  let allOnes = BigInt(mask - 1);
  for (let i = 1; i < length; i += 1) {
    value = (value << shift8) | BigInt(buf[pos + i] ?? 0);
    allOnes = (allOnes << shift8) | byteMask;
  }
  if (value === allOnes) {
    return { size: null, length };
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return { size: Number(value), length };
}

function readUnsignedBeInt(buf: Buffer, pos: number, length: number): number | null {
  if (length <= 0 || length > 8 || pos + length > buf.length) {
    return null;
  }
  const shift8 = BigInt(8);
  let value = BigInt(0);
  for (let i = 0; i < length; i += 1) {
    value = (value << shift8) | BigInt(buf[pos + i] ?? 0);
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(value);
}

function parseWebmInfoPayload(buf: Buffer): number | null {
  let pos = 0;
  let timecodeScale = 1_000_000;
  let rawDuration: number | null = null;

  for (let i = 0; i < MAX_CONTAINER_BOXES && pos < buf.length; i += 1) {
    const idInfo = readEbmlElementId(buf, pos);
    if (!idInfo) {
      break;
    }
    const sizeInfo = readEbmlSize(buf, pos + idInfo.length);
    if (!sizeInfo || sizeInfo.size === null) {
      break;
    }
    const dataStart = pos + idInfo.length + sizeInfo.length;
    const dataEnd = dataStart + sizeInfo.size;
    if (dataEnd > buf.length) {
      break;
    }

    if (idInfo.id === 0x2ad7b1) {
      const parsedScale = readUnsignedBeInt(buf, dataStart, sizeInfo.size);
      if (parsedScale !== null && parsedScale > 0) {
        timecodeScale = parsedScale;
      }
    } else if (idInfo.id === 0x4489) {
      if (sizeInfo.size === 4) {
        rawDuration = buf.readFloatBE(dataStart);
      } else if (sizeInfo.size === 8) {
        rawDuration = buf.readDoubleBE(dataStart);
      }
    }
    pos = dataEnd;
  }

  if (rawDuration === null || !Number.isFinite(rawDuration) || rawDuration <= 0 || timecodeScale <= 0) {
    return null;
  }
  const seconds = (rawDuration * timecodeScale) / 1_000_000_000;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function readEbmlHeaderAt(
  handle: FileHandle,
  offset: number,
  fileSize: number,
): Promise<{ id: number; size: number | null; headerLength: number } | null> {
  const remaining = fileSize - offset;
  if (remaining < 2) {
    return null;
  }
  const peek = await readExact(handle, offset, Math.min(16, remaining));
  if (!peek) {
    return null;
  }
  const idInfo = readEbmlElementId(peek, 0);
  if (!idInfo) {
    return null;
  }
  const sizeInfo = readEbmlSize(peek, idInfo.length);
  if (!sizeInfo) {
    return null;
  }
  return {
    id: idInfo.id,
    size: sizeInfo.size,
    headerLength: idInfo.length + sizeInfo.length,
  };
}

async function probeWebmDurationSeconds(filePath: string): Promise<number | null> {
  let handle: FileHandle | null = null;
  try {
    handle = await open(filePath, "r");
    const stat = await handle.stat();
    const fileSize = stat.size;
    if (fileSize < 16) {
      return null;
    }

    // 1. Ověř EBML hlavičku (0x1A45DFA3)
    const ebml = await readEbmlHeaderAt(handle, 0, fileSize);
    if (!ebml || ebml.id !== 0x1a45dfa3 || ebml.size === null) {
      return null;
    }

    // 2. Najdi Segment (0x18538067)
    let pos = ebml.headerLength + ebml.size;
    let segmentStart = -1;
    let segmentEnd = fileSize;
    for (let i = 0; i < 64 && pos < fileSize; i += 1) {
      const top = await readEbmlHeaderAt(handle, pos, fileSize);
      if (!top) {
        return null;
      }
      if (top.id === 0x18538067) {
        segmentStart = pos + top.headerLength;
        segmentEnd = top.size !== null ? Math.min(fileSize, segmentStart + top.size) : fileSize;
        break;
      }
      if (top.size === null) {
        return null;
      }
      pos += top.headerLength + top.size;
    }
    if (segmentStart < 0) {
      return null;
    }

    // 3. Uvnitř Segmentu najdi Info (0x1549A966)
    let childPos = segmentStart;
    for (let i = 0; i < MAX_CONTAINER_BOXES && childPos < segmentEnd; i += 1) {
      const child = await readEbmlHeaderAt(handle, childPos, segmentEnd);
      if (!child) {
        return null;
      }
      if (child.id === 0x1549a966) {
        if (child.size === null || child.size <= 0 || child.size > MAX_WEBM_INFO_BYTES) {
          return null;
        }
        const infoBuf = await readExact(handle, childPos + child.headerLength, child.size);
        if (!infoBuf) {
          return null;
        }
        return parseWebmInfoPayload(infoBuf);
      }
      if (child.size === null) {
        return null;
      }
      childPos += child.headerLength + child.size;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (handle) {
      await handle.close().catch(() => undefined);
    }
  }
}

export async function probeVideoDurationSeconds(filePath: string, mimeType: string): Promise<number | null> {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized === "video/mp4" || normalized === "video/quicktime") {
    return probeMp4DurationSeconds(filePath);
  }
  if (normalized === "video/webm") {
    return probeWebmDurationSeconds(filePath);
  }
  return null;
}

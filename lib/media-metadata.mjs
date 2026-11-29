// Removes what a photo says about where and how it was taken (camera and phone model, capture time,
// time zone, location, software, comments) while keeping what it needs to look right: pixels, the
// colour profile and, for a rotated JPEG, its orientation (kept in a minimal EXIF block holding only
// that). PNG and WebP lose their text, time and EXIF/XMP chunks. GIF and video are left as they are.
// Returns { bytes, removed } where removed lists what was taken out (empty: the file is untouched).

const ascii = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));

function exifOrientation(tiff) {
  if (tiff.length < 8) return 1;
  const little = ascii(tiff, 0, 2) === "II";
  const u16 = (offset) => little ? tiff[offset] | (tiff[offset + 1] << 8) : (tiff[offset] << 8) | tiff[offset + 1];
  const u32 = (offset) => little ? (tiff[offset] | (tiff[offset + 1] << 8) | (tiff[offset + 2] << 16) | (tiff[offset + 3] << 24)) >>> 0 : ((tiff[offset] << 24) | (tiff[offset + 1] << 16) | (tiff[offset + 2] << 8) | tiff[offset + 3]) >>> 0;
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return 1;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    if (u16(entry) === 0x0112) { const value = u16(entry + 8); return value >= 1 && value <= 8 ? value : 1; }
  }
  return 1;
}

function orientationSegment(orientation) {
  // APP1: "Exif\0\0" + big-endian TIFF with one IFD entry (Orientation, SHORT, 1).
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  const length = body.length + 2;
  return Uint8Array.from([0xff, 0xe1, length >> 8, length & 0xff, ...body]);
}

function stripJpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return { bytes, removed: [] };
  const keep = [bytes.subarray(0, 2)], removed = [];
  let orientation = 1, offset = 2, insertAt = 1;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return { bytes, removed: [] }; // Unexpected layout: leave it alone.
    if (bytes[offset + 1] === 0xff) { offset++; continue; } // Fill byte before a marker.
    const marker = bytes[offset + 1];
    if (marker === 0xda) { keep.push(bytes.subarray(offset)); offset = bytes.length; break; } // Start of scan: the rest is image data.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { keep.push(bytes.subarray(offset, offset + 2)); offset += 2; continue; }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length) return { bytes, removed: [] };
    const segment = bytes.subarray(offset, end);
    if (marker === 0xe1 && ascii(bytes, offset + 4, 6) === "Exif\0\0") { orientation = exifOrientation(bytes.subarray(offset + 10, end)); removed.push("EXIF"); }
    else if (marker === 0xe1) removed.push("XMP");
    else if (marker === 0xed) removed.push("IPTC");
    else if (marker === 0xfe) removed.push("comment");
    else { keep.push(segment); if (marker === 0xe0) insertAt = keep.length; }
    offset = end;
  }
  if (!removed.length) return { bytes, removed };
  if (orientation !== 1) keep.splice(insertAt, 0, orientationSegment(orientation));
  return { bytes: concat(keep), removed };
}

const pngDrop = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);
function stripPng(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((value, index) => bytes[index] === value)) return { bytes, removed: [] };
  const keep = [bytes.subarray(0, 8)], removed = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
    const type = ascii(bytes, offset + 4, 4);
    const end = offset + 12 + length;
    if (end > bytes.length) return { bytes, removed: [] };
    if (type === "eXIf" && exifOrientation(bytes.subarray(offset + 8, offset + 8 + length)) !== 1) return { bytes, removed: [] }; // Rotated: keep as is.
    if (pngDrop.has(type)) removed.push(type); else keep.push(bytes.subarray(offset, end));
    offset = end;
    if (type === "IEND") break;
  }
  return removed.length ? { bytes: concat(keep), removed } : { bytes, removed };
}

function stripWebp(bytes) {
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return { bytes, removed: [] };
  const keep = [], removed = [];
  let offset = 12, vp8x = null;
  while (offset + 8 <= bytes.length) {
    const type = ascii(bytes, offset, 4);
    const size = (bytes[offset + 4] | (bytes[offset + 5] << 8) | (bytes[offset + 6] << 16) | (bytes[offset + 7] << 24)) >>> 0;
    const end = offset + 8 + size + (size % 2);
    if (offset + 8 + size > bytes.length) return { bytes, removed: [] };
    if (type === "EXIF" && exifOrientation(bytes.subarray(offset + 8 + 6 * (ascii(bytes, offset + 8, 4) === "Exif" ? 1 : 0), offset + 8 + size)) !== 1) return { bytes, removed: [] };
    if (type === "EXIF" || type === "XMP ") removed.push(type.trim());
    else { const chunk = Uint8Array.from(bytes.subarray(offset, Math.min(end, bytes.length))); if (type === "VP8X") vp8x = chunk; keep.push(chunk); }
    offset = end;
  }
  if (!removed.length) return { bytes, removed };
  if (vp8x) vp8x[8] &= ~(0x08 | 0x04); // Clear the EXIF and XMP flags.
  const body = concat(keep), total = 4 + body.length;
  const header = Uint8Array.from([0x52, 0x49, 0x46, 0x46, total & 0xff, (total >> 8) & 0xff, (total >> 16) & 0xff, (total >>> 24) & 0xff, 0x57, 0x45, 0x42, 0x50]);
  return { bytes: concat([header, body]), removed };
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

export function stripImageMetadata(input, extension) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  switch (String(extension).toLowerCase().replace(/^\./, "")) {
    case "jpg": case "jpeg": return stripJpeg(bytes);
    case "png": return stripPng(bytes);
    case "webp": return stripWebp(bytes);
    default: return { bytes, removed: [] };
  }
}

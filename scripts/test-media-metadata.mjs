import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripImageMetadata } from "../lib/media-metadata.mjs";

const bytes = (...parts) => Uint8Array.from(parts.flat());
const text = (value) => [...value].map((c) => c.charCodeAt(0));
const has = (data, value) => Buffer.from(data).includes(Buffer.from(value, "latin1"));

// A phone-style JPEG: JFIF, then EXIF naming the camera with a rotated orientation, an XMP packet,
// IPTC, a comment, a colour profile, and image data.
function exif(orientation, make) {
  const makeBytes = text(make + "\0");
  const entries = 2, ifdSize = 2 + entries * 12 + 4, makeOffset = 8 + ifdSize;
  const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, entries,
    0x01, 0x0f, 0, 2, 0, 0, 0, makeBytes.length, 0, 0, 0, makeOffset,
    0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0,
    0, 0, 0, 0, ...makeBytes];
  const body = [...text("Exif\0\0"), ...tiff];
  const length = body.length + 2;
  return [0xff, 0xe1, length >> 8, length & 0xff, ...body];
}
const segment = (marker, payload) => { const length = payload.length + 2; return [0xff, marker, length >> 8, length & 0xff, ...payload]; };
const jpeg = bytes(
  [0xff, 0xd8],
  segment(0xe0, text("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")),
  exif(6, "iPhone 15 Pro"),
  segment(0xe1, text("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>CreateDate</x:xmpmeta>")),
  segment(0xed, text("Photoshop 3.0\0IPTC location")),
  segment(0xfe, text("taken at home")),
  segment(0xe2, text("ICC_PROFILE\0colour")),
  [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]
);
const cleaned = stripImageMetadata(jpeg, "jpg");
assert.deepEqual([...new Set(cleaned.removed)].sort(), ["EXIF", "IPTC", "XMP", "comment"]);
for (const secret of ["iPhone", "CreateDate", "IPTC location", "taken at home"]) assert.ok(!has(cleaned.bytes, secret), `${secret} is gone`);
assert.ok(has(cleaned.bytes, "ICC_PROFILE"), "The colour profile stays");
assert.ok(has(cleaned.bytes, "JFIF"));
const orientationAt = Buffer.from(cleaned.bytes).indexOf(Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0]));
assert.ok(orientationAt > 0 && cleaned.bytes[orientationAt + 9] === 6, "A rotated photo keeps its orientation, alone");
assert.deepEqual([...cleaned.bytes.slice(-9)], [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9], "Image data is untouched");
const upright = stripImageMetadata(bytes([0xff, 0xd8], exif(1, "Canon"), [0xff, 0xda, 0, 2, 9, 0xff, 0xd9]), "jpeg");
assert.ok(!has(upright.bytes, "Exif"), "An upright photo needs no EXIF at all");
const plain = bytes([0xff, 0xd8], segment(0xe0, text("JFIF\0")), [0xff, 0xda, 0, 2, 9, 0xff, 0xd9]);
assert.equal(stripImageMetadata(plain, "jpg").bytes, plain, "A clean file is returned as it is");

// PNG: text and time chunks go, image chunks stay.
const crc = [0, 0, 0, 0];
const chunk = (type, data) => [data.length >>> 24, (data.length >> 16) & 255, (data.length >> 8) & 255, data.length & 255, ...text(type), ...data, ...crc];
const png = bytes([137, 80, 78, 71, 13, 10, 26, 10], chunk("IHDR", Array(13).fill(0)), chunk("tEXt", text("Software\0Camera app")), chunk("tIME", Array(7).fill(1)), chunk("IDAT", [1, 2, 3]), chunk("IEND", []));
const pngClean = stripImageMetadata(png, "png");
assert.deepEqual(pngClean.removed, ["tEXt", "tIME"]);
assert.ok(!has(pngClean.bytes, "Camera app") && has(pngClean.bytes, "IDAT") && has(pngClean.bytes, "IEND"));

// Uploads go through it, and the archive's media carries none.
assert.match(readFileSync(new URL("../app/api/studio/media/route.ts", import.meta.url), "utf8"), /writeFile\(filePath, stripImageMetadata\(bytes, extension\)\.bytes\)/);
console.log("Media metadata passed: JPEG EXIF/XMP/IPTC/comments removed with orientation and colour kept, PNG text/time removed, clean files untouched, uploads stripped.");

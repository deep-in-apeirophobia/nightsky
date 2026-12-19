// Getting an image ready to post: size, compression and, above all, no
// metadata. A photo from a phone carries EXIF, often with GPS. It is never
// passed through: the pixels are redrawn on a canvas and encoded afresh, the
// result is filtered again segment by segment, and encodeClean() refuses to
// return a file in which any metadata is still found.
//
// The byte-level half runs in Node and is what test/share.test.mjs checks.
// test/browser/share.mjs proves the same on the full pipeline in a browser.

// app.bsky.embed.images allows 2,000,000 bytes (it was 1,000,000 until 2025).
export const BLOB_LIMIT = 2_000_000;
// What we aim for: the old limit with headroom, so older servers take it too
// and a post loads quickly on a phone.
export const TARGET_BYTES = 950_000;
// Bluesky shows nothing larger than 2000 px on the long side.
export const MAX_EDGE = 2000;

const SOI = 0xd8,
  EOI = 0xd9,
  SOS = 0xda,
  COM = 0xfe;
const ascii = (bytes, from, length) => String.fromCharCode(...bytes.subarray(from, Math.min(bytes.length, from + length)));

/**
 * Walks a JPEG's segments up to its first scan. Returns
 * [{ marker, start, end, tag }], where `tag` is the identifier an APPn
 * segment starts with ('Exif', 'JFIF', 'http://ns.adobe.com/xap/1.0/', …).
 * Throws if the bytes are not a JPEG.
 */
export function jpegSegments(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== SOI) throw new Error('Not a JPEG');
  const out = [];
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) throw new Error('Broken JPEG');
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++; // fill byte
      continue;
    }
    if (marker === SOS || marker === EOI) break;
    const length = (bytes[at + 2] << 8) | bytes[at + 3],
      end = at + 2 + length;
    if (length < 2 || end > bytes.length) throw new Error('Broken JPEG');
    const app = marker >= 0xe0 && marker <= 0xef;
    out.push({ marker, start: at, end, tag: app ? ascii(bytes, at + 4, 32).split('\0')[0] : '' });
    at = end;
  }
  out.scanStart = at;
  return out;
}

// Where the picture really ends. Phones append things after it (a depth map,
// a short video), which would otherwise ride along.
function jpegEnd(bytes, from) {
  let at = from;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) {
      at++;
      continue;
    }
    const marker = bytes[at + 1];
    if (marker === EOI) return at + 2;
    // Stuffed bytes, restart markers and fill bytes are part of the scan.
    if (marker === 0x00 || marker === 0xff || (marker >= 0xd0 && marker <= 0xd7)) {
      at += marker === 0xff ? 1 : 2;
      continue;
    }
    // Another segment between scans (progressive files): step over it.
    if (at + 3 >= bytes.length) break;
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return bytes.length;
}

// JFIF's header and Adobe's colour-transform flag say how to decode the
// pixels. Every other application segment and every comment is metadata.
const keep = (s) =>
  s.marker === 0xe0
    ? s.tag === 'JFIF'
    : s.marker === 0xee
      ? s.tag.startsWith('Adobe')
      : s.marker !== COM && !(s.marker >= 0xe1 && s.marker <= 0xef);

/** The metadata segments in a JPEG: EXIF, XMP, ICC, IPTC, comments, maker data. Empty when it is clean. */
export function jpegMetadata(bytes) {
  const segments = jpegSegments(bytes),
    found = segments.filter((s) => !keep(s)).map((s) => ({ marker: s.marker, tag: s.tag || (s.marker === COM ? 'comment' : 'APP' + (s.marker - 0xe0)) })),
    end = jpegEnd(bytes, segments.scanStart);
  if (end < bytes.length) found.push({ marker: 0, tag: 'trailing data' });
  return found;
}

/** A copy of a JPEG with every metadata segment and anything after the picture removed. */
export function stripJpegMetadata(bytes) {
  const segments = jpegSegments(bytes),
    end = jpegEnd(bytes, segments.scanStart),
    parts = [bytes.subarray(0, 2), ...segments.filter(keep).map((s) => bytes.subarray(s.start, s.end)), bytes.subarray(segments.scanStart, end)],
    out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Scales a size down, never up, so its longer side is at most `edge`. Whole pixels. */
export function fitBox(width, height, edge = MAX_EDGE) {
  const k = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

const QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.56];
const SCALES = [1, 0.84, 0.7, 0.58, 0.48, 0.38, 0.28];

/**
 * Finds the best-looking encoding that fits. `encode(quality, scale)` resolves
 * to something with a `size` (a Blob). Quality drops first, then dimensions.
 * Resolves to { blob, quality, scale }; throws if nothing fits.
 */
export async function fitUnder(encode, limit = TARGET_BYTES) {
  for (const scale of SCALES)
    for (const quality of QUALITIES) {
      const blob = await encode(quality, scale);
      if (blob.size <= limit) return { blob, quality, scale };
    }
  throw new Error('This image can’t be made small enough to post.');
}

// ---- Browser only below ----

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
const toJpeg = (canvas, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Couldn’t encode the image.'))), 'image/jpeg', quality),
  );

/**
 * Encodes a canvas as a JPEG no larger than `limit` with no metadata in it.
 * Resolves to { blob, width, height, quality }. Rejects rather than return a
 * file that still carries metadata.
 */
export async function encodeClean(canvas, limit = TARGET_BYTES) {
  let sized = canvas,
    drawnAt = 1;
  const fitted = await fitUnder(async (quality, scale) => {
    if (scale !== drawnAt) {
      sized = canvasOf(Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale)));
      const g = sized.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(canvas, 0, 0, sized.width, sized.height);
      drawnAt = scale;
    }
    return toJpeg(sized, quality);
  }, limit);
  const bytes = stripJpegMetadata(new Uint8Array(await fitted.blob.arrayBuffer())),
    left = jpegMetadata(bytes);
  if (left.length) throw new Error('Metadata survived re-encoding: ' + left.map((m) => m.tag).join(', '));
  return { blob: new Blob([bytes], { type: 'image/jpeg' }), width: sized.width, height: sized.height, quality: fitted.quality };
}

async function decode(file) {
  // from-image turns the photo upright, since the EXIF tag that said how to
  // hold it is about to be dropped.
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {}
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Couldn’t read that photo. Try a JPEG or PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Draws a caption strip along the bottom of a canvas: `left` is what was
 * seen, `right` the date. Nothing is drawn for empty text.
 */
export function drawCaption(canvas, { left = '', right = '' } = {}) {
  if (!left && !right) return;
  const g = canvas.getContext('2d'),
    { width: w, height: h } = canvas,
    size = Math.round(Math.max(15, Math.min(w, h) * 0.03)),
    pad = Math.round(size * 0.9),
    strip = Math.round(size * 2.5),
    fade = g.createLinearGradient(0, h - strip * 1.8, 0, h);
  fade.addColorStop(0, 'rgba(5,9,20,0)');
  fade.addColorStop(0.45, 'rgba(5,9,20,.62)');
  fade.addColorStop(1, 'rgba(5,9,20,.86)');
  g.fillStyle = fade;
  g.fillRect(0, h - strip * 1.8, w, strip * 1.8);
  g.textBaseline = 'middle';
  const y = h - strip / 2;
  g.font = `500 ${Math.round(size * 0.82)}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  g.textAlign = 'right';
  g.fillStyle = 'rgba(255,250,241,.78)';
  if (right) g.fillText(right, w - pad, y);
  const room = w - pad * 3 - (right ? g.measureText(right).width : 0);
  g.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  g.textAlign = 'left';
  g.fillStyle = '#fffaf1';
  let text = left;
  while (text.length > 1 && g.measureText(text).width > room) text = text.slice(0, -2).trimEnd() + '…';
  g.fillText(text, pad, y);
}

/**
 * Turns a photo the person chose into pixels on a canvas, upright and at
 * most MAX_EDGE on its longer side. Only pixels cross over: the file's EXIF,
 * GPS position, thumbnail and maker notes are left behind.
 */
export async function photoCanvas(file) {
  const source = await decode(file),
    { width, height } = fitBox(source.width || source.naturalWidth, source.height || source.naturalHeight),
    canvas = canvasOf(width, height),
    g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, width, height);
  source.close?.();
  return canvas;
}

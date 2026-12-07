// The uploader and Hosting build use the same extensions, limits and binary checks.
const MiB = 1024 * 1024;
const formats = [
  ['image', 'image/jpeg', 'jpg', ['jpeg']],
  ['image', 'image/png', 'png'],
  ['image', 'image/webp', 'webp'],
  ['video', 'video/mp4', 'mp4'],
  ['video', 'video/webm', 'webm'],
  ['audio', 'audio/mpeg', 'mp3'],
  ['audio', 'audio/mp4', 'm4a'],
  ['audio', 'audio/ogg', 'ogg'],
  ['document', 'application/pdf', 'pdf'],
].map(([kind, mime, extension, alternatives = []]) =>
  ({ kind, mime, extension, extensions: [extension, ...alternatives], maxBytes: (kind === 'image' ? 5 : 25) * MiB }));

export const mediaAccept = formats.flatMap(format => [format.mime, ...format.extensions.map(ext => '.' + ext)]).join(',');
export const formatForMime = mime => formats.find(format => format.mime === mime);
export function formatForPath(path) {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
  return formats.find(format => format.extensions.includes(extension));
}

function ascii(bytes, offset, length) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

export function imageMime(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'image/webp';
  return null;
}

// ISO BMFF audio and video often share the same brand. Inspect track handlers,
// including files whose movie metadata follows the encoded media data.
function* mp4Boxes(bytes, from, until) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = from; at + 8 <= until;) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      if (at + 16 > until || view.getUint32(at + 8) !== 0) return;
      size = view.getUint32(at + 12);
      header = 16;
    } else if (size === 0) size = until - at;
    if (size < header || at + size > until) return;
    yield { name: ascii(bytes, at + 4, 4), start: at + header, end: at + size };
    at += size;
  }
}

function mp4Mime(bytes) {
  let mp4Brand = false, audio = false, video = false;
  function readBoxes(from, until, level) {
    for (const { name, start, end } of mp4Boxes(bytes, from, until)) {
      if (level === 0 && name === 'ftyp' && end - start >= 8) {
        for (let at = start; at + 4 <= end; at += 4) {
          if (at !== start + 4 && /^(?:isom|iso[0-9a-z]|mp4[12]|M4[ABV] |avc[13]|dash|cmf[acvs]|MSNV)$/.test(ascii(bytes, at, 4))) mp4Brand = true;
        }
      } else if (name === ['moov', 'trak', 'mdia'][level]) {
        readBoxes(start, end, level + 1);
      } else if (level === 3 && name === 'hdlr' && end - start >= 12) {
        const handler = ascii(bytes, start + 8, 4);
        if (handler === 'vide') video = true;
        if (handler === 'soun') audio = true;
      }
    }
  }
  readBoxes(0, bytes.length, 0);
  if (!mp4Brand) return null;
  if (video) return 'video/mp4';
  return audio ? 'audio/mp4' : null;
}

// EBML IDs retain their length marker. Sizes omit it, and all-one sizes
// extend to the parent's end (as in streaming WebM segments).
function ebmlValue(bytes, at, until, id) {
  const head = bytes[at];
  if (!head) return null;
  let length = 1, marker = 0x80;
  while (!(head & marker)) { marker >>= 1; length++; }
  if (at + length > until || (id && length > 4)) return null;
  let value = id ? head : head - marker;
  let unknown = !id && value === marker - 1;
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[at + i];
    unknown = unknown && bytes[at + i] === 0xff;
  }
  return { value: unknown ? Infinity : value, length };
}

function* ebmlElements(bytes, from, until) {
  for (let at = from; at < until;) {
    const id = ebmlValue(bytes, at, until, true);
    if (!id) return;
    const size = ebmlValue(bytes, at + id.length, until, false);
    if (!size) return;
    const start = at + id.length + size.length;
    const end = size.value === Infinity ? until : start + size.value;
    if (end > until) return;
    yield { id: id.value, start, end };
    at = end;
  }
}

function isWebmVideo(bytes) {
  const headerId = 0x1a45dfa3, segmentId = 0x18538067, tracksId = 0x1654ae6b;
  const elements = ebmlElements(bytes, 0, bytes.length);
  const header = elements.next().value;
  if (header?.id !== headerId) return false;
  let webm = false;
  for (const field of ebmlElements(bytes, header.start, header.end)) {
    if (field.id === 0x4282 && field.end - field.start === 4 && ascii(bytes, field.start, 4) === 'webm') webm = true;
  }
  if (!webm) return false;
  for (const segment of elements) {
    if (segment.id !== segmentId) continue;
    for (const tracks of ebmlElements(bytes, segment.start, segment.end)) {
      if (tracks.id !== tracksId) continue;
      for (const entry of ebmlElements(bytes, tracks.start, tracks.end)) {
        if (entry.id !== 0xae) continue;
        for (const field of ebmlElements(bytes, entry.start, entry.end)) {
          if (field.id === 0x83 && unsignedOne(bytes, field.start, field.end)) return true;
        }
      }
    }
  }
  return false;
}

function unsignedOne(bytes, start, end) {
  return end > start && end - start <= 8 && bytes[end - 1] === 1 && bytes.subarray(start, end - 1).every(byte => byte === 0);
}

function isMp3(bytes) {
  let at = 0;
  if (ascii(bytes, 0, 3) === 'ID3') {
    if (bytes.length < 10 || bytes[3] < 2 || bytes[3] > 4) return false;
    let size = 0;
    for (const value of bytes.subarray(6, 10)) {
      if (value > 127) return false;
      size = size * 128 + value;
    }
    at = 10 + size + (bytes[3] === 4 && (bytes[5] & 16) ? 10 : 0);
  }
  if (at + 4 > bytes.length || bytes[at] !== 0xff) return false;
  const frame = bytes[at + 1], rate = bytes[at + 2];
  return (frame & 0xe0) === 0xe0 && (frame & 0x18) !== 8 && (frame & 6) === 2 &&
    (rate & 0xf0) !== 0xf0 && (rate & 12) !== 12;
}

function isOggAudio(bytes) {
  let audio = false;
  for (let at = 0; at + 27 <= bytes.length;) {
    if (ascii(bytes, at, 5) !== 'OggS\x00') return false;
    if (!(bytes[at + 5] & 2)) break;
    const segments = bytes[at + 26], payload = at + 27 + segments;
    if (!segments || payload > bytes.length) return false;
    const size = bytes.subarray(at + 27, payload).reduce((sum, length) => sum + length, 0);
    if (size === 0 || payload + size > bytes.length) return false;
    const codec = ascii(bytes, payload, Math.min(8, size));
    if (['OpusHead', '\x01vorbis', 'Speex   ', '\x7fFLAC', 'fLaC'].some(prefix => codec.startsWith(prefix))) audio = true;
    else if (codec !== 'fishead\x00') return false;
    at = payload + size;
  }
  return audio;
}

export function matchesMediaSignature(bytes, mime) {
  if (mime.startsWith('image/')) return imageMime(bytes) === mime;
  if (mime === 'audio/mp4' || mime === 'video/mp4') return mp4Mime(bytes) === mime;
  if (mime === 'video/webm') return isWebmVideo(bytes);
  if (mime === 'audio/mpeg') return isMp3(bytes);
  if (mime === 'audio/ogg') return isOggAudio(bytes);
  return mime === 'application/pdf' && /^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/.test(ascii(bytes, 0, 10));
}

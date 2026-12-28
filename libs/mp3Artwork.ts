// ID3v2 sizes use seven bits per byte except for v2.2/v2.3 frame lengths.
function size(bytes: Uint8Array, start: number, length: number, syncSafe = false) {
  let value = 0;
  for (let i = start; i < start + length; i++) {
    if (syncSafe && bytes[i] > 127) return -1;
    value = value * (syncSafe ? 128 : 256) + bytes[i];
  }
  return value;
}

export function tagLength(header: Uint8Array) {
  if (header.length < 10 || header[0] !== 73 || header[1] !== 68 || header[2] !== 51) return 0;
  if (header[3] < 2 || header[3] > 4) return 0;
  const length = size(header, 6, 4, true);
  return length > 0 && length <= 8 * 1024 * 1024 ? length : 0;
}

// Undo the zero bytes inserted after FF to avoid false MPEG sync words.
function unescapeTag(bytes: Uint8Array) {
  const result = new Uint8Array(bytes.length);
  let length = 0;
  for (let i = 0; i < bytes.length; i++) {
    result[length++] = bytes[i];
    if (bytes[i] === 255 && bytes[i + 1] === 0) i++;
  }
  return result.subarray(0, length);
}

function picture(frame: Uint8Array, legacy: boolean) {
  const encoding = frame[0];
  const formatEnd = legacy ? 3 : frame.indexOf(0, 1);
  if (encoding > 3 || formatEnd < 1) return;
  const front = frame[formatEnd + 1] === 3;
  const step = encoding === 1 || encoding === 2 ? 2 : 1;
  for (let i = formatEnd + 2; i < frame.length; i += step) {
    if (frame[i] || (step === 2 && frame[i + 1] !== 0)) continue;
    const bytes = frame.subarray(i + step);
    // Inspect the content, never follow a linked picture or trust its MIME field.
    if (bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
      return { front, bytes, type: 'image/jpeg' };
    if (bytes.length > 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((b, j) => bytes[j] === b))
      return { front, bytes, type: 'image/png' };
    return;
  }
}

export function readArtwork(header: Uint8Array, body: Uint8Array) {
  if (!body.length || body.length !== tagLength(header)) return;
  const legacy = header[3] === 2;
  const v4 = header[3] === 4;
  const unsynced = header[5] & 0x80;
  const data = unsynced && !v4 ? unescapeTag(body) : body;
  let offset = 0;
  if (header[5] & 0x40) {
    if (legacy || data.length < 4) return;
    const extended = size(data, 0, 4, v4);
    if (extended < 6) return;
    offset = extended + (v4 ? 0 : 4);
  }

  let fallback: ReturnType<typeof picture>;
  const width = legacy ? 6 : 10;
  while (offset + width <= data.length && data[offset]) {
    const id = String.fromCharCode(...data.subarray(offset, offset + (legacy ? 3 : 4)));
    const length = legacy ? size(data, offset + 3, 3) : size(data, offset + 4, 4, v4);
    const flags = legacy ? 0 : data[offset + 9];
    const start = offset + width;
    if (length <= 0 || start + length > data.length) break;
    offset = start + length;
    if (id !== (legacy ? 'PIC' : 'APIC')) continue;
    if (flags & (v4 ? 0x0c : 0xc0)) continue; // Compressed or encrypted.
    let frame = data.subarray(start, offset);
    if (v4 && (unsynced || flags & 2)) frame = unescapeTag(frame);
    const group = flags & (v4 ? 0x40 : 0x20) ? 1 : 0;
    const art = picture(frame.subarray(group + (v4 && flags & 1 ? 4 : 0)), legacy);
    if (art?.front) return art;
    fallback ??= art;
  }
  return fallback;
}

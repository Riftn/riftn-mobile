// Inspect the original bytes. A thumbnail URL or a MIME label can hide animation.
// Fail closed when the header is too long to establish a static frame.
export function avatarFormat(bytes: Uint8Array) {
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const first = tag(12);
    if (first === 'VP8 ' || first === 'VP8L') return 'image/webp';
    // Extended WebP declares animation in bit 1 of the VP8X feature flags.
    if (first === 'VP8X' && bytes.length >= 30 && !(bytes[20] & 2)) return 'image/webp';
  }
  if (tag(0) === '\x89PNG' && tag(4) === '\r\n\x1a\n' && tag(12) === 'IHDR') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // APNG must declare acTL before the first IDAT.
    for (let i = 8; i + 8 <= bytes.length; i += 12 + view.getUint32(i)) {
      const chunk = tag(i + 4);
      if (chunk === 'acTL' || chunk === 'IEND') return null;
      if (chunk === 'IDAT') return 'image/png';
    }
  }
  return null;
}

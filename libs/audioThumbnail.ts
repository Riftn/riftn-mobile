import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { readArtwork, tagLength } from './mp3Artwork';

export function audioThumbnail(audio: { uri: string; name?: string; mimeType?: string }) {
  if (!audio.uri.startsWith('file:')) return null;
  if (!/\.mp3$/i.test(audio.name || audio.uri) && !/^audio\/(mpeg|mp3)$/i.test(audio.mimeType || '')) return null;
  try {
    const file = new File(audio.uri);
    const handle = file.open();
    try {
      const header = handle.readBytes(10);
      const length = tagLength(header);
      if (!length || length + 10 > file.size) return null;
      const art = readArtwork(header, handle.readBytes(length));
      if (!art) return null;
      const extension = art.type === 'image/png' ? 'png' : 'jpg';
      const cover = new File(Paths.cache, `audio-cover-${randomUUID()}.${extension}`);
      cover.create();
      cover.write(art.bytes.slice());
      return cover.uri;
    } finally {
      handle.close();
    }
  } catch {
    // Artwork is optional, including when a draft's local file is unavailable.
    return null;
  }
}

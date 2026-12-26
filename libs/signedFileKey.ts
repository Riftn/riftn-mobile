/**
 * The file behind a signed storage link, the same however often it is signed.
 * As a cache key it keeps a private picture on the phone between opens; by its
 * link, every read of the library made it a new picture to download.
 */
export function signedFileKey(uri: string): string {
  const query = uri.indexOf('?');
  return query > 0 && uri.includes('/object/sign/') ? uri.slice(0, query) : uri;
}

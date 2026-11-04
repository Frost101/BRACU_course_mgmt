const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ID_LENGTH = 16;
// Largest multiple of 62 that fits in a byte. Bytes at or above it are discarded so every symbol is equally likely.
const ACCEPT_BELOW = 256 - (256 % ALPHABET.length);

/** 16-character base62 id from the platform CSPRNG. Works in Node and in browsers. */
export function newId(): string {
  let id = '';
  while (id.length < ID_LENGTH) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(ID_LENGTH * 2));
    for (const byte of bytes) {
      if (byte >= ACCEPT_BELOW) continue;
      id += ALPHABET.charAt(byte % ALPHABET.length);
      if (id.length === ID_LENGTH) break;
    }
  }
  return id;
}

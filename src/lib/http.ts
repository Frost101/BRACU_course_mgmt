const UNSAFE_FILENAME_CHARS = /[^A-Za-z0-9._-]/g;

/** Keeps only [A-Za-z0-9._-]. Everything else becomes an underscore and repeats collapse. */
export function safeFilename(name: string): string {
  const cleaned = name
    .replace(UNSAFE_FILENAME_CHARS, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^\.+/, '');
  return cleaned === '' ? 'download' : cleaned;
}

function stemPart(value: string): string {
  return safeFilename(value.trim().replace(/\s+/g, '-'));
}

/** For example `CSE220-17-Fall-2026`. */
export function courseFileStem(course: { code: string; section: string; semester: string }): string {
  return [course.code, course.section, course.semester].map(stemPart).join('-');
}

/** RFC 5987 value: percent-encode everything outside the attr-char set. */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function withoutControlChars(value: string): string {
  return Array.from(value)
    .filter((char) => char.charCodeAt(0) >= 0x20 && char.charCodeAt(0) !== 0x7f)
    .join('');
}

export function fileResponse(body: string | Uint8Array, filename: string, mime: string): Response {
  const ascii = safeFilename(filename);
  const encoded = encodeRfc5987(withoutControlChars(filename));
  // Copying gives an ArrayBuffer-backed view, which is what the Response constructor accepts.
  const payload = typeof body === 'string' ? body : new Uint8Array(body);
  return new Response(payload, {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

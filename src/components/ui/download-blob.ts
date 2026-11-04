/** Saves text or bytes as a file from the browser. */
export function downloadBlob(filename: string, data: string | Uint8Array, mime: string): void {
  // Copying into a plain ArrayBuffer-backed array keeps Blob typings happy and detaches from the caller's buffer.
  const part = typeof data === 'string' ? data : new Uint8Array(data);
  const url = URL.createObjectURL(new Blob([part], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking right away can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

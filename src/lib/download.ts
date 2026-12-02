/**
 * How long the browser gets to start saving before the file is let go of. Letting go at
 * once cancels the download in some browsers, and the file is small enough to keep a while.
 */
const RELEASE_AFTER_MS = 30_000;

/**
 * Saves text as a file on the device, the way a download link would: the browser puts it
 * in the downloads folder or asks where to. Nothing is sent anywhere. The file is made in
 * the page and handed straight to the browser.
 */
export function downloadTextFile(fileName: string, text: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  // Firefox only follows a link that is part of the page.
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
}

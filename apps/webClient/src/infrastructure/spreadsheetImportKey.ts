/**
 * Idempotency key for a spreadsheet import, derived from the file's own bytes.
 *
 * Uploading the same file twice yields the same key, so `POST
 * /transactions/import` answers from its stored receipt instead of inserting
 * the rows again. A different file is a different key and therefore a new
 * import.
 *
 * The currency stays out of it on purpose: it is an account setting, not a
 * property of the upload, and the API's import payload carries no currency, so
 * a suffix would split one import into two keys for something the server never
 * sees.
 *
 * The API accepts keys of 8-128 characters of `[A-Za-z0-9_-]`: the SHA-256
 * digest is 64 hex characters and fits as it is.
 */
export async function spreadsheetImportKey(
  content: Blob | ArrayBuffer,
): Promise<string> {
  const bytes = content instanceof ArrayBuffer ? content : await content.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Idempotency key for a spreadsheet import, derived from the file's own bytes
 * plus the currency the rows are saved in.
 *
 * Uploading the same file twice yields the same key, so `POST
 * /transactions/import` answers from its stored receipt instead of inserting
 * the rows again. A different file — or the same one imported after switching
 * currency — is a different key and therefore a new import.
 *
 * The API accepts keys of 8-128 characters of `[A-Za-z0-9_-]`: the SHA-256
 * digest is 64 hex characters, and the currency suffix keeps the two apart.
 */
export async function spreadsheetImportKey(
  content: Blob | ArrayBuffer,
  currency: string,
): Promise<string> {
  const bytes = content instanceof ArrayBuffer ? content : await content.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const suffix = currency.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return `${hex}-${suffix}`.slice(0, 128);
}

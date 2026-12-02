/** Largest file the API accepts for a photo (it validates the same ceiling). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Rendered square size sent to the API: enough for a retina avatar, small
 *  enough to keep the base64 body well under the server's limit. */
const DEFAULT_SIZE = 512;

/**
 * Turns the picked file into a square-bounded JPEG data URL.
 *
 * The API accepts a base64 data URL and validates its magic bytes; doing the
 * downscale here keeps a 12 MP phone photo from travelling as several
 * megabytes just to end up displayed at 96 px. Shared by the account avatar
 * and the family photo so both behave the same.
 */
export const toSquareJpegDataUrl = (
  file: File,
  size = DEFAULT_SIZE,
): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The file could not be read"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("The image could not be decoded"));
      image.onload = () => {
        const scale = Math.min(1, size / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("The image could not be processed"));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.9));
      };
      image.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

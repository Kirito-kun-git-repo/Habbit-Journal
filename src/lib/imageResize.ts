import { FULL_EDGE, fitWithin } from "./thumbs";

/**
 * A JPEG copy of the picture with its longest edge at most `max` px. Null
 * when the browser cannot read the file (HEIC on some, a file that is not a
 * picture) or the picture already fits: the caller then keeps what it has.
 */
export async function resizeImage(blob: Blob, max: number, quality: number): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function") return null;
  let bitmap: ImageBitmap;
  try {
    // "from-image" turns a phone's sideways photo the right way up.
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    const size = fitWithin(bitmap.width, bitmap.height, max);
    if (!size) return null;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    // JPEG has no see-through: a PNG's clear parts would come out black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}

/**
 * The file as it should be uploaded: a phone's 5 MB original becomes about
 * 300 KB at 1600 px, which is all a full-screen view shows. A file that is
 * small already, or that does not shrink, goes up as it is.
 */
export async function prepareUpload(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  const smaller = await resizeImage(file, FULL_EDGE, 0.85);
  if (!smaller || smaller.size >= file.size) return file;
  const name = file.name.replace(/\.[^./\\]+$/, "") || "photo";
  return new File([smaller], `${name}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
}

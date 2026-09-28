/**
 * Client-side image compression, run in the browser before any image
 * (product / category / banner) is uploaded to R2.
 *
 * Phone photos routinely come in at 2-6MB. We downscale + re-encode on a
 * <canvas> here so the object that actually lands in R2 is small — no new
 * dependency, no backend changes, no Edge Function changes.
 */

// Tune these to change how aggressively images get compressed.
const MAX_DIMENSION = 1600;            // px, longest side
const TARGET_MAX_BYTES = 200 * 1024;   // aim to land at/under ~200KB
const MIN_QUALITY = 0.5;               // floor — below this, artifacts get ugly
const SKIP_BELOW_BYTES = 100 * 1024;   // already small enough, leave it alone

const THUMB_MAX_DIMENSION = 400;       // px, longest side
const THUMB_TARGET_MAX_BYTES = 50 * 1024; // ~50KB target

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Could not decode image (corrupt file, or an unsupported format like HEIC).'));
    img.src = URL.createObjectURL(file);
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
}

// Cheap alpha-channel scan so we only keep the (much heavier) PNG format
// when the image actually uses transparency. Flat/photo PNGs get converted
// to JPEG, which compresses dramatically better.
function hasRealTransparency(ctx, width, height) {
  try {
    const { data } = ctx.getImageData(0, 0, width, height);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Compress a single image File. Returns a new File on success; falls back
 * to the original file whenever compression can't help or fails, so a
 * decode error never blocks the admin's upload.
 */
export async function compressImage(file, opts = {}) {
  const {
    maxDimension = MAX_DIMENSION,
    targetMaxBytes = TARGET_MAX_BYTES,
    minQuality = MIN_QUALITY,
    skipBelowBytes = SKIP_BELOW_BYTES,
  } = opts;

  if (!file.type?.startsWith('image/') || file.type === 'image/svg+xml') {
    return file; // not a raster image — nothing to do
  }
  if (file.size <= skipBelowBytes) {
    return file; // already small
  }

  let img;
  try {
    img = await loadImage(file);
  } catch (err) {
    console.warn('Image compression skipped, uploading original:', err.message);
    return file;
  }

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(img.src);

  const keepPng = file.type === 'image/png' && hasRealTransparency(ctx, width, height);
  const outputType = keepPng ? 'image/png' : 'image/jpeg';
  const ext = keepPng ? 'png' : 'jpg';

  let blob;
  if (outputType === 'image/jpeg') {
    let quality = 0.82;
    blob = await canvasToBlob(canvas, outputType, quality);
    while (blob && blob.size > targetMaxBytes && quality > minQuality) {
      quality = Math.round((quality - 0.08) * 100) / 100;
      blob = await canvasToBlob(canvas, outputType, quality);
    }
  } else {
    // PNG is lossless in the browser encoder — resizing is the only lever.
    blob = await canvasToBlob(canvas, outputType);
  }

  if (!blob || blob.size >= file.size) {
    return file; // compression didn't actually help — keep the original
  }

  const newName = file.name.replace(/\.[^./]+$/, '') + '.' + ext;
  return new File([blob], newName, { type: outputType, lastModified: Date.now() });
}

/** Compress a list/array-like of files (e.g. a multi-file <input>). */
export async function compressImages(files, opts = {}) {
  return Promise.all(Array.from(files).map((f) => compressImage(f, opts)));
}

/**
 * Compresses an image into both a full-size version and a smaller thumbnail.
 * Returns an object containing both File objects.
 */
export async function compressImageWithThumb(file, opts = {}) {
  const full = await compressImage(file, opts);
  const thumb = await compressImage(file, {
    maxDimension: THUMB_MAX_DIMENSION,
    targetMaxBytes: THUMB_TARGET_MAX_BYTES,
    skipBelowBytes: THUMB_TARGET_MAX_BYTES / 2, // only skip if already tiny
  });
  return { full, thumb };
}

/** Compress a list of files into an array of { full, thumb } objects. */
export async function compressImagesWithThumbs(files, opts = {}) {
  return Promise.all(Array.from(files).map((f) => compressImageWithThumb(f, opts)));
}

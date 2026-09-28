import supabase from './supabase';
import { compressImageWithThumb } from './imageCompression';

/**
 * Ask the Edge Function to sign a one-time presigned PUT URL for Cloudflare R2
 * (S3-compatible object storage). The Edge Function holds the R2 access keys —
 * never the frontend.
 *
 * fileName is passed through so the object key keeps the right extension, and
 * folder keeps the bucket organised (e.g. "categories", "products").
 */
export async function getUploadUrl(fileName, folder = 'uploads', key = null) {
  const body = { fileName, folder };
  if (key) body.key = key;

  const { data, error } = await supabase.functions.invoke('cloudflare-upload', {
    body,
  });

  if (error) throw new Error(`Failed to get upload URL: ${error.message}`);
  return data; // { uploadURL, publicURL, key }
}

/**
 * Upload an image file to Cloudflare R2 via a presigned PUT URL.
 * 1. Gets a one-time presigned URL from the Edge Function
 * 2. PUTs the raw file bytes directly to R2 (NOT multipart/form-data — R2's
 *    presigned URL is signed for a PUT of the raw object body)
 * 3. Returns the public delivery URL the Edge Function already computed
 *    (R2 itself returns an empty body on a successful PUT, so there's
 *    nothing to parse out of the upload response)
 */
export async function uploadImage(file, folder = 'uploads') {
  const { full, thumb } = await compressImageWithThumb(file);
  
  // 1. Get presigned URL for the full image (letting edge function generate UUID)
  const { uploadURL, publicURL, key } = await getUploadUrl(full.name, folder);

  // 2. Derive thumb key and get its presigned URL
  const dotIndex = key.lastIndexOf('.');
  const thumbKey = dotIndex !== -1 ? key.slice(0, dotIndex) + '-thumb' + key.slice(dotIndex) : key + '-thumb';
  const { uploadURL: thumbUploadURL } = await getUploadUrl(thumb.name, folder, thumbKey);

  // 3. Upload both concurrently
  const [fullResponse, thumbResponse] = await Promise.all([
    fetch(uploadURL, {
      method: 'PUT',
      headers: { 'Content-Type': full.type || file.type || 'application/octet-stream' },
      body: full,
    }),
    fetch(thumbUploadURL, {
      method: 'PUT',
      headers: { 'Content-Type': thumb.type || file.type || 'application/octet-stream' },
      body: thumb,
    })
  ]);

  if (!fullResponse.ok || !thumbResponse.ok) {
    throw new Error(`R2 upload failed. Full: ${fullResponse.status}, Thumb: ${thumbResponse.status}`);
  }

  return publicURL;
}

/**
 * Upload multiple images and return an array of public URLs.
 */
export async function uploadImages(files, folder = 'uploads') {
  const uploads = Array.from(files).map((file) => uploadImage(file, folder));
  return Promise.all(uploads);
}

/**
 * Best-effort delete of one or more R2 objects by their public URLs.
 * Calls the cloudflare-delete Edge Function which batch-deletes via S3's
 * DeleteObjects API.  This is fire-and-forget — failures are logged but
 * never surface to the user or block the UI.
 *
 * @param {string[]} urls - Array of full public R2 URLs to delete
 */
export async function deleteImages(urls) {
  if (!urls || urls.length === 0) return;
  try {
    const { error } = await supabase.functions.invoke('cloudflare-delete', {
      body: { urls },
    });
    if (error) console.warn('R2 cleanup warning:', error.message);
  } catch (err) {
    console.warn('R2 cleanup failed (non-fatal):', err);
  }
}

/**
 * Convenience wrapper — delete a single R2 object by URL.
 */
export async function deleteImage(url) {
  if (!url) return;
  return deleteImages([url]);
}
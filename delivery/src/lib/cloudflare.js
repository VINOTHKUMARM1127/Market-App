import supabase from './supabase';

/**
 * Get a one-time presigned PUT URL from the R2 upload Edge Function.
 * The Edge Function holds the R2 credentials — never the frontend.
 */
export async function getUploadUrl(filename, contentType, folder = 'uploads') {
  const { data, error } = await supabase.functions.invoke('cloudflare-upload', {
    method: 'POST',
    body: {
      fileName: filename,
      contentType: contentType,
      folder: folder,
    },
  });

  if (error) throw new Error(`Failed to get upload URL: ${error.message}`);
  return data; // { uploadURL, publicURL, key }
}

/**
 * Upload an image from a local file URI (from expo-image-picker) to R2 via a presigned PUT.
 * @param {string} uri - Local file URI (e.g., file:///...)
 * @param {string} filename - Name for the file (e.g., 'aadhar.jpg')
 * @param {string} folder - Destination folder (e.g., 'kyc-docs')
 * @returns {string} The public R2 delivery URL or the object key (for kyc docs)
 */
export async function uploadImage(uri, filename = 'upload.jpg', folder = 'uploads') {
  const contentType = 'image/jpeg';
  const { uploadURL, publicURL, key } = await getUploadUrl(filename, contentType, folder);

  // In React Native, fetch the local URI to get a Blob, then PUT the Blob
  const fileResp = await fetch(uri);
  const blob = await fileResp.blob();

  const response = await fetch(uploadURL, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
    },
    body: blob,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`R2 upload failed: ${response.status} ${response.statusText} ${errorText}`);
  }

  return folder === 'kyc-docs' ? key : publicURL;
}

/**
 * Upload multiple images and return an array of public URLs.
 * @param {{ uri: string, name: string }[]} files
 */
export async function uploadImages(files) {
  const uploads = files.map((f) => uploadImage(f.uri, f.name));
  return Promise.all(uploads);
}

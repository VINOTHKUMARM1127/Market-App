import supabase from './supabase';

/**
 * Get a one-time presigned PUT URL from the R2 upload Edge Function.
 * The Edge Function holds the R2 credentials — never the frontend.
 */
export async function getUploadUrl(filename, contentType) {
  const { data, error } = await supabase.functions.invoke('cloudflare-upload', {
    method: 'POST',
    body: {
      fileName: filename,
      contentType: contentType,
    },
  });

  if (error) throw new Error(`Failed to get upload URL: ${error.message}`);
  return data; // { uploadURL, publicURL, key }
}

/**
 * Upload an image from a local file URI (from expo-image-picker) to R2 via a presigned PUT.
 * @param {string} uri - Local file URI (e.g., file:///...)
 * @param {string} filename - Name for the file (e.g., 'aadhar.jpg')
 * @returns {string} The public R2 delivery URL
 */
export async function uploadImage(uri, filename = 'upload.jpg') {
  const contentType = 'image/jpeg';
  const { uploadURL, publicURL } = await getUploadUrl(filename, contentType);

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

  return publicURL;
}

/**
 * Upload multiple images and return an array of public URLs.
 * @param {{ uri: string, name: string }[]} files
 */
export async function uploadImages(files) {
  const uploads = files.map((f) => uploadImage(f.uri, f.name));
  return Promise.all(uploads);
}

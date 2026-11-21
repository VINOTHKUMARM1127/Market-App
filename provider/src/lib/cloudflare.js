import supabase from './supabase';
import { withTimeout } from './fetchWithTimeout';

const extensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

export async function uploadImage(asset) {
  const file = asset.file || await withTimeout(fetch(asset.uri).then((response) => response.blob()));
  const contentType = file.type || asset.mimeType || 'image/jpeg';
  const extension = extensions[contentType];
  if (!extension) throw new Error('Choose a JPEG, PNG, WebP, or HEIC image.');

  const { data, error } = await withTimeout(supabase.functions.invoke('cloudflare-upload', {
    body: { fileName: `product.${extension}`, contentType, folder: 'uploads' },
  }));
  if (error || !data?.uploadURL || !data.publicURL) {
    throw new Error('Could not prepare the image upload. Try again or submit without a photo.');
  }

  const response = await withTimeout(fetch(data.uploadURL, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: file,
  }), 30000);
  if (!response.ok) throw new Error('Could not upload the photo. Try again or choose another image.');
  return data.publicURL;
}

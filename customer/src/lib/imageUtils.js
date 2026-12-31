// Product images are ordered by the seller. The seed catalog contains pairs
// of generated package mockups under products/demo, including full-size files.
export function productPhotoUrls(images) {
  if (!Array.isArray(images)) return [];
  const result = new Set();
  for (const image of images) {
    if (typeof image !== 'string') continue;
    const url = image.trim();
    if (!/^https?:\/\/[^/\s]+\/[^?#\s]/i.test(url)) continue;
    const path = url.split(/[?#]/, 1)[0];
    if (/\/products\/demo\//i.test(path)) continue;
    result.add(url);
  }
  return [...result];
}

/**
 * Derive the thumbnail URL from a full-size R2 image URL.
 * 
 * Convention: the admin panel uploads a "-thumb" sibling alongside every
 * full image.  e.g.  .../products/abc.jpg  ->  .../products/abc-thumb.jpg
 *
 * For images uploaded before this feature shipped, the thumb won't exist
 * on R2 and will 404 - ImageWithFallback handles that gracefully by
 * falling back to the original URL.
 *
 * @param {string} url  Full-size image URL
 * @returns {string}    Thumbnail URL (or the original URL if input is falsy / has no extension)
 */
export function thumbnailUrl(url) {
  if (!url || typeof url !== 'string') return url;
  // Insert "-thumb" before the last dot-extension
  const dotIndex = url.lastIndexOf('.');
  if (dotIndex === -1 || dotIndex < url.lastIndexOf('/')) return url;
  return url.slice(0, dotIndex) + '-thumb' + url.slice(dotIndex);
}

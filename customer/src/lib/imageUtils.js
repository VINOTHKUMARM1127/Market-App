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

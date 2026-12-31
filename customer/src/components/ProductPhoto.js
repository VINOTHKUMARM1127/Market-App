import React, { useState } from 'react';
import { Image } from 'expo-image';
import { productPhotoUrls } from '../lib/imageUtils';

// Keep failures local to this product. A recycled card must never flash the
// previous product's image or skip an original because a different URL failed.
export function useProductPhotos(images) {
  const [failed, setFailed] = useState([]);
  const photos = productPhotoUrls(images).filter(uri => !failed.includes(uri));
  const reject = uri => setFailed(previous => previous.includes(uri) ? previous : [...previous, uri]);
  return { photos, reject };
}

export function ProductPhoto({ uri, reject, style, name }) {
  if (!uri) return null;
  return (
    <Image
      key={uri}
      source={{ uri }}
      style={style}
      contentFit="contain"
      cachePolicy="memory-disk"
      accessibilityLabel={name}
      onError={() => reject(uri)}
    />
  );
}

export default function FirstProductPhoto({ images, ...props }) {
  const { photos, reject } = useProductPhotos(images);
  return <ProductPhoto uri={photos[0]} reject={reject} {...props} />;
}

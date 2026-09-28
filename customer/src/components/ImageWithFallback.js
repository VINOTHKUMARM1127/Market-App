import React, { useState, useCallback, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { ImageOff } from 'lucide-react-native';
import { COLORS, RADIUS } from '../constants/theme';

const blurhash = '|rF?hV%2WCj[ayj[a|j[az_NaeWBj@ayfRayfQfQM{M|azj[azf6fQfQfQIpWXofj[ayj[j[fQayWCoeoeayj[ay';

/**
 * Derive the original (full-size) URL from a "-thumb" URL.
 * Returns null if the URL doesn't contain "-thumb".
 */
function getFullSizeUrl(thumbUrl) {
  if (!thumbUrl || typeof thumbUrl !== 'string') return null;
  const idx = thumbUrl.lastIndexOf('-thumb.');
  if (idx === -1) return null;
  return thumbUrl.slice(0, idx) + thumbUrl.slice(idx + 6); // remove "-thumb"
}

export default function ImageWithFallback({ uri, style, ...props }) {
  const hasUri = uri && typeof uri === 'string' && uri.trim() !== '';
  const fullSizeUrl = hasUri ? getFullSizeUrl(uri) : null;
  const [source, setSource] = useState(uri);
  const [failed, setFailed] = useState(false);

  // Sync state if uri prop changes
  useEffect(() => {
    setSource(uri);
    setFailed(false);
  }, [uri]);

  const handleError = useCallback(() => {
    if (fullSizeUrl && source !== fullSizeUrl) {
      // Thumb failed (likely a pre-change image) - try the full-size URL
      setSource(fullSizeUrl);
    } else {
      // Both thumb and full failed, or this wasn't a thumb URL
      setFailed(true);
    }
  }, [fullSizeUrl, source]);

  if (!hasUri || failed) {
    return (
      <View style={[styles.placeholder, style]} {...props}>
        <View style={styles.placeholderIcon}>
          <ImageOff size={24} color={COLORS.textMuted} />
        </View>
      </View>
    );
  }

  return (
    <Image
      key={source}
      source={{ uri: source }}
      style={[styles.image, style]}
      placeholder={{ blurhash }}
      contentFit={props.contentFit || "cover"}
      transition={300}
      cachePolicy="memory-disk"
      onError={handleError}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  placeholderIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surfaceLighter,
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    borderRadius: RADIUS.md,
  },
});

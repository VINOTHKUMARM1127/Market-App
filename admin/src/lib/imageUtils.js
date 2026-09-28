export async function compressImage(file, maxWidth = 1200, maxHeight = 800, quality = 0.8) {
  if (!file || !file.type.startsWith('image/')) return file;
  
  // Don't compress SVGs or GIFs
  if (file.type === 'image/svg+xml' || file.type === 'image/gif') return file;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        let isTooLarge = false;

        if (width > maxWidth || height > maxHeight) {
          isTooLarge = true;
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = width * ratio;
          height = height * ratio;
        }

        // Only compress if the file size is large (> 500kb) or dimensions are too large
        if (!isTooLarge && file.size < 500 * 1024) {
          resolve(file);
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file); // fallback
              return;
            }
            const newFile = new File([blob], file.name, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            // if new file is somehow larger, keep original
            if (newFile.size > file.size && !isTooLarge) {
              resolve(file);
            } else {
              resolve(newFile);
            }
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => resolve(file); // fallback
    };
    reader.onerror = () => resolve(file); // fallback
  });
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Could not read file.'));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = src;
  });
}

const DIRECT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

/**
 * Automatically optimizes large screenshots/photos (up to 25 MB input)
 * into a crisp, high-resolution WebP/JPEG data URL under ~2.2 MB so uploads
 * always succeed fast on both local Node and Vercel serverless limits.
 */
export async function optimizeImageForUpload(file: File): Promise<string> {
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Image file must be under 25 MB.');
  }

  // Keep already-compact native web images untouched
  if (DIRECT_MIME_TYPES.has(file.type) && file.size <= 1.6 * 1024 * 1024) {
    return readFileAsDataUrl(file);
  }

  // Preserve animated GIFs under 3.5 MB untouched
  if (file.type === 'image/gif' && file.size <= 3.2 * 1024 * 1024) {
    return readFileAsDataUrl(file);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalW = img.naturalWidth || 1280;
    const naturalH = img.naturalHeight || 720;

    // Preserve full-page screenshots sharply while keeping canvas within browser limits
    const maxWidth = 1440;
    const maxHeight = 4800;
    const scale = Math.min(1, maxWidth / naturalW, maxHeight / naturalH);

    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return readFileAsDataUrl(file);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.9, 0.82, 0.72, 0.62, 0.5];
    const maxDataUrlLength = 2_800_000; // ~2.1 MB binary, well below Vercel 4.5 MB limit

    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const q of qualities) {
        const candidate = canvas.toDataURL(mime, q);
        if (
          candidate.startsWith(`data:${mime};base64,`) &&
          candidate.length <= maxDataUrlLength
        ) {
          return candidate;
        }
      }
    }

    // Final proportional downscale pass if still large
    const compactCanvas = document.createElement('canvas');
    compactCanvas.width = Math.max(1, Math.round(width * 0.72));
    compactCanvas.height = Math.max(1, Math.round(height * 0.72));
    const cctx = compactCanvas.getContext('2d');
    if (cctx) {
      cctx.imageSmoothingEnabled = true;
      cctx.imageSmoothingQuality = 'high';
      cctx.drawImage(canvas, 0, 0, compactCanvas.width, compactCanvas.height);
      const fallback = compactCanvas.toDataURL('image/jpeg', 0.72);
      if (fallback.length <= 3_400_000) {
        return fallback;
      }
    }

    throw new Error('Could not compress image under upload limit. Try a smaller file.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

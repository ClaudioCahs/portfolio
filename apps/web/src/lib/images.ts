/**
 * Client-side image downscaling, before anything is uploaded.
 *
 * A phone photo is 4–8 MB and 4000px wide. On a portfolio site that is entirely
 * wasted: the gallery renders them a few hundred pixels across. Downscaling in
 * the browser makes uploads fast, keeps the finished site light for whoever
 * visits it, and means the alt-text pass sends a sensible amount of data.
 */

const MAX_EDGE = 1800;
const QUALITY = 0.85;
/** Below this, re-encoding usually makes the file bigger rather than smaller. */
const SKIP_BELOW_BYTES = 400_000;

export interface PreparedFile {
  file: File;
  originalBytes: number;
}

export async function prepareImage(file: File): Promise<PreparedFile> {
  const original = file.size;

  // GIFs may be animated and canvas would flatten them to a single frame.
  if (file.type === 'image/gif' || file.size < SKIP_BELOW_BYTES) {
    return { file, originalBytes: original };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));

    if (scale === 1 && file.size < 1_500_000) {
      bitmap.close();
      return { file, originalBytes: original };
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);

    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return { file, originalBytes: original };
    }

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', QUALITY),
    );

    // If re-encoding didn't actually help, keep the original.
    if (!blob || blob.size >= file.size) return { file, originalBytes: original };

    const renamed = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return {
      file: new File([blob], renamed, { type: 'image/jpeg', lastModified: file.lastModified }),
      originalBytes: original,
    };
  } catch {
    // Any decode failure just means we upload what they gave us.
    return { file, originalBytes: original };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

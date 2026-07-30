import { writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { addAsset, listAssets, type AssetKind } from '@/lib/store';
import { assetsDir, uploadsDir } from '@/lib/paths';
import { fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_DOC = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

/** Model-supplied and user-supplied names both end up on disk — never trust either. */
function safeName(name: string): string {
  return (
    name
      .replace(/[/\\]/g, '_')
      .replace(/\.{2,}/g, '_')
      .replace(/[^\w.\- ]/g, '')
      .slice(0, 120) || 'upload'
  );
}

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  return ok({ assets: listAssets(id) });
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  const form = await request.formData().catch(() => null);
  if (!form) return fail('That upload was malformed. Try again.');

  const kind = (form.get('kind') as AssetKind | null) ?? 'document';
  const files = form.getAll('files').filter((f): f is File => f instanceof File);

  if (files.length === 0) return fail('No files were attached.');

  await mkdir(uploadsDir(id), { recursive: true });
  await mkdir(join(assetsDir(id), 'photos'), { recursive: true });

  const saved = [];

  for (const file of files) {
    if (file.size > MAX_BYTES) {
      return fail(`"${file.name}" is larger than 20 MB. Try a smaller version.`, 413);
    }

    const allowed = kind === 'photo' ? ALLOWED_IMAGE : ALLOWED_DOC;
    if (!allowed.has(file.type)) {
      return fail(
        kind === 'photo'
          ? `"${file.name}" isn't an image we can use. JPEG, PNG, WebP or GIF work.`
          : `"${file.name}" isn't a file type we can read. A PDF works best.`,
        415,
      );
    }

    const filename = safeName(file.name);
    const bytes = Buffer.from(await file.arrayBuffer());
    await writeFile(join(uploadsDir(id), filename), bytes);

    // Assets are copied into a separate tree with the paths the site expects,
    // so the originals stay exactly as the student uploaded them.
    let sitePath = '';
    if (kind === 'cv') {
      sitePath = '/cv.pdf';
      await copyFile(join(uploadsDir(id), filename), join(assetsDir(id), 'cv.pdf'));
    } else if (kind === 'photo') {
      // addAsset commits immediately, so listAssets already counts the ones
      // added earlier in this loop. Adding saved.length as well made the
      // numbering skip (photo-01, photo-03, ...).
      const index = listAssets(id, 'photo').length + 1;
      const ext = extname(filename) || '.jpg';
      const name = `photo-${String(index).padStart(2, '0')}${ext}`;
      sitePath = `/photos/${name}`;
      await copyFile(join(uploadsDir(id), filename), join(assetsDir(id), 'photos', name));
    }

    saved.push(
      addAsset(id, {
        kind,
        filename,
        mimeType: file.type,
        sizeBytes: file.size,
        sitePath,
      }),
    );
  }

  return ok({ assets: saved });
}

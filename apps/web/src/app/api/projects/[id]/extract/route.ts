import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describePhotos, extractBrief } from '@portfolio/ai';
import { Brief } from '@portfolio/schema';
import { listAssets, saveRevision, updateAsset, updateProject } from '@/lib/store';
import { uploadsDir } from '@/lib/paths';
import { describeError, fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';
// Reading a CV can take a while on a long document.
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/** Stage 1: read the uploaded CV into a structured brief. */
export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  const cv = listAssets(id, 'cv')[0];
  if (!cv) return fail('Upload your CV first.', 409);

  try {
    const path = join(uploadsDir(id), cv.filename);
    const brief = await extractBrief({
      data: await readFile(path),
      mimeType: cv.mimeType,
      filename: cv.filename,
      // The Claude Code transport spawns a subprocess that reads from disk; the
      // API transport uses the bytes. Passing both keeps the route
      // transport-agnostic.
      filePath: path,
    });

    saveRevision(id, 'brief', brief);
    updateProject(id, { brief, status: 'extracted', error: null });

    // Alt text rides along with CV reading rather than getting its own step:
    // the student is already waiting, and a gallery without descriptions is an
    // accessibility gap nobody goes back to fix by hand.
    const described = await describeUploadedPhotos(id);

    return ok({ brief, photosDescribed: described });
  } catch (error) {
    const message = describeError(error);
    updateProject(id, { error: message });
    return fail(message, 502);
  }
}

/**
 * The student's corrections to what we read. This is the point of the review
 * screen: the extraction is a proposal, and they have the final say before it
 * feeds anything downstream.
 */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  const body = (await request.json().catch(() => null)) as { brief?: unknown } | null;
  const parsed = Brief.safeParse(body?.brief);
  if (!parsed.success) {
    return fail(
      "We couldn't save those changes.",
      422,
      parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    );
  }

  saveRevision(id, 'brief', parsed.data);
  updateProject(id, { brief: parsed.data });
  return ok({ brief: parsed.data });
}

/**
 * Best-effort: a failure here costs the student nothing they can't fix in the
 * editor, so it must never fail the CV step they actually asked for.
 */
async function describeUploadedPhotos(projectId: string): Promise<number> {
  const photos = listAssets(projectId, 'photo').filter((asset) => asset.alt === '');
  if (photos.length === 0) return 0;

  try {
    const described = await describePhotos(
      await Promise.all(
        photos.map(async (photo) => {
          const path = join(uploadsDir(projectId), photo.filename);
          return {
            // Both are supplied so the call works on either transport.
            data: await readFile(path),
            mimeType: photo.mimeType,
            filename: photo.filename,
            filePath: path,
          };
        }),
      ),
    );

    let count = 0;
    for (const result of described) {
      const asset = photos.find((p) => p.filename === result.filename);
      if (asset && result.alt) {
        updateAsset(asset.id, { alt: result.alt, caption: result.caption });
        count += 1;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

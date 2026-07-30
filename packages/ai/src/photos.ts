import { dirname } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { activeTransport, callWithSchema, MODELS } from './client.js';

/**
 * Alt text and captions for uploaded photos.
 *
 * Small feature, disproportionate payoff: the original site shipped one-word alt
 * text ("surfing", "party") and empty captions, which is both a poor gallery and
 * an accessibility gap. Asking a student to write fifteen alt texts by hand
 * guarantees they won't. Asking them to correct fifteen suggestions works.
 */

const PhotoDescription = z.object({
  /** Matches the input so a reordered response can't misattribute captions. */
  filename: z.string(),
  /** What a screen-reader user needs to know. Objective, no interpretation. */
  alt: z.string().min(1),
  /** Shown to everyone. Empty when the picture already says it. */
  caption: z.string().default(''),
});

const PhotoDescriptions = z.object({
  photos: z.array(PhotoDescription),
});

const SYSTEM = `You write alt text and captions for photos on a student's personal website.

ALT TEXT is for someone who cannot see the image. Describe what is actually in the
frame, plainly and specifically: "Three people on a sailing boat at sunset", not
"a fun memory". One sentence. Do not start with "Image of" or "Photo of" — screen
readers already announce that. Never guess at names, places, or events you cannot
see; if you can't tell where it is, describe what's there without naming it.

CAPTIONS are optional and shown to everyone. Write one only when there is
something worth adding beyond what the picture shows — otherwise return an empty
string. A caption that restates the alt text is noise. Keep the student's voice:
warm, brief, never twee.

Return exactly one entry per image, echoing each filename back so the descriptions
cannot be misattributed.`;

export interface PhotoInput {
  data: Buffer | Uint8Array;
  /** image/jpeg, image/png, image/webp, or image/gif. */
  mimeType: string;
  filename: string;
  /** Absolute path on disk. Required on the agent transport. */
  filePath?: string;
}

export interface PhotoDescriptionResult {
  filename: string;
  alt: string;
  caption: string;
}

/** Kept modest so one oversized batch can't blow a request limit. */
const BATCH_SIZE = 8;

export async function describePhotos(
  photos: PhotoInput[],
): Promise<PhotoDescriptionResult[]> {
  const results: PhotoDescriptionResult[] = [];

  for (let i = 0; i < photos.length; i += BATCH_SIZE) {
    const batch = photos.slice(i, i + BATCH_SIZE);
    const described =
      activeTransport() === 'agent-sdk'
        ? await describeBatchViaAgent(batch)
        : await describeBatchViaApi(batch);
    results.push(...described);
  }

  return results;
}

/** Aligns the model's answer to the input list, by filename then by position. */
function align(
  batch: PhotoInput[],
  photos: { filename: string; alt: string; caption: string }[],
): PhotoDescriptionResult[] {
  return batch.map((photo, index) => {
    const matched =
      photos.find((p) => p.filename === photo.filename) ?? photos[index];
    return {
      filename: photo.filename,
      // A short or misaligned response must not leave a photo with no alt text.
      alt: matched?.alt ?? '',
      caption: matched?.caption ?? '',
    };
  });
}

async function describeBatchViaAgent(
  batch: PhotoInput[],
): Promise<PhotoDescriptionResult[]> {
  const missing = batch.filter((photo) => !photo.filePath);
  if (missing.length > 0) {
    throw new Error(
      'The Claude Code transport reads images from disk, so describePhotos needs ' +
        'filePath on every photo.',
    );
  }

  const list = batch.map((photo) => `- ${photo.filename}: ${photo.filePath}`).join('\n');
  const first = batch[0]?.filePath;

  const result = await callWithSchema({
    model: MODELS.writer,
    system: `${SYSTEM}\n\nOpen each image with the Read tool before describing it.`,
    messages: [],
    prompt:
      `Read each of these images and write alt text and an optional caption for ` +
      `each one:\n\n${list}\n\nReturn one entry per image, echoing the filename.`,
    toolName: 'submit_descriptions',
    toolDescription: 'Submit one alt text and optional caption per image.',
    schema: PhotoDescriptions,
    builtinTools: ['Read'],
    ...(first ? { cwd: dirname(first) } : {}),
    maxTokens: 4000,
    timeoutMs: 300_000,
  });

  return align(batch, result.photos);
}

async function describeBatchViaApi(
  batch: PhotoInput[],
): Promise<PhotoDescriptionResult[]> {
  const content: Anthropic.ContentBlockParam[] = [];

  batch.forEach((photo) => {
    content.push({ type: 'text', text: `Image "${photo.filename}":` });
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: photo.mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
        data: Buffer.from(photo.data).toString('base64'),
      },
    });
  });

  content.push({
    type: 'text',
    text: `Write alt text and an optional caption for each of these ${batch.length} images, echoing each filename.`,
  });

  const result = await callWithSchema({
    model: MODELS.writer,
    system: SYSTEM,
    messages: [{ role: 'user', content }],
    toolName: 'submit_descriptions',
    toolDescription: 'Submit one alt text and optional caption per image.',
    schema: PhotoDescriptions,
    maxTokens: 4000,
  });

  return align(batch, result.photos);
}

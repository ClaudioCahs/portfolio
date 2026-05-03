import { defineCollection, z } from 'astro:content';

// A single slot schema — flexible enough for all slot types
const slotSchema = z.object({
  type: z.string(),
  display: z.record(z.unknown()).optional(),
  // content is intentionally permissive because shapes differ per type
  content: z.record(z.unknown()),
});

const pagesCollection = defineCollection({
  type: 'data',
  schema: z.array(slotSchema),
});

export const collections = {
  pages: pagesCollection,
};

import { z } from 'zod';

/**
 * Typed slots — the load-bearing contract of the whole system.
 *
 * A page is an ordered list of slots. A slot is `{ type, display?, content }`,
 * and `type` drives which component renders it. This mirrors the original
 * pipeline's design; what's new is that every slot type now has a real schema
 * instead of `z.record(z.unknown())`, so malformed AI output fails loudly at
 * the boundary instead of rendering as a blank section.
 *
 * Adding a slot type means: add a schema here, add it to the union, add a
 * component in the template, add one dispatch line in SlotRenderer. Nothing else.
 */

/**
 * Optional in-page anchor, rendered as an `id` on the section wrapper. The
 * interviewer often produces single-page sites whose hero buttons link to
 * "#experience" or "#contact"; without this those links land nowhere.
 */
const Anchor = z
  .string()
  .regex(/^[a-z0-9-]*$/, 'lowercase letters, numbers and dashes only')
  .optional();

const Link = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
});
export type Link = z.infer<typeof Link>;

/** Markdown-ish string. Components render a small inline subset: **bold**, *italic*, [text](href). */
const RichText = z.string();

// ---------------------------------------------------------------------------
// hero
// ---------------------------------------------------------------------------

export const HeroVisual = z.enum(['abstract_shape', 'monogram', 'photo', 'none']);
export type HeroVisual = z.infer<typeof HeroVisual>;

export const HeroSlot = z.object({
  type: z.literal('hero'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    /** Falls back to the theme's heroVisual when omitted. */
    visual: HeroVisual.optional(),
    /** Used when visual === 'photo'. Public-relative path, e.g. /photos/me.jpg */
    photo: z.string().optional(),
    headline: z.string().min(1),
    subhead: z.string().default(''),
    ctas: z.array(Link).default([]),
  }),
});

// ---------------------------------------------------------------------------
// prose
// ---------------------------------------------------------------------------

export const ProseSlot = z.object({
  type: z.literal('prose'),
  anchor: Anchor,
  display: z
    .object({
      /** Tightens vertical rhythm so the section flows out of the one above it. */
      compact: z.boolean().optional(),
    })
    .optional(),
  content: z.object({
    heading: z.string().min(1),
    body: RichText,
    cta: Link.optional(),
  }),
});

// ---------------------------------------------------------------------------
// card_grid
// ---------------------------------------------------------------------------

export const CardItem = z.object({
  /** Optional anchor id so other pages can deep-link to a single card. */
  id: z.string().optional(),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  /** Short one-liner, used when the card is a navigation tile. */
  blurb: z.string().optional(),
  /** Long form; blank lines separate paragraphs. */
  description: RichText.optional(),
  href: z.string().optional(),
  tech: z.array(z.string()).optional(),
  links: z.array(Link).optional(),
  status: z.string().optional(),
  supervisor: z.string().optional(),
  date: z.string().optional(),
});
export type CardItem = z.infer<typeof CardItem>;

export const CardGridSlot = z.object({
  type: z.literal('card_grid'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    items: z.array(CardItem),
  }),
});

// ---------------------------------------------------------------------------
// timeline
// ---------------------------------------------------------------------------

export const TimelineItem = z.object({
  role: z.string().min(1),
  organization: z.string().min(1),
  location: z.string().optional(),
  dates: z.string().min(1),
  bullets: z.array(RichText).default([]),
});
export type TimelineItem = z.infer<typeof TimelineItem>;

export const TimelineSlot = z.object({
  type: z.literal('timeline'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    items: z.array(TimelineItem),
  }),
});

// ---------------------------------------------------------------------------
// skill_groups
// ---------------------------------------------------------------------------

export const SkillGroup = z.object({
  name: z.string().min(1),
  items: z.array(z.string()).default([]),
  /** Shown when `items` is empty, e.g. "Coursework in progress." */
  caption: z.string().optional(),
});
export type SkillGroup = z.infer<typeof SkillGroup>;

export const SkillGroupsSlot = z.object({
  type: z.literal('skill_groups'),
  anchor: Anchor,
  display: z
    .object({
      heading: z.string().optional(),
      subhead: z.string().optional(),
    })
    .optional(),
  content: z.object({
    groups: z.array(SkillGroup),
  }),
});

// ---------------------------------------------------------------------------
// award_list
// ---------------------------------------------------------------------------

export const AwardItem = z.object({
  date: z.string(),
  title: z.string().min(1),
  organization: z.string().default(''),
});

export const AwardListSlot = z.object({
  type: z.literal('award_list'),
  anchor: Anchor,
  display: z
    .object({
      collapsed_by_default: z.boolean().optional(),
      toggle_label: z.string().optional(),
    })
    .optional(),
  content: z.object({
    items: z.array(AwardItem),
  }),
});

// ---------------------------------------------------------------------------
// language_list
// ---------------------------------------------------------------------------

/** Free text so uncommon scales still render; known CEFR levels get a meter. */
export const LanguageItem = z.object({
  language: z.string().min(1),
  level: z.string().min(1),
});

export const LanguageListSlot = z.object({
  type: z.literal('language_list'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    items: z.array(LanguageItem),
  }),
});

// ---------------------------------------------------------------------------
// photo_gallery
// ---------------------------------------------------------------------------

export const PhotoItem = z.object({
  src: z.string().min(1),
  /** Required, never optional — a gallery without alt text is inaccessible. */
  alt: z.string(),
  caption: z.string().optional(),
});
export type PhotoItem = z.infer<typeof PhotoItem>;

export const PhotoGallerySlot = z.object({
  type: z.literal('photo_gallery'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    items: z.array(PhotoItem),
  }),
});

// ---------------------------------------------------------------------------
// now_list
// ---------------------------------------------------------------------------

export const NowListSlot = z.object({
  type: z.literal('now_list'),
  anchor: Anchor,
  display: z
    .object({
      last_updated_label: z.string().optional(),
    })
    .optional(),
  content: z.object({
    heading: z.string().min(1),
    intro: z.string().default(''),
    items: z.array(z.object({ label: z.string().min(1), value: RichText })),
    last_updated_label: z.string().optional(),
  }),
});

// ---------------------------------------------------------------------------
// game_embed — the "personality pack". Optional, off by default.
// ---------------------------------------------------------------------------

export const GAME_IDS = ['snake', 'dino', '2048'] as const;
export const GameId = z.enum(GAME_IDS);
export type GameId = z.infer<typeof GameId>;

export const GameEmbedSlot = z.object({
  type: z.literal('game_embed'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    game_id: GameId,
    title: z.string().min(1),
    description: z.string().optional(),
    controls: z.array(z.string()).optional(),
  }),
});

// ---------------------------------------------------------------------------
// contact — usable as a page section; the footer is rendered from SiteConfig.
// ---------------------------------------------------------------------------

export const ContactSlot = z.object({
  type: z.literal('contact'),
  anchor: Anchor,
  display: z.object({}).passthrough().optional(),
  content: z.object({
    heading: z.string().optional(),
    body: RichText.optional(),
  }),
});

// ---------------------------------------------------------------------------
// The union
// ---------------------------------------------------------------------------

export const Slot = z.discriminatedUnion('type', [
  HeroSlot,
  ProseSlot,
  CardGridSlot,
  TimelineSlot,
  SkillGroupsSlot,
  AwardListSlot,
  LanguageListSlot,
  PhotoGallerySlot,
  NowListSlot,
  GameEmbedSlot,
  ContactSlot,
]);
export type Slot = z.infer<typeof Slot>;

export const SLOT_TYPES = [
  'hero',
  'prose',
  'card_grid',
  'timeline',
  'skill_groups',
  'award_list',
  'language_list',
  'photo_gallery',
  'now_list',
  'game_embed',
  'contact',
] as const;
export type SlotType = (typeof SLOT_TYPES)[number];

/** Plain-language names for the editor UI. The word "slot" never reaches the user. */
export const SLOT_LABELS: Record<SlotType, string> = {
  hero: 'Intro banner',
  prose: 'Text section',
  card_grid: 'Card grid',
  timeline: 'Timeline',
  skill_groups: 'Skills',
  award_list: 'Awards',
  language_list: 'Languages',
  photo_gallery: 'Photo gallery',
  now_list: 'What I&rsquo;m up to',
  game_embed: 'Mini game',
  contact: 'Contact',
};

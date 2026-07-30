import { dirname } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { Brief, type Brief as BriefType } from '@portfolio/schema';
import { activeTransport, callWithSchema, MODELS } from './client.js';

/**
 * Stage 1 — read the CV.
 *
 * Ported from the original cv-extractor agent. The rules that mattered there
 * still matter: be faithful, cite where each entry came from, and leave gaps as
 * gaps. The difference is that the output is now JSON the web app renders as an
 * editable form, so the student can correct anything this stage gets wrong
 * before it propagates.
 *
 * Both transports read the PDF natively — the API path attaches it as a
 * document block, the agent path opens it with Claude Code's Read tool, which
 * renders pages the same way. Neither pre-extracts text, so multi-column layouts
 * survive.
 */
const SYSTEM = `You are the CV Extractor for a portfolio-building tool used by students.

Your single job: read one CV document and produce a faithful structured reading of it.
You do not interview, design, or write marketing copy. You extract.

RULES

1. Be faithful to the document. Do not paraphrase, embellish, or infer.
   Keep technical terms exactly as written ("TypeScript", not "typed JavaScript").
2. Never invent. If the CV does not state something, leave the field empty.
   An empty field is correct; a plausible guess is a bug. The student will be
   shown this output and asked to fill gaps themselves.
3. Do not infer seniority, soft skills, personality, or any judgement about the person.
4. Cite the source of each entry in its "source" field, e.g. "Experience, page 1".
   If you cannot determine the page, give the section name alone.
5. Preserve the CV's own grouping for skills. If it is a flat list, return one
   group named "Skills". Do not invent categories.
6. Record anything you could not read, any section that was ambiguous, and any
   field you had to leave blank because the CV did not say, in "notes". These are
   shown to the student as things to check, so write them in plain language
   addressed to them ("Your CV doesn't list an email address — add one if you'd
   like it on the site.").
7. Set status to "incomplete" if the document was unreadable, appeared truncated,
   or is clearly not a CV. Otherwise "complete".`;

export interface ExtractInput {
  /** Raw bytes. Used by the API transport. */
  data: Buffer | Uint8Array;
  /** application/pdf, or a text/* type for a plain-text CV. */
  mimeType: string;
  filename: string;
  /**
   * Absolute path to the same file on disk. The agent transport reads from
   * here — it has no way to receive bytes. Required when running on that
   * transport.
   */
  filePath?: string;
}

export async function extractBrief(input: ExtractInput): Promise<BriefType> {
  return activeTransport() === 'agent-sdk'
    ? extractViaAgent(input)
    : extractViaApi(input);
}

async function extractViaAgent(input: ExtractInput): Promise<BriefType> {
  if (!input.filePath) {
    throw new Error(
      'The Claude Code transport reads the CV from disk, so extractBrief needs ' +
        'filePath. Pass it, or set PORTFOLIO_AI_TRANSPORT=api.',
    );
  }

  return callWithSchema({
    model: MODELS.extractor,
    system: `${SYSTEM}\n\nOpen the file you are given with the Read tool before extracting anything.`,
    messages: [],
    prompt:
      `Read the CV at ${input.filePath} and extract it into the brief structure. ` +
      `Follow the rules exactly.`,
    toolName: 'submit_brief',
    toolDescription: 'Submit the structured reading of the CV.',
    schema: Brief,
    builtinTools: ['Read'],
    // Scoped to the file's own directory so the agent cannot wander the disk.
    cwd: dirname(input.filePath),
    timeoutMs: 300_000,
  });
}

async function extractViaApi(input: ExtractInput): Promise<BriefType> {
  const base64 = Buffer.from(input.data).toString('base64');
  const content: Anthropic.ContentBlockParam[] = [];

  if (input.mimeType === 'application/pdf') {
    content.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: base64 },
      title: input.filename,
    });
  } else {
    content.push({
      type: 'text',
      text: `CV file "${input.filename}":\n\n${Buffer.from(input.data).toString('utf8')}`,
    });
  }

  content.push({
    type: 'text',
    text: 'Extract this CV into the brief structure. Follow the rules exactly.',
  });

  return callWithSchema({
    model: MODELS.extractor,
    system: SYSTEM,
    messages: [{ role: 'user', content }],
    toolName: 'submit_brief',
    toolDescription: 'Submit the structured reading of the CV.',
    schema: Brief,
    maxTokens: 16000,
  });
}

/** Compact digest of a brief for prompts downstream, so we don't resend the CV. */
export function briefSummary(brief: BriefType): string {
  const lines: string[] = [];
  const p = brief.person;

  lines.push(`Name: ${p.name || '(not stated)'}`);
  if (p.location) lines.push(`Location: ${p.location}`);
  if (p.email) lines.push(`Email: ${p.email}`);
  if (p.links.length) {
    lines.push(`Links: ${p.links.map((l) => `${l.label} (${l.url})`).join(', ')}`);
  }
  if (brief.summary) lines.push(`\nSummary from CV: ${brief.summary}`);

  if (brief.experience.length) {
    lines.push('\nExperience:');
    for (const role of brief.experience) {
      lines.push(`- ${role.role} at ${role.organization} (${role.dates})`);
      for (const bullet of role.bullets) lines.push(`    • ${bullet}`);
    }
  }

  if (brief.education.length) {
    lines.push('\nEducation:');
    for (const degree of brief.education) {
      lines.push(
        `- ${degree.qualification}, ${degree.institution} (${degree.dates})` +
          (degree.focus ? ` — ${degree.focus}` : ''),
      );
    }
  }

  if (brief.skills.length) {
    lines.push('\nSkills:');
    for (const group of brief.skills) {
      lines.push(`- ${group.group}: ${group.items.join(', ')}`);
    }
  }

  if (brief.projects.length) {
    lines.push('\nProjects:');
    for (const project of brief.projects) {
      lines.push(`- ${project.title}: ${project.description}`);
    }
  }

  if (brief.languages.length) {
    lines.push(
      `\nLanguages: ${brief.languages.map((l) => `${l.language} (${l.level})`).join(', ')}`,
    );
  }

  if (brief.awards.length) {
    lines.push('\nAwards:');
    for (const award of brief.awards) {
      lines.push(`- ${award.title}${award.organization ? `, ${award.organization}` : ''}`);
    }
  }

  if (brief.notes.length) {
    lines.push(`\nGaps noted during extraction:\n${brief.notes.map((n) => `- ${n}`).join('\n')}`);
  }

  return lines.join('\n');
}

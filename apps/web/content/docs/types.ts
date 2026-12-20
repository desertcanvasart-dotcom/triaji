/**
 * Help-centre ("مركز المساعدة") content model.
 *
 * Content lives in plain data files (one per role) so copy can be edited
 * without touching layout. Text fields accept a tiny inline syntax, rendered
 * by components/docs/Inline.tsx:
 *   **نص**            → bold
 *   [[اسم الزر]]       → a UI label exactly as it appears on screen
 *   {{/ar/path|نص}}   → a link
 */

export type Accent =
  | 'teal'
  | 'sky'
  | 'cyan'
  | 'indigo'
  | 'emerald'
  | 'purple'
  | 'amber'
  | 'rose'
  | 'violet';

/** A screenshot under public/docs/shots, keyed in shots.ts (name → size). */
export interface Shot {
  name: string;
  alt: string;
  caption?: string;
}

export interface Step {
  title: string;
  text?: string;
  shot?: Shot;
}

export type Block =
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: Step[] }
  | { type: 'checklist'; title?: string; items: string[] }
  | { type: 'table'; caption?: string; head: string[]; rows: string[][] }
  | { type: 'callout'; tone: 'tip' | 'note' | 'warn' | 'soon'; title?: string; text: string }
  | { type: 'shot'; shot: Shot }
  | { type: 'cards'; items: { icon: string; title: string; text: string }[] };

export interface Section {
  id: string;
  icon: string;
  title: string;
  /** One line shown under the heading and used by search. */
  summary?: string;
  blocks: Block[];
}

export interface Faq {
  q: string;
  a: string;
}

export interface RoleDoc {
  slug: string;
  accent: Accent;
  icon: string;
  /** Short name on cards and in the table of contents, e.g. "الطبيب". */
  name: string;
  /** Which family the role belongs to on the landing page. */
  group: 'patients' | 'doctors' | 'clinic' | 'providers';
  /** Card text on the landing page. */
  tagline: string;
  /** Hero */
  heroTitle: string;
  heroText: string;
  /** Where this role signs in. `href` only when it is a page on this site. */
  signIn: { label: string; where: string; href?: string };
  /** 3–6 bullets: what you get out of it. */
  wins: string[];
  /** Quick-start checklist. */
  quickStart: string[];
  sections: Section[];
  faq: Faq[];
  /** Call to action at the bottom of the page. */
  cta?: { label: string; href: string };
}

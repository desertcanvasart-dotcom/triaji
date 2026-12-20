import type { Accent } from '@/content/docs/types';

/** Literal class names per accent so Tailwind can see them. */
export const ACCENTS: Record<Accent, {
  hex: string;
  soft: string;      // tinted background
  text: string;      // accent text on white
  border: string;    // accent border
  solid: string;     // filled badge / step number
  hoverBorder: string;
}> = {
  teal:    { hex: '#0D7A7A', soft: 'bg-teal-50',    text: 'text-teal-700',    border: 'border-teal-200',    solid: 'bg-teal-600',    hoverBorder: 'hover:border-teal-400' },
  sky:     { hex: '#0369A1', soft: 'bg-sky-50',     text: 'text-sky-700',     border: 'border-sky-200',     solid: 'bg-sky-600',     hoverBorder: 'hover:border-sky-400' },
  cyan:    { hex: '#0E7490', soft: 'bg-cyan-50',    text: 'text-cyan-700',    border: 'border-cyan-200',    solid: 'bg-cyan-600',    hoverBorder: 'hover:border-cyan-400' },
  indigo:  { hex: '#4338CA', soft: 'bg-indigo-50',  text: 'text-indigo-700',  border: 'border-indigo-200',  solid: 'bg-indigo-600',  hoverBorder: 'hover:border-indigo-400' },
  emerald: { hex: '#047857', soft: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', solid: 'bg-emerald-600', hoverBorder: 'hover:border-emerald-400' },
  purple:  { hex: '#7E22CE', soft: 'bg-purple-50',  text: 'text-purple-700',  border: 'border-purple-200',  solid: 'bg-purple-600',  hoverBorder: 'hover:border-purple-400' },
  amber:   { hex: '#B45309', soft: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200',   solid: 'bg-amber-600',   hoverBorder: 'hover:border-amber-400' },
  rose:    { hex: '#BE123C', soft: 'bg-rose-50',    text: 'text-rose-700',    border: 'border-rose-200',    solid: 'bg-rose-600',    hoverBorder: 'hover:border-rose-400' },
  violet:  { hex: '#6D28D9', soft: 'bg-violet-50',  text: 'text-violet-700',  border: 'border-violet-200',  solid: 'bg-violet-600',  hoverBorder: 'hover:border-violet-400' },
};

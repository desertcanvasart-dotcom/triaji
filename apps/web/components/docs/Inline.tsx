import Link from 'next/link';
import type { ReactNode } from 'react';

const TOKEN = /(\*\*[^*]+\*\*|\[\[[^\]]+\]\]|\{\{[^}|]+\|[^}]+\}\})/g;

/** Renders the help-centre inline syntax: **bold**, [[UI label]], {{href|text}}. */
export default function Inline({ text }: { text: string }): ReactNode {
  return text.split(TOKEN).map((part, i) => {
    if (part.startsWith('**')) {
      return <strong key={i} className="font-bold text-gray-900">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('[[')) {
      return (
        <span
          key={i}
          className="inline-block rounded-md border border-gray-300 bg-white px-1.5 py-px text-[0.92em] font-semibold text-gray-800 shadow-[0_1px_0_rgba(0,0,0,0.08)] whitespace-nowrap"
        >
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith('{{')) {
      const [href, label] = part.slice(2, -2).split('|') as [string, string];
      const cls = 'font-semibold text-teal-700 underline underline-offset-4 decoration-teal-300 hover:decoration-teal-600';
      return href.startsWith('/')
        ? <Link key={i} href={href} className={cls}>{label}</Link>
        : <a key={i} href={href} className={cls} dir={/^(tel:|https?:)/.test(href) ? 'auto' : undefined}>{label}</a>;
    }
    return part;
  });
}

import Image from 'next/image';
import type { Accent, Block, Shot } from '@/content/docs/types';
import { SHOTS } from '@/content/docs/shots';
import { ACCENTS } from './accents';
import Inline from './Inline';

const CALLOUT = {
  tip:  { icon: '💡', label: 'نصيحة',       box: 'bg-teal-50 border-teal-200',   title: 'text-teal-800' },
  note: { icon: 'ℹ️', label: 'خلّي بالك',    box: 'bg-sky-50 border-sky-200',     title: 'text-sky-800' },
  warn: { icon: '⚠️', label: 'تنبيه',       box: 'bg-amber-50 border-amber-200', title: 'text-amber-900' },
  soon: { icon: '🛠️', label: 'قريباً',      box: 'bg-gray-50 border-gray-200',   title: 'text-gray-700' },
} as const;

/** A screenshot in a browser-style frame. Renders nothing if the file is not in the manifest. */
export function ShotFigure({ shot }: { shot: Shot }) {
  const meta = SHOTS[shot.name];
  if (!meta) return null;
  const phone = meta.h > meta.w;
  return (
    <figure className={`my-4 ${phone ? 'max-w-[280px] mx-auto' : ''}`}>
      <div className={`overflow-hidden border border-gray-200 bg-white shadow-lg shadow-gray-200/70 ${phone ? 'rounded-[1.75rem] border-4 border-gray-800' : 'rounded-xl'}`}>
        {!phone && (
          <div className="flex items-center gap-1.5 border-b border-gray-200 bg-gray-50 px-3 py-2" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-red-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-green-300" />
          </div>
        )}
        <Image
          src={`/docs/shots/${meta.file}`}
          alt={shot.alt}
          width={meta.w}
          height={meta.h}
          sizes={phone ? '280px' : '(min-width: 1024px) 720px, 100vw'}
          className="block h-auto w-full"
        />
      </div>
      {shot.caption && (
        <figcaption className="mt-2 text-center text-xs text-gray-500">{shot.caption}</figcaption>
      )}
    </figure>
  );
}

export default function Blocks({ blocks, accent }: { blocks: Block[]; accent: Accent }) {
  const a = ACCENTS[accent];
  return (
    <div className="space-y-5">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'p':
            return <p key={i} className="leading-8 text-gray-700"><Inline text={b.text} /></p>;

          case 'list':
            return (
              <ul key={i} className="space-y-2 text-gray-700">
                {b.items.map((item, j) => (
                  <li key={j} className="flex gap-3 leading-7">
                    <span className={`mt-3 h-1.5 w-1.5 flex-shrink-0 rounded-full ${a.solid}`} aria-hidden="true" />
                    <span><Inline text={item} /></span>
                  </li>
                ))}
              </ul>
            );

          case 'steps':
            return (
              <ol key={i} className="space-y-4">
                {b.items.map((step, j) => (
                  <li key={j} className="flex gap-4">
                    <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${a.solid}`} aria-hidden="true">
                      {j + 1}
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="font-bold leading-7 text-gray-900"><Inline text={step.title} /></p>
                      {step.text && <p className="mt-1 leading-7 text-gray-600"><Inline text={step.text} /></p>}
                      {step.shot && <ShotFigure shot={step.shot} />}
                    </div>
                  </li>
                ))}
              </ol>
            );

          case 'checklist':
            return (
              <div key={i} className={`rounded-2xl border p-5 ${a.border} ${a.soft}`}>
                {b.title && <p className={`mb-3 font-bold ${a.text}`}>{b.title}</p>}
                <ul className="space-y-2">
                  {b.items.map((item, j) => (
                    <li key={j} className="flex gap-3 leading-7 text-gray-800">
                      <span className={`mt-1 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md text-xs font-bold text-white ${a.solid}`} aria-hidden="true">✓</span>
                      <span><Inline text={item} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            );

          case 'table':
            return (
              <div key={i} className="overflow-x-auto rounded-2xl border border-gray-200">
                <table className="w-full min-w-[480px] border-collapse text-sm">
                  {b.caption && <caption className="border-b border-gray-200 bg-white px-4 py-3 text-start font-bold text-gray-900">{b.caption}</caption>}
                  <thead>
                    <tr className={a.soft}>
                      {b.head.map((h, j) => (
                        <th key={j} scope="col" className={`px-4 py-3 text-start font-bold ${a.text}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, j) => (
                      <tr key={j} className="border-t border-gray-100 align-top odd:bg-white even:bg-gray-50/60">
                        {row.map((cell, k) => (
                          <td key={k} className={`px-4 py-3 leading-7 ${k === 0 ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                            <Inline text={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'callout': {
            const c = CALLOUT[b.tone];
            return (
              <aside key={i} className={`flex gap-3 rounded-2xl border p-4 ${c.box}`}>
                <span className="text-xl leading-7" aria-hidden="true">{c.icon}</span>
                <div className="min-w-0">
                  <p className={`font-bold leading-7 ${c.title}`}>{b.title ?? c.label}</p>
                  <p className="leading-7 text-gray-700"><Inline text={b.text} /></p>
                </div>
              </aside>
            );
          }

          case 'shot':
            return <ShotFigure key={i} shot={b.shot} />;

          case 'cards':
            return (
              <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {b.items.map((card, j) => (
                  <div key={j} className="rounded-2xl border border-gray-200 bg-white p-4">
                    <p className="font-bold text-gray-900"><span className="me-2" aria-hidden="true">{card.icon}</span>{card.title}</p>
                    <p className="mt-1 text-sm leading-7 text-gray-600"><Inline text={card.text} /></p>
                  </div>
                ))}
              </div>
            );
        }
      })}
    </div>
  );
}

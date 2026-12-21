import Link from 'next/link';
import SiteNavbar from '@/components/shared/SiteNavbar';
import SiteFooter from '@/components/shared/SiteFooter';
import type { RoleDoc } from '@/content/docs/types';
import { ROLES } from '@/content/docs';
import { ACCENTS } from './accents';
import Blocks from './Blocks';
import Inline from './Inline';

export default function RolePage({ role }: { role: RoleDoc }) {
  const a = ACCENTS[role.accent];
  const index = ROLES.findIndex((r) => r.slug === role.slug);
  const prev = ROLES[index - 1];
  const next = ROLES[index + 1];
  const toc = [
    { id: 'quick-start', icon: '🚀', title: 'ابدأ في 5 دقايق' },
    ...role.sections.map((s) => ({ id: s.id, icon: s.icon, title: s.title })),
    { id: 'faq', icon: '❓', title: 'أسئلة شائعة' },
  ];

  return (
    <div dir="rtl" className="min-h-screen bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]">
      <SiteNavbar lang="ar" />

      {/* Hero */}
      <header
        className="px-4 py-12 text-white md:py-16"
        style={{ background: `linear-gradient(135deg, #1A2F4A 0%, ${a.hex} 100%)` }}
      >
        <div className="mx-auto max-w-6xl">
          <nav aria-label="مسار الصفحة" className="mb-6 text-sm text-white/70">
            <Link href="/ar/docs" className="hover:text-white">مركز المساعدة</Link>
            <span className="mx-2" aria-hidden="true">‹</span>
            <span className="text-white">دليل {role.name}</span>
          </nav>
          <div className="flex items-start gap-4">
            <span className="hidden h-16 w-16 flex-shrink-0 items-center justify-center rounded-2xl bg-white/15 text-4xl sm:flex" aria-hidden="true">{role.icon}</span>
            <div className="min-w-0">
              <p className="mb-2 inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">دليل {role.name}</p>
              <h1 className="text-3xl font-bold leading-snug md:text-4xl">{role.heroTitle}</h1>
              <p className="mt-3 max-w-2xl text-base leading-8 text-white/85 md:text-lg">{role.heroText}</p>
            </div>
          </div>
          <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {role.wins.map((w, i) => (
              <li key={i} className="flex gap-2 rounded-xl bg-white/10 px-4 py-3 text-sm leading-7">
                <span aria-hidden="true">✨</span>
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10 lg:grid lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-10">
        {/* Table of contents */}
        <aside className="mb-8 lg:mb-0">
          <details className="rounded-2xl border border-gray-200 bg-white lg:hidden">
            <summary className="cursor-pointer list-none px-4 py-3 font-bold text-gray-900">
              📑 محتويات الدليل
            </summary>
            <ul className="border-t border-gray-100 p-2">
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="block rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                    <span className="me-2" aria-hidden="true">{t.icon}</span>{t.title}
                  </a>
                </li>
              ))}
            </ul>
          </details>
          <nav aria-label="محتويات الدليل" className="sticky top-20 hidden max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-3 lg:block">
            <p className="px-3 pb-2 pt-1 text-xs font-bold tracking-wide text-gray-400">في الدليل ده</p>
            <ul className="space-y-0.5">
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="block rounded-lg px-3 py-2 text-sm leading-6 text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900">
                    <span className="me-2" aria-hidden="true">{t.icon}</span>{t.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <main className="min-w-0 space-y-8">
          {/* Quick start */}
          <section id="quick-start" className="scroll-mt-24 rounded-3xl bg-white p-6 md:p-8 shadow-card">
            <h2 className="mb-1 text-2xl font-bold text-gray-900"><span className="me-2" aria-hidden="true">🚀</span>ابدأ في 5 دقايق</h2>
            <p className="mb-5 text-gray-500">الخطوات دي كفاية عشان تبدأ شغل. التفاصيل كلها تحت.</p>
            <ol className="space-y-3">
              {role.quickStart.map((item, i) => (
                <li key={i} className="flex gap-3">
                  <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white ${a.solid}`} aria-hidden="true">{i + 1}</span>
                  <span className="leading-7 text-gray-800"><Inline text={item} /></span>
                </li>
              ))}
            </ol>
            <div className={`mt-6 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${a.border} ${a.soft}`}>
              <div className="min-w-0">
                <p className={`text-sm font-bold ${a.text}`}>🔑 بتدخل منين؟</p>
                <p className="text-sm leading-7 text-gray-700">{role.signIn.where}</p>
              </div>
              {role.signIn.href && (
                <Link href={role.signIn.href} className={`flex-shrink-0 rounded-xl px-4 py-2 text-center text-sm font-bold text-white transition-opacity hover:opacity-90 ${a.solid}`}>
                  {role.signIn.label}
                </Link>
              )}
            </div>
          </section>

          {role.sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24 rounded-3xl bg-white p-6 md:p-8 shadow-card">
              <h2 className="text-2xl font-bold leading-snug text-gray-900">
                <span className="me-2" aria-hidden="true">{s.icon}</span>{s.title}
              </h2>
              {s.summary && <p className="mb-5 mt-1 leading-7 text-gray-500">{s.summary}</p>}
              <div className={s.summary ? '' : 'mt-5'}>
                <Blocks blocks={s.blocks} accent={role.accent} />
              </div>
            </section>
          ))}

          {/* FAQ */}
          <section id="faq" className="scroll-mt-24 rounded-3xl bg-white p-6 md:p-8 shadow-card">
            <h2 className="mb-5 text-2xl font-bold text-gray-900"><span className="me-2" aria-hidden="true">❓</span>أسئلة شائعة</h2>
            <div className="divide-y divide-gray-100">
              {role.faq.map((f, i) => (
                <details key={i} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 font-bold text-gray-900">
                    <span>{f.q}</span>
                    <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-sm transition-transform group-open:rotate-45 ${a.soft} ${a.text}`} aria-hidden="true">+</span>
                  </summary>
                  <p className="pb-4 leading-8 text-gray-700"><Inline text={f.a} /></p>
                </details>
              ))}
            </div>
          </section>

          {/* CTA */}
          <section
            className="rounded-3xl px-6 py-10 text-center text-white"
            style={{ background: `linear-gradient(135deg, ${a.hex} 0%, #1A2F4A 100%)` }}
          >
            <h2 className="text-2xl font-bold">جاهز تبدأ؟</h2>
            <p className="mx-auto mt-2 max-w-xl leading-7 text-white/85">
              لو وقفت في أي خطوة، كلّمنا وهنمشي معاك فيها لحد ما تخلص.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              {role.cta && (
                <Link href={role.cta.href} className="w-full rounded-xl bg-white px-6 py-3 font-bold text-gray-900 transition-transform hover:-translate-y-0.5 sm:w-auto">
                  {role.cta.label}
                </Link>
              )}
              <Link href="/ar/contact" className="w-full rounded-xl border border-white/40 px-6 py-3 font-bold text-white transition-colors hover:bg-white/10 sm:w-auto">
                تواصل معانا
              </Link>
            </div>
          </section>

          {/* Prev / next */}
          <nav aria-label="أدلة تانية" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {prev ? (
              <Link href={`/ar/docs/${prev.slug}`} className="rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-gray-300">
                <span className="block text-xs text-gray-400">→ الدليل السابق</span>
                <span className="font-bold text-gray-900"><span className="me-2" aria-hidden="true">{prev.icon}</span>دليل {prev.name}</span>
              </Link>
            ) : <span />}
            {next ? (
              <Link href={`/ar/docs/${next.slug}`} className="rounded-2xl border border-gray-200 bg-white p-4 text-end transition-colors hover:border-gray-300">
                <span className="block text-xs text-gray-400">الدليل التالي ←</span>
                <span className="font-bold text-gray-900">دليل {next.name}<span className="ms-2" aria-hidden="true">{next.icon}</span></span>
              </Link>
            ) : <span />}
          </nav>
        </main>
      </div>

      <SiteFooter lang="ar" />
    </div>
  );
}

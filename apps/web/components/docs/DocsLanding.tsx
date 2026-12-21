import Link from 'next/link';
import SiteNavbar from '@/components/shared/SiteNavbar';
import SiteFooter from '@/components/shared/SiteFooter';
import { GROUPS, POPULAR, ROLES, WHO_USES_WHAT, searchEntries } from '@/content/docs';
import { ACCENTS } from './accents';
import DocsSearch from './DocsSearch';

export default function DocsLanding() {
  return (
    <div dir="rtl" className="min-h-screen bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]">
      <SiteNavbar lang="ar" />

      {/* Hero + search */}
      <header className="px-4 py-14 text-center text-white md:py-20" style={{ background: 'linear-gradient(135deg, #1A2F4A 0%, #0D7A7A 100%)' }}>
        <div className="mx-auto max-w-3xl">
          <p className="mb-4 inline-block rounded-full bg-white/15 px-4 py-1 text-sm font-semibold">📚 مركز المساعدة</p>
          <h1 className="text-3xl font-bold leading-snug md:text-5xl md:leading-tight">
            كل اللي محتاجه عشان تشتغل على دكتور تريو — خطوة بخطوة
          </h1>
          <p className="mx-auto mb-8 mt-4 max-w-2xl text-base leading-8 text-white/85 md:text-lg">
            مريض، دكتور، مساعد، أو صاحب عيادة — اختار دورك وهتلاقي دليل معمول ليك إنت:
            شرح بالصور، جداول واضحة، وإجابات على الأسئلة اللي بتتسأل كل يوم.
          </p>
          <DocsSearch
            entries={searchEntries()}
            suggestions={['أحجز موعد', 'أضيف مساعد', 'أنواع الكشف', 'فاتورة', 'تطعيمات']}
          />
        </div>
      </header>

      {/* Role picker */}
      <section className="px-4 py-14">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-center text-3xl font-bold text-gray-900">إنت مين؟</h2>
          <p className="mb-10 mt-2 text-center text-gray-500">اختار دورك وابدأ من الدليل بتاعك</p>

          <div className="space-y-10">
            {GROUPS.map((g) => {
              const roles = ROLES.filter((r) => r.group === g.id);
              if (roles.length === 0) return null;
              return (
                <div key={g.id}>
                  <h3 className="mb-1 text-xl font-bold text-gray-900">{g.title}</h3>
                  <p className="mb-4 text-sm text-gray-500">{g.text}</p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {roles.map((r) => {
                      const a = ACCENTS[r.accent];
                      return (
                        <Link
                          key={r.slug}
                          href={`/ar/docs/${r.slug}`}
                          className={`group flex flex-col rounded-2xl border border-gray-200 bg-white p-5 transition-all hover:-translate-y-0.5 hover:shadow-md ${a.hoverBorder}`}
                        >
                          <span className={`mb-3 flex h-12 w-12 items-center justify-center rounded-xl text-2xl ${a.soft}`} aria-hidden="true">{r.icon}</span>
                          <span className="text-lg font-bold text-gray-900">{r.name}</span>
                          <span className="mt-1 flex-1 text-sm leading-7 text-gray-600">{r.tagline}</span>
                          <span className="mt-4 flex items-center justify-between text-sm">
                            <span className="text-gray-400">{r.sections.length + 2} أقسام</span>
                            <span className={`font-semibold group-hover:underline ${a.text}`}>افتح الدليل ←</span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Popular tasks */}
      <section className="bg-white px-4 py-14">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-center text-3xl font-bold text-gray-900">أكتر حاجات الناس بتسأل عليها</h2>
          <p className="mb-10 mt-2 text-center text-gray-500">دوس على السؤال وهتروح على الشرح مباشرة</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {POPULAR.map((p) => (
              <Link key={p.href} href={p.href} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-[#FAFAF8] px-4 py-3 transition-colors hover:border-teal-300 hover:bg-teal-50">
                <span className="text-xl" aria-hidden="true">{p.icon}</span>
                <span className="flex-1 text-sm font-semibold leading-6 text-gray-800">{p.title}</span>
                <span className="text-teal-600" aria-hidden="true">←</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Who uses what */}
      <section className="px-4 py-14">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-center text-3xl font-bold text-gray-900">مين بيستخدم إيه؟</h2>
          <p className="mb-8 mt-2 text-center text-gray-500">نظرة سريعة على كل دور: بيدخل منين وبيعمل إيه</p>
          <div className="overflow-x-auto rounded-2xl bg-white shadow-card">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="bg-teal-50 text-teal-800">
                  <th scope="col" className="px-4 py-3 text-start font-bold">الدور</th>
                  <th scope="col" className="px-4 py-3 text-start font-bold">بيدخل منين</th>
                  <th scope="col" className="px-4 py-3 text-start font-bold">بيدخل بإيه</th>
                  <th scope="col" className="px-4 py-3 text-start font-bold">أهم شاشاته</th>
                </tr>
              </thead>
              <tbody>
                {WHO_USES_WHAT.map((row) => (
                  <tr key={row.slug} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-3 font-bold">
                      <Link href={`/ar/docs/${row.slug}`} className="text-teal-700 hover:underline">{row.role}</Link>
                    </td>
                    <td className="px-4 py-3 leading-7 text-gray-700">{row.where}</td>
                    <td className="px-4 py-3 leading-7 text-gray-700">{row.login}</td>
                    <td className="px-4 py-3 leading-7 text-gray-700">{row.screens}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Emergency + contact */}
      <section className="px-4 pb-16">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <p className="text-lg font-bold text-amber-900">⚠️ حالة طوارئ؟</p>
            <p className="mt-2 leading-7 text-amber-900/80">
              دكتور تريو مش بديل عن الطوارئ. لو الحالة خطيرة اتصل بالإسعاف على{' '}
              <a href="tel:123" dir="ltr" className="font-bold underline underline-offset-4">123</a> فوراً.
            </p>
          </div>
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-6">
            <p className="text-lg font-bold text-teal-900">💬 ملقتش اللي بتدوّر عليه؟</p>
            <p className="mt-2 leading-7 text-teal-900/80">
              ابعتلنا سؤالك وهنرد عليك، ولو السؤال بيتكرر هنضيفه هنا في مركز المساعدة.
            </p>
            <Link href="/ar/contact" className="mt-4 inline-block rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-teal-700">
              تواصل معانا
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter lang="ar" />
    </div>
  );
}

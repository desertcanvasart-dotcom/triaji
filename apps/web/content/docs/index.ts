import type { RoleDoc } from './types';
import type { SearchEntry } from '@/components/docs/DocsSearch';
import { patient } from './patient';
import { doctor } from './doctor';
import { assistant } from './assistant';
import { clinicBilling, clinicOwner, receptionist } from './clinic';
import { icu, lab, pharmacy } from './providers';

/** Order here is the order on the landing page and of the prev/next links. */
export const ROLES: RoleDoc[] = [
  patient,
  doctor,
  assistant,
  clinicOwner,
  receptionist,
  clinicBilling,
  lab,
  pharmacy,
  icu,
];

export function getRole(slug: string): RoleDoc | undefined {
  return ROLES.find((r) => r.slug === slug);
}

export const GROUPS: { id: RoleDoc['group']; title: string; text: string }[] = [
  { id: 'patients', title: 'للمرضى وأهاليهم', text: 'احكي أعراضك، احجز، وتابع سجلك الطبي وسجل أطفالك.' },
  { id: 'doctors', title: 'للأطباء وفريقهم', text: 'بوابة الطبيب: يوم العمل، الكشف، الروشتة، العيادات، التقارير، والمساعدين.' },
  { id: 'clinic', title: 'للعيادات', text: 'لوحة العيادة: يوم العيادة، الاستقبال، التحصيل والفواتير، الباقات، والإعدادات.' },
  { id: 'providers', title: 'لمقدمي الخدمة', text: 'المعامل ومراكز الأشعة، الصيدليات، ووحدات العناية المركزة.' },
];

export const POPULAR: { icon: string; title: string; href: string }[] = [
  { icon: '💬', title: 'إزاي أبدأ التوجيه الطبي وأحجز دكتور؟', href: '/ar/docs/patient#triage' },
  { icon: '📍', title: 'إزاي ألاقي أقرب دكتور ليا؟', href: '/ar/docs/patient#booking' },
  { icon: '🔑', title: 'إزاي أدخل على حسابي كمريض؟', href: '/ar/docs/patient#login' },
  { icon: '📤', title: 'إزاي أرفع تحاليلي القديمة؟', href: '/ar/docs/patient#records' },
  { icon: '📝', title: 'إزاي أسجّل كطبيب وأوثّق حسابي؟', href: '/ar/docs/doctor#signup' },
  { icon: '🗓️', title: 'إزاي أدير الطابور في يوم العمل؟', href: '/ar/docs/doctor#today' },
  { icon: '💊', title: 'إزاي أكتب روشتة وأحفظها كقالب؟', href: '/ar/docs/doctor#consultation' },
  { icon: '🏥', title: 'إزاي أضيف عيادة تانية؟', href: '/ar/docs/doctor#clinics' },
  { icon: '🏷️', title: 'إزاي أحدد أنواع الكشف وأسعارها؟', href: '/ar/docs/doctor#visit-types' },
  { icon: '🧑‍💼', title: 'إزاي أضيف مساعد وأحدد صلاحياته؟', href: '/ar/docs/doctor#assistants' },
  { icon: '📺', title: 'إزاي أشغّل شاشة الانتظار على التليفزيون؟', href: '/ar/docs/doctor#display' },
  { icon: '🛎️', title: 'إزاي أضيف مريض للطابور من الاستقبال؟', href: '/ar/docs/receptionist#reception' },
  { icon: '💵', title: 'إزاي أحصّل جزء من الكشف أو أعمل خصم؟', href: '/ar/docs/receptionist#collect' },
  { icon: '🧾', title: 'إزاي أصدر فاتورة من لوحة العيادة؟', href: '/ar/docs/clinic-billing#billing' },
  { icon: '⚙️', title: 'إزاي أختار بين الحجز بالدور وبالمواعيد؟', href: '/ar/docs/clinic-owner#settings' },
];

export const WHO_USES_WHAT: { slug: string; role: string; where: string; login: string; screens: string }[] = [
  { slug: 'patient', role: 'المريض', where: 'الموقع — من الموبايل أو الكمبيوتر', login: 'رقم الموبايل + رمز تحقق', screens: 'التوجيه الطبي، الحجز، سجلّي الطبي، اسأل دكتور تريو' },
  { slug: 'doctor', role: 'الطبيب', where: 'بوابة الطبيب', login: 'الإيميل + كلمة المرور', screens: 'يوم العمل، الكشف والروشتة، المواعيد، الرسائل، التقارير، عياداتي' },
  { slug: 'assistant', role: 'مساعد الطبيب', where: 'بوابة الطبيب (شاشات الاستقبال)', login: 'إيميل وكلمة مرور من الطبيب', screens: 'يوم العمل، شاشة المساعد، المواعيد، الرسائل، المصروفات، التأمين' },
  { slug: 'clinic-owner', role: 'صاحب العيادة', where: 'لوحة العيادة', login: 'الإيميل + كلمة المرور', screens: 'لوحة التحكم، يوم العيادة، الاستقبال، الفواتير، التأمين، الباقات، الإعدادات' },
  { slug: 'receptionist', role: 'موظف الاستقبال', where: 'لوحة العيادة', login: 'الإيميل + كلمة المرور', screens: 'يوم العيادة، الاستقبال، المواعيد' },
  { slug: 'clinic-billing', role: 'موظف الحسابات', where: 'لوحة العيادة', login: 'الإيميل + كلمة المرور', screens: 'يوم العيادة، الفواتير، ملخص اليوم، التأمين' },
  { slug: 'lab', role: 'المعمل ومركز الأشعة', where: 'لوحة المعمل', login: 'الإيميل + كلمة المرور', screens: 'الطلبات الواردة، رفع النتائج' },
  { slug: 'pharmacy', role: 'الصيدلية', where: 'لوحة الصيدلية', login: 'الإيميل + كلمة المرور', screens: 'الوصفات الواردة، الأدوية' },
  { slug: 'icu', role: 'منسّق العناية المركزة', where: 'لوحة العناية (بالإنجليزي)', login: 'الإيميل + كلمة المرور', screens: 'ICU Beds، Transfers' },
];

const plain = (s: string) => s.replace(/\*\*|\[\[|\]\]/g, '').replace(/\{\{[^|]+\|([^}]+)\}\}/g, '$1');

/** One search entry per guide section and per FAQ question. */
export function searchEntries(): SearchEntry[] {
  return ROLES.flatMap((r) => [
    ...r.sections.map((s) => ({
      href: `/ar/docs/${r.slug}#${s.id}`,
      role: r.name,
      icon: s.icon,
      title: plain(s.title),
      text: plain([
        s.summary ?? '',
        ...s.blocks.flatMap((b) =>
          b.type === 'steps' ? b.items.map((i) => i.title)
          : b.type === 'p' ? [b.text]
          : b.type === 'table' ? [b.caption ?? '', ...b.rows.map((row) => row[0] ?? '')]
          : b.type === 'cards' ? b.items.map((i) => i.title)
          : b.type === 'callout' ? [b.title ?? '', b.text]
          : b.type === 'checklist' || b.type === 'list' ? b.items
          : []),
      ].join(' ')),
    })),
    ...r.faq.map((f) => ({
      href: `/ar/docs/${r.slug}#faq`,
      role: r.name,
      icon: '❓',
      title: f.q,
      text: plain(f.a),
    })),
  ]);
}

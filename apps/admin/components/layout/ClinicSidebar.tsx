'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AdminRole } from '@/lib/auth/types';
import { signOutHere } from '@/lib/auth/sign-out';
import FacilitySwitcher from './FacilitySwitcher';

interface ClinicSidebarProps {
  name: string;
  role: AdminRole;
  collapsed: boolean;
  onToggle: () => void;
  bookingMode?: string;
  /** Set when this login is also a doctor's. */
  doctorPortalUrl?: string | null;
}

interface ClinicNavItem {
  label: string;
  href: string;
  icon: string;
  roles: string[];
  requiresSlots?: boolean; // Only show when booking mode is 'slots_only' or 'both'
  /** Menu group heading; none for the dashboard at the top. */
  group?: ClinicNavGroup;
}

type ClinicNavGroup = 'اليوم' | 'الفلوس' | 'العيادة';
const GROUP_ORDER: Array<ClinicNavGroup | undefined> = [undefined, 'اليوم', 'الفلوس', 'العيادة'];
const MONEY_ROLES = ['clinic_owner', 'clinic_billing', 'platform_admin'];

const CLINIC_NAV_ITEMS: ClinicNavItem[] = [
  {
    label: 'لوحة التحكم',
    href: '/clinic/dashboard',
    icon: '🏥',
    roles: ['clinic_owner', 'platform_admin'],
  },
  {
    label: 'يوم العيادة',
    href: '/clinic/day',
    icon: '🗓️',
    roles: ['clinic_owner', 'clinic_receptionist', 'clinic_billing', 'platform_admin'],
    group: 'اليوم',
  },
  {
    label: 'الاستقبال',
    href: '/clinic/reception',
    icon: '👥',
    roles: ['clinic_owner', 'clinic_receptionist', 'clinic_doctor', 'platform_admin'],
    group: 'اليوم',
  },
  {
    label: 'المواعيد',
    href: '/clinic/appointments',
    icon: '📅',
    roles: ['clinic_owner', 'clinic_receptionist', 'platform_admin'],
    requiresSlots: true,
    group: 'اليوم',
  },
  { label: 'الفواتير', href: '/clinic/billing', icon: '💰', roles: MONEY_ROLES, group: 'الفلوس' },
  // These two had no link anywhere in the panel before.
  { label: 'ملخص اليوم', href: '/clinic/billing/daily', icon: '🧾', roles: MONEY_ROLES, group: 'الفلوس' },
  { label: 'التأمين', href: '/clinic/billing/insurance', icon: '🛡️', roles: MONEY_ROLES, group: 'الفلوس' },
  {
    label: 'الباقات والخصومات',
    href: '/clinic/packages',
    icon: '🎁',
    roles: ['clinic_owner', 'platform_admin'],
    group: 'الفلوس',
  },
  {
    label: 'الإعدادات',
    href: '/clinic/settings',
    icon: '⚙️',
    roles: ['clinic_owner', 'platform_admin'],
    group: 'العيادة',
  },
];

/** The menu item a path belongs to: the longest matching href wins, so
 *  /clinic/billing/daily marks ملخص اليوم and not الفواتير as well. */
function activeHref(pathname: string, items: ClinicNavItem[]): string | null {
  let best: string | null = null;
  for (const item of items) {
    const hit = pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (hit && (!best || item.href.length > best.length)) best = item.href;
  }
  return best;
}

const ROLE_AR: Partial<Record<AdminRole, string>> = {
  clinic_owner: 'صاحب العيادة',
  clinic_receptionist: 'الاستقبال',
  clinic_billing: 'الحسابات',
  clinic_doctor: 'طبيب',
  platform_admin: 'إدارة المنصة',
};

export default function ClinicSidebar({ name, role, collapsed, onToggle, bookingMode, doctorPortalUrl }: ClinicSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    await signOutHere();
    router.push('/login');
  }

  const hasSlots = bookingMode === 'slots_only' || bookingMode === 'both';
  const filteredItems = CLINIC_NAV_ITEMS.filter(
    (item) => item.roles.includes(role) && (!item.requiresSlots || hasSlots)
  );
  const current = activeHref(pathname, filteredItems);

  // Same look as the doctor portal's menu: a white panel, the brand card with
  // who is signed in, soft teal icon tiles, and sign out at the bottom.
  return (
    <aside
      className={`fixed top-0 start-0 z-40 flex h-screen flex-col border-e border-gray-100 bg-white shadow-[0_0_32px_-12px_rgb(13_59_58/0.18)] transition-all duration-300 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      {collapsed ? (
        <button
          type="button"
          onClick={onToggle}
          className="m-2 flex h-12 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow"
          aria-label="افتح القائمة"
          title="افتح القائمة"
        >
          ←
        </button>
      ) : (
        <div className="relative m-3 overflow-hidden rounded-2xl bg-brand-gradient p-5 text-white shadow-glow">
          <div aria-hidden className="pointer-events-none absolute -top-10 end-[-2.5rem] h-28 w-28 rounded-full bg-white/10" />
          <div className="relative">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-white/80">عيادتي</p>
              <button
                type="button"
                onClick={onToggle}
                className="-mt-1 rounded-md px-1 text-white/80 hover:bg-white/15 hover:text-white"
                aria-label="اطوِ القائمة"
                title="اطوِ القائمة"
              >
                {/* The menu sits on the right, so it folds away to the right. */}
                →
              </button>
            </div>
            <Link href="/account" className="mt-1 block text-lg font-bold text-white hover:underline" title="حسابي">
              {name}
            </Link>
            <span className="mt-2 inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-xs font-medium text-white">
              {ROLE_AR[role] ?? role}
            </span>
            <FacilitySwitcher lang="ar" />
          </div>
        </div>
      )}

      <nav className={`flex-1 overflow-y-auto pb-4 ${collapsed ? 'px-2' : 'px-3'}`}>
        {GROUP_ORDER.map((group, gi) => {
          const items = filteredItems.filter((item) => item.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group ?? 'top'} className={gi === 0 ? 'space-y-0.5' : 'mt-3 space-y-0.5'}>
              {group &&
                (collapsed ? (
                  <div aria-hidden className="mx-2 mb-2 border-t border-gray-100" />
                ) : (
                  <p className="px-3 pb-1 text-xs font-semibold text-gray-400">{group}</p>
                ))}
              {items.map((item) => {
                const isActive = item.href === current;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`group flex items-center gap-3 rounded-xl py-2 text-sm font-medium transition-all duration-150 ${
                      collapsed ? 'justify-center px-0' : 'px-3'
                    } ${
                      isActive
                        ? 'bg-teal-50 text-teal-900 shadow-card ring-1 ring-teal-100'
                        : 'text-gray-700 hover:bg-gray-50 hover:text-ink'
                    }`}
                    title={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span
                      aria-hidden
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-base text-teal-700 transition-transform group-hover:scale-105 ${
                        isActive ? 'shadow-sm ring-2 ring-white' : 'opacity-90'
                      }`}
                    >
                      {item.icon}
                    </span>
                    {!collapsed && <span className="flex-1">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className={`space-y-2 border-t border-gray-100 ${collapsed ? 'p-2' : 'p-4'}`}>
        {doctorPortalUrl && (
          <a
            href={doctorPortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-50 px-3 py-2.5 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-100"
            title="بوابة الطبيب"
            aria-label="بوابة الطبيب"
          >
            <span aria-hidden>🩺</span>
            {!collapsed && <span>بوابة الطبيب</span>}
          </a>
        )}
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-50"
          title="تسجيل الخروج"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          {!collapsed && <span>تسجيل الخروج</span>}
        </button>
      </div>
    </aside>
  );
}

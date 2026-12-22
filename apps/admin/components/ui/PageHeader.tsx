import type { ReactNode } from 'react';

/**
 * The page title band of the admin and clinic panels, the same as the doctor portal's
 * PageHeader (apps/web/components/ui/kit.tsx): brand gradient, two soft
 * circles, white title, optional subtitle and an action on the far side.
 */
export default function PageHeader({
  title,
  subtitle,
  icon,
  action,
  className = '',
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`relative mb-6 overflow-hidden rounded-3xl bg-brand-gradient p-6 text-white shadow-raised ${className}`}
    >
      <div aria-hidden className="pointer-events-none absolute -top-20 end-[-4rem] h-56 w-56 rounded-full bg-white/10" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 start-8 h-44 w-44 rounded-full bg-white/10" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-2xl font-bold">
            {icon && <span aria-hidden>{icon}</span>}
            {title}
          </h1>
          {subtitle && <div className="mt-1 max-w-2xl text-sm text-white/85">{subtitle}</div>}
        </div>
        {action && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-3">{action}</div>}
      </div>
    </section>
  );
}

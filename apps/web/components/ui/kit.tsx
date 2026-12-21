/**
 * The shared look (phase one of the colour refresh): build pages from these
 * instead of hand-written class lists, so colour, depth and spacing stay
 * consistent. Colours come from the tokens in tailwind.config.ts.
 *
 * Rules: teal leads, coral appears once where the eye should go, status colours
 * only mean status, and strong red only means danger (use tone="emergency").
 */
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

// ─── Area colours ─────────────────────────────────────────────────────────────

/** Each area of the app keeps one colour: icon tiles, header bands, chart series. */
export type Area = 'day' | 'messages' | 'appointments' | 'patients' | 'money' | 'insurance' | 'reports' | 'settings';

export const AREA: Record<Area, { tile: string; band: string; text: string }> = {
  day: { tile: 'bg-teal-100 text-teal-800', band: 'bg-brand-gradient', text: 'text-teal-700' },
  messages: { tile: 'bg-sky-100 text-sky-800', band: 'bg-gradient-to-br from-sky-700 via-sky-600 to-cyan-500', text: 'text-sky-700' },
  appointments: { tile: 'bg-indigo-100 text-indigo-800', band: 'bg-gradient-to-br from-indigo-700 via-indigo-600 to-sky-500', text: 'text-indigo-700' },
  patients: { tile: 'bg-emerald-100 text-emerald-800', band: 'bg-gradient-to-br from-teal-700 via-emerald-600 to-emerald-500', text: 'text-emerald-700' },
  money: { tile: 'bg-coral-100 text-coral-800', band: 'bg-gradient-to-br from-coral-700 via-coral-600 to-coral-400', text: 'text-coral-700' },
  insurance: { tile: 'bg-violet-100 text-violet-800', band: 'bg-gradient-to-br from-violet-700 via-violet-600 to-fuchsia-500', text: 'text-violet-700' },
  reports: { tile: 'bg-amber-100 text-amber-800', band: 'bg-gradient-to-br from-amber-700 via-amber-600 to-amber-500', text: 'text-amber-700' },
  settings: { tile: 'bg-gray-100 text-gray-700', band: 'bg-gradient-to-br from-gray-700 via-gray-600 to-gray-500', text: 'text-gray-700' },
};

// ─── Buttons ──────────────────────────────────────────────────────────────────

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'onColor';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-teal-600 text-white shadow-glow hover:bg-teal-700',
  accent: 'bg-coral-600 text-white shadow-glow-coral hover:bg-coral-700',
  secondary: 'bg-white text-teal-700 ring-1 ring-inset ring-teal-200 hover:bg-teal-50',
  ghost: 'text-teal-700 hover:bg-teal-50',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  onColor: 'bg-white text-teal-700 shadow-raised hover:bg-teal-50',
};
const SIZE: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-lg',
  md: 'px-4 py-2.5 text-sm rounded-xl',
  lg: 'px-6 py-3 text-base rounded-2xl',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra?: string) {
  return cx(
    'inline-flex items-center justify-center gap-2 font-semibold transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-50',
    VARIANT[variant],
    SIZE[size],
    extra
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; size?: Size }) {
  return <button type="button" className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

// ─── Surfaces ─────────────────────────────────────────────────────────────────

/** A white card lifted off the canvas. `interactive` adds a hover lift. */
export function Card({
  interactive,
  className,
  ...props
}: ComponentProps<'div'> & { interactive?: boolean }) {
  return (
    <div
      className={cx(
        'rounded-3xl bg-white p-5 shadow-card',
        interactive && 'transition hover:-translate-y-0.5 hover:shadow-raised',
        className
      )}
      {...props}
    />
  );
}

/** The coloured band every page opens with: title, a line, key chips, main action. */
export function PageHeader({
  title,
  subtitle,
  icon,
  area = 'day',
  chips,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  area?: Area;
  chips?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cx(
        'relative overflow-hidden rounded-3xl p-6 text-white shadow-raised',
        AREA[area].band,
        className
      )}
    >
      <div className="pointer-events-none absolute -top-20 end-[-4rem] h-56 w-56 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-24 start-8 h-44 w-44 rounded-full bg-white/10" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            {icon && <span aria-hidden>{icon}</span>}
            {title}
          </h1>
          {subtitle && <p className="mt-1 max-w-2xl text-sm text-white/85">{subtitle}</p>}
          {chips && <div className="mt-4 flex flex-wrap gap-2 text-sm">{chips}</div>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </section>
  );
}

/** A small glassy pill for use on a PageHeader band. */
export function HeaderChip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'accent' }) {
  return (
    <span
      className={cx(
        'rounded-full px-3 py-1 font-semibold backdrop-blur',
        tone === 'accent' ? 'bg-coral-500/90 text-white' : 'bg-white/15'
      )}
    >
      {children}
    </span>
  );
}

// ─── Data ─────────────────────────────────────────────────────────────────────

const STAT_TONE = {
  teal: 'text-teal-700',
  coral: 'text-coral-700',
  sky: 'text-sky-700',
  violet: 'text-violet-700',
  amber: 'text-amber-700',
  emerald: 'text-emerald-700',
  rose: 'text-rose-700',
  gray: 'text-gray-800',
} as const;

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = 'teal',
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: keyof typeof STAT_TONE;
  className?: string;
}) {
  return (
    <div className={cx('rounded-2xl bg-white p-4 shadow-card', className)}>
      <div className="flex items-center justify-between gap-2 text-sm text-gray-600">
        <span>{label}</span>
        {icon && <span aria-hidden>{icon}</span>}
      </div>
      <p className={cx('mt-1 text-2xl font-bold tabular-nums', STAT_TONE[tone])}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

const BADGE = {
  brand: 'bg-teal-100 text-teal-800',
  accent: 'bg-coral-100 text-coral-800',
  info: 'bg-sky-100 text-sky-800',
  success: 'bg-emerald-100 text-emerald-800',
  warning: 'bg-amber-100 text-amber-900',
  error: 'bg-rose-100 text-rose-800',
  neutral: 'bg-gray-100 text-gray-700',
  emergency: 'bg-red-600 text-white',
} as const;

export function Badge({ tone = 'brand', className, children }: { tone?: keyof typeof BADGE; className?: string; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', BADGE[tone], className)}>
      {children}
    </span>
  );
}

/** An icon (emoji or SVG) on a tinted square in its area's colour. */
export function IconTile({ area = 'day', size = 'md', children }: { area?: Area; size?: 'sm' | 'md' | 'lg'; children: ReactNode }) {
  const box = size === 'sm' ? 'h-8 w-8 rounded-lg text-base' : size === 'lg' ? 'h-14 w-14 rounded-2xl text-2xl' : 'h-10 w-10 rounded-xl text-lg';
  return (
    <span aria-hidden className={cx('inline-flex shrink-0 items-center justify-center', box, AREA[area].tile)}>
      {children}
    </span>
  );
}

// ─── States ───────────────────────────────────────────────────────────────────

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-teal-200 bg-teal-50/60 px-6 py-10 text-center">
      {icon && <p className="mb-3 text-4xl" aria-hidden>{icon}</p>}
      <p className="text-lg font-bold text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-gray-600">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden />;
}

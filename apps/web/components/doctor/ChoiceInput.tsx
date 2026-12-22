'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAX_CHOICE_LENGTH, type Choice, type ChoiceKind } from '@/lib/doctor/choices/kinds';
import { normalise, readyChoices, searchChoices } from '@/lib/doctor/choices/lists';
import { removeChoice, saveChoice, useMyChoices } from '@/lib/doctor/choices/my-choices-client';

/**
 * A text field that offers ready choices. Pick one, or type anything; what you
 * type can be kept in "my list" with one tap and is offered first next time.
 *
 * - `side` is the language this field is written in.
 * - `pair` is the same detail in the other language: picking fills both, and
 *   typing over a picked choice clears the other side so the two never disagree.
 * - `multiline` fields collect several choices, one per line.
 */

type Side = 'ar' | 'en';

interface Props {
  kind: ChoiceKind;
  side: Side;
  /** Language of the portal, for the list's own words. */
  lang: Side;
  value: string;
  onChange: (value: string) => void;
  pair?: string;
  onPairChange?: (value: string) => void;
  /** After a choice is picked. */
  onPick?: (choice: Choice) => void;
  /** Offered above the ready list, e.g. the strengths of the chosen medicine. */
  suggested?: { title: string; choices: Choice[] };
  multiline?: boolean;
  /** Picking calls onPick only; the field is an "add" box, not a value. */
  addOnly?: boolean;
  /** Leave out "add to my list", e.g. a clinical list on a page assistants use too. */
  noSave?: boolean;
  /** Open only from the arrow (chat boxes). */
  arrowOnly?: boolean;
  id?: string;
  dir?: 'rtl' | 'ltr' | 'auto';
  className?: string;
  wrapperClassName?: string;
  placeholder?: string;
  ariaLabel?: string;
  required?: boolean;
  maxLength?: number;
  rows?: number;
  autoFocus?: boolean;
  onBlur?: () => void;
  /** Enter with nothing highlighted (Shift+Enter stays a new line). */
  onEnter?: () => void;
}

const T = {
  open: { ar: 'اعرض الاختيارات', en: 'Show choices' },
  mine: { ar: 'قايمتي', en: 'My list' },
  ready: { ar: 'اختيارات جاهزة', en: 'Ready choices' },
  add: { ar: 'ضيف لقايمتي', en: 'Add to my list' },
  remove: { ar: 'شيل من قايمتي', en: 'Remove from my list' },
  typeOwn: { ar: 'اختار أو اكتب اللي إنت عايزه', en: 'Pick one, or type your own' },
} as const;

const MAX_SHOWN = 80;

/** "Label:" choices are finished by hand, so the cursor stays on their line. */
const openEnded = (s: string) => s.endsWith(':');

export default function ChoiceInput({
  kind, side, lang, value, onChange, pair, onPairChange, onPick, suggested, multiline, addOnly, noSave, arrowOnly,
  id, dir, className = '', wrapperClassName = '', placeholder, ariaLabel, required, maxLength, rows, autoFocus, onBlur, onEnter,
}: Props) {
  const other: Side = side === 'ar' ? 'en' : 'ar';
  const { available, choices: mineAll } = useMyChoices();
  const [open, setOpen] = useState(false);
  /** False right after opening: show everything, not only what matches the text already there. */
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState('');
  const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();

  const lines = value.split('\n');
  const current = multiline ? (lines[lines.length - 1] ?? '') : value;
  const query = typing ? current : '';

  const mine = useMemo(() => mineAll.filter((c) => c.kind === kind), [mineAll, kind]);
  const ready = readyChoices(kind);
  const key = (c: Choice) => normalise(c[side] || c[other]);

  const groups = useMemo(() => {
    const used = new Set(multiline ? value.split('\n').map(normalise) : []);
    const seen = new Set<string>();
    const pass = (list: Choice[]) =>
      searchChoices(list, query).filter((c) => {
        const k = normalise(c[side] || c[other]);
        if (!k || seen.has(k) || used.has(k)) return false;
        seen.add(k);
        return true;
      });
    const out = [
      { title: T.mine[lang], list: pass(mine) },
      ...(suggested && suggested.choices.length > 0 ? [{ title: suggested.title, list: pass(suggested.choices) }] : []),
      { title: T.ready[lang], list: pass(ready).slice(0, MAX_SHOWN) },
    ];
    return out.filter((g) => g.list.length > 0);
  }, [mine, ready, suggested, query, value, multiline, side, other, lang]);
  const flat = groups.flatMap((g) => g.list);

  const typed = current.replace(/\s+/g, ' ').trim();
  const known = [...mine, ...ready, ...(suggested?.choices ?? [])];
  const canAdd =
    !noSave && available && typed.length > 1 && typed.length <= MAX_CHOICE_LENGTH && !known.some((c) => normalise(c[side]) === normalise(typed));
  const showPanel = open && (flat.length > 0 || canAdd || !!error);

  const place = useCallback(() => {
    const r = field.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 220 && above > below;
    setBox({
      left: r.left,
      width: r.width,
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      maxHeight: Math.min(320, Math.max(140, up ? above : below)),
    });
  }, []);

  useLayoutEffect(() => {
    if (!showPanel) return;
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [showPanel, place, value]);

  useEffect(() => {
    if (active >= 0) panel.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const show = () => {
    setTyping(false);
    setActive(-1);
    setError('');
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
    setActive(-1);
  };

  const change = (next: string) => {
    // The other language came from the same choice; it no longer says the same thing.
    if (!multiline && pair && onPairChange && next !== value && known.some((c) => c[side] === value && c[other] === pair)) onPairChange('');
    onChange(next);
    setTyping(true);
    setActive(-1);
    setError('');
    if (!arrowOnly) setOpen(true);
  };

  const addLine = (text: string, line: string, replaceLast: boolean) => {
    const kept = text.split('\n');
    if (replaceLast || !(kept[kept.length - 1] ?? '').trim()) kept.pop();
    return [...kept, line].join('\n');
  };

  const pick = (c: Choice) => {
    const text = c[side] || c[other];
    if (!addOnly) {
      if (multiline) {
        // Mid-word: the pick finishes the line being typed. Otherwise it is a new line.
        const next = addLine(value, text, typing && typed !== '');
        onChange(openEnded(text) ? `${next} ` : next);
        if (onPairChange && c[other]) onPairChange(addLine(pair ?? '', c[other], false));
      } else {
        onChange(text);
        onPairChange?.(c[other]);
      }
    }
    onPick?.(c);
    setTyping(false);
    setActive(-1);
    if (!multiline || openEnded(text)) hide();
    field.current?.focus();
  };

  const add = async () => {
    const other_ = !multiline && pair ? pair.replace(/\s+/g, ' ').trim() : '';
    const choice = { ar: '', en: '', [side]: typed, [other]: other_ } as { ar: string; en: string };
    const failed = await saveChoice(kind, choice, lang);
    if (failed) return setError(failed);
    if (addOnly) onPick?.(choice);
    hide();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' && (open || !multiline)) {
      e.preventDefault();
      if (!open) return show();
      setActive((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp' && open && active >= 0) {
      e.preventDefault();
      setActive((i) => i - 1);
    } else if (e.key === 'Enter' && open && active >= 0 && flat[active]) {
      e.preventDefault();
      pick(flat[active]);
    } else if (e.key === 'Enter' && onEnter && !e.shiftKey) {
      e.preventDefault();
      hide();
      onEnter();
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      hide();
    }
  };

  const shared = {
    ref: field,
    id,
    value,
    dir,
    placeholder,
    required,
    maxLength,
    autoFocus,
    role: 'combobox',
    'aria-label': ariaLabel,
    'aria-expanded': showPanel,
    'aria-controls': listId,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant': active >= 0 ? `${listId}-${active}` : undefined,
    autoComplete: 'off',
    onFocus: () => {
      if (!arrowOnly) show();
    },
    onClick: () => {
      if (!arrowOnly && !open) show();
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.target.value),
    onKeyDown,
    onBlur: () => {
      hide();
      onBlur?.();
      // Typed exactly what is on the list: fill in the other language too.
      const match = !multiline && pair === '' && onPairChange ? known.find((c) => c[other] && normalise(c[side]) === normalise(value)) : undefined;
      if (match) {
        onPairChange?.(match[other]);
        onPick?.(match);
      }
    },
  };

  const rtl = dir === 'rtl' || (dir !== 'ltr' && lang === 'ar');
  let i = -1;
  return (
    <span className={`relative block ${wrapperClassName}`} dir={dir === 'auto' ? undefined : dir}>
      {multiline ? (
        <textarea {...shared} rows={rows} className={`${className} w-full pe-9`} />
      ) : (
        <input {...shared} type="text" className={`${className} w-full pe-9`} />
      )}
      <button
        type="button"
        tabIndex={-1}
        aria-label={T.open[lang]}
        title={T.open[lang]}
        onMouseDown={(e) => {
          e.preventDefault();
          if (open) return hide();
          field.current?.focus();
          show();
        }}
        // Physical sides: these fields sit in containers of the opposite direction.
        style={rtl ? { left: 4, right: 'auto' } : { right: 4, left: 'auto' }}
        className={`absolute flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-teal-700 ${multiline ? 'top-1.5' : 'top-1/2 -translate-y-1/2'}`}
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 7.5 5 5 5-5" />
        </svg>
      </button>

      {showPanel &&
        box &&
        createPortal(
          <div
            ref={panel}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            style={{ position: 'fixed', ...box }}
            // Keep the field focused: a click in the list must not close it first.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
            className="z-[90] flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-sm shadow-raised"
          >
            <div id={listId} role="listbox" aria-label={ariaLabel ?? placeholder} className="min-h-0 flex-1 overflow-y-auto py-1">
              {groups.map((g) => (
                <div key={g.title} role="group" aria-label={g.title}>
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold text-gray-500">{g.title}</p>
                  {g.list.map((c) => {
                    i += 1;
                    const at = i;
                    const second = [c[side] ? c[other] : '', c.hint].filter((x): x is string => !!x && x !== c[side]);
                    return (
                      <div
                        key={c.id ?? `${key(c)}-${at}`}
                        id={`${listId}-${at}`}
                        data-i={at}
                        role="option"
                        aria-selected={at === active}
                        onClick={() => pick(c)}
                        className={`flex cursor-pointer items-center gap-2 px-3 py-2 ${at === active ? 'bg-teal-50' : 'hover:bg-gray-50'}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-gray-900"><bdi>{c[side] || c[other]}</bdi></span>
                          {second.length > 0 && (
                            <span className="block truncate text-xs text-gray-500">
                              {second.map((x, n) => (
                                <span key={x}>{n > 0 && ' · '}<bdi>{x}</bdi></span>
                              ))}
                            </span>
                          )}
                        </span>
                        {c.id && (
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label={`${T.remove[lang]}: ${c[side] || c[other]}`}
                            title={T.remove[lang]}
                            onClick={(e) => {
                              e.stopPropagation();
                              void removeChoice(c.id!);
                            }}
                            className="rounded px-1.5 text-gray-400 hover:text-rose-700"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="shrink-0 border-t border-gray-100 px-3 py-2">
              {error ? (
                <p className="text-xs text-rose-700">{error}</p>
              ) : canAdd ? (
                <button type="button" tabIndex={-1} onClick={() => void add()} className="w-full text-start text-sm font-semibold text-teal-700">
                  + {T.add[lang]}: <bdi>{typed}</bdi>
                </button>
              ) : (
                <p className="text-xs text-gray-500">{T.typeOwn[lang]}</p>
              )}
            </div>
          </div>,
          document.body
        )}
    </span>
  );
}

/** One-tap values for number fields (follow-up, sick leave). */
export function QuickPicks<V extends string | number>({ options, value, onPick }: { options: { value: V; label: string }[]; value: V | null; onPick: (v: V) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onPick(o.value)}
          className={`rounded-full border px-3 py-1 text-xs transition-colors ${
            o.value === value ? 'border-teal-600 bg-teal-50 font-semibold text-teal-800' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

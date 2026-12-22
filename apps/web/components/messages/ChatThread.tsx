'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import ChoiceInput from '@/components/doctor/ChoiceInput';

/**
 * One doctor–patient conversation: bubbles, day separators, a composer, and a
 * quiet poll for new messages while the tab is visible. Used by the doctor's
 * inbox and the patient's messages page; `side` says which bubbles are "mine".
 */

export interface ChatMessage {
  id: string;
  sender: 'doctor' | 'assistant' | 'patient';
  sender_name: string | null;
  body: string;
  created_at: string;
}

interface ThreadMeta {
  status: 'open' | 'closed';
  /** When the other side last read the conversation. */
  other_read_at: string | null;
  /** Why the patient can't write, when it isn't the doctor closing this one. */
  closed_note?: string | null;
}

const POLL_MS = 5_000;
const MAX = 2000;

const T = {
  placeholder:  { ar: 'اكتب رسالتك...', en: 'Write a message...' },
  send:         { ar: 'إرسال', en: 'Send' },
  seen:         { ar: 'اتقرت', en: 'Seen' },
  sent:         { ar: 'اتبعتت', en: 'Sent' },
  today:        { ar: 'النهارده', en: 'Today' },
  yesterday:    { ar: 'امبارح', en: 'Yesterday' },
  empty:        { ar: 'ابدأ المحادثة برسالة 👋', en: 'Start the conversation with a message 👋' },
  closedDoctor: { ar: 'المحادثة مقفولة — المريض يقدر يقراها بس مش يرد.', en: 'Closed — the patient can read but not reply.' },
  closedPatient:{ ar: 'الدكتور قفل المحادثة دي. لو محتاج حاجة احجز معاد أو كلّم العيادة.', en: 'The doctor closed this conversation. Book a visit or call the clinic if you need anything.' },
  failed:       { ar: 'الرسالة متبعتتش. حاول تاني.', en: 'Message not sent. Try again.' },
  loading:      { ar: 'جاري التحميل...', en: 'Loading...' },
  hint:         { ar: 'Enter للإرسال · Shift+Enter لسطر جديد', en: 'Enter to send · Shift+Enter for a new line' },
} as const;

const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG', en: 'en-GB' };

function dayKey(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(iso));
}

export default function ChatThread({
  lang,
  endpoint,
  side,
  normalize,
  onActivity,
}: {
  lang: Lang;
  /** e.g. /api/doctor/messages/<id> */
  endpoint: string;
  side: 'doctor' | 'patient';
  /** Pulls the meta out of the endpoint's GET payload. */
  normalize: (payload: unknown) => { meta: ThreadMeta; messages: ChatMessage[] };
  /** Called after a send or when new messages arrive (to refresh the list). */
  onActivity?: () => void;
}) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [meta, setMeta] = useState<ThreadMeta>({ status: 'open', other_read_at: null });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastAt = useRef<string | null>(null);
  // Kept in refs so a parent re-render doesn't restart the conversation.
  const activity = useRef(onActivity);
  activity.current = onActivity;
  const normalizeRef = useRef(normalize);
  normalizeRef.current = normalize;

  const mine = useCallback((m: ChatMessage) => (side === 'patient' ? m.sender === 'patient' : m.sender !== 'patient'), [side]);

  const load = useCallback(
    async (incremental: boolean) => {
      try {
        const url = new URL(endpoint, window.location.origin);
        url.searchParams.set('locale', lang);
        if (incremental && lastAt.current) url.searchParams.set('after', lastAt.current);
        const res = await fetch(url.toString(), { cache: 'no-store' });
        if (!res.ok) return;
        const { meta: m, messages: fresh } = normalizeRef.current(await res.json());
        setMeta(m);
        if (!incremental) {
          setMessages(fresh);
        } else if (fresh.length) {
          setMessages((prev) => {
            const seen = new Set((prev ?? []).map((x) => x.id));
            return [...(prev ?? []), ...fresh.filter((x) => !seen.has(x.id))];
          });
          activity.current?.();
        }
        const newest = fresh[fresh.length - 1]?.created_at;
        if (newest) lastAt.current = newest;
      } catch {
        /* offline — the next poll retries */
      }
    },
    [endpoint, lang]
  );

  useEffect(() => {
    lastAt.current = null;
    atBottom.current = true;
    setMessages(null);
    load(false);
    const timer = setInterval(() => document.visibilityState === 'visible' && load(true), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Stay pinned to the newest message unless the reader scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, locale: lang }),
      });
      const data = (await res.json()) as { message?: ChatMessage; error?: string };
      if (!res.ok || !data.message) {
        setError(data.error ?? t('failed'));
        return;
      }
      setDraft('');
      atBottom.current = true;
      setMessages((prev) => [...(prev ?? []), data.message!]);
      lastAt.current = data.message.created_at;
      activity.current?.();
    } catch {
      setError(t('failed'));
    } finally {
      setSending(false);
    }
  }

  const closedForMe = side === 'patient' && meta.status === 'closed';
  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(NUM_LOCALE[lang], { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
  const fmtDay = (iso: string) => {
    const key = dayKey(iso);
    const today = dayKey(new Date().toISOString());
    const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
    if (key === today) return t('today');
    if (key === yesterday) return t('yesterday');
    return new Date(iso).toLocaleDateString(NUM_LOCALE[lang], { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' });
  };
  const lastMine = [...(messages ?? [])].reverse().find(mine);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 min-h-0 overflow-y-auto bg-[radial-gradient(circle_at_top,_#f0fdfa,_#f8fafc_60%)] px-3 py-4 sm:px-6"
      >
        {messages === null ? (
          <p className="py-10 text-center text-sm text-slate-500">{t('loading')}</p>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-slate-500">{t('empty')}</p>
        ) : (
          <ol className="space-y-1.5">
            {messages.map((m, i) => {
              const own = mine(m);
              const prev = messages[i - 1];
              const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
              const grouped = !!prev && !newDay && mine(prev) === own && prev.sender === m.sender;
              return (
                <li key={m.id}>
                  {newDay && (
                    <div className="my-3 flex justify-center">
                      <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-slate-500 shadow-sm ring-1 ring-slate-200">
                        {fmtDay(m.created_at)}
                      </span>
                    </div>
                  )}
                  <div className={`flex ${own ? 'justify-end' : 'justify-start'} ${grouped ? '' : 'pt-1.5'}`}>
                    <div
                      className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-sm ${
                        own
                          ? 'bg-gradient-to-br from-teal-600 to-emerald-600 text-white rounded-ee-md'
                          : 'bg-white text-slate-900 ring-1 ring-slate-200 rounded-es-md'
                      }`}
                    >
                      {!grouped && m.sender === 'assistant' && m.sender_name && (
                        <p className={`mb-0.5 text-xs font-semibold ${own ? 'text-teal-50' : 'text-teal-700'}`}>{m.sender_name}</p>
                      )}
                      <p className="whitespace-pre-wrap break-words leading-relaxed" dir="auto">
                        {m.body}
                      </p>
                      <p className={`mt-1 text-[11px] ${own ? 'text-teal-50/80' : 'text-slate-400'}`}>
                        {fmtTime(m.created_at)}
                        {own && m.id === lastMine?.id && (
                          <span className="ms-1.5">
                            {meta.other_read_at && meta.other_read_at >= m.created_at ? `✓✓ ${t('seen')}` : `✓ ${t('sent')}`}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {meta.status === 'closed' && (
        <p className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
          {side === 'doctor' ? t('closedDoctor') : meta.closed_note || t('closedPatient')}
        </p>
      )}

      {!closedForMe && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="border-t border-slate-200 bg-white p-3"
        >
          {error && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
          <div className="flex items-end gap-2">
            {side === 'doctor' ? (
              <ChoiceInput
                kind="message"
                side={lang}
                lang={lang}
                multiline
                arrowOnly
                value={draft}
                onChange={(v) => setDraft(v.slice(0, MAX))}
                onEnter={send}
                rows={Math.min(5, Math.max(1, draft.split('\n').length))}
                placeholder={t('placeholder')}
                dir="auto"
                wrapperClassName="min-w-0 flex-1"
                className="block min-h-[44px] w-full resize-none rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            ) : (
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, MAX))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={Math.min(5, Math.max(1, draft.split('\n').length))}
                placeholder={t('placeholder')}
                dir="auto"
                className="min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            )}
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="h-11 shrink-0 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-500 px-5 font-semibold text-white shadow-md shadow-teal-700/20 transition active:scale-95 disabled:opacity-50"
            >
              {t('send')}
            </button>
          </div>
          <p className="mt-1.5 hidden text-[11px] text-slate-400 sm:block">
            {t('hint')}
            {draft.length > MAX - 200 && <span className="ms-2 text-amber-700">{draft.length}/{MAX}</span>}
          </p>
        </form>
      )}
    </div>
  );
}

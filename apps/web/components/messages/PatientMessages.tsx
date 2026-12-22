'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Lang } from '@triaji/shared/i18n';
import ChatThread, { type ChatMessage } from './ChatThread';

/**
 * The patient's messages with their doctors. Signed-in only (patient cookie).
 * `?doctor=<id>` opens that doctor's conversation, or a composer to start one.
 */

interface DoctorRef { name_ar: string | null; name_en: string | null; title_ar: string | null }
interface ThreadItem {
  id: string;
  doctor_id: string;
  doctor: DoctorRef;
  status: 'open' | 'closed';
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender: 'doctor' | 'assistant' | 'patient' | null;
  unread: number;
}
interface StartItem { doctor_id: string; doctor: DoctorRef }

const T = {
  title:     { ar: 'رسائلي', en: 'My messages' },
  subtitle:  { ar: 'اسأل دكتورك عن العلاج أو النتايج أو المتابعة.', en: 'Ask your doctor about treatment, results or follow-up.' },
  emergency: {
    ar: '⚠️ الرسائل مش للطوارئ. لو حالتك عاجلة اتصل بالإسعاف ١٢٣ أو روح أقرب طوارئ.',
    en: '⚠️ Messages are not for emergencies. If it is urgent, call an ambulance (123) or go to the nearest emergency room.',
  },
  conversations: { ar: 'محادثاتك', en: 'Your conversations' },
  startWith: { ar: 'ابعت لدكتور حجزت معاه', en: 'Message a doctor you booked with' },
  none: {
    ar: 'لسه مفيش رسايل. المراسلة بتتفتح مع الدكتور بعد ما تحجز معاه.',
    en: 'No messages yet. Messaging opens with a doctor once you have booked with them.',
  },
  you:       { ar: 'إنت: ', en: 'You: ' },
  back:      { ar: 'رجوع', en: 'Back' },
  first:     { ar: 'اكتب سؤالك للدكتور...', en: 'Write your question to the doctor...' },
  send:      { ar: 'إرسال', en: 'Send' },
  signIn:    { ar: 'سجّل دخولك عشان تشوف رسايلك', en: 'Sign in to see your messages' },
  signInBtn: { ar: 'تسجيل الدخول', en: 'Sign in' },
  closedTag: { ar: 'مقفولة', en: 'Closed' },
  failed:    { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  doctor:    { ar: 'د.', en: 'Dr.' },
  appts:     { ar: 'مواعيدي', en: 'My appointments' },
} as const;

const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG', en: 'en-GB' };

function normalizePatient(payload: unknown) {
  const p = payload as {
    thread: { status: 'open' | 'closed'; doctor_read_at: string | null; closed_note?: string | null };
    messages: (ChatMessage & { mine: boolean })[];
  };
  return {
    meta: { status: p.thread.status, other_read_at: p.thread.doctor_read_at, closed_note: p.thread.closed_note ?? null },
    messages: p.messages,
  };
}

export default function PatientMessages({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const wanted = useSearchParams()?.get('doctor') ?? null;
  const [threads, setThreads] = useState<ThreadItem[] | null>(null);
  const [starts, setStarts] = useState<StartItem[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [composeFor, setComposeFor] = useState<StartItem | null>(null);

  const doctorName = (d: DoctorRef) => (lang === 'en' ? d.name_en || d.name_ar : d.name_ar || d.name_en) ?? '';

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/patient/messages?locale=${lang}`, { cache: 'no-store' });
      if (res.status === 401) return setSignedOut(true);
      if (!res.ok) return;
      const data = (await res.json()) as { threads: ThreadItem[]; doctors: StartItem[] };
      setThreads(data.threads);
      setStarts(data.doctors);
      return data;
    } catch {
      /* keep the last list */
    }
  }, [lang]);

  useEffect(() => {
    load().then((data) => {
      if (!data || !wanted) return;
      const existing = data.threads.find((x) => x.doctor_id === wanted);
      if (existing) setActiveId(existing.id);
      else {
        const start = data.doctors.find((d) => d.doctor_id === wanted);
        if (start) setComposeFor(start);
      }
    });
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 20_000);
    return () => clearInterval(timer);
  }, [load, wanted]);

  const active = threads?.find((x) => x.id === activeId) ?? null;

  if (signedOut) {
    return (
      <main dir={dir} className="min-h-screen bg-slate-50">
        <Hero title={t('title')} subtitle={t('subtitle')} />
        <div className="relative mx-auto -mt-10 max-w-md px-4">
          <div className="rounded-3xl bg-white p-8 text-center shadow-xl shadow-teal-900/10">
            <p className="text-lg font-semibold text-slate-800">{t('signIn')}</p>
            <a
              href={`/${lang}/login`}
              className="mt-5 inline-block rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-500 px-6 py-3 font-bold text-white shadow-lg shadow-teal-700/20"
            >
              {t('signInBtn')}
            </a>
          </div>
        </div>
      </main>
    );
  }

  const inConversation = !!active || !!composeFor;

  return (
    <main dir={dir} className="min-h-screen bg-slate-50">
      <Hero title={t('title')} subtitle={t('subtitle')} link={{ href: `/${lang}/appointments`, label: t('appts') }} />
      <div className="relative mx-auto -mt-10 max-w-5xl px-4 pb-10">
        <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 ring-1 ring-rose-100">{t('emergency')}</p>
        <div className="grid h-[calc(100vh-16rem)] min-h-[460px] overflow-hidden rounded-3xl bg-white shadow-xl shadow-teal-900/5 ring-1 ring-slate-200 md:grid-cols-[300px_1fr]">
          <aside className={`min-h-0 flex-col overflow-y-auto md:flex md:border-e md:border-slate-200 ${inConversation ? 'hidden' : 'flex'}`}>
            {threads === null ? (
              <div className="space-y-3 p-4">
                {[1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />)}
              </div>
            ) : (
              <>
                {threads.length > 0 && <p className="px-4 pt-4 text-xs font-bold uppercase tracking-wide text-slate-400">{t('conversations')}</p>}
                <ul>
                  {threads.map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setComposeFor(null);
                          setActiveId(x.id);
                          setThreads((prev) => prev?.map((y) => (y.id === x.id ? { ...y, unread: 0 } : y)) ?? prev);
                        }}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-start ${x.id === activeId ? 'bg-teal-50' : 'hover:bg-slate-50'}`}
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-600 to-emerald-500 text-lg text-white" aria-hidden>
                          🩺
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate ${x.unread ? 'font-bold' : 'font-semibold'} text-slate-900`}>
                            {t('doctor')} {doctorName(x.doctor)}
                          </span>
                          <span className={`block truncate text-sm ${x.unread ? 'text-slate-900' : 'text-slate-500'}`}>
                            {x.last_sender === 'patient' ? t('you') : ''}
                            {x.last_message_preview}
                          </span>
                        </span>
                        {x.unread > 0 ? (
                          <span className="rounded-full bg-teal-600 px-2 py-0.5 text-xs font-bold text-white">{x.unread.toLocaleString(NUM_LOCALE[lang])}</span>
                        ) : x.status === 'closed' ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{t('closedTag')}</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
                {starts.length > 0 && (
                  <>
                    <p className="px-4 pt-4 text-xs font-bold uppercase tracking-wide text-slate-400">{t('startWith')}</p>
                    <ul className="pb-3">
                      {starts.map((d) => (
                        <li key={d.doctor_id}>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveId(null);
                              setComposeFor(d);
                            }}
                            className={`flex w-full items-center gap-3 px-4 py-2.5 text-start ${composeFor?.doctor_id === d.doctor_id ? 'bg-teal-50' : 'hover:bg-slate-50'}`}
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-200" aria-hidden>
                              ✉️
                            </span>
                            <span className="truncate font-medium text-slate-800">
                              {t('doctor')} {doctorName(d.doctor)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {threads.length === 0 && starts.length === 0 && <p className="p-6 text-center text-slate-500">{t('none')}</p>}
              </>
            )}
          </aside>

          <section className={`min-h-0 flex-col ${inConversation ? 'flex' : 'hidden md:flex'}`}>
            {active ? (
              <>
                <ConversationHeader
                  name={`${t('doctor')} ${doctorName(active.doctor)}`}
                  title={lang === 'ar' ? active.doctor.title_ar : null}
                  back={t('back')}
                  lang={lang}
                  onBack={() => setActiveId(null)}
                />
                <div className="min-h-0 flex-1">
                  <ChatThread
                    key={active.id}
                    lang={lang}
                    endpoint={`/api/patient/messages/${active.id}`}
                    side="patient"
                    normalize={normalizePatient}
                    onActivity={load}
                  />
                </div>
              </>
            ) : composeFor ? (
              <>
                <ConversationHeader
                  name={`${t('doctor')} ${doctorName(composeFor.doctor)}`}
                  title={lang === 'ar' ? composeFor.doctor.title_ar : null}
                  back={t('back')}
                  lang={lang}
                  onBack={() => setComposeFor(null)}
                />
                <FirstMessage
                  lang={lang}
                  doctorId={composeFor.doctor_id}
                  placeholder={t('first')}
                  sendLabel={t('send')}
                  failed={t('failed')}
                  onSent={async (threadId) => {
                    setComposeFor(null);
                    await load();
                    setActiveId(threadId);
                  }}
                />
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-slate-400">
                <span className="text-5xl" aria-hidden>💬</span>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function Hero({ title, subtitle, link }: { title: string; subtitle: string; link?: { href: string; label: string } }) {
  return (
    <header className="relative overflow-hidden bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-500 text-white">
      <div className="absolute -top-24 -end-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" aria-hidden />
      <div className="relative mx-auto flex max-w-5xl items-start justify-between gap-4 px-4 pt-8 pb-16">
        <div>
          <h1 className="text-3xl font-extrabold">💬 {title}</h1>
          <p className="mt-1 text-teal-50">{subtitle}</p>
        </div>
        {link && (
          <a href={link.href} className="shrink-0 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25">
            {link.label}
          </a>
        )}
      </div>
    </header>
  );
}

function ConversationHeader({
  name,
  title,
  back,
  lang,
  onBack,
}: {
  name: string;
  title: string | null;
  back: string;
  lang: Lang;
  onBack: () => void;
}) {
  return (
    <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
      <button type="button" onClick={onBack} className="text-sm font-semibold text-teal-700 md:hidden">
        {lang === 'ar' ? '→' : '←'} {back}
      </button>
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-teal-600 to-emerald-500 text-white" aria-hidden>
        🩺
      </span>
      <div className="min-w-0">
        <p className="truncate font-bold text-slate-900">{name}</p>
        {title && <p className="truncate text-xs text-slate-500">{title}</p>}
      </div>
    </header>
  );
}

function FirstMessage({
  lang,
  doctorId,
  placeholder,
  sendLabel,
  failed,
  onSent,
}: {
  lang: Lang;
  doctorId: string;
  placeholder: string;
  sendLabel: string;
  failed: string;
  onSent: (threadId: string) => void;
}) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/patient/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctor_id: doctorId, body, locale: lang }),
      });
      const data = (await res.json()) as { thread_id?: string; error?: string };
      if (!res.ok || !data.thread_id) {
        setError(data.error ?? failed);
        return;
      }
      onSent(data.thread_id);
    } catch {
      setError(failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="flex flex-1 flex-col justify-end gap-3 bg-[radial-gradient(circle_at_top,_#f0fdfa,_#f8fafc_60%)] p-4">
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      <textarea
        autoFocus
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, 2000))}
        rows={4}
        dir="auto"
        placeholder={placeholder}
        className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
      />
      <button
        type="submit"
        disabled={busy || !body.trim()}
        className="self-end rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-500 px-6 py-2.5 font-semibold text-white shadow-md shadow-teal-700/20 disabled:opacity-50"
      >
        {sendLabel}
      </button>
    </form>
  );
}

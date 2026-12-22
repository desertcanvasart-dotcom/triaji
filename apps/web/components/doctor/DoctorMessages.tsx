'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import ChatThread, { type ChatMessage } from '@/components/messages/ChatThread';
import ChatSettingsCard from '@/components/doctor/ChatSettingsCard';
import { avatarClass, initials } from '@/lib/ui/avatar';
import ChoiceInput from './ChoiceInput';

/**
 * Doctor inbox: conversations on one side, the open conversation on the other
 * (one at a time on a phone). The doctor and their assistants share it.
 */

interface ThreadItem {
  id: string;
  patient_name: string | null;
  patient_phone: string;
  status: 'open' | 'closed';
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender: 'doctor' | 'assistant' | 'patient' | null;
  unread: number;
}

interface Contact {
  patient_id: string;
  name: string | null;
  phone: string;
  last_visit: string | null;
  followed: boolean;
}

const T = {
  title:       { ar: 'الرسائل', en: 'Messages' },
  subtitle:    { ar: 'كلّم مرضاك بأمان من غير ما تدّي رقمك الشخصي.', en: 'Talk to your patients safely, without giving out your own number.' },
  newChat:     { ar: '+ رسالة جديدة', en: '+ New message' },
  search:      { ar: 'دوّر بالاسم...', en: 'Search by name...' },
  empty:       { ar: 'لسه مفيش رسايل.', en: 'No messages yet.' },
  emptyHint:   { ar: 'ابدأ محادثة مع مريض حجز معاك، والمرضى كمان يقدروا يبعتولك من حسابهم.', en: 'Start a conversation with a patient who booked with you — patients can also message you from their account.' },
  pick:        { ar: 'اختار محادثة من القايمة', en: 'Pick a conversation' },
  you:         { ar: 'إنت: ', en: 'You: ' },
  close:       { ar: 'قفل المحادثة', en: 'Close conversation' },
  reopen:      { ar: 'افتح المحادثة تاني', en: 'Reopen' },
  closedTag:   { ar: 'مقفولة', en: 'Closed' },
  back:        { ar: 'رجوع', en: 'Back' },
  whoTitle:    { ar: 'تبعت لمين؟', en: 'Who to message?' },
  whoHint:     { ar: 'المرضى اللي حجزوا معاك في آخر سنة أو اللي بتتابعهم.', en: 'Patients who booked with you in the last year, or who you follow.' },
  searchWho:   { ar: 'الاسم أو آخر أرقام الموبايل', en: 'Name or last digits of the phone' },
  noContacts:  { ar: 'مفيش مرضى بالاسم ده.', en: 'No patients match.' },
  followed:    { ar: 'متابَع', en: 'Followed' },
  lastVisit:   { ar: 'آخر حجز', en: 'Last booking' },
  firstMsg:    { ar: 'اكتب أول رسالة...', en: 'Write the first message...' },
  send:        { ar: 'إرسال', en: 'Send' },
  cancel:      { ar: 'إلغاء', en: 'Cancel' },
  notReady:    { ar: 'خدمة الرسائل محتاجة تحديث لقاعدة البيانات قبل ما تشتغل.', en: 'Messaging needs a database update before it can be used.' },
  failed:      { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  safety: {
    ar: 'الرسائل مش للطوارئ. المريض بيشوف تنبيه إنه يتصل بالإسعاف (١٢٣) في الحالات العاجلة.',
    en: 'Messages are not for emergencies. Patients are told to call an ambulance (123) for urgent cases.',
  },
} as const;

const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG', en: 'en-GB' };

function normalizeDoctor(payload: unknown) {
  const p = payload as {
    thread: { status: 'open' | 'closed'; patient_read_at: string | null };
    messages: ChatMessage[];
  };
  return { meta: { status: p.thread.status, other_read_at: p.thread.patient_read_at }, messages: p.messages };
}

export default function DoctorMessages({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [threads, setThreads] = useState<ThreadItem[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [picking, setPicking] = useState(false);
  const [preselect, setPreselect] = useState<string | null>(null);
  const [error, setError] = useState('');

  // "Message this patient" links from other pages arrive as ?patient=<id>.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('patient');
    if (!id) return;
    setPreselect(id);
    setPicking(true);
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const loadThreads = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/messages?locale=${lang}`, { cache: 'no-store' });
      const data = (await res.json()) as { threads?: ThreadItem[]; available?: boolean };
      if (!res.ok) return;
      setAvailable(data.available !== false);
      setThreads(data.threads ?? []);
    } catch {
      /* keep the last list */
    }
  }, [lang]);

  useEffect(() => {
    loadThreads();
    const timer = setInterval(() => document.visibilityState === 'visible' && loadThreads(), 20_000);
    return () => clearInterval(timer);
  }, [loadThreads]);

  // Opening a conversation clears its unread count on the server; mirror it here.
  useEffect(() => {
    if (!activeId) return;
    setThreads((prev) => prev?.map((x) => (x.id === activeId ? { ...x, unread: 0 } : x)) ?? prev);
  }, [activeId]);

  const active = threads?.find((x) => x.id === activeId) ?? null;

  async function setStatus(status: 'open' | 'closed') {
    if (!active) return;
    setError('');
    const res = await fetch(`/api/doctor/messages/${active.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, locale: lang }),
    });
    if (!res.ok) setError(t('failed'));
    await loadThreads();
  }

  const shown = (threads ?? []).filter(
    (x) => !filter.trim() || (x.patient_name ?? '').toLowerCase().includes(filter.trim().toLowerCase())
  );
  const when = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    const sameDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d) ===
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    return sameDay
      ? d.toLocaleTimeString(NUM_LOCALE[lang], { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString(NUM_LOCALE[lang], { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-['']">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><span aria-hidden>💬</span>{t('title')}</h1>
          <p className="text-sm text-white/85">{t('subtitle')}</p>
        </div>
        <button
          type="button"
          disabled={!available}
          onClick={() => setPicking(true)}
          className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-sky-700 shadow-sm hover:bg-sky-50 disabled:opacity-50"
        >
          {t('newChat')}
        </button>
      </div>

      {available && <ChatSettingsCard lang={lang} />}
      {!available && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t('notReady')}</p>}
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <div className="grid h-[calc(100vh-14rem)] min-h-[480px] overflow-hidden rounded-2xl bg-white md:grid-cols-[320px_1fr] shadow-card">
        {/* List */}
        <aside className={`flex min-h-0 flex-col border-gray-200 md:border-e ${activeId ? 'hidden md:flex' : 'flex'}`}>
          <div className="border-b border-gray-100 p-3">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t('search')}
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:border-teal-500 focus:bg-white focus:outline-none"
            />
          </div>
          <ul className="flex-1 overflow-y-auto">
            {threads === null ? (
              [1, 2, 3].map((i) => <li key={i} className="m-3 h-14 animate-pulse rounded-xl bg-gray-100" />)
            ) : shown.length === 0 ? (
              <li className="p-6 text-center">
                <p className="font-semibold text-gray-700">{t('empty')}</p>
                <p className="mt-1 text-sm text-gray-500">{t('emptyHint')}</p>
              </li>
            ) : (
              shown.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(x.id)}
                    className={`flex w-full items-center gap-3 px-3 py-3 text-start transition-colors ${
                      x.id === activeId ? 'bg-teal-50' : 'hover:bg-gray-50'
                    }`}
                  >
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${avatarClass(x.id)}`}>
                      {initials(x.patient_name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className={`truncate ${x.unread ? 'font-bold text-gray-900' : 'font-semibold text-gray-800'}`}>
                          {x.patient_name ?? x.patient_phone}
                        </span>
                        <span className="shrink-0 text-xs text-gray-400">{when(x.last_message_at)}</span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${x.unread ? 'text-gray-900' : 'text-gray-500'}`}>
                          {x.last_sender && x.last_sender !== 'patient' ? t('you') : ''}
                          {x.last_message_preview}
                        </span>
                        {x.unread > 0 ? (
                          <span className="shrink-0 rounded-full bg-teal-600 px-2 py-0.5 text-xs font-bold text-white">
                            {x.unread.toLocaleString(NUM_LOCALE[lang])}
                          </span>
                        ) : x.status === 'closed' ? (
                          <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">{t('closedTag')}</span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <p className="border-t border-gray-100 p-3 text-[11px] leading-relaxed text-gray-400">{t('safety')}</p>
        </aside>

        {/* Conversation */}
        <section className={`min-h-0 flex-col ${activeId ? 'flex' : 'hidden md:flex'}`}>
          {active ? (
            <>
              <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
                <button type="button" onClick={() => setActiveId(null)} className="text-sm font-semibold text-teal-700 md:hidden">
                  {lang === 'ar' ? '→' : '←'} {t('back')}
                </button>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${avatarClass(active.id)}`}>
                  {initials(active.patient_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-gray-900">{active.patient_name ?? active.patient_phone}</p>
                  <p className="text-xs text-gray-500" dir="ltr">
                    {active.patient_phone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatus(active.status === 'open' ? 'closed' : 'open')}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  {active.status === 'open' ? t('close') : t('reopen')}
                </button>
              </header>
              <div className="min-h-0 flex-1">
                <ChatThread
                  key={active.id}
                  lang={lang}
                  endpoint={`/api/doctor/messages/${active.id}`}
                  side="doctor"
                  normalize={normalizeDoctor}
                  onActivity={loadThreads}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-gray-500">
              <span className="text-5xl" aria-hidden>💬</span>
              <p>{t('pick')}</p>
            </div>
          )}
        </section>
      </div>

      {picking && (
        <NewConversation
          lang={lang}
          preselect={preselect}
          onClose={() => {
            setPicking(false);
            setPreselect(null);
          }}
          onStarted={async (id) => {
            setPicking(false);
            setPreselect(null);
            await loadThreads();
            setActiveId(id);
          }}
        />
      )}
    </div>
  );
}

function NewConversation({
  lang,
  preselect,
  onClose,
  onStarted,
}: {
  lang: Lang;
  preselect: string | null;
  onClose: () => void;
  onStarted: (threadId: string) => void;
}) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [q, setQ] = useState('');
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [chosen, setChosen] = useState<Contact | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!preselect) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/doctor/messages/contacts?locale=${lang}&patient=${encodeURIComponent(preselect)}`, { cache: 'no-store' });
        const data = (await res.json()) as { contacts?: Contact[] };
        if (alive && data.contacts?.[0]) setChosen(data.contacts[0]);
      } catch {
        /* fall back to the search list */
      }
    })();
    return () => {
      alive = false;
    };
  }, [preselect, lang]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/doctor/messages/contacts?locale=${lang}&q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        const data = (await res.json()) as { contacts?: Contact[] };
        setContacts(data.contacts ?? []);
      } catch {
        setContacts([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, lang]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen || !body.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/doctor/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient_id: chosen.patient_id, body, locale: lang }),
      });
      const data = (await res.json()) as { thread_id?: string; error?: string };
      if (!res.ok || !data.thread_id) {
        setError(data.error ?? t('failed'));
        return;
      }
      onStarted(data.thread_id);
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-teal-950/50 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-500 px-5 py-4 text-white">
          <h2 className="text-lg font-bold">{t('whoTitle')}</h2>
          <p className="text-sm text-teal-50">{t('whoHint')}</p>
        </div>
        {chosen ? (
          <form onSubmit={start} className="space-y-3 p-5">
            <div className="flex items-center gap-3 rounded-2xl bg-teal-50 p-3">
              <span className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${avatarClass(chosen.patient_id)}`}>
                {initials(chosen.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-gray-900">{chosen.name}</p>
                <p className="text-xs text-gray-500" dir="ltr">{chosen.phone}</p>
              </div>
              <button type="button" onClick={() => setChosen(null)} className="text-xs font-semibold text-teal-700">
                {t('back')}
              </button>
            </div>
            <ChoiceInput
              kind="message"
              side={lang}
              lang={lang}
              multiline
              arrowOnly
              autoFocus
              value={body}
              onChange={(v) => setBody(v.slice(0, 2000))}
              rows={4}
              dir="auto"
              placeholder={t('firstMsg')}
              className="w-full rounded-2xl border border-gray-300 px-4 py-3 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700">
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={busy || !body.trim()}
                className="rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {t('send')}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col p-5">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('searchWho')}
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 focus:border-teal-500 focus:outline-none"
            />
            <ul className="mt-3 min-h-[200px] flex-1 overflow-y-auto">
              {contacts === null ? (
                <li className="h-12 animate-pulse rounded-xl bg-gray-100" />
              ) : contacts.length === 0 ? (
                <li className="py-8 text-center text-sm text-gray-500">{t('noContacts')}</li>
              ) : (
                contacts.map((c) => (
                  <li key={c.patient_id}>
                    <button
                      type="button"
                      onClick={() => setChosen(c)}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start hover:bg-teal-50"
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarClass(c.patient_id)}`}>
                        {initials(c.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-gray-900">{c.name ?? c.phone}</span>
                        <span className="block text-xs text-gray-500">
                          <span dir="ltr">{c.phone}</span>
                          {c.last_visit && ` · ${t('lastVisit')} ${c.last_visit}`}
                        </span>
                      </span>
                      {c.followed && (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">{t('followed')}</span>
                      )}
                    </button>
                  </li>
                ))
              )}
            </ul>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={onClose} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700">
                {t('cancel')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

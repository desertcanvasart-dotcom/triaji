"use client";

import { placeQuery, storedWorkPlace, useWorkPlace } from "@/lib/doctor/work-place-client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Lang } from "@triaji/shared/i18n";
import { formatSlotClock } from "@/lib/slots";
import { normalizePatientPhone } from "@triaji/shared/constants/phone";
import ChoiceInput from "./ChoiceInput";

/**
 * Assistant screen: a full-screen front desk for a reception tablet. The big
 * number in the room, today's queue, and large buttons to check in, add a
 * walk-in, call next, call again (re-sends the "your turn" WhatsApp), finish
 * and mark a no-show. Same data and actions as the Today page; no money shown.
 */

type RowState =
  | "expected"
  | "waiting"
  | "called"
  | "completed"
  | "no_show"
  | "cancelled"
  | "left";

interface Row {
  key: string;
  queue_id: string | null;
  booking_id: string | null;
  queue_number: number | null;
  appointment_datetime: string | null;
  appointment_type: "in_person" | "telehealth";
  patient_name: string | null;
  state: RowState;
}

interface TodayData {
  doctor_name_ar: string;
  has_clinic: boolean;
  rows: Row[];
}

type Action =
  "check_in" | "walk_in" | "call_next" | "call" | "complete" | "no_show";

const REFRESH_MS = 5_000;

const T = {
  title: { ar: "شاشة المساعد", en: "Assistant screen" },
  inRoom: { ar: "داخل الكشف الآن", en: "In the room now" },
  nobody: { ar: "مفيش حد جوّه", en: "Nobody in the room" },
  next: { ar: "التالي", en: "Next" },
  noNext: { ar: "مفيش حد مستني", en: "Nobody waiting" },
  callNext: { ar: "نداء التالي", en: "Call next" },
  callAgain: { ar: "نداء تاني", en: "Call again" },
  done: { ar: "تم الكشف", en: "Done" },
  checkIn: { ar: "تسجيل حضور", en: "Check in" },
  call: { ar: "نداء", en: "Call" },
  noShow: { ar: "لم يحضر", en: "No-show" },
  addWalkIn: { ar: "+ مريض بدون حجز", en: "+ Walk-in" },
  name: { ar: "اسم المريض", en: "Patient name" },
  phone: { ar: "الموبايل", en: "Mobile" },
  complaint: { ar: "الشكوى (اختياري)", en: "Complaint (optional)" },
  add: { ar: "إضافة للطابور", en: "Add to queue" },
  cancel: { ar: "إلغاء", en: "Cancel" },
  queue: { ar: "طابور النهارده", en: "Today's queue" },
  empty: { ar: "لسه مفيش مرضى النهارده", en: "No patients yet today" },
  exit: { ar: "خروج", en: "Exit" },
  fullscreen: { ar: "ملء الشاشة", en: "Full screen" },
  noClinic: {
    ar: "اربط عيادتك من الإعدادات عشان تستخدم الطابور.",
    en: "Link your clinic in Settings to use the queue.",
  },
  loadFailed: { ar: "تعذّر تحميل الطابور", en: "Could not load the queue" },
  failed: {
    ar: "حصل خطأ، حاول تاني",
    en: "Something went wrong, please try again",
  },
  phoneInvalid: {
    ar: "اكتب رقم موبايل صحيح (مثال: 01012345678)",
    en: "Enter a valid mobile (e.g. 01012345678)",
  },
  confirmNoShow: {
    ar: "تأكيد: المريض ده محضرش؟",
    en: "Mark this patient as a no-show?",
  },
  called: { ar: "تم النداء على رقم", en: "Called number" },
  registered: { ar: "اتسجّل — رقمه", en: "Registered — number" },
  patient: { ar: "مريض", en: "Patient" },
} as const;

const STATE: Record<RowState, { ar: string; en: string; className: string }> = {
  expected: {
    ar: "لسه مجاش",
    en: "Expected",
    className: "bg-slate-500/30 text-slate-200",
  },
  waiting: {
    ar: "في الانتظار",
    en: "Waiting",
    className: "bg-amber-400/20 text-amber-200",
  },
  called: {
    ar: "داخل الكشف",
    en: "In the room",
    className: "bg-amber-400 text-gray-900",
  },
  completed: {
    ar: "تم الكشف",
    en: "Seen",
    className: "bg-emerald-500/20 text-emerald-200",
  },
  no_show: {
    ar: "لم يحضر",
    en: "No-show",
    className: "bg-rose-500/20 text-rose-200",
  },
  cancelled: {
    ar: "ملغي",
    en: "Cancelled",
    className: "bg-rose-500/20 text-rose-200",
  },
  left: { ar: "مشي", en: "Left", className: "bg-slate-500/30 text-slate-300" },
};

// Waiting first in queue order, then the ones still expected, then the finished.
const ORDER: Record<RowState, number> = {
  called: 0,
  waiting: 1,
  expected: 2,
  completed: 3,
  no_show: 4,
  left: 4,
  cancelled: 5,
};

export default function AssistantScreen({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [data, setData] = useState<TodayData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    tone: "ok" | "error";
  } | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkIn, setWalkIn] = useState({ name: "", phone: "", complaint: "" });
  const [now, setNow] = useState(() => new Date());

  // "I'm at": the clinic this device works at today (stage D).
  const workPlace = useWorkPlace();

  // Only the newest request may fill the screen: after a clinic switch (or on
  // first load) an older answer can arrive last, for the wrong clinic.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const res = await fetch(`/api/doctor/today?locale=${lang}${placeQuery(workPlace)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error();
      const next = (await res.json()) as TodayData;
      if (mine !== latest.current) return;
      setData(next);
      setLoadError(false);
    } catch {
      if (mine === latest.current) setLoadError(true);
    }
  }, [lang, workPlace]);

  useEffect(() => {
    void load();
    const poll = setInterval(load, REFRESH_MS);
    const clock = setInterval(() => setNow(new Date()), 15_000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [load]);

  // A message shows for a few seconds, then clears itself.
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 5_000);
    return () => clearTimeout(timer);
  }, [message]);

  async function run(
    action: Action,
    payload: Record<string, unknown> = {},
    busyKey: string = action,
  ) {
    setBusy(busyKey);
    setMessage(null);
    try {
      const res = await fetch("/api/doctor/today", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, locale: lang, location_id: storedWorkPlace() ?? undefined, ...payload }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        entry?: { queue_number?: number };
      };
      if (!res.ok || !result.success) {
        setMessage({ text: result.error ?? t("failed"), tone: "error" });
        return null;
      }
      await load();
      return result;
    } catch {
      setMessage({ text: t("failed"), tone: "error" });
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function callNext() {
    const result = await run("call_next");
    if (result?.entry?.queue_number != null)
      setMessage({
        text: `${t("called")} ${result.entry.queue_number}`,
        tone: "ok",
      });
  }

  async function checkIn(row: Row) {
    const result = await run(
      "check_in",
      { booking_id: row.booking_id },
      row.key,
    );
    if (result?.entry?.queue_number != null)
      setMessage({
        text: `${t("registered")} ${result.entry.queue_number}`,
        tone: "ok",
      });
  }

  function noShow(row: Row) {
    if (!window.confirm(t("confirmNoShow"))) return;
    void run(
      "no_show",
      { queue_id: row.queue_id, booking_id: row.booking_id },
      row.key,
    );
  }

  async function submitWalkIn(e: React.FormEvent) {
    e.preventDefault();
    const phone = normalizePatientPhone(walkIn.phone);
    if (!phone) {
      setMessage({ text: t("phoneInvalid"), tone: "error" });
      return;
    }
    const result = await run("walk_in", {
      patient_name: walkIn.name,
      patient_phone: phone,
      chief_complaint: walkIn.complaint,
    });
    if (result) {
      setWalkIn({ name: "", phone: "", complaint: "" });
      setWalkInOpen(false);
      if (result.entry?.queue_number != null)
        setMessage({
          text: `${t("registered")} ${result.entry.queue_number}`,
          tone: "ok",
        });
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement
        .requestFullscreen?.()
        .catch(() => undefined);
  }

  const rows = (data?.rows ?? [])
    .filter((r) => r.appointment_type === "in_person" || r.state !== "expected")
    .slice()
    .sort(
      (a, b) =>
        ORDER[a.state] - ORDER[b.state] ||
        (a.queue_number ?? Infinity) - (b.queue_number ?? Infinity),
    );
  const current = rows.find((r) => r.state === "called") ?? null;
  const waiting = rows.filter((r) => r.state === "waiting");
  const next = waiting[0] ?? null;
  const isBusy = busy !== null;
  const time = now.toLocaleTimeString(
    lang === "ar" ? "ar-EG-u-nu-latn" : "en-US",
    { hour: "numeric", minute: "2-digit" },
  );

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      lang={lang}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white"
    >
      {/* Top bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="text-base font-bold">{t("title")}</p>
          {data?.doctor_name_ar && (
            <p className="truncate text-xs text-white/60">
              {data.doctor_name_ar}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold tabular-nums">{time}</span>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="hidden rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20 sm:inline-block"
          >
            ⛶ {t("fullscreen")}
          </button>
          <Link
            href={`/${lang}/doctor/today`}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20"
          >
            {t("exit")}
          </Link>
        </div>
      </header>

      {message && (
        <div
          role="status"
          className={`mx-4 mt-3 rounded-xl px-4 py-2.5 text-sm font-medium sm:mx-6 ${
            message.tone === "ok"
              ? "bg-emerald-500/20 text-emerald-100"
              : "bg-rose-500/25 text-rose-100"
          }`}
        >
          {message.text}
        </div>
      )}

      {loadError && !data ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-rose-200">
          {t("loadFailed")}
        </div>
      ) : data && !data.has_clinic ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-white/70">
          {t("noClinic")}
        </div>
      ) : (
        <div className="grid flex-1 gap-4 overflow-y-auto p-4 sm:p-6 lg:grid-cols-[3fr_2fr] lg:overflow-hidden">
          {/* Who is in the room, and the buttons */}
          <section className="flex flex-col rounded-3xl bg-white/5 p-6 text-center ring-1 ring-white/10 lg:min-h-0 lg:overflow-y-auto">
            {/* Centred while it fits; scrolls when the walk-in form makes it taller. */}
            <div className="my-auto flex w-full flex-col items-center">
              <p className="text-sm font-semibold text-amber-300">
                {t("inRoom")}
              </p>
              <p
                className="mt-2 text-8xl font-black leading-none text-amber-300 tabular-nums sm:text-9xl"
                dir="ltr"
              >
                {current?.queue_number ?? "—"}
              </p>
              <p className="mt-4 text-2xl font-bold sm:text-3xl">
                {current ? (current.patient_name ?? t("patient")) : t("nobody")}
              </p>
              <p className="mt-3 text-sm text-white/60">
                {next ? (
                  <>
                    {t("next")}:{" "}
                    <span className="font-semibold text-white" dir="ltr">
                      #{next.queue_number}
                    </span>{" "}
                    {next.patient_name ?? t("patient")}
                  </>
                ) : (
                  t("noNext")
                )}
              </p>

              <div className="mt-6 grid w-full max-w-xl grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void callNext()}
                  disabled={isBusy || waiting.length === 0}
                  className="col-span-2 rounded-2xl bg-amber-400 px-6 py-5 text-xl font-black text-gray-900 shadow-lg transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ⏭ {t("callNext")}
                  {waiting.length > 0 ? ` (${waiting.length})` : ""}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    current &&
                    void run(
                      "call",
                      { queue_id: current.queue_id },
                      current.key,
                    )
                  }
                  disabled={isBusy || !current?.queue_id}
                  className="rounded-2xl bg-white/10 px-4 py-4 text-base font-bold ring-1 ring-white/20 transition-colors hover:bg-white/20 disabled:opacity-40"
                >
                  🔔 {t("callAgain")}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    current &&
                    void run(
                      "complete",
                      {
                        queue_id: current.queue_id,
                        booking_id: current.booking_id,
                      },
                      current.key,
                    )
                  }
                  disabled={isBusy || !current}
                  className="rounded-2xl bg-emerald-500 px-4 py-4 text-base font-bold text-white transition-colors hover:bg-emerald-400 disabled:opacity-40"
                >
                  ✓ {t("done")}
                </button>
                <button
                  type="button"
                  onClick={() => setWalkInOpen((v) => !v)}
                  className="col-span-2 rounded-2xl bg-indigo-500 px-4 py-4 text-base font-bold text-white transition-colors hover:bg-indigo-400"
                >
                  {t("addWalkIn")}
                </button>
              </div>

              {walkInOpen && (
                <form
                  onSubmit={submitWalkIn}
                  className="mt-4 grid w-full max-w-xl gap-2 text-start"
                >
                  <input
                    required
                    value={walkIn.name}
                    onChange={(e) =>
                      setWalkIn((w) => ({ ...w, name: e.target.value }))
                    }
                    placeholder={t("name")}
                    className="rounded-xl bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-400"
                  />
                  <input
                    required
                    inputMode="tel"
                    dir="ltr"
                    value={walkIn.phone}
                    onChange={(e) =>
                      setWalkIn((w) => ({ ...w, phone: e.target.value }))
                    }
                    placeholder={t("phone")}
                    className="rounded-xl bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-400 text-end"
                  />
                  <ChoiceInput
                    kind="complaint"
                    side={lang}
                    lang={lang}
                    value={walkIn.complaint}
                    onChange={(v) => setWalkIn((w) => ({ ...w, complaint: v }))}
                    placeholder={t("complaint")}
                    className="w-full rounded-xl bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-400"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="flex-1 rounded-xl bg-indigo-500 px-4 py-3 font-bold hover:bg-indigo-400 disabled:opacity-50"
                    >
                      {t("add")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWalkInOpen(false)}
                      className="rounded-xl bg-white/10 px-4 py-3 font-medium hover:bg-white/20"
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>

          {/* Today's queue */}
          <section className="flex flex-col rounded-3xl bg-white/5 ring-1 ring-white/10 lg:min-h-0">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <p className="font-bold">{t("queue")}</p>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs tabular-nums">
                {rows.length}
              </span>
            </div>
            <ul className="flex-1 divide-y divide-white/5 lg:min-h-0 lg:overflow-y-auto">
              {rows.length === 0 && (
                <li className="p-6 text-center text-sm text-white/50">
                  {t("empty")}
                </li>
              )}
              {rows.map((row) => {
                const state = STATE[row.state];
                return (
                  <li
                    key={row.key}
                    className={`flex items-center gap-3 px-4 py-3 ${row.state === "called" ? "bg-amber-400/10" : ""}`}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold tabular-nums"
                      dir="ltr"
                    >
                      {row.queue_number ?? "—"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {row.patient_name ?? t("patient")}
                      </p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-white/50">
                        {row.appointment_datetime && (
                          <span dir="ltr">
                            {formatSlotClock(
                              row.appointment_datetime,
                              lang === "ar" ? "ar-EG-u-nu-latn" : "en-US",
                            )}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 font-medium ${state.className}`}
                        >
                          {state[lang]}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {row.state === "expected" && row.booking_id && (
                        <button
                          type="button"
                          onClick={() => void checkIn(row)}
                          disabled={isBusy}
                          className="rounded-lg bg-teal-500 px-3 py-2 text-xs font-bold hover:bg-teal-400 disabled:opacity-50"
                        >
                          {t("checkIn")}
                        </button>
                      )}
                      {row.state === "waiting" && row.queue_id && (
                        <button
                          type="button"
                          onClick={() =>
                            void run(
                              "call",
                              { queue_id: row.queue_id },
                              row.key,
                            )
                          }
                          disabled={isBusy}
                          className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-gray-900 hover:bg-amber-300 disabled:opacity-50"
                        >
                          {t("call")}
                        </button>
                      )}
                      {(row.state === "expected" ||
                        row.state === "waiting") && (
                        <button
                          type="button"
                          onClick={() => noShow(row)}
                          disabled={isBusy}
                          className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/20 disabled:opacity-50"
                        >
                          {t("noShow")}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import {
  IT,
  InsuranceCollections,
  InsuranceInsurers,
  InsuranceReport,
  Modal,
  Notice,
  RangePicker,
  Tile,
  cairoToday,
  filterCls,
  inputCls,
  presetRange,
  useFmt,
  useInsurers,
  type InsurerOption,
} from './InsuranceExtras';
import ChoiceInput from './ChoiceInput';

/**
 * Insurer collections (migration 088): what insurers owe on each invoice's
 * insurance share, what they paid and rejected, and a report per insurer.
 * Doctor only.
 */

const T = {
  title: { ar: 'التأمين', en: 'Insurance' },
  subtitle: {
    ar: 'تابع حصة التأمين في كل فاتورة لحد ما تتحصّل: المطالبات، التحصيلات من الشركات، والمرفوض.',
    en: 'Follow the insurance share of every invoice until it is collected: claims, payments from insurers, and rejections.',
  },
  tabClaims: { ar: 'المطالبات', en: 'Claims' },
  tabCollections: { ar: 'التحصيلات', en: 'Collections' },
  tabReport: { ar: 'تقرير الشركات', en: 'Per-insurer report' },
  tabInsurers: { ar: 'الشركات', en: 'Insurers' },
  open: { ar: 'المستحق حالياً', en: 'Still owed' },
  byDate: { ar: 'حسب التاريخ', en: 'By date' },
  allInsurers: { ar: 'كل الشركات', en: 'All insurers' },
  noInsurer: { ar: 'بدون شركة', en: 'No insurer' },
  status: { ar: 'الحالة', en: 'Status' },
  anyStatus: { ar: 'كل الحالات', en: 'Any status' },
  overdue: { ar: 'متأخرة', en: 'Overdue' },
  share: { ar: 'حصة التأمين', en: 'Insurer share' },
  collected: { ar: 'المحصّل', en: 'Collected' },
  rejected: { ar: 'المرفوض', en: 'Rejected' },
  outstanding: { ar: 'المتبقي', en: 'Outstanding' },
  ofWhichOverdue: { ar: 'منه متأخر', en: 'of which overdue' },
  claimsWord: { ar: 'مطالبة', en: 'claims' },
  invoice: { ar: 'الفاتورة', en: 'Invoice' },
  patient: { ar: 'المريض', en: 'Patient' },
  days: { ar: 'يوم', en: 'days' },
  download: { ar: 'تنزيل كجدول (CSV)', en: 'Download as a sheet (CSV)' },
  empty: { ar: 'مفيش مطالبات هنا.', en: 'No claims here.' },
  unassignedHint: {
    ar: 'فيه مطالبات من غير شركة تأمين — اختار الشركة عشان تقدر تسجّل تحصيلها.',
    en: 'Some claims have no insurer yet — pick one so their payments can be recorded.',
  },
  selected: { ar: 'مختارة', en: 'selected' },
  markSent: { ar: 'اتبعتت للشركة في', en: 'Sent to the insurer on' },
  apply: { ar: 'تطبيق', en: 'Apply' },
  assign: { ar: 'اربطها بشركة', en: 'Give them an insurer' },
  done: { ar: 'اتحدّثت', en: 'Updated' },
  skipped: { ar: 'اتسابت (عليها تحصيلات أو من غير شركة)', en: 'left as they were (paid already, or no insurer)' },
  editTitle: { ar: 'المطالبة', en: 'Claim' },
  claimRef: { ar: 'رقم المطالبة / الموافقة', en: 'Claim / approval no.' },
  submittedOn: { ar: 'تاريخ الإرسال للشركة', en: 'Sent to the insurer on' },
  notSent: { ar: 'لسه متبعتتش', en: 'Not sent yet' },
  rejectAmt: { ar: 'المبلغ المرفوض (ج.م)', en: 'Amount rejected (EGP)' },
  rejectWhy: { ar: 'سبب الرفض', en: 'Reason for rejection' },
  lockedInsurer: { ar: 'الشركة ثابتة لأن عليها تحصيلات.', en: 'The insurer is fixed because payments are recorded against it.' },
  edit: { ar: 'تعديل', en: 'Edit' },
};

type ClaimStatusKey = 'unassigned' | 'pending' | 'submitted' | 'partial' | 'paid' | 'rejected';
const STATUS: Record<ClaimStatusKey, { ar: string; en: string; cls: string }> = {
  unassigned: { ar: 'بدون شركة', en: 'No insurer', cls: 'bg-gray-100 text-gray-600' },
  pending: { ar: 'لم تُرسل', en: 'Not sent', cls: 'bg-slate-100 text-slate-700' },
  submitted: { ar: 'مُرسلة', en: 'Submitted', cls: 'bg-sky-100 text-sky-700' },
  partial: { ar: 'محصّلة جزئياً', en: 'Part paid', cls: 'bg-amber-100 text-amber-800' },
  paid: { ar: 'محصّلة', en: 'Paid', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { ar: 'مرفوضة', en: 'Rejected', cls: 'bg-rose-100 text-rose-700' },
};

type Tab = 'claims' | 'collections' | 'report' | 'insurers';

export default function DoctorInsurance({ lang }: { lang: Lang }) {
  const isRtl = lang === 'ar';
  const [tab, setTab] = useState<Tab>('claims');
  const { insurers, reload } = useInsurers(lang);
  // Bumped when payments or insurers change, so the claims tab re-reads.
  const [version, setVersion] = useState(0);
  const changed = () => {
    reload();
    setVersion((v) => v + 1);
  };

  const tabs: [Tab, string][] = [
    ['claims', T.tabClaims[lang]],
    ['collections', T.tabCollections[lang]],
    ['report', T.tabReport[lang]],
    ['insurers', T.tabInsurers[lang]],
  ];

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6 font-cairo">
      <div className="no-print">
        <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-[''] mb-2">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><span aria-hidden>🛡️</span>{T.title[lang]}</h1>
          <p className="mt-1 text-sm text-white/85">{T.subtitle[lang]}</p>
        </div>
        <div className="mt-5 flex gap-1 border-b border-gray-200 overflow-x-auto" role="tablist">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                tab === key ? 'border-teal-600 text-teal-600' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'claims' && <ClaimsTab key={version} lang={lang} insurers={insurers} />}
      {tab === 'collections' && <InsuranceCollections lang={lang} insurers={insurers} onChanged={changed} />}
      {tab === 'report' && <InsuranceReport lang={lang} />}
      {tab === 'insurers' && <InsuranceInsurers lang={lang} onChanged={changed} />}
    </div>
  );
}

interface Claim {
  id: string;
  invoice_number: string;
  invoice_date: string;
  patient_name: string;
  insurer_id: string | null;
  insurer_name: string | null;
  claim_ref: string | null;
  submitted_on: string | null;
  covered: number;
  paid: number;
  rejected: number;
  reject_reason: string | null;
  outstanding: number;
  status: ClaimStatusKey;
  age_days: number;
  overdue: boolean;
}

interface Listing {
  available: boolean;
  has_profile: boolean;
  items: Claim[];
  totals: { claims: number; covered_egp: number; paid_egp: number; rejected_egp: number; outstanding_egp: number; overdue_egp: number };
}

function ClaimsTab({ lang, insurers }: { lang: Lang; insurers: InsurerOption[] }) {
  const { money, dayLabel, count, send } = useFmt(lang);
  const t = (k: keyof typeof T) => T[k][lang];
  const [scope, setScope] = useState<'open' | 'period'>('open');
  const [range, setRange] = useState(() => presetRange('thisMonth'));
  const [insurer, setInsurer] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sentOn, setSentOn] = useState(cairoToday());
  const [assignTo, setAssignTo] = useState('');
  const [edit, setEdit] = useState<Claim | null>(null);

  const query =
    `scope=${scope}` +
    (scope === 'period' ? `&from=${range.from}&to=${range.to}` : '') +
    (insurer ? `&insurer=${insurer}` : '') +
    (status ? `&status=${status}` : '') +
    `&locale=${lang}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/doctor/insurer-claims?${query}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? IT.failed[lang]);
      else {
        setData(json as Listing);
        setPicked(new Set());
      }
    } catch {
      setError(IT.failed[lang]);
    } finally {
      setLoading(false);
    }
  }, [query, lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function bulk(body: Record<string, unknown>) {
    setNotice('');
    const r = await send('/api/doctor/insurer-claims', 'PATCH', { ids: [...picked], ...body });
    if (r.error) {
      setError(r.error);
      return;
    }
    const updated = Number(r.json.updated ?? 0);
    const skipped = Number(r.json.skipped ?? 0);
    setNotice(`${t('done')}: ${count(updated)}${skipped > 0 ? ` · ${count(skipped)} ${t('skipped')}` : ''}`);
    load();
  }

  const items = data?.items ?? [];
  const allPicked = items.length > 0 && items.every((c) => picked.has(c.id));
  const statuses: ClaimStatusKey[] = scope === 'open' ? ['unassigned', 'pending', 'submitted', 'partial'] : (Object.keys(STATUS) as ClaimStatusKey[]);
  const ready = !!data && data.available && data.has_profile;

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-end gap-2">
        <div className="inline-flex rounded-lg bg-white p-0.5 shadow-card">
          {(['open', 'period'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setScope(s);
                if (s === 'open' && (status === 'paid' || status === 'rejected')) setStatus('');
              }}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${scope === s ? 'bg-navy text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {s === 'open' ? t('open') : t('byDate')}
            </button>
          ))}
        </div>
        <label className="text-xs text-gray-500">
          {IT.insurer[lang]}
          <select value={insurer} onChange={(e) => setInsurer(e.target.value)} className={filterCls}>
            <option value="">{t('allInsurers')}</option>
            <option value="none">{t('noInsurer')}</option>
            {insurers.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          {t('status')}
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={filterCls}>
            <option value="">{t('anyStatus')}</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {STATUS[s][lang]}
              </option>
            ))}
            <option value="overdue">{t('overdue')}</option>
          </select>
        </label>
      </div>
      {scope === 'period' && (
        <div className="mt-3">
          <RangePicker lang={lang} onChange={setRange} />
        </div>
      )}

      {error && <Notice tone="bad">{error}</Notice>}
      {loading && !data && <p className="mt-8 text-sm text-gray-500">{IT.loading[lang]}</p>}
      {data && !data.has_profile && <Notice>{IT.noProfile[lang]}</Notice>}
      {data && data.has_profile && !data.available && <Notice>{IT.notReady[lang]}</Notice>}

      {ready && data && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tile label={t('share')} value={money(data.totals.covered_egp)} hint={`${count(data.totals.claims)} ${t('claimsWord')}`} />
            <Tile label={t('collected')} value={money(data.totals.paid_egp)} tone="good" />
            <Tile label={t('rejected')} value={money(data.totals.rejected_egp)} tone={data.totals.rejected_egp > 0 ? 'bad' : undefined} />
            <Tile
              label={t('outstanding')}
              value={money(data.totals.outstanding_egp)}
              tone={data.totals.outstanding_egp > 0 ? 'warn' : undefined}
              hint={data.totals.overdue_egp > 0 ? `${t('ofWhichOverdue')}: ${money(data.totals.overdue_egp)}` : undefined}
            />
          </div>

          {items.some((c) => c.status === 'unassigned') && <Notice>{t('unassignedHint')}</Notice>}
          {notice && <div className="mt-4 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-sm px-4 py-3">{notice}</div>}

          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
            <a href={`/api/doctor/insurer-claims?${query}&format=csv`} className="font-medium text-teal-700 hover:text-teal-800">
              ⬇ {t('download')}
            </a>
          </div>

          {picked.size > 0 && (
            <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm">
              <span className="font-semibold text-teal-800">
                {count(picked.size)} {t('selected')}
              </span>
              <label className="text-xs text-gray-600">
                {t('markSent')}
                <span className="flex gap-2">
                  <input type="date" value={sentOn} max={cairoToday()} onChange={(e) => setSentOn(e.target.value)} className={filterCls} />
                  <button type="button" onClick={() => bulk({ submitted_on: sentOn })} className="mt-1 px-3 py-1.5 rounded-lg text-sm font-semibold bg-teal-600 text-white">
                    {t('apply')}
                  </button>
                </span>
              </label>
              {insurers.length > 0 && (
                <label className="text-xs text-gray-600">
                  {t('assign')}
                  <span className="flex gap-2">
                    <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className={filterCls}>
                      <option value="">{IT.pick[lang]}</option>
                      {insurers
                        .filter((i) => i.active)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!assignTo}
                      onClick={() => bulk({ insurer_id: assignTo })}
                      className="mt-1 px-3 py-1.5 rounded-lg text-sm font-semibold bg-navy text-white disabled:opacity-40"
                    >
                      {t('apply')}
                    </button>
                  </span>
                </label>
              )}
            </div>
          )}

          {items.length === 0 ? (
            <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('empty')}</p>
          ) : (
            <section className="mt-4 bg-white rounded-2xl overflow-hidden shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs">
                    <tr>
                      <th className="px-3 py-2 w-8">
                        <input
                          type="checkbox"
                          checked={allPicked}
                          onChange={() => setPicked(allPicked ? new Set() : new Set(items.map((c) => c.id)))}
                          aria-label={t('selected')}
                          className="w-4 h-4 accent-teal-600"
                        />
                      </th>
                      <th className="px-3 py-2 text-start font-medium">{t('invoice')}</th>
                      <th className="px-3 py-2 text-start font-medium">{IT.insurer[lang]}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('share')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('outstanding')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('status')}</th>
                      <th className="px-3 py-2" aria-hidden="true" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {items.map((c) => (
                      <tr key={c.id} className={picked.has(c.id) ? 'bg-teal-50/40' : ''}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={picked.has(c.id)}
                            onChange={() =>
                              setPicked((p) => {
                                const next = new Set(p);
                                if (next.has(c.id)) next.delete(c.id);
                                else next.add(c.id);
                                return next;
                              })
                            }
                            aria-label={`${c.patient_name} #${c.invoice_number}`}
                            className="w-4 h-4 accent-teal-600"
                          />
                        </td>
                        <td className="px-3 py-2 text-gray-900">
                          {c.patient_name}
                          <span className="block text-xs text-gray-400">
                            {dayLabel(c.invoice_date)} · <span dir="ltr">#{c.invoice_number}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2 text-gray-700">
                          {c.insurer_name ?? <span className="text-gray-400">{t('noInsurer')}</span>}
                          {(c.claim_ref || c.submitted_on) && (
                            <span className="block text-xs text-gray-400">
                              {[c.claim_ref, c.submitted_on ? `${STATUS.submitted[lang]} ${dayLabel(c.submitted_on)}` : null].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-gray-900 whitespace-nowrap">
                          {money(c.covered)}
                          {(c.paid > 0 || c.rejected > 0) && (
                            <span className="block text-xs text-gray-400">
                              {c.paid > 0 ? `${t('collected')} ${money(c.paid)}` : ''}
                              {c.paid > 0 && c.rejected > 0 ? ' · ' : ''}
                              {c.rejected > 0 ? <span className="text-rose-500">{`${t('rejected')} ${money(c.rejected)}`}</span> : ''}
                            </span>
                          )}
                        </td>
                        <td className={`px-3 py-2 whitespace-nowrap font-medium ${c.outstanding > 0 ? 'text-amber-600' : 'text-gray-400'}`}>{money(c.outstanding)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[c.status].cls}`}>{STATUS[c.status][lang]}</span>
                          {c.outstanding > 0 && (
                            <span className={`block mt-0.5 text-xs ${c.overdue ? 'text-rose-600 font-semibold' : 'text-gray-400'}`}>
                              {c.overdue ? `${t('overdue')} · ` : ''}
                              {count(c.age_days)} {t('days')}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-end">
                          <button type="button" onClick={() => setEdit(c)} className="text-xs font-medium text-teal-700 hover:text-teal-800">
                            {t('edit')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {edit && (
        <ClaimDialog
          lang={lang}
          claim={edit}
          insurers={insurers}
          onClose={() => setEdit(null)}
          onDone={() => {
            setEdit(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ClaimDialog({ lang, claim, insurers, onClose, onDone }: { lang: Lang; claim: Claim; insurers: InsurerOption[]; onClose: () => void; onDone: () => void }) {
  const { money, send } = useFmt(lang);
  const t = (k: keyof typeof T) => T[k][lang];
  const locked = claim.paid > 0;
  const [insurerId, setInsurerId] = useState(claim.insurer_id ?? '');
  const [claimRef, setClaimRef] = useState(claim.claim_ref ?? '');
  const [submittedOn, setSubmittedOn] = useState(claim.submitted_on ?? '');
  const [rejected, setRejected] = useState(claim.rejected > 0 ? String(claim.rejected) : '');
  const [reason, setReason] = useState(claim.reject_reason ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError('');
    const r = await send(`/api/doctor/insurer-claims/${claim.id}`, 'PATCH', {
      ...(locked ? {} : { insurer_id: insurerId || null }),
      claim_ref: claimRef,
      submitted_on: insurerId && submittedOn ? submittedOn : null,
      rejected_egp: rejected,
      reject_reason: reason,
    });
    setSaving(false);
    if (r.error) setError(r.error);
    else onDone();
  }

  // An insurer that was switched off still shows for the claims it already has.
  const options = insurers.filter((i) => i.active || i.id === claim.insurer_id);

  return (
    <Modal title={`${t('editTitle')} — ${claim.patient_name}`} error={error} saving={saving} onSave={save} onClose={onClose} lang={lang}>
      <p className="text-sm text-gray-500">
        <span dir="ltr">#{claim.invoice_number}</span> · {t('share')}: {money(claim.covered)}
        {claim.paid > 0 && ` · ${t('collected')}: ${money(claim.paid)}`}
      </p>
      <label className="block text-xs text-gray-600">
        {IT.insurer[lang]}
        <select value={insurerId} disabled={locked} onChange={(e) => setInsurerId(e.target.value)} className={`${inputCls} disabled:bg-gray-50`}>
          <option value="">{t('noInsurer')}</option>
          {options.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        {locked && <span className="block mt-1 text-gray-400">{t('lockedInsurer')}</span>}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-gray-600">
          {t('claimRef')}
          <input value={claimRef} maxLength={60} dir="ltr" onChange={(e) => setClaimRef(e.target.value)} className={inputCls} />
        </label>
        <label className="block text-xs text-gray-600">
          {t('submittedOn')}
          <input
            type="date"
            value={submittedOn}
            max={cairoToday()}
            disabled={!insurerId}
            placeholder={t('notSent')}
            onChange={(e) => setSubmittedOn(e.target.value)}
            className={`${inputCls} disabled:bg-gray-50`}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-gray-600">
          {t('rejectAmt')}
          <input type="number" min={0} max={claim.covered} step="0.01" inputMode="decimal" value={rejected} onChange={(e) => setRejected(e.target.value)} className={inputCls} />
        </label>
        <label className="block text-xs text-gray-600">
          {t('rejectWhy')}
          <ChoiceInput kind="reject_reason" side={lang} lang={lang} value={reason} maxLength={300} onChange={setReason} className={inputCls} />
        </label>
      </div>
    </Modal>
  );
}

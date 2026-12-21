'use client';

import { useCallback, useEffect, useState } from 'react';
import { showToast } from '@/components/ui/Toast';
import type { ClinicPackage } from '@/lib/clinic/packages';
import PageHeader from '@/components/clinic/PageHeader';

const EMPTY = { name: '', description: '', sessions_count: '', price_egp: '', validity_days: '' };

const money = (n: number) =>
  n.toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** The owner's catalogue of packages / bundles, and the staff discount limit. */
export default function PackagesManager() {
  const [packages, setPackages] = useState<ClinicPackage[] | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pct, setPct] = useState('0');
  const [savedPct, setSavedPct] = useState('0');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/packages', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(j.error || 'تعذّر تحميل الباقات');
        return;
      }
      setPackages(j.packages ?? []);
      setPct(String(j.staff_discount_max_pct ?? 0));
      setSavedPct(String(j.staff_discount_max_pct ?? 0));
      setError('');
    } catch {
      setError('تعذّر الاتصال');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startAdd = () => {
    setEditingId(null);
    setForm(EMPTY);
    setShowForm(true);
  };

  const startEdit = (p: ClinicPackage) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      description: p.description ?? '',
      sessions_count: String(p.sessions_count),
      price_egp: String(p.price_egp),
      validity_days: p.validity_days == null ? '' : String(p.validity_days),
    });
    setShowForm(true);
  };

  const send = async (url: string, method: 'POST' | 'PUT', body: unknown, ok: string) => {
    setSaving(true);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(j.error || 'حدث خطأ', 'error');
        return false;
      }
      showToast(ok, 'success');
      await load();
      return true;
    } catch {
      showToast('تعذّر الاتصال', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = {
      name: form.name,
      description: form.description,
      sessions_count: Number(form.sessions_count),
      price_egp: Number(form.price_egp),
      validity_days: form.validity_days === '' ? null : Number(form.validity_days),
    };
    const ok = editingId
      ? await send(`/api/admin/packages/${editingId}`, 'PUT', body, 'تم حفظ الباقة')
      : await send('/api/admin/packages', 'POST', body, 'تمت إضافة الباقة');
    if (ok) setShowForm(false);
  };

  const perSession = Number(form.sessions_count) > 0 && Number(form.price_egp) >= 0 && form.price_egp !== ''
    ? Number(form.price_egp) / Number(form.sessions_count)
    : null;

  return (
    <div dir="rtl" className="space-y-6">
      <PageHeader
        className="!mb-0"
        icon="🎁"
        title="الباقات والخصومات"
        subtitle="باقة جلسات بسعر واحد (زي 6 جلسات علاج طبيعي)، أو مجموعة خدمات مع بعض. بتتباع للمريض من «يوم العيادة»."
        action={
          <button type="button" onClick={startAdd} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-teal-700 shadow-sm hover:bg-teal-50">
            + باقة جديدة
          </button>
        }
      />

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>}

      {showForm && (
        <form onSubmit={(e) => void save(e)} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900">{editingId ? 'تعديل الباقة' : 'باقة جديدة'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-gray-700 sm:col-span-2">
              اسم الباقة <span className="text-red-500">*</span>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: 6 جلسات علاج طبيعي"
                maxLength={120}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm text-gray-700 sm:col-span-2">
              بتشمل إيه (اختياري)
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="مثال: تنظيف جير + حشوتين"
                maxLength={500}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm text-gray-700">
              عدد الجلسات <span className="text-red-500">*</span>
              <input
                required
                type="number"
                min="1"
                max="200"
                step="1"
                value={form.sessions_count}
                onChange={(e) => setForm({ ...form, sessions_count: e.target.value })}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                dir="ltr"
              />
            </label>
            <label className="text-sm text-gray-700">
              سعر الباقة كلها (ج.م) <span className="text-red-500">*</span>
              <input
                required
                type="number"
                min="0"
                step="any"
                value={form.price_egp}
                onChange={(e) => setForm({ ...form, price_egp: e.target.value })}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                dir="ltr"
              />
              {perSession != null && (
                <span className="mt-1 block text-xs text-gray-500">يعني الجلسة بـ {money(perSession)} ج.م</span>
              )}
            </label>
            <label className="text-sm text-gray-700">
              صالحة لمدة (بالأيام) — سيبها فاضية لو مفيش مدة
              <input
                type="number"
                min="1"
                step="1"
                value={form.validity_days}
                onChange={(e) => setForm({ ...form, validity_days: e.target.value })}
                placeholder="مثال: 90"
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                dir="ltr"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
              {saving ? 'جاري الحفظ…' : 'حفظ'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} disabled={saving} className="btn-secondary">
              إلغاء
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        {!packages ? (
          <div className="animate-pulse space-y-2 p-4">
            {[1, 2].map((i) => <div key={i} className="h-12 rounded-lg bg-gray-100" />)}
          </div>
        ) : packages.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400">لسه مفيش باقات. دوس «+ باقة جديدة».</p>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-xs text-gray-500">
                <th className="px-3 py-2.5 text-start font-medium">الباقة</th>
                <th className="px-3 py-2.5 text-start font-medium w-24">الجلسات</th>
                <th className="px-3 py-2.5 text-start font-medium w-32">السعر</th>
                <th className="px-3 py-2.5 text-start font-medium w-28">الصلاحية</th>
                <th className="px-3 py-2.5 text-start font-medium w-24">الحالة</th>
                <th className="px-3 py-2.5 text-start font-medium w-40">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {packages.map((p) => (
                <tr key={p.id} className={p.is_active ? '' : 'opacity-60'}>
                  <td className="px-3 py-3">
                    <p className="font-medium text-gray-900">{p.name}</p>
                    {p.description && <p className="text-xs text-gray-500">{p.description}</p>}
                  </td>
                  <td className="px-3 py-3 text-gray-700">{p.sessions_count}</td>
                  <td className="px-3 py-3 text-gray-700">
                    {money(p.price_egp)} ج.م
                    <span className="block text-[11px] text-gray-400">الجلسة بـ {money(p.price_egp / p.sessions_count)}</span>
                  </td>
                  <td className="px-3 py-3 text-gray-700">{p.validity_days ? `${p.validity_days} يوم` : 'بدون مدة'}</td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                      {p.is_active ? 'متاحة' : 'موقوفة'}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex gap-2">
                      <button type="button" onClick={() => startEdit(p)} disabled={saving} className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => void send(`/api/admin/packages/${p.id}`, 'PUT', { is_active: !p.is_active }, p.is_active ? 'تم إيقاف بيع الباقة' : 'الباقة رجعت متاحة')}
                        disabled={saving}
                        className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        {p.is_active ? 'إيقاف' : 'تفعيل'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-gray-500">
        تعديل باقة أو إيقافها ما بيغيّرش الباقات اللي اتباعت قبل كده — كل مريض بيفضل على اللي اشتراه.
      </p>

      <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="font-semibold text-gray-900">الخصومات</h2>
        <p className="text-sm text-gray-600">
          صاحب العيادة يقدر يدّي أي خصم. باقي الموظفين (الاستقبال والحسابات) يقدروا يدّوا خصم لحد النسبة دي من سعر الكشف، وكل خصم لازم يتكتب سببه.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm text-gray-700">
            أقصى خصم للموظفين (%)
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={pct}
              onChange={(e) => setPct(e.target.value)}
              className="mt-1 block w-28 rounded-md border border-gray-300 px-3 py-2 text-sm"
              dir="ltr"
            />
          </label>
          <button
            type="button"
            onClick={() => void send('/api/admin/packages', 'PUT', { staff_discount_max_pct: Number(pct) }, 'تم حفظ حد الخصم')}
            disabled={saving || pct === savedPct || pct === ''}
            className="btn-primary disabled:opacity-50"
          >
            حفظ
          </button>
          <span className="pb-2 text-xs text-gray-500">0 = الموظفين ما يقدروش يدّوا خصم</span>
        </div>
      </div>
    </div>
  );
}

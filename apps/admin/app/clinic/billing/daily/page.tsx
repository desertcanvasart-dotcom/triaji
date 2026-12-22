'use client';

import { useState, useEffect, useCallback } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import PageHeader from '@/components/clinic/PageHeader';
import { clinicToday } from '@/lib/clinic/today';

/** What GET /api/admin/invoices/daily-summary returns (camelCase). */
interface DailySummary {
  totalRevenue: number;
  totalInvoices: number;
  pendingInvoices: number;
  paidInvoices?: number;
  /** Clinics of doctors who work at several; empty hides the picker. */
  places?: { id: string; name: string }[];
  byPaymentMethod: { method: string; count: number; total: number }[];
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'كاش',
  card: 'كارت',
  insurance: 'تأمين',
  bank_transfer: 'تحويل بنكي',
};

const PAYMENT_COLORS: Record<string, string> = {
  cash: 'bg-green-50 border-green-200',
  card: 'bg-blue-50 border-blue-200',
  insurance: 'bg-purple-50 border-purple-200',
  bank_transfer: 'bg-amber-50 border-amber-200',
};

const egp = (n: number | null | undefined) => (Number(n) || 0).toLocaleString('ar-EG');

export default function DailySummaryPage() {
  const [selectedDate, setSelectedDate] = useState(clinicToday());
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [place, setPlace] = useState('');
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabaseBrowser();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch(`/api/admin/invoices/daily-summary?date=${selectedDate}${place ? `&location=${encodeURIComponent(place)}` : ''}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const data = res.ok ? ((await res.json()) as DailySummary) : null;
      setSummary(data);
      if (data) setPlaces(data.places ?? []);
    } catch {
      // Silently fail
    } finally {
      setLoading(false);
    }
  }, [selectedDate, place]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  return (
    <div className="space-y-6" dir="rtl">
      <PageHeader
        icon="🧾"
        title="تقرير يومي"
        action={
          <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="rounded-xl border-0 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm outline-none focus:ring-2 focus:ring-white/60"
          dir="ltr"
        />
        }
      />

      {places.length > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-700">
          📍 العيادة
          <select
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900"
          >
            <option value="">كل العيادات</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-white rounded-2xl animate-pulse h-24 shadow-card" />
          ))}
        </div>
      ) : !summary ? (
        <div className="text-center py-12">
          <p className="text-gray-400 text-sm">لا توجد بيانات لهذا التاريخ</p>
        </div>
      ) : (
        <>
          {/* Main Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-5 shadow-card">
              <p className="text-xs text-gray-500">إجمالي الإيرادات</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1">
                {egp(summary.totalRevenue)} ج.م
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 shadow-card">
              <p className="text-xs text-gray-500">عدد الفواتير</p>
              <p className="text-2xl font-bold text-teal-700 mt-1">{summary.totalInvoices ?? 0}</p>
            </div>
            <div className="bg-white rounded-2xl p-5 shadow-card">
              <p className="text-xs text-gray-500">مدفوعة</p>
              <p className="text-2xl font-bold text-green-600 mt-1">{summary.paidInvoices ?? 0}</p>
            </div>
            <div className="bg-white rounded-2xl p-5 shadow-card">
              <p className="text-xs text-gray-500">غير مدفوعة</p>
              <p className="text-2xl font-bold text-amber-600 mt-1">{summary.pendingInvoices ?? 0}</p>
            </div>
          </div>

          {/* Breakdown by Payment Method */}
          {(summary.byPaymentMethod ?? []).length > 0 && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-3">حسب طريقة الدفع</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(summary.byPaymentMethod ?? []).map(({ method, ...data }) => (
                  <div
                    key={method}
                    className={`rounded-xl border p-5 ${PAYMENT_COLORS[method] ?? 'bg-gray-50 border-gray-200'}`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-gray-700">
                          {PAYMENT_LABELS[method] ?? method}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5">{data.count} فاتورة</p>
                      </div>
                      <p className="text-xl font-bold text-gray-900">
                        {egp(data.total)} ج.م
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty state for no payment methods */}
          {(summary.totalInvoices ?? 0) === 0 && (
            <div className="bg-white rounded-2xl text-center py-12 shadow-card">
              <p className="text-gray-400 text-sm">لا توجد فواتير لهذا التاريخ</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

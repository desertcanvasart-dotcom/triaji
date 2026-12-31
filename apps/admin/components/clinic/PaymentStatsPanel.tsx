'use client';

import { useState, useEffect, useCallback } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PaymentSummary {
  totalRevenue: number;
  paidCash: number;
  paidOnline: number;
  unpaid: number;
  totalTransactions: number;
  byProvider: Record<string, { count: number; amount: number }>;
  period: string;
}

interface UnpaidTransaction {
  id: string;
  triaji_reference: string;
  amount_egp: number;
  provider: string;
  patient_name: string;
  created_at: string;
}

type Period = 'week' | 'month' | 'all';

const PERIOD_LABELS: Record<Period, string> = {
  week: 'الأسبوع',
  month: 'الشهر',
  all: 'الكل',
};

const PROVIDER_LABELS: Record<string, string> = {
  fawry: 'فوري',
  paymob: 'بطاقة بنكية',
  vodafone_cash: 'فودافون كاش',
};

function formatAmount(amount: number): string {
  return amount.toLocaleString('ar-EG') + ' ج.م';
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('ar-EG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

/** Fired on `window` by the invoice list when an invoice is issued or collected. */
export const BILLING_CHANGED_EVENT = 'clinic-billing-changed';

export default function PaymentStatsPanel() {
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [unpaidList, setUnpaidList] = useState<UnpaidTransaction[]>([]);
  const [period, setPeriod] = useState<Period>('month');
  const [loading, setLoading] = useState(true);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [unpaidFailed, setUnpaidFailed] = useState(false);
  const [showUnpaid, setShowUnpaid] = useState(false);
  const [sendingReminder, setSendingReminder] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setSummaryFailed(false);
    try {
      const res = await fetch(`/api/admin/payments/summary?period=${period}`);
      if (!res.ok) throw new Error();
      setSummary(await res.json());
    } catch {
      setSummaryFailed(true);
    } finally {
      setLoading(false);
    }
  }, [period]);

  const fetchUnpaid = useCallback(async () => {
    setUnpaidFailed(false);
    try {
      const res = await fetch('/api/admin/payments/pending');
      if (!res.ok) throw new Error();
      const data = await res.json();
      setUnpaidList(data.payments as UnpaidTransaction[]);
    } catch {
      setUnpaidFailed(true);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
    fetchUnpaid();
  }, [fetchSummary, fetchUnpaid]);

  // The invoice list below is a sibling, so it announces changes on window
  useEffect(() => {
    const onChanged = () => {
      fetchSummary();
      fetchUnpaid();
    };
    window.addEventListener(BILLING_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(BILLING_CHANGED_EVENT, onChanged);
  }, [fetchSummary, fetchUnpaid]);

  const sendReminder = async (txnId: string) => {
    setSendingReminder(txnId);
    try {
      const res = await fetch('/api/admin/payments/reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_transaction_id: txnId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // WhatsApp taking the message is not proof that it reached the patient.
        alert(
          data.recent_chats_only
            ? 'التذكير اتبعت لواتساب. لو المريض ماكلّمناش على واتساب في آخر 24 ساعة، ممكن مايوصلوش.'
            : 'التذكير اتبعت لواتساب.',
        );
      } else {
        alert(data.error ?? 'فشل إرسال التذكير');
      }
    } catch {
      alert('خطأ في الاتصال');
    } finally {
      setSendingReminder(null);
    }
  };

  // Old or zero totals would read as real money, so say the load failed.
  if (!loading && summaryFailed) {
    return (
      <div className="bg-white rounded-2xl p-5 shadow-card text-center" dir="rtl" role="alert">
        <p className="text-sm text-gray-600">ماقدرناش نحمّل ملخص المدفوعات.</p>
        <button
          type="button"
          onClick={() => {
            fetchSummary();
            fetchUnpaid();
          }}
          className="mt-3 text-sm font-medium text-teal-700 hover:text-teal-800"
        >
          حاول تاني
        </button>
      </div>
    );
  }

  if (loading || !summary) {
    return (
      <div className="animate-pulse space-y-3" dir="rtl">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-gray-100 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" dir="rtl">
      {/* Period Selector */}
      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">الفترة:</span>
        {(['week', 'month', 'all'] as Period[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPeriod(p)}
            className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
              period === p
                ? 'bg-teal-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {PERIOD_LABELS[p]}
          </button>
        ))}
      </div>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl p-4 shadow-card">
          <p className="text-xs text-gray-500 mb-1">إجمالي الإيرادات</p>
          <p className="text-xl font-bold text-emerald-700">{formatAmount(summary.totalRevenue)}</p>
        </div>
        <div className="bg-white rounded-2xl p-4 shadow-card">
          <p className="text-xs text-gray-500 mb-1">كاش / كارت</p>
          <p className="text-xl font-bold text-teal-700">{formatAmount(summary.paidCash)}</p>
        </div>
        <div className="bg-white rounded-2xl p-4 shadow-card">
          <p className="text-xs text-gray-500 mb-1">دفع أونلاين</p>
          <p className="text-xl font-bold text-teal-700">{formatAmount(summary.paidOnline)}</p>
          {/* Provider breakdown */}
          {summary.paidOnline > 0 && (
            <div className="mt-2 space-y-1">
              {Object.entries(summary.byProvider).map(([provider, data]) =>
                data.amount > 0 ? (
                  <div key={provider} className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">{PROVIDER_LABELS[provider] ?? provider}</span>
                    <span className="text-gray-700 font-medium">{formatAmount(data.amount)}</span>
                  </div>
                ) : null,
              )}
            </div>
          )}
        </div>
        <div className="bg-white rounded-2xl p-4 shadow-card">
          <p className="text-xs text-gray-500 mb-1">غير مدفوع</p>
          <p className="text-xl font-bold text-yellow-700">{formatAmount(summary.unpaid)}</p>
        </div>
      </div>

      {/* Unpaid Invoices Section */}
      <div className="bg-white rounded-2xl overflow-hidden shadow-card">
        <button
          type="button"
          onClick={() => setShowUnpaid(!showUnpaid)}
          className="w-full flex items-center justify-between px-5 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
        >
          <span>
            مدفوعات أونلاين في انتظار الدفع{unpaidFailed ? '' : ` (${unpaidList.length})`}
          </span>
          <span className="text-gray-400">{showUnpaid ? '\u25B2' : '\u25BC'}</span>
        </button>

        {showUnpaid && (
          <div className="border-t border-gray-100">
            {unpaidFailed ? (
              <div className="text-center py-6 text-sm" role="alert">
                <p className="text-gray-600">ماقدرناش نحمّل المدفوعات المعلّقة.</p>
                <button
                  type="button"
                  onClick={fetchUnpaid}
                  className="mt-2 font-medium text-teal-700 hover:text-teal-800"
                >
                  حاول تاني
                </button>
              </div>
            ) : unpaidList.length === 0 ? (
              <div className="text-center py-6 text-gray-400 text-sm">
                لا توجد مدفوعات أونلاين معلّقة
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      <th className="text-right px-4 py-2 font-medium">المرجع</th>
                      <th className="text-right px-4 py-2 font-medium">المريض</th>
                      <th className="text-right px-4 py-2 font-medium">المبلغ</th>
                      <th className="text-right px-4 py-2 font-medium">طريقة الدفع</th>
                      <th className="text-right px-4 py-2 font-medium">التاريخ</th>
                      <th className="text-right px-4 py-2 font-medium">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {unpaidList.map((txn) => (
                      <tr key={txn.id} className="hover:bg-gray-50">
                        <td className="px-4 py-2 font-mono text-xs" dir="ltr">
                          {txn.triaji_reference}
                        </td>
                        <td className="px-4 py-2">{txn.patient_name}</td>
                        <td className="px-4 py-2">{formatAmount(txn.amount_egp)}</td>
                        <td className="px-4 py-2 text-xs">
                          {PROVIDER_LABELS[txn.provider] ?? txn.provider}
                        </td>
                        <td className="px-4 py-2 text-xs text-gray-500">{formatDate(txn.created_at)}</td>
                        <td className="px-4 py-2">
                          <button
                            type="button"
                            onClick={() => sendReminder(txn.id)}
                            disabled={sendingReminder === txn.id}
                            className="text-teal-600 hover:text-teal-700 text-xs font-medium disabled:opacity-50"
                          >
                            {sendingReminder === txn.id ? 'جاري الإرسال...' : 'إرسال تذكير'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

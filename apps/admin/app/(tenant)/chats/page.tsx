import { redirect } from 'next/navigation';
import EmptyState from '@/components/ui/EmptyState';
import PageHeader from '@/components/ui/PageHeader';
import { requireAdmin } from '@/lib/auth/session';
import { canCallPatients } from '@/lib/callback-requests';
import { CHAT_DAYS, listPatientChats } from '@/lib/patient-chats';
import { createAdminClient } from '@/lib/supabase/server';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-EG', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo',
  });

export default async function PatientChatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  if (!canCallPatients(admin)) redirect('/dashboard');
  const { tenant } = await searchParams;
  const chats = await listPatientChats(createAdminClient(), admin, typeof tenant === 'string' ? tenant : undefined);

  return (
    <div>
      <PageHeader
        icon="💬"
        title="Patient Chats"
        subtitle={`Chats from your link and website in the last ${CHAT_DAYS} days, emergencies first.`}
      />
      <p className="mb-4 text-sm text-gray-500">
        Only chats where the patient agreed to share a summary with the hospital are listed. This page is not live
        monitoring: patients in an emergency are told to call 123.
      </p>
      {!chats ? (
        <div className="card text-rose-700">The chats could not be loaded. Refresh the page.</div>
      ) : chats.length === 0 ? (
        <div className="card">
          <EmptyState icon="💬" title="No chats yet" description="Share your link from Widget & Embed to receive patients." />
        </div>
      ) : (
        <ul className="space-y-3">
          {chats.map((c) => (
            <li key={c.id} className={`card ${c.emergency ? 'border-2 border-red-500 bg-red-50' : ''}`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {c.emergency ? (
                  <span className="badge-red">🚨 Emergency</span>
                ) : (
                  <span className={c.urgency === 'urgent' ? 'badge-amber' : 'badge-gray'}>
                    {c.urgency === 'urgent' ? 'Urgent' : c.urgency === 'routine' ? 'Routine' : 'Urgency not set'}
                  </span>
                )}
                <span className="font-medium text-gray-900">{c.specialty ?? 'No specialty chosen'}</span>
                <span className="text-gray-500">· {when(c.startedAt)} · {c.outcome}</span>
              </div>
              <p className="mt-2 text-gray-800" dir="auto">{c.complaint ?? 'No summary was saved for this chat.'}</p>
              {c.symptoms.length > 0 && <p className="mt-1 text-sm text-gray-500">Symptoms: {c.symptoms.join(', ')}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import ResultsUpload from '@/components/lab/ResultsUpload';

export default async function ResultsUploadPage({
  params,
}: {
  params: Promise<{ routingId: string }>;
}) {
  const { routingId } = await params;

  return (
    <div>
      <h1 className="relative ps-4 text-2xl font-bold text-ink mb-4 before:absolute before:start-0 before:top-1 before:bottom-1 before:w-1.5 before:rounded-full before:bg-gradient-to-b before:from-emerald-400 before:to-emerald-700 before:content-['']" dir="rtl">
        رفع النتائج
      </h1>
      <ResultsUpload routingId={routingId} />
    </div>
  );
}

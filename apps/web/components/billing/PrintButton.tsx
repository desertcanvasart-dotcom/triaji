'use client';

export default function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-[#0A6363]"
    >
      🖨 {label}
    </button>
  );
}

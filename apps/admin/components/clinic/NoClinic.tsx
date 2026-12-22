/** Shown on a clinic page when the signed-in account belongs to no clinic. */
export default function NoClinic() {
  return (
    <div className="py-20 text-center">
      <span className="mb-3 block text-4xl">⚠️</span>
      <p className="text-gray-600">لا يوجد عيادة مرتبطة بحسابك</p>
    </div>
  );
}

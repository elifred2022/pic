"use client";

export function VerMasLista({
  visibles,
  total,
  onMas,
}: {
  visibles: number;
  total: number;
  onMas: () => void;
}) {
  if (visibles >= total) return null;
  const restantes = total - visibles;
  return (
    <div className="flex justify-center border-t border-gray-200 bg-white py-3">
      <button
        type="button"
        onClick={onMas}
        className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
      >
        Ver más ({restantes} {restantes === 1 ? "restante" : "restantes"})
      </button>
    </div>
  );
}

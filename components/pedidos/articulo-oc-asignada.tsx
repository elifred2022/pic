import Link from "next/link";
import { getVerOrdenCompraUrl } from "@/lib/pic-links";
import type { OcArticuloPic } from "@/lib/oc-por-articulo-pic";

export function ArticuloOcAsignada({
  ordenes,
  compact = false,
}: {
  ordenes?: OcArticuloPic[];
  compact?: boolean;
}) {
  const texto = compact ? "text-[10px] leading-tight" : "text-xs";
  const espacio = compact ? "mt-0.5" : "mt-1";

  if (!ordenes?.length) {
    return <p className={`${texto} text-gray-500 ${espacio}`}>Proveedor: - · OC: -</p>;
  }

  return (
    <div className={`${espacio} space-y-0.5`}>
      {ordenes.map((oc) => (
        <p key={oc.ordenId} className={`${texto} text-orange-600 font-medium`}>
          <span>Proveedor:</span> {oc.proveedor}
          {" · "}
          <span>OC:</span>{" "}
          <Link
            href={getVerOrdenCompraUrl(oc.ordenId)}
            className="text-orange-600 underline font-medium hover:text-orange-800"
          >
            {oc.noc}
          </Link>
        </p>
      ))}
    </div>
  );
}

export function ProveedorOcCelda({ ordenes }: { ordenes?: OcArticuloPic[] }) {
  if (!ordenes?.length) return <span className="text-gray-400 text-xs">-</span>;
  return (
    <span className="text-xs text-orange-600 font-medium">
      {ordenes.map((oc) => oc.proveedor).join(", ")}
    </span>
  );
}

export function NumeroOcCelda({ ordenes }: { ordenes?: OcArticuloPic[] }) {
  if (!ordenes?.length) return <span className="text-gray-400 text-xs">-</span>;
  return (
    <span className="text-xs">
      {ordenes.map((oc, index) => (
        <span key={oc.ordenId}>
          {index > 0 ? ", " : null}
          <Link
            href={getVerOrdenCompraUrl(oc.ordenId)}
            className="text-orange-600 underline font-medium hover:text-orange-800"
          >
            {oc.noc}
          </Link>
        </span>
      ))}
    </span>
  );
}

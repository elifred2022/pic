const OPCION_DISTRIBUIR_COMPRA = "Distribuir compra segun mejor precio";

const campoProveedorClass =
  "w-full px-4 py-3 border-2 border-gray-300 rounded-lg bg-white text-gray-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

function nombresProveedoresComparativa(
  comparativa: { nombreProveedor?: string | null }[] | null | undefined
): string[] {
  const vistos = new Set<string>();
  const nombres: string[] = [];
  for (const prov of comparativa ?? []) {
    const nombre = prov.nombreProveedor?.trim() ?? "";
    if (!nombre) continue;
    const clave = nombre.toLocaleLowerCase("es");
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    nombres.push(nombre);
  }
  return nombres;
}

function opcionesProveedorCotizado(
  comparativa: { nombreProveedor?: string | null }[] | null | undefined,
  valorActual: string
): string[] {
  const proveedores = nombresProveedoresComparativa(comparativa);
  const opciones = [...proveedores];
  if (proveedores.length > 1) {
    opciones.push(OPCION_DISTRIBUIR_COMPRA);
  }
  const actual = valorActual.trim();
  if (
    actual &&
    !opciones.some((op) => op.toLocaleLowerCase("es") === actual.toLocaleLowerCase("es"))
  ) {
    opciones.unshift(actual);
  }
  return opciones;
}

export function CampoProveedorSeleccionadoProductivo({
  estado,
  valor,
  comparativa,
  onChange,
  placeholder = "Nombre del proveedor seleccionado",
}: {
  estado: string | null | undefined;
  valor: string;
  comparativa: { nombreProveedor?: string | null }[] | null | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  if (estado !== "cotizado") {
    return (
      <input
        type="text"
        className={campoProveedorClass}
        placeholder={placeholder}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  const opciones = opcionesProveedorCotizado(comparativa, valor);

  return (
    <select
      className={campoProveedorClass}
      value={valor}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Seleccionar proveedor</option>
      {opciones.map((opcion) => (
        <option key={opcion} value={opcion}>
          {opcion}
        </option>
      ))}
    </select>
  );
}

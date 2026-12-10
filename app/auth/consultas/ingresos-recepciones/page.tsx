import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  canAccessConsultas,
  canViewImportesOrdenesCompra,
} from "@/lib/panol-access";
import { fetchUserRolByUuid } from "@/lib/user-rol";
import { ConsultaIngresosRecepciones } from "@/components/consultas/consulta-ingresos-recepciones";
import { ComprasAreaFrame } from "@/components/panels/compras-area-frame";

export default async function ConsultaIngresosRecepcionesPage() {
  const supabase = await createClient();
  const { data: authData, error } = await supabase.auth.getUser();

  if (error || !authData?.user?.email) {
    redirect("/auth/login");
  }

  const rol = await fetchUserRolByUuid(supabase, authData.user.id);

  if (!canAccessConsultas(authData.user.email, rol)) {
    redirect("/protected");
  }

  const mostrarPrecios = canViewImportesOrdenesCompra(
    authData.user.email,
    rol
  );

  return (
    <ComprasAreaFrame
      title="Consultar ingresos y recepciones"
      description={
        mostrarPrecios
          ? "Cada fila es una recepción: artículo, cantidades, costos, remito y factura."
          : "Cada fila es una recepción: artículo, cantidades, remito y factura."
      }
      tab="Consultas"
      backHref="/auth/consultas"
      backLabel="Volver a consultas"
      width="full"
    >
      <ConsultaIngresosRecepciones mostrarPrecios={mostrarPrecios} />
    </ComprasAreaFrame>
  );
}

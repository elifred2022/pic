import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  canAccessModuloCompras,
  canCargarEntregaOrdenes,
  canEditAsAdmin,
} from "@/lib/panol-access";
import { fetchUserRolByUuid } from "@/lib/user-rol";
import { CargarEntregaMovil } from "@/components/entregas/cargar-entrega-movil";
import { ComprasAreaFrame } from "@/components/panels/compras-area-frame";

export default async function CargarEntregaPage() {
  const supabase = await createClient();
  const { data: authData, error } = await supabase.auth.getUser();

  if (error || !authData?.user?.email) {
    redirect("/auth/login");
  }

  const rol = await fetchUserRolByUuid(supabase, authData.user.id);

  const puedeCargar =
    canAccessModuloCompras(authData.user.email, rol) ||
    canCargarEntregaOrdenes(authData.user.email, rol);

  if (!puedeCargar) {
    redirect("/protected");
  }

  return (
    <ComprasAreaFrame
      title="Cargar entrega"
      description="Buscá la OC, la OR o el PIC, tocá el resultado y registrá lo que llegó."
      tab="Entrega"
      backHref="/protected"
      backLabel="Volver al panel"
      width="full"
    >
      <CargarEntregaMovil
        puedeCargarFactura={canEditAsAdmin(authData.user.email, rol)}
      />
    </ComprasAreaFrame>
  );
}

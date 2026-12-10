"use client";

import {
  ComprasAreaFrame,
  ComprasFolderList,
} from "@/components/panels/compras-area-frame";
import type { ComprasModuleItem } from "@/components/panels/compras-module-card";

type PanelModuloComprasProps = {
  items: ComprasModuleItem[];
};

function areaCount(count: number) {
  return count === 1 ? "1 área para elegir." : `${count} áreas para elegir.`;
}

export default function PanelModuloCompras({ items }: PanelModuloComprasProps) {
  const mobileCount = items.filter((item) => !item.hideOnMobile).length;
  const desktopCount = items.filter((item) => !item.mobileOnly).length;

  return (
    <ComprasAreaFrame
      title="¿Qué vas a trabajar hoy?"
      description={
        <>
          Módulo de compras.{" "}
          <span className="md:hidden">{areaCount(mobileCount)}</span>
          <span className="hidden md:inline">{areaCount(desktopCount)}</span>
        </>
      }
      tab="Compras"
      backHref="/protected"
      backLabel="Volver al panel"
      width="desk"
    >
      <ComprasFolderList items={items} label="Áreas del módulo de compras" />
    </ComprasAreaFrame>
  );
}

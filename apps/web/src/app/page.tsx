import { Buscador } from "@/components/buscador";
import { obtenerDatos } from "@/lib/api";
import { connection } from "next/server";

export default async function Home() {
  // Las promos se piden a la API en cada visita, nunca en el build.
  await connection();
  const datos = await obtenerDatos();
  const generado = datos?.generado
    ? new Date(datos.generado).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "long", timeStyle: "short" })
    : null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <header className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">comecuenta</h1>
        <p className="max-w-2xl text-tenue">
          Restaurantes con descuento para tu cuenta sueldo BCP o Scotiabank. Por defecto ves las promos que valen hoy.
        </p>
      </header>

      {datos ? (
        <Buscador promos={datos.promos} locales={datos.locales ?? []} />
      ) : (
        <p className="rounded-2xl border border-borde bg-panel p-6 text-tenue">
          No pudimos cargar las promos en este momento. Intenta de nuevo en unos minutos.
        </p>
      )}

      <footer className="mt-12 space-y-2 border-t border-borde pt-6 text-sm text-tenue">
        {generado && <p>Datos actualizados el {generado}.</p>}
        <p>
          Fuentes: beneficios QORE y promociones de tarjeta de viabcp.com, y promociones de scotiabank.com.pe. Los
          descuentos de cuenta sueldo de Scotiabank solo se publican en la app Scotiabank Beneficios; los que aparecen
          aquí se cargaron a mano. Confirma siempre las condiciones con el banco antes de pagar.
        </p>
      </footer>
    </main>
  );
}

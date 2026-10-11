import { Buscador } from "@/components/buscador";
import { leerDatos } from "@/lib/db";

// Se lee en el build: la pagina sigue siendo estatica.
export default async function Home() {
  const datos = await leerDatos();
  const generado = datos.generado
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

      <Buscador promos={datos.promos} />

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

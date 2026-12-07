// Esqueleto mientras llegan las promos (se piden en cada visita).
export default function Cargando() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-12" aria-busy="true" aria-label="Cargando promociones">
      <header className="mb-5 space-y-2 sm:mb-8">
        <div className="esqueleto h-8 w-48" />
        <div className="esqueleto h-5 w-72 max-w-full" />
      </header>
      <div className="esqueleto h-12 w-full" />
      <div className="mt-4 esqueleto h-24 w-full" />
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="esqueleto h-56 w-full" />
        ))}
      </ul>
    </main>
  );
}

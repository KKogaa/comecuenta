// Adaptador de apps/api para Route Handlers de Next.js / Vercel (sin servidor Node propio).
import { abrir } from "@comecuenta/core/db";
import type { Hono } from "hono";
import { crearApp } from "./app";

let appCache: Hono | null = null;

/** Instancia unica de la app Hono conectada a la base configurada. */
export function obtenerApp(): Hono {
  appCache ??= crearApp(abrir());
  return appCache;
}

/** Manejador estandar Web Fetch compatible con Route Handlers de Next.js. */
export function manejador(req: Request): Response | Promise<Response> {
  return obtenerApp().fetch(req);
}

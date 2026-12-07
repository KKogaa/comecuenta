// REST de apps/api servido por Next: /api/salud, /api/promos y /api/promos/:id.
import { obtenerApi } from "@/lib/api";

export const GET = (req: Request) => obtenerApi().fetch(req);

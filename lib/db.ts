import { neon } from "@neondatabase/serverless";

let client: ReturnType<typeof neon> | null = null;

export function db() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL no está configurada");
    client = neon(url);
  }
  return client;
}

export type UserRow = { id: number; email: string; username: string; password_hash: string };

/** Traduce errores de configuración/conexión a mensajes útiles para el usuario. */
export function dbErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  console.error("[db]", msg);
  if (msg.includes("DATABASE_URL")) return "El servidor no tiene base de datos configurada (falta DATABASE_URL en .env.local).";
  if (msg.includes("AUTH_SECRET")) return "Falta AUTH_SECRET en .env.local.";
  if (/relation "users" does not exist/.test(msg)) return "La tabla de usuarios no existe. Ejecuta: npm run db:init";
  if (/password authentication failed|fetch failed|ENOTFOUND|ECONNREFUSED/i.test(msg)) return "No se pudo conectar con la base de datos (revisa la cadena de Neon).";
  return "Error del servidor: " + msg;
}

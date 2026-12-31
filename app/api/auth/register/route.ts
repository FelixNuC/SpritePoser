import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db, dbErrorMessage, type UserRow } from "@/lib/db";
import { SESSION_COOKIE, cookieOptions, createToken } from "@/lib/session";

export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (e) {
    return NextResponse.json({ error: dbErrorMessage(e) }, { status: 500 });
  }
}

async function handle(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const username = String(body?.username ?? "").trim();
  const password = String(body?.password ?? "");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("Email no válido");
  if (!/^[a-zA-Z0-9_-]{3,24}$/.test(username)) return err("Usuario: 3-24 caracteres (letras, números, _ o -)");
  if (password.length < 8) return err("La contraseña debe tener al menos 8 caracteres");

  const sql = db();
  const existing = (await sql`SELECT id FROM users WHERE email = ${email} OR username = ${username}`) as unknown[];
  if (existing.length) return err("El email o usuario ya existe", 409);

  const hash = await bcrypt.hash(password, 10);
  const rows = (await sql`
    INSERT INTO users (email, username, password_hash)
    VALUES (${email}, ${username}, ${hash})
    RETURNING id, username`) as Pick<UserRow, "id" | "username">[];

  const token = await createToken({ userId: rows[0].id, username: rows[0].username });
  const res = NextResponse.json({ ok: true, username: rows[0].username });
  res.cookies.set(SESSION_COOKIE, token, cookieOptions);
  return res;
}

function err(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

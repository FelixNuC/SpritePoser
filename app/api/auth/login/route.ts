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
  const login = String(body?.login ?? "").trim();
  const password = String(body?.password ?? "");
  if (!login || !password) return NextResponse.json({ error: "Rellena todos los campos" }, { status: 400 });

  const rows = (await db()`
    SELECT id, username, password_hash FROM users
    WHERE email = ${login.toLowerCase()} OR username = ${login}
    LIMIT 1`) as UserRow[];
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return NextResponse.json({ error: "Credenciales incorrectas" }, { status: 401 });
  }

  const token = await createToken({ userId: user.id, username: user.username });
  const res = NextResponse.json({ ok: true, username: user.username });
  res.cookies.set(SESSION_COOKIE, token, cookieOptions);
  return res;
}

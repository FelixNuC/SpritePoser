import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "sp_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 días

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET no está configurada");
  return new TextEncoder().encode(secret);
}

export type Session = { userId: number; username: string };

export async function createToken(s: Session) {
  return new SignJWT({ username: s.username })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(s.userId))
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
}

export async function verifyToken(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return { userId: Number(payload.sub), username: String(payload.username) };
  } catch {
    return null;
  }
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: MAX_AGE,
};

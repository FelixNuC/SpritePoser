import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const session = await verifyToken(req.cookies.get(SESSION_COOKIE)?.value);
  const { pathname } = req.nextUrl;
  const isAuthPage = pathname === "/login" || pathname === "/register";

  if (!session && !isAuthPage) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (session && (isAuthPage || pathname === "/")) {
    return NextResponse.redirect(new URL("/editor", req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/editor/:path*", "/login", "/register"] };

import createIntlMiddleware from "next-intl/middleware";
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createIntlMiddleware(routing);

// Locale routing first, then the sign-in gate. It only looks whether a session cookie is there: who it
// belongs to and what they may do is checked by every page, action and route (lib/server/context.ts).
export default function middleware(request: NextRequest) {
  const response = intl(request);
  if (response.headers.has("location")) return response; // e.g. / → /fr

  const [, locale = routing.defaultLocale, page] = request.nextUrl.pathname.split("/");
  if (!getSessionCookie(request) && page !== "login") {
    const login = request.nextUrl.clone();
    login.pathname = `/${locale}/login`;
    login.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = { matcher: "/((?!api|_next|_vercel|.*\\..*).*)" };

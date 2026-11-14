import createIntlMiddleware from "next-intl/middleware";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createIntlMiddleware(routing);

// Locale routing first, then the Supabase session refresh and the sign-in gate.
// Authorization itself is RLS; this only keeps signed-out visitors on the login page.
export default async function middleware(request: NextRequest) {
  const response = intl(request);
  if (response.headers.has("location")) return response; // e.g. / → /fr

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();

  const [, locale = routing.defaultLocale, page] = request.nextUrl.pathname.split("/");
  if (!data?.claims?.sub && page !== "login") {
    const login = request.nextUrl.clone();
    login.pathname = `/${locale}/login`;
    login.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = { matcher: "/((?!api|_next|_vercel|.*\\..*).*)" };

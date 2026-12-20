import {safeAuthReturnPath} from "@/lib/auth/return-path";
import { developmentPublicConfig } from "@/lib/supabase/development-config";
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeAuthReturnPath(url.searchParams.get("next"));
  const response = NextResponse.redirect(
    new URL(code ? next : "/auth/sign-in?error=callback", url.origin)
  );

  if (!code) return response;

  let config: ReturnType<typeof developmentPublicConfig>;
  try { config = developmentPublicConfig(); } catch {
    return NextResponse.redirect(new URL("/auth/sign-in?error=callback", url.origin));
  }
  const {url: supabaseUrl, key: supabaseAnonKey} = config;

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(
      new URL("/auth/sign-in?error=callback", url.origin)
    );
  }

  return response;
}

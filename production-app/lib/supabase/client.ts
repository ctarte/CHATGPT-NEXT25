"use client";
import { developmentPublicConfig } from "./development-config";

import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const {url,key:anonKey}=developmentPublicConfig();

  if (!url || !anonKey) {
    throw new Error("Supabase public environment variables are not configured.");
  }

  return createBrowserClient(url, anonKey);
}

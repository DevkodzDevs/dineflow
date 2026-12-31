import { createBrowserClient } from "@supabase/ssr";
import { secureCookie } from "./secure";
export const createClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, secureCookie(typeof location === "undefined" ? null : location.protocol));

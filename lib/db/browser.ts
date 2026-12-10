"use client";
/**
 * Browser Supabase client with the public (anon) key: used only for Realtime presence, the live
 * count of people on the site. It can't read the database: row level security has no policies.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

export function browserDb(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}

export const PRESENCE_CHANNEL = "gtm-online";

export interface PresenceMeta { page: string; firm: boolean; at: string }

/** A random id for this browser (kept), or this tab (not kept). */
export function randomId(): string {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

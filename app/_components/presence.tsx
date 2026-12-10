"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { PRESENCE_CHANNEL, browserDb, randomId, type PresenceMeta } from "@/lib/db/browser";
import { syncFirmProfile } from "./firm-store";

/**
 * Joins the live "who's online" channel, so the admin page can count people on the site right now.
 * Sends only the page path and whether a firm is set up: no names, no IP, nothing stored.
 */
export function Presence() {
  const pathname = usePathname();
  const channel = useRef<RealtimeChannel | null>(null);
  const joined = useRef(false);
  const meta = (): PresenceMeta => ({ page: location.pathname, firm: !!localStorage.getItem("gtm.firmProfile"), at: new Date().toISOString() });

  useEffect(() => {
    syncFirmProfile();
    const db = browserDb();
    if (!db || location.pathname.startsWith("/admin")) return;
    const ch = db.channel(PRESENCE_CHANNEL, { config: { presence: { key: randomId() } } });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") { joined.current = true; void ch.track(meta()); }
    });
    channel.current = ch;
    // setting up or clearing a firm changes the "with a firm" count
    const retrack = () => { if (joined.current) void ch.track(meta()); };
    window.addEventListener("gtm-firm-profile", retrack);
    return () => { window.removeEventListener("gtm-firm-profile", retrack); joined.current = false; channel.current = null; void db.removeChannel(ch); };
  }, []);

  // a page change updates what this visitor is looking at
  useEffect(() => {
    if (joined.current && channel.current) void channel.current.track(meta());
  }, [pathname]);

  return null;
}

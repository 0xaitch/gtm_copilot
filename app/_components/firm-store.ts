"use client";

import { useMemo, useSyncExternalStore } from "react";
import { FirmProfile } from "@/lib/onboarding/profile";

/**
 * The firm profile lives in this browser (localStorage), which reports read from, and a copy is
 * saved on the server (one row per browser, keyed by a random id kept here).
 */
const KEY = "gtm.firmProfile";
const CLIENT_KEY = "gtm.clientId";
const EVENT = "gtm-firm-profile";

function clientId(): string {
  let id = localStorage.getItem(CLIENT_KEY);
  if (!id) {
    id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

const SYNCED_KEY = "gtm.firmSynced";

/** Keep a server copy; the browser copy is what reports use, so a failed save isn't shown. */
function upload(p: FirmProfile) {
  const raw = JSON.stringify(p);
  void fetch("/api/firms", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId: clientId(), profile: p }), keepalive: true,
  }).then((r) => r.json()).then((d) => { if (d?.stored) localStorage.setItem(SYNCED_KEY, raw); }).catch(() => {});
}

export function saveFirmProfile(p: FirmProfile) {
  localStorage.setItem(KEY, JSON.stringify(p));
  window.dispatchEvent(new Event(EVENT));
  upload(p);
}

/** A profile saved before server copies existed (or whose upload failed) is sent once. */
export function syncFirmProfile() {
  const p = readFirmProfile();
  if (p && localStorage.getItem(SYNCED_KEY) !== JSON.stringify(p)) upload(p);
}

export function clearFirmProfile() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

/** The saved profile right now (for sending with a request), or null. */
export function readFirmProfile(): FirmProfile | null {
  try {
    const r = FirmProfile.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(EVENT, cb); };
}

/** The saved profile, or null (also null during server rendering). */
export function useFirmProfile(): FirmProfile | null {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);
  return useMemo(() => {
    if (!raw) return null;
    try {
      const r = FirmProfile.safeParse(JSON.parse(raw));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }, [raw]);
}

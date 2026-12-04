"use client";

import { useMemo, useSyncExternalStore } from "react";
import { FirmProfile } from "@/lib/onboarding/profile";

/**
 * The firm profile lives in this browser (localStorage) for now: nothing about a firm's
 * preferences is stored on the server. Moving it to an account database comes with sign-in.
 */
const KEY = "gtm.firmProfile";
const EVENT = "gtm-firm-profile";

export function saveFirmProfile(p: FirmProfile) {
  localStorage.setItem(KEY, JSON.stringify(p));
  window.dispatchEvent(new Event(EVENT));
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

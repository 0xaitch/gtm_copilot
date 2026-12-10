"use client";

import Link from "next/link";
import { useState } from "react";
import { FIRM_SERVICES, quickProfile, type DetectedFirm, type FirmServiceKey } from "@/lib/onboarding/profile";
import { clearFirmProfile, saveFirmProfile, useFirmProfile } from "./firm-store";
import { Badge, Button, Card, Icon } from "./ui";

const label = (k: string) => FIRM_SERVICES.find((s) => s.key === k)?.label ?? k;

/**
 * Front-page firm setup: a security firm enters its website, we read which services it sells, and
 * every report is then ranked for those services. Without a firm, reports show every service
 * (project view). The full setup (/onboarding) adds verification and preferences.
 */
export function FirmSetup() {
  const firm = useFirmProfile();
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<{ d: DetectedFirm; website: string; picked: FirmServiceKey[] } | null>(null);
  const [editing, setEditing] = useState(false);

  async function detect(e: React.FormEvent) {
    e.preventDefault();
    if (!site.trim()) return;
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/onboarding/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ website: site.trim() }) });
      const d = (await r.json()) as DetectedFirm & { error?: string };
      if (d.error) setError(d.error);
      else setFound({ d, website: site.trim(), picked: d.services.map((s) => s.key) });
    } catch {
      setError("We couldn't read that site. Try again.");
    }
    setBusy(false);
  }

  function save() {
    if (!found?.picked.length) return;
    saveFirmProfile(firm && editing
      ? { ...firm, services: found.picked, updatedAt: new Date().toISOString() }
      : quickProfile(found.d, found.website, found.picked));
    setFound(null); setEditing(false); setSite("");
  }

  const toggle = (k: FirmServiceKey) => found && setFound({ ...found, picked: found.picked.includes(k) ? found.picked.filter((x) => x !== k) : [...found.picked, k] });

  // Set up: show the firm and its services
  if (firm && !editing) {
    return (
      <Card className="p-5" >
        <div id="firm" className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accent"><Icon.shield /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Reports are tailored for {firm.company.name}</p>
            <p className="text-sm text-muted">Ranking only the {firm.services.length} service{firm.services.length === 1 ? "" : "s"} you sell{firm.verification.level === "unverified" ? "" : " · verified"}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button className="px-3 py-1.5 text-[13px]" onClick={() => { setEditing(true); setFound({ d: { services: [], languages: [], chains: [], people: [], notes: [] }, website: firm.company.website, picked: [...firm.services] }); }}>Edit services</Button>
            <Button className="px-3 py-1.5 text-[13px]" onClick={clearFirmProfile} title="Show every service again (project view)">Switch to project view</Button>
            <Link href="/onboarding"
              title="Verify your firm and set ideal clients, deal size and capacity"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-3 text-base font-semibold text-accent-ink shadow-[0_0_28px_-4px_rgb(195_242_61/0.6)] transition hover:brightness-110">
              {firm.person ? "Edit full setup" : "Continue setting up"} <Icon.arrow width={18} height={18} />
            </Link>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">{firm.services.map((k) => <Badge key={k} tone="good">{label(k)}</Badge>)}</div>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <div id="firm" className="flex flex-wrap items-center gap-3">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-400/10 text-sky-300"><Icon.users /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{editing ? `Services ${firm?.company.name ?? "you"} sell${firm ? "s" : ""}` : "Are you a security firm?"}</p>
          <p className="text-sm text-muted">
            {editing ? "Pick what to rank reports for." : "Enter your website. We'll read which services you sell and rank every report for them. Projects: skip this to see every service you may need."}
          </p>
        </div>
      </div>

      {!found && (
        <form onSubmit={detect} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="yourfirm.com" aria-label="Your firm's website"
            className="min-w-0 flex-1 rounded-xl border border-line-2 bg-bg/70 px-4 py-2.5 font-mono text-sm outline-none placeholder:text-faint focus:border-accent/50" />
          <Button variant="primary" disabled={busy || !site.trim()} className="px-5 py-2.5">
            {busy ? "Reading your site…" : <>Tailor to my firm <Icon.arrow width={16} height={16} /></>}
          </Button>
        </form>
      )}
      {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}

      {found && (
        <div className="mt-4">
          {!editing && (
            <p className="text-sm text-muted">
              {found.d.services.length
                ? <>Found <span className="text-ink">{found.d.services.length}</span> service{found.d.services.length === 1 ? "" : "s"} on {found.d.name ?? found.website}. Add or remove any:</>
                : <>We couldn&apos;t tell which services {found.d.name ?? found.website} sells. Pick them:</>}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {FIRM_SERVICES.map((s) => {
              const on = found.picked.includes(s.key);
              const seen = found.d.services.some((x) => x.key === s.key);
              return (
                <button key={s.key} type="button" onClick={() => toggle(s.key)} aria-pressed={on}
                  title={found.d.services.find((x) => x.key === s.key)?.evidence}
                  className={`rounded-lg border px-3 py-1.5 text-sm transition ${on ? "border-accent/60 bg-accent/10 text-accent" : "border-line-2 text-ink/70 hover:border-white/25"}`}>
                  {s.label}{seen && <span className="ml-1.5 text-xs text-sky-300">found</span>}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={save} disabled={!found.picked.length} className="px-5 py-2.5">
              {editing ? "Save services" : `Tailor reports to ${found.picked.length} service${found.picked.length === 1 ? "" : "s"}`}
            </Button>
            <Button onClick={() => { setFound(null); setEditing(false); }}>Cancel</Button>
            {!editing && <span className="text-sm text-faint">You can verify your firm and set preferences later in the full setup.</span>}
          </div>
        </div>
      )}
    </Card>
  );
}

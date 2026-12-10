"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FIRM_SERVICES } from "@/lib/onboarding/profile";
import { PRESENCE_CHANNEL, browserDb, type PresenceMeta } from "@/lib/db/browser";
import { Badge, Button, Card, CardHead, Icon, Logo } from "../_components/ui";

const TOKEN_KEY = "gtm.adminToken";
const label = (k: string) => FIRM_SERVICES.find((s) => s.key === k)?.label ?? k;

interface FirmRow {
  id: string; domain: string | null; name: string; services: string[];
  claimed_verification: string; verified_email: string | null; verified_level: string | null;
  profile: { person?: { name?: string; role?: string; email?: string }; tier?: string; capacity?: string; company?: { website?: string } };
  save_count: number; created_at: string; updated_at: string;
}

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};

/** Live visitors (Supabase Realtime presence) and saved firm profiles. Needs ADMIN_TOKEN. */
export function AdminDashboard() {
  const [token, setToken] = useState<string | null>(null);
  const [entry, setEntry] = useState("");
  const [firms, setFirms] = useState<FirmRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [online, setOnline] = useState<PresenceMeta[] | null>(null);
  const [live, setLive] = useState<"connecting" | "live" | "off">("connecting");

  useEffect(() => { setToken(sessionStorage.getItem(TOKEN_KEY)); }, []); // eslint-disable-line react-hooks/set-state-in-effect

  const load = useCallback(async (t: string) => {
    const r = await fetch("/api/admin/firms", { headers: { authorization: `Bearer ${t}` }, cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { sessionStorage.removeItem(TOKEN_KEY); setToken(null); setError("That token isn't right."); return; }
    if (!r.ok) { setError(d.error ?? "Couldn't load firms."); return; }
    setError(""); setFirms(d.firms); setTotal(d.total);
  }, []);

  // saved firms: load now, then every 30 seconds
  useEffect(() => {
    if (!token) return;
    void load(token); // eslint-disable-line react-hooks/set-state-in-effect
    const t = setInterval(() => void load(token), 30_000);
    return () => clearInterval(t);
  }, [token, load]);

  // people online right now: listen to the presence channel (without joining it)
  useEffect(() => {
    if (!token) return;
    const db = browserDb();
    if (!db) { setLive("off"); return; } // eslint-disable-line react-hooks/set-state-in-effect
    const ch = db.channel(PRESENCE_CHANNEL);
    const sync = () => setOnline(Object.values(ch.presenceState<PresenceMeta>()).map((metas) => metas[0]));
    ch.on("presence", { event: "sync" }, sync)
      .subscribe((status) => setLive(status === "SUBSCRIBED" ? "live" : status === "CLOSED" || status === "CHANNEL_ERROR" ? "off" : "connecting"));
    return () => { void db.removeChannel(ch); };
  }, [token]);

  if (!token) {
    return (
      <main className="mx-auto w-full max-w-md px-6 py-24">
        <Logo />
        <Card className="mt-8 p-6">
          <p className="font-semibold">Admin</p>
          <p className="mt-1 text-sm text-muted">Enter the admin token (ADMIN_TOKEN) to see live users and saved firms.</p>
          <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = entry.trim(); if (!t) return; sessionStorage.setItem(TOKEN_KEY, t); setToken(t); setEntry(""); }}>
            <input type="password" value={entry} onChange={(e) => setEntry(e.target.value)} aria-label="Admin token" placeholder="Admin token" autoComplete="current-password"
              className="min-w-0 flex-1 rounded-xl border border-line-2 bg-bg/70 px-4 py-2.5 font-mono text-sm outline-none placeholder:text-faint focus:border-accent/50" />
            <Button variant="primary" className="px-5 py-2.5">Open</Button>
          </form>
          {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
        </Card>
      </main>
    );
  }

  const count = online?.length ?? 0;
  const withFirm = online?.filter((m) => m?.firm).length ?? 0;
  const pages = Object.entries((online ?? []).reduce<Record<string, number>>((a, m) => { const p = m?.page ?? "?"; a[p] = (a[p] ?? 0) + 1; return a; }, {}))
    .sort((a, b) => b[1] - a[1]);
  const verified = firms?.filter((f) => f.verified_level).length ?? 0;

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/"><Logo /></Link>
        <div className="flex items-center gap-2">
          <Button onClick={() => void load(token)}><Icon.refresh width={15} height={15} /> Refresh</Button>
          <Button onClick={() => { sessionStorage.removeItem(TOKEN_KEY); setToken(null); setFirms(null); }}>Sign out</Button>
        </div>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Card className="p-6">
          <p className="flex items-center gap-2 text-sm text-muted">
            <span className={`h-2 w-2 rounded-full ${live === "live" ? "animate-pulse bg-accent" : live === "off" ? "bg-rose-400" : "bg-amber-300"}`} />
            On the site right now
          </p>
          <p className="mt-2 text-5xl font-semibold tabular-nums">{live === "off" ? "–" : count}</p>
          <p className="mt-2 text-sm text-faint">
            {live === "off" ? "Live count unavailable (Realtime not configured)." : live === "connecting" ? "Connecting…" : `${withFirm} with a firm set up · ${count - withFirm} in project view`}
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-sm text-muted">Firms saved</p>
          <p className="mt-2 text-5xl font-semibold tabular-nums">{firms ? total : "…"}</p>
          <p className="mt-2 text-sm text-faint">{verified} verified by work email</p>
        </Card>
        <Card className="p-6">
          <p className="text-sm text-muted">Where they are</p>
          <div className="mt-3 space-y-1.5 text-sm">
            {pages.length ? pages.map(([p, n]) => (
              <div key={p} className="flex justify-between gap-3"><span className="truncate font-mono text-ink/80">{p}</span><span className="tabular-nums text-muted">{n}</span></div>
            )) : <p className="text-faint">Nobody yet.</p>}
          </div>
        </Card>
      </div>

      <Card className="mt-6 p-6">
        <CardHead icon={<Icon.users />} title="Saved firms" note="Newest first · refreshes every 30 s" tone="sky" />
        {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
        {!firms ? <p className="mt-4 text-sm text-faint">Loading…</p> : !firms.length ? <p className="mt-4 text-sm text-faint">No firms yet.</p> : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-faint">
                <tr><th className="py-2 pr-4 font-medium">Firm</th><th className="py-2 pr-4 font-medium">Services</th><th className="py-2 pr-4 font-medium">Contact</th><th className="py-2 pr-4 font-medium">Verified</th><th className="py-2 font-medium">Updated</th></tr>
              </thead>
              <tbody>
                {firms.map((f) => (
                  <tr key={f.id} className="border-t border-line align-top">
                    <td className="py-3 pr-4">
                      <p className="font-medium">{f.name}</p>
                      {f.domain && <a href={`https://${f.domain}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-muted hover:text-accent">{f.domain}</a>}
                      {f.profile.tier && <p className="text-xs text-faint">{f.profile.tier}{f.profile.capacity ? ` · ${f.profile.capacity.replace(/_/g, " ")}` : ""}</p>}
                    </td>
                    <td className="py-3 pr-4"><div className="flex max-w-md flex-wrap gap-1">{f.services.map((s) => <Badge key={s} tone="good">{label(s)}</Badge>)}</div></td>
                    <td className="py-3 pr-4 text-ink/80">
                      {f.profile.person?.name ? <>{f.profile.person.name}{f.profile.person.role ? <span className="text-muted"> · {f.profile.person.role}</span> : null}</> : <span className="text-faint">Quick setup</span>}
                      {f.verified_email
                        ? <p className="font-mono text-xs text-muted">{f.verified_email}</p>
                        : f.profile.person?.email ? <p className="font-mono text-xs text-faint" title="Entered, not verified">{f.profile.person.email} (unverified)</p> : null}
                    </td>
                    <td className="py-3 pr-4">{f.verified_level ? <Badge tone="good">{f.verified_level}</Badge> : <Badge tone="muted">no</Badge>}</td>
                    <td className="py-3 whitespace-nowrap text-muted" title={new Date(f.updated_at).toLocaleString()}>{ago(f.updated_at)}{f.save_count > 1 ? <span className="text-faint"> · {f.save_count} saves</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </main>
  );
}

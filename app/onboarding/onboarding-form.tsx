"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  CHAINS, FIRM_SERVICES, FirmProfile, LANGUAGES, TEAM_SIZES, emailDomain, emailMatchesSite, isFreeMail,
  siteDomain, tierFor, type DetectedFirm, type FirmServiceKey, type TeamSize,
} from "@/lib/onboarding/profile";
import type { Channel, Segment, Stage } from "@/lib/domain/types";
import { saveFirmProfile, useFirmProfile } from "../_components/firm-store";
import { Badge, Button, Card, Icon, Logo } from "../_components/ui";

/* ---------------- vocabulary shown to people ---------------- */

const ROLES = [["bd", "Business development"], ["founder", "Founder / exec"], ["auditor", "Auditor / researcher"], ["ops", "Operations"], ["other", "Other"]] as const;
const SEGMENTS: [Segment, string][] = [
  ["defi", "DeFi"], ["dex", "DEXs"], ["lending", "Lending"], ["staking", "Staking / restaking"], ["stablecoin", "Stablecoins"],
  ["rwa", "RWA"], ["l1", "L1s"], ["l2", "L2s / rollups"], ["appchain", "Appchains"], ["web3_infra", "Infra / bridges"],
  ["wallet", "Wallets"], ["cex", "Exchanges"], ["nft", "NFT / gaming"], ["launchpad", "Launchpads"], ["token_project", "Token projects"],
  ["saas", "SaaS"], ["fintech", "Fintech"], ["enterprise", "Enterprise"],
];
const STAGES: [Stage, string][] = [["testnet", "On testnet"], ["pre_mainnet", "About to launch"], ["mainnet", "Live"], ["scaling", "Scaling"]];
const CAPACITY = [["available_now", "Available now"], ["2_4_weeks", "In 2–4 weeks"], ["1_2_months", "In 1–2 months"], ["booked_out", "Booked out (nurture leads)"]] as const;
const CHANNELS: [Channel, string][] = [["telegram", "Telegram"], ["email", "Email"], ["x", "X DMs"], ["linkedin", "LinkedIn"]];
const TONES = [["technical", "Technical", "Lead with the code and the risk"], ["friendly", "Friendly", "Warm, founder-to-founder"], ["formal", "Formal", "Polished, enterprise-ready"], ["brief", "Brief", "Three lines, one ask"]] as const;
const EXCLUSION_CHIPS = ["Memecoins", "Gambling / casinos", "Anonymous teams", "Sanctioned jurisdictions", "Unaudited forks"];
const TIER_LABEL = { boutique: "Boutique", mid: "Mid-size", large: "Large" } as const;

const STEPS = ["You", "Company", "Verify", "Profile", "Preferences"] as const;

/* ---------------- draft (saved in this browser as you go) ---------------- */

interface Draft {
  step: number;
  person: { name: string; role: (typeof ROLES)[number][0]; email: string; handle: string };
  company: { name: string; website: string; teamPage: string; github: string; reports: string; docs: string; x: string; contests: string };
  detected?: DetectedFirm;
  verification: { level: "unverified" | "domain" | "verified"; checks: string[]; misses: string[]; at?: string };
  services: FirmServiceKey[];
  languages: string[];
  chains: string[];
  teamSize?: TeamSize;
  auditsPerYear: string;
  notableClients: string[];
  minUsd: string; sweetLow: string; sweetHigh: string;
  capacity?: (typeof CAPACITY)[number][0];
  segments: Segment[]; stages: Stage[]; minRaised: string;
  exclusions: string[]; competitors: string;
  channels: Channel[];
  tone?: (typeof TONES)[number][0];
  samples: string[];
}

const EMPTY: Draft = {
  step: 0,
  person: { name: "", role: "bd", email: "", handle: "" },
  company: { name: "", website: "", teamPage: "", github: "", reports: "", docs: "", x: "", contests: "" },
  verification: { level: "unverified", checks: [], misses: [] },
  services: [], languages: [], chains: [], auditsPerYear: "", notableClients: [],
  minUsd: "", sweetLow: "", sweetHigh: "",
  segments: [], stages: [], minRaised: "", exclusions: [], competitors: "",
  channels: ["telegram", "email"], samples: [""],
};

const DRAFT_KEY = "gtm.onboardingDraft";
const noSubscribe = () => () => {};

/** Reads the saved draft once on the client, then hands it to the form. */
export function Onboarding() {
  const raw = useSyncExternalStore(noSubscribe, () => localStorage.getItem(DRAFT_KEY) ?? "", () => null);
  const saved = useSyncExternalStore(noSubscribe, () => localStorage.getItem("gtm.firmProfile") ?? "", () => null);
  if (raw === null || saved === null) return <Shell><div className="h-96 animate-pulse rounded-2xl bg-panel/60" /></Shell>;
  let initial = EMPTY;
  try {
    if (raw) initial = { ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) };
    else if (saved) initial = draftFrom(FirmProfile.parse(JSON.parse(saved))); // continue from the front-page setup
  } catch { /* start fresh */ }
  return <Shell><Form initial={initial} /></Shell>;
}

/** A saved profile (e.g. from the front-page setup) as a draft to complete. */
function draftFrom(p: FirmProfile): Draft {
  return {
    ...EMPTY,
    person: p.person ? { ...EMPTY.person, ...p.person } : EMPTY.person,
    company: { ...EMPTY.company, ...p.company },
    verification: { level: p.verification.level, checks: p.verification.checks, misses: [], at: p.verification.at },
    services: p.services, languages: p.languages, chains: p.chains, teamSize: p.teamSize,
    auditsPerYear: p.auditsPerYear ? String(p.auditsPerYear) : "", notableClients: p.notableClients,
    minUsd: p.deal.minUsd ? String(p.deal.minUsd) : "",
    sweetLow: p.deal.sweetSpotUsd ? String(p.deal.sweetSpotUsd[0]) : "", sweetHigh: p.deal.sweetSpotUsd ? String(p.deal.sweetSpotUsd[1]) : "",
    capacity: p.capacity, segments: p.icp.segments, stages: p.icp.stages, minRaised: p.icp.minRaisedUsd ? String(p.icp.minRaisedUsd) : "",
    exclusions: p.exclusions, competitors: p.competitors.join(", "), channels: p.channels, tone: p.tone,
    samples: p.sampleMessages.length ? p.sampleMessages : [""],
  };
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[90rem] items-center gap-6 px-6 py-3.5">
          <Link href="/" className="shrink-0 rounded-xl" aria-label="Security GTM Copilot — home"><Logo /></Link>
          <span className="ml-auto text-sm text-muted">Firm setup · about 5 minutes</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">{children}</main>
    </div>
  );
}

function Form({ initial }: { initial: Draft }) {
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState<"" | "detect" | "send" | "verify" | "save">("");
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState<{ devCode?: string } | null>(null);
  const saved = useFirmProfile();
  const [done, setDone] = useState(false);

  useEffect(() => { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); }, [d]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setPerson = (k: keyof Draft["person"], v: string) => setD((x) => ({ ...x, person: { ...x.person, [k]: v } }));
  const setCompany = (k: keyof Draft["company"], v: string) => setD((x) => ({ ...x, company: { ...x.company, [k]: v } }));
  const go = (step: number) => { setError(""); setTried(false); setD((x) => ({ ...x, step })); window.scrollTo({ top: 0 }); };
  // Only point out what's missing once they try to move on, not while the form is still blank.
  const [tried, setTried] = useState(false);
  const next = (action: () => void) => () => { if (stepError) setTried(true); else action(); };

  /* ---- step checks ---- */
  const emailOk = !!emailDomain(d.person.email);
  const emailFree = emailOk && isFreeMail(emailDomain(d.person.email)!);
  const domainOk = !!d.company.website.trim() && emailMatchesSite(d.person.email, d.company.website);
  const stepError = [
    !d.person.name.trim() ? "Add your name or pseudonym." : !emailOk ? "Add your work email." : emailFree ? "Use your work email, not a personal one: it's how we confirm you work at the firm." : "",
    !siteDomain(d.company.website) ? "Add your company's website." : !domainOk ? `Your email (${emailDomain(d.person.email)}) isn't on ${siteDomain(d.company.website)}. Use the website your work email belongs to.` : "",
    "",
    !d.services.length ? "Pick at least one service." : !d.teamSize ? "Pick your team size." : "",
    !d.capacity ? "Tell us how booked you are." : !d.channels.length ? "Pick at least one outreach channel." : !d.tone ? "Pick a tone." : "",
  ][d.step];

  async function post<T>(url: string, body: object): Promise<T & { error?: string }> {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({ error: `Request failed (${r.status})` }))) as T & { error?: string };
  }

  async function detect() {
    setBusy("detect"); setError("");
    const c = d.company;
    const found = await post<DetectedFirm>("/api/onboarding/discover", {
      website: c.website, ...(c.github && { github: c.github }), ...(c.reports && { reports: c.reports }), ...(c.teamPage && { teamPage: c.teamPage }),
    });
    setBusy("");
    if (found.error) { setError(found.error); return; }
    setD((x) => ({
      ...x,
      detected: found,
      company: {
        ...x.company,
        name: x.company.name || found.name || "",
        teamPage: x.company.teamPage || found.teamPage || "",
        github: x.company.github || found.github || "",
        reports: x.company.reports || found.reportsPage || "",
        x: x.company.x || found.x || "",
      },
      // pre-fill only what the person hasn't already chosen
      services: x.services.length ? x.services : found.services.map((s) => s.key),
      languages: x.languages.length ? x.languages : found.languages.slice(0, 6),
      chains: x.chains.length ? x.chains : found.chains.slice(0, 8),
      teamSize: x.teamSize ?? found.teamSize,
      auditsPerYear: x.auditsPerYear || (found.audits?.perYear ? String(found.audits.perYear) : ""),
      step: 2,
    }));
    window.scrollTo({ top: 0 });
  }

  async function sendCode() {
    setBusy("send"); setError("");
    const r = await post<{ ok: boolean; devCode?: string }>("/api/onboarding/send-code", { email: d.person.email, website: d.company.website });
    setBusy("");
    if (r.error) { setError(r.error); return; }
    setCodeSent({ devCode: r.devCode });
    setCode("");
  }

  async function verify() {
    setBusy("verify"); setError("");
    const r = await post<{ level: "domain" | "verified"; checks: string[]; misses: string[]; at: string }>("/api/onboarding/verify", {
      code, website: d.company.website, name: d.person.name, handle: d.person.handle,
      ...(d.company.teamPage && { teamPage: d.company.teamPage }), ...(d.company.github && { github: d.company.github }),
    });
    setBusy("");
    if (r.error) { setError(r.error); return; }
    set("verification", { level: r.level, checks: r.checks, misses: r.misses, at: r.at });
    setCodeSent(null);
  }

  function finish() {
    const num = (s: string) => (s.trim() ? Number(s.replace(/[,$\s]/g, "")) : undefined);
    const auditsPerYear = num(d.auditsPerYear);
    const low = num(d.sweetLow), high = num(d.sweetHigh);
    const profile = FirmProfile.safeParse({
      version: 1,
      person: { ...d.person },
      verification: { level: d.verification.level, checks: d.verification.checks, at: d.verification.at },
      company: { ...d.company, name: d.company.name || d.detected?.name || siteDomain(d.company.website) },
      services: d.services, languages: d.languages, chains: d.chains,
      teamSize: d.teamSize, tier: tierFor(d.teamSize, auditsPerYear ?? (d.detected?.audits ? Math.round(d.detected.audits.total / 5) : undefined)), auditsPerYear,
      notableClients: d.notableClients,
      deal: { minUsd: num(d.minUsd) ?? 0, ...(low !== undefined && high !== undefined ? { sweetSpotUsd: [low, high] } : {}) },
      capacity: d.capacity,
      icp: { segments: d.segments, stages: d.stages, minRaisedUsd: num(d.minRaised) },
      exclusions: d.exclusions,
      competitors: d.competitors.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10),
      channels: d.channels, tone: d.tone,
      sampleMessages: d.samples.map((s) => s.trim()).filter(Boolean),
      updatedAt: new Date().toISOString(),
    });
    if (!profile.success) {
      setError(`Something's missing: ${profile.error.issues.map((i) => i.path.join(".")).slice(0, 3).join(", ")}.`);
      return;
    }
    saveFirmProfile(profile.data);
    localStorage.removeItem(DRAFT_KEY);
    setDone(true);
    window.scrollTo({ top: 0 });
  }

  if (done && saved) return <Done profile={saved} />;

  const tier = tierFor(d.teamSize, Number(d.auditsPerYear) || (d.detected?.audits ? Math.round(d.detected.audits.total / 5) : undefined));

  return (
    <>
      <p className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/[0.06] px-4 py-1.5 text-sm text-accent">
        <span className="h-2 w-2 rounded-full bg-accent" /> Tailor the copilot to your firm
      </p>
      <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Set up your firm</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        We read your public footprint and build your profile for you. You confirm it, and every analysis is then scored
        against what <em>your</em> firm sells, at the deal sizes you take.
      </p>
      {saved && d.step === 0 && (
        <p className="mt-4 text-sm text-muted">You already have a profile for <span className="text-ink">{saved.company.name}</span>. Finishing this replaces it.</p>
      )}

      <Stepper step={d.step} onPick={(i) => i < d.step && go(i)} />

      <Card className="mt-6 p-6 sm:p-8">
        {d.step === 0 && (
          <Section title="Who you are" note="Pseudonyms are fine. Your work email is how we confirm you're at the firm.">
            <Grid>
              <Field label="Name or pseudonym" required>
                <Text value={d.person.name} onChange={(v) => setPerson("name", v)} placeholder="Jane Doe or 0xjane" autoFocus />
              </Field>
              <Select label="Your role" value={d.person.role} options={ROLES} onChange={(v) => setPerson("role", v)} />
              <Field label="Work email" required hint="We send a code here. Personal addresses (Gmail, Proton…) can't prove you work at the firm.">
                <Text value={d.person.email} onChange={(v) => setPerson("email", v)} placeholder="jane@yourfirm.com" type="email" />
              </Field>
              <Field label="Your public profile" hint="X, GitHub or LinkedIn. We match it against your team page and GitHub org.">
                <Text value={d.person.handle} onChange={(v) => setPerson("handle", v)} placeholder="@0xjane or github.com/0xjane" />
              </Field>
            </Grid>
          </Section>
        )}

        {d.step === 1 && (
          <Section title="Your company" note="Only the website is required. Every extra link makes the profile more accurate.">
            <Grid>
              <Field label="Company website" required>
                <Text value={d.company.website} onChange={(v) => setCompany("website", v)} placeholder="yourfirm.com" autoFocus />
              </Field>
              <Field label="Company name" hint="Leave blank and we'll read it from your site.">
                <Text value={d.company.name} onChange={(v) => setCompany("name", v)} placeholder="Your Firm" />
              </Field>
              <Field label="Published audit reports" hint="A GitHub repo or portfolio page. The best signal of your size and specialities.">
                <Text value={d.company.reports} onChange={(v) => setCompany("reports", v)} placeholder="github.com/yourfirm/audits" />
              </Field>
              <Field label="GitHub org">
                <Text value={d.company.github} onChange={(v) => setCompany("github", v)} placeholder="github.com/yourfirm" />
              </Field>
              <Field label="Team page" hint="We try to find it. It also helps verify you.">
                <Text value={d.company.teamPage} onChange={(v) => setCompany("teamPage", v)} placeholder="yourfirm.com/team" />
              </Field>
              <Field label="Docs or services page">
                <Text value={d.company.docs} onChange={(v) => setCompany("docs", v)} placeholder="yourfirm.com/services" />
              </Field>
              <Field label="Company X account">
                <Text value={d.company.x} onChange={(v) => setCompany("x", v)} placeholder="@yourfirm" />
              </Field>
              <Field label="Contest / bounty profiles" hint="Code4rena, Sherlock, Cantina, Immunefi.">
                <Text value={d.company.contests} onChange={(v) => setCompany("contests", v)} placeholder="cantina.xyz/u/yourfirm" />
              </Field>
            </Grid>
          </Section>
        )}

        {d.step === 2 && (
          <Section title="Verify you work there" note={`We'll send a 6-digit code to ${d.person.email}.`}>
            <VerifyStatus v={d.verification} />
            {d.verification.level === "unverified" && (
              <div className="mt-5 flex flex-wrap items-end gap-3">
                {!codeSent ? (
                  <Button variant="primary" onClick={sendCode} disabled={busy === "send"} className="px-5 py-2.5">
                    <Icon.send width={16} height={16} /> {busy === "send" ? "Sending…" : "Send code"}
                  </Button>
                ) : (
                  <>
                    <Field label="Code">
                      <Text value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} placeholder="123456" autoFocus mono />
                    </Field>
                    <Button variant="primary" onClick={verify} disabled={code.length !== 6 || busy === "verify"} className="px-5 py-2.5">
                      {busy === "verify" ? "Checking…" : "Verify"}
                    </Button>
                    <Button onClick={sendCode} disabled={busy === "send"} className="py-2.5">Resend</Button>
                  </>
                )}
              </div>
            )}
            {codeSent?.devCode && (
              <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
                Development mode: email sending isn&apos;t configured, so here&apos;s your code: <span className="font-mono font-semibold">{codeSent.devCode}</span>
              </p>
            )}
            {d.detected && <DetectedSummary f={d.detected} />}
          </Section>
        )}

        {d.step === 3 && (
          <Section title="Your firm, as we read it" note="Everything here is pre-filled from your public footprint. Fix anything that's off.">
            <Label hint="Click to add or remove. Order matters: the first is what we pitch first.">Services you sell</Label>
            <RankedServices value={d.services} onChange={(v) => set("services", v)} evidence={d.detected?.services} />

            <Grid className="mt-8">
              <div>
                <Label>Languages</Label>
                <Chips options={LANGUAGES.map((l) => l.key)} value={d.languages} onChange={(v) => set("languages", v)} />
              </div>
              <div>
                <Label>Chains</Label>
                <Chips options={CHAINS.map((c) => c.key)} value={d.chains} onChange={(v) => set("chains", v)} />
              </div>
            </Grid>

            <Grid className="mt-8">
              <div>
                <Label hint={d.detected?.headcount ? `We counted at least ${d.detected.headcount.count} (${d.detected.headcount.source}). Bigger teams rarely list everyone, so adjust it.` : "We couldn't count your team. Pick the closest."}>Team size</Label>
                <Chips single options={[...TEAM_SIZES]} value={d.teamSize ? [d.teamSize] : []} onChange={(v) => set("teamSize", v[0] as TeamSize | undefined)} />
              </div>
              <Field label="Audits per year" hint={d.detected?.audits ? `${d.detected.audits.total} reports found${d.detected.audits.perYear ? `, about ${d.detected.audits.perYear} a year` : ""}.` : "A rough number is fine."}>
                <Text value={d.auditsPerYear} onChange={(v) => set("auditsPerYear", v.replace(/\D/g, ""))} placeholder="40" mono />
              </Field>
            </Grid>
            <p className="mt-4 text-sm text-muted">
              That makes you a <Badge tone="good">{TIER_LABEL[tier]}</Badge> firm. We use it to judge which deals are the right size for you.
            </p>

            <div className="mt-8">
              <Label hint="Outreach cites these as proof. Pick the ones you're proudest of.">Notable clients</Label>
              <TagInput value={d.notableClients} onChange={(v) => set("notableClients", v)} suggestions={d.detected?.audits?.recent ?? []} placeholder="Add a client and press Enter" />
            </div>
          </Section>
        )}

        {d.step === 4 && (
          <Section title="How you want to sell" note="The things we can't read from your website.">
            <Grid>
              <Field label="Smallest deal you'll take (USD)">
                <Text value={d.minUsd} onChange={(v) => set("minUsd", v)} placeholder="5,000" mono />
              </Field>
              <div>
                <Label>Sweet-spot deal size (USD)</Label>
                <div className="flex items-center gap-2">
                  <Text value={d.sweetLow} onChange={(v) => set("sweetLow", v)} placeholder="15,000" mono />
                  <span className="text-faint">to</span>
                  <Text value={d.sweetHigh} onChange={(v) => set("sweetHigh", v)} placeholder="60,000" mono />
                </div>
              </div>
            </Grid>

            <div className="mt-8">
              <Label hint="Booked out? We'll favour leads that start later and suggest nurturing over pitching.">When could you start a new engagement?</Label>
              <Chips single options={CAPACITY.map(([k]) => k)} labels={Object.fromEntries(CAPACITY)} value={d.capacity ? [d.capacity] : []} onChange={(v) => set("capacity", v[0] as Draft["capacity"])} />
            </div>

            <div className="mt-8">
              <Label hint="Leave empty to consider everyone.">Ideal clients</Label>
              <Chips options={SEGMENTS.map(([k]) => k)} labels={Object.fromEntries(SEGMENTS)} value={d.segments} onChange={(v) => set("segments", v as Segment[])} />
              <div className="mt-3">
                <Chips options={STAGES.map(([k]) => k)} labels={Object.fromEntries(STAGES)} value={d.stages} onChange={(v) => set("stages", v as Stage[])} />
              </div>
              <div className="mt-4 max-w-xs">
                <Field label="Minimum raised (USD, optional)">
                  <Text value={d.minRaised} onChange={(v) => set("minRaised", v)} placeholder="2,000,000" mono />
                </Field>
              </div>
            </div>

            <div className="mt-8">
              <Label hint="We'll skip these leads.">Who you won&apos;t work with</Label>
              <TagInput value={d.exclusions} onChange={(v) => set("exclusions", v)} suggestions={EXCLUSION_CHIPS} placeholder="Add and press Enter" />
            </div>

            <Grid className="mt-8">
              <Field label="Competitors you lose deals to" hint="Comma-separated. We'll suggest how to position against them.">
                <Text value={d.competitors} onChange={(v) => set("competitors", v)} placeholder="Firm A, Firm B" />
              </Field>
              <div>
                <Label>Outreach channels</Label>
                <Chips options={CHANNELS.map(([k]) => k)} labels={Object.fromEntries(CHANNELS)} value={d.channels} onChange={(v) => set("channels", v as Channel[])} />
              </div>
            </Grid>

            <div className="mt-8">
              <Label>Tone</Label>
              <div className="grid gap-2 sm:grid-cols-4">
                {TONES.map(([k, l, desc]) => (
                  <button key={k} type="button" onClick={() => set("tone", k)} aria-pressed={d.tone === k}
                    className={`rounded-xl border px-4 py-3 text-left transition ${d.tone === k ? "border-accent/60 bg-accent/[0.07]" : "border-line-2 hover:border-white/25"}`}>
                    <span className={`block font-medium ${d.tone === k ? "text-accent" : ""}`}>{l}</span>
                    <span className="mt-0.5 block text-sm text-faint">{desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8">
              <Label hint="Optional. Paste up to three that got replies; drafts will follow their style.">Messages that worked</Label>
              {d.samples.map((s, i) => (
                <textarea key={i} value={s} rows={3} maxLength={2000}
                  onChange={(e) => set("samples", d.samples.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder="gm! Saw you just shipped v2 on testnet…" className={`${inputCls} mb-2`} />
              ))}
              {d.samples.length < 3 && <Button onClick={() => set("samples", [...d.samples, ""])}>Add another</Button>}
            </div>
          </Section>
        )}

        {(error || (tried && stepError)) && (
          <p role="alert" className={`mt-6 rounded-lg px-3 py-2 text-sm ${error ? "border border-rose-400/25 bg-rose-400/10 text-rose-200" : "border border-amber-400/25 bg-amber-400/10 text-amber-200"}`}>{error || stepError}</p>
        )}

        <div className="mt-8 flex items-center gap-3 border-t border-line pt-6">
          {d.step > 0 && <Button onClick={() => go(d.step - 1)}>Back</Button>}
          <span className="ml-auto" />
          {d.step === 1 && (
            <Button variant="primary" onClick={next(detect)} disabled={busy === "detect"} className="px-5 py-2.5">
              {busy === "detect" ? "Reading your site, reports and GitHub…" : <>Build my profile <Icon.arrow width={16} height={16} /></>}
            </Button>
          )}
          {d.step === 2 && (
            <Button variant={d.verification.level === "unverified" ? "ghost" : "primary"} onClick={() => go(3)} className="px-5 py-2.5"
              title={d.verification.level === "unverified" ? "You can verify later; the profile is marked unverified until then." : undefined}>
              {d.verification.level === "unverified" ? "Skip for now" : <>Continue <Icon.arrow width={16} height={16} /></>}
            </Button>
          )}
          {(d.step === 0 || d.step === 3) && (
            <Button variant="primary" onClick={next(() => go(d.step + 1))} className="px-5 py-2.5">
              Continue <Icon.arrow width={16} height={16} />
            </Button>
          )}
          {d.step === 4 && (
            <Button variant="primary" onClick={next(finish)} className="px-5 py-2.5">
              Save my profile <Icon.check width={16} height={16} />
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}

/* ---------------- pieces ---------------- */

function Stepper({ step, onPick }: { step: number; onPick: (i: number) => void }) {
  return (
    <ol className="mt-10 flex gap-2">
      {STEPS.map((s, i) => (
        <li key={s} className="flex-1">
          <button type="button" onClick={() => onPick(i)} disabled={i >= step} className="w-full text-left disabled:cursor-default">
            <span className={`block h-1 rounded-full ${i <= step ? "bg-accent" : "bg-white/10"}`} />
            <span className={`mt-2 block text-sm ${i === step ? "text-ink" : i < step ? "text-accent/80 hover:text-accent" : "text-faint"}`}>
              <span className="font-mono text-xs">{String(i + 1).padStart(2, "0")}</span> {s}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-2xl font-semibold">{title}</h2>
      {note && <p className="mt-1 text-muted">{note}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

const Grid = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`grid gap-5 sm:grid-cols-2 ${className}`}>{children}</div>;

function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-2">
      <span className="text-sm font-medium text-ink/90">{children}</span>
      {hint && <span className="mt-0.5 block text-sm text-faint">{hint}</span>}
    </div>
  );
}

function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-ink/90">{label}{required && <span className="text-accent"> *</span>}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-faint">{hint}</span>}
    </label>
  );
}

/**
 * A dropdown in the app's own dark style (a native <select> menu is drawn by the operating system
 * and can't be themed). Keyboard: Enter/Space/arrows open it, arrows move, Enter picks, Esc closes.
 */
function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = options.find(([k]) => k === value)?.[1] ?? "";

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const show = () => { setActive(Math.max(0, options.findIndex(([k]) => k === value))); setOpen(true); };
  const pick = (i: number) => { onChange(options[i][0]); setOpen(false); button.current?.focus(); };

  return (
    <div ref={root} className="relative">
      <span id={`${id}-label`} className="mb-2 block text-sm font-medium text-ink/90">{label}</span>
      <button ref={button} type="button" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); show(); } }}
        className={`${inputCls} flex items-center justify-between text-left ${open ? "border-accent/50" : ""}`}>
        <span id={`${id}-value`}>{current}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
          className={`text-muted transition ${open ? "rotate-180" : ""}`}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ul ref={list} role="listbox" tabIndex={-1} aria-labelledby={`${id}-label`} aria-activedescendant={`${id}-${active}`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
            else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
            else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); button.current?.focus(); }
          }}
          className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-line-2 bg-panel-2 p-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.7)] outline-none">
          {options.map(([k, l], i) => (
            <li key={k} id={`${id}-${i}`} role="option" aria-selected={k === value}
              onMouseEnter={() => setActive(i)} onClick={() => pick(i)}
              className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm ${i === active ? "bg-white/[0.06]" : ""} ${k === value ? "text-accent" : "text-ink/90"}`}>
              {l}
              {k === value && <Icon.check width={16} height={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const inputCls = "w-full rounded-xl border border-line-2 bg-bg/70 px-4 py-2.5 outline-none placeholder:text-faint focus:border-accent/50";

function Text({ value, onChange, mono, ...rest }: { value: string; onChange: (v: string) => void; mono?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <input {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} ${mono ? "font-mono" : ""}`} />;
}

function Chips({ options, value, onChange, labels, single }: { options: string[]; value: string[]; onChange: (v: string[]) => void; labels?: Record<string, string>; single?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" aria-pressed={on}
            onClick={() => onChange(single ? (on ? [] : [o]) : on ? value.filter((v) => v !== o) : [...value, o])}
            className={`rounded-lg border px-3 py-1.5 text-sm transition ${on ? "border-accent/60 bg-accent/10 text-accent" : "border-line-2 text-ink/80 hover:border-white/25"}`}>
            {labels?.[o] ?? o}
          </button>
        );
      })}
    </div>
  );
}

function RankedServices({ value, onChange, evidence }: { value: FirmServiceKey[]; onChange: (v: FirmServiceKey[]) => void; evidence?: DetectedFirm["services"] }) {
  const label = (k: FirmServiceKey) => FIRM_SERVICES.find((s) => s.key === k)?.label ?? k;
  const found = (k: FirmServiceKey) => evidence?.find((e) => e.key === k)?.evidence;
  const move = (i: number, by: number) => {
    const next = [...value];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    onChange(next);
  };
  return (
    <>
      {value.length > 0 && (
        <ol className="mb-4 divide-y divide-line rounded-xl border border-line">
          {value.map((k, i) => (
            <li key={k} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-6 font-mono text-sm text-accent">{i + 1}</span>
              <span className="flex-1">{label(k)}</span>
              {found(k) && <Badge tone="info" title={found(k)}>found on your site</Badge>}
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="px-1.5 text-muted hover:text-accent disabled:opacity-25">↑</button>
              <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="px-1.5 text-muted hover:text-accent disabled:opacity-25">↓</button>
              <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((v) => v !== k))} className="px-1.5 text-muted hover:text-rose-300">×</button>
            </li>
          ))}
        </ol>
      )}
      <Chips options={FIRM_SERVICES.map((s) => s.key).filter((k) => !value.includes(k))}
        labels={Object.fromEntries(FIRM_SERVICES.map((s) => [s.key, `+ ${s.label}`]))}
        value={[]} onChange={(v) => onChange([...value, ...(v as FirmServiceKey[])])} />
    </>
  );
}

function TagInput({ value, onChange, suggestions, placeholder }: { value: string[]; onChange: (v: string[]) => void; suggestions: string[]; placeholder: string }) {
  const [draft, setDraft] = useState("");
  const add = (s: string) => {
    const t = s.trim().slice(0, 60);
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase()) && value.length < 20) onChange([...value, t]);
    setDraft("");
  };
  const rest = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()));
  return (
    <div>
      {value.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1 text-sm text-accent">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="text-accent/70 hover:text-accent">×</button>
            </span>
          ))}
        </div>
      )}
      <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } }} className={inputCls} />
      {rest.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-faint">Suggestions</span>
          {rest.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-lg border border-dashed border-line-2 px-3 py-1 text-sm text-ink/80 hover:border-accent/50 hover:text-accent">+ {s}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function VerifyStatus({ v }: { v: Draft["verification"] }) {
  const tone = v.level === "verified" ? "good" : v.level === "domain" ? "info" : "muted";
  const label = { verified: "Verified", domain: "Email verified", unverified: "Not verified yet" }[v.level];
  return (
    <div className="rounded-xl border border-line bg-bg/40 p-4">
      <div className="flex items-center gap-3">
        <Icon.shield width={18} height={18} className={v.level === "unverified" ? "text-faint" : "text-accent"} />
        <Badge tone={tone}>{label}</Badge>
        {v.level === "domain" && <span className="text-sm text-faint">Enough to continue. A team-page or GitHub match upgrades you to verified.</span>}
      </div>
      {(v.checks.length > 0 || v.misses.length > 0) && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {v.checks.map((c) => <li key={c} className="flex gap-2 text-ink/90"><Icon.check width={16} height={16} className="mt-0.5 shrink-0 text-accent" />{c}</li>)}
          {v.misses.map((m) => <li key={m} className="flex gap-2 text-faint"><span className="w-4 shrink-0 text-center">·</span>{m}</li>)}
        </ul>
      )}
    </div>
  );
}

function DetectedSummary({ f }: { f: DetectedFirm }) {
  const rows: [string, ReactNode][] = [
    ["Company", f.name ?? "—"],
    ["Team page", f.teamPage ? <a href={f.teamPage} target="_blank" rel="noreferrer" className="underline decoration-white/20 underline-offset-4 hover:text-accent">{f.teamPage}</a> : "not found"],
    ["Services found", f.services.length ? f.services.map((s) => FIRM_SERVICES.find((x) => x.key === s.key)?.label).join(", ") : "none"],
    ["Published reports", f.audits ? `${f.audits.total}${f.audits.perYear ? ` (about ${f.audits.perYear} a year)` : ""}` : "not found"],
    ["Team size", f.headcount ? `at least ${f.headcount.count} (${f.headcount.source})` : "couldn't count"],
    ["Stack", [...f.languages.slice(0, 4), ...f.chains.slice(0, 4)].join(", ") || "—"],
  ];
  return (
    <div className="mt-8">
      <h3 className="text-sm font-semibold uppercase tracking-[0.12em] text-faint">What we found · you&apos;ll confirm it next</h3>
      <dl className="mt-3 divide-y divide-line rounded-xl border border-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4 px-4 py-2.5 text-sm">
            <dt className="w-36 shrink-0 text-faint">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {f.notes.length > 0 && <ul className="mt-3 space-y-1 text-sm text-amber-200/80">{f.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </div>
  );
}

function Done({ profile }: { profile: FirmProfile }) {
  const services = profile.services.map((k) => FIRM_SERVICES.find((s) => s.key === k)?.label ?? k);
  return (
    <Card className="p-8">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-accent/10 text-accent"><Icon.check width={26} height={26} /></span>
      <h1 className="mt-5 text-3xl font-bold">{profile.company.name} is set up</h1>
      <p className="mt-2 text-muted">
        {TIER_LABEL[profile.tier]} firm{profile.teamSize ? ` · ${profile.teamSize} people` : ""} · leading with {services[0]}
        {profile.verification.level !== "unverified" ? "" : " · not verified yet"}
      </p>
      <div className="mt-6 flex flex-wrap gap-2">{services.map((s) => <Badge key={s} tone="good">{s}</Badge>)}</div>
      <p className="mt-6 text-sm text-faint">Your profile is saved in this browser and on our server. You can redo this setup any time.</p>
      <div className="mt-8 flex gap-3">
        <Link href="/" className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 font-semibold text-accent-ink hover:brightness-110">
          Start analyzing <Icon.arrow width={16} height={16} />
        </Link>
      </div>
    </Card>
  );
}

/**
 * Makes an analysis about one security firm: what it sells, who it wants to sell to, and what it
 * can take on. Two parts:
 *  - tailorRubrik: the playbook narrowed and reordered to the firm's services, with defaults for
 *    services the playbook lacks, and outreach reworded with the firm's name, clients and tone.
 *  - assessFirmFit + firmAdjustments: project-level and service-level reasons the firm would rank
 *    a lead lower (or higher). Every adjustment carries a sentence the report shows, so a score
 *    is never changed silently.
 */
import { FK } from "@/lib/domain/fact-keys";
import type { Fact, Profile, Source } from "@/lib/domain/types";
import type { Rubrik, ServiceDef, TriggerDef } from "@/lib/rubrik/schema";
import { FIRM_SERVICES, type FirmProfile, type FirmServiceKey } from "./profile";
import { GENERIC_TEMPLATES, SERVICE_LIBRARY } from "./service-library";

/* ---------------- the playbook, tailored ---------------- */

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const label = (k: string) => FIRM_SERVICES.find((s) => s.key === k)?.label ?? k;

/**
 * The playbook's general knowledge for a set of services: who buys each one, in which segments
 * and stages, and how much each trigger matters, under generic names. Services the playbook
 * doesn't define come from the built-in library.
 */
function neutralServices(base: Rubrik, wanted: readonly FirmServiceKey[], channels: ServiceDef["channels"]["web3"]) {
  const services: ServiceDef[] = wanted.map((key) => {
    const own = base.services.find((s) => s.key === key);
    const lib = SERVICE_LIBRARY[key];
    const def: ServiceDef = own ?? {
      key, name: label(key), category: lib.category, ticketBand: lib.ticketBand, icpSegments: lib.icpSegments,
      excludeSegments: [], hotStages: lib.hotStages, requiresB2B: lib.category === "compliance", personas: lib.personas,
      channels: { web3: ["telegram", "x", "email"], web2: ["email", "linkedin"] },
    };
    // the preferred channels first, in order; the rest stay available after them
    const order = (list: ServiceDef["channels"]["web3"]) => [...channels, ...list.filter((c) => !channels.includes(c))];
    // a generic name: the playbook's may name its own products ("SOC 2 via <their platform>")
    return { ...def, name: label(key), channels: { web3: order(def.channels.web3), web2: order(def.channels.web2) } };
  });
  const keys = new Set(services.map((s) => s.key));

  // Triggers: keep the playbook's weights, drop services not wanted, and point the library's
  // triggers at services the playbook didn't define.
  const triggers: TriggerDef[] = base.triggers
    .map((t) => ({ ...t, services: t.services.filter((s) => s === "*" || keys.has(s)) }))
    .filter((t) => t.services.length);
  for (const s of services) {
    if (base.services.some((b) => b.key === s.key)) continue;
    for (const type of SERVICE_LIBRARY[s.key as FirmServiceKey]?.triggers ?? []) {
      const t = triggers.find((x) => x.type === type);
      if (t) { if (!t.services.includes("*") && !t.services.includes(s.key)) t.services.push(s.key); }
      else triggers.push({ type, weight: 0.6, decayDays: 90, services: [s.key] });
    }
  }
  return { services, triggers };
}

/**
 * Project view (no firm set up): every service in the catalogue, so a project can see everything it
 * may need. Ranked on need and coverage gap; budget and reaching a contact don't matter when a
 * project checks itself, and a need exists whether or not a dated trigger was found.
 */
export function catalogueRubrik(base: Rubrik): Rubrik {
  const { services, triggers } = neutralServices(base, FIRM_SERVICES.map((s) => s.key), ["telegram", "email"]);
  return {
    ...base,
    name: "All security services",
    services,
    triggers,
    templates: [],
    claims: [],
    competitors: [],
    pricing: { fixedTiers: [], minimums: {} },
    scoring: {
      ...base.scoring,
      weights: { need: 0.4, gap: 0.4, timing: 0.2, pay: 0, reach: 0 },
      caps: { ...base.scoring.caps, noVerifiedTrigger: 10 },
    },
  };
}

/**
 * The base playbook belongs to the company running this app, so only its general sales knowledge
 * carries over to another firm: who buys each service, in which segments and stages, and how much
 * each trigger matters. Everything that speaks for a company (service names, outreach, claims,
 * client lists, partner products, prices, competitor notes) comes from the firm's own profile.
 */
export function tailorRubrik(base: Rubrik, firm: FirmProfile): Rubrik {
  const { services, triggers } = neutralServices(base, firm.services, firm.channels);
  const keys = new Set(services.map((s) => s.key));

  // Outreach in the firm's voice only: never the playbook's templates, which carry its owner's
  // claims, clients and products.
  const proof = firm.notableClients.length ? `, trusted by ${listOf(firm.notableClients.slice(0, 3))}` : "";
  const personalise = (text: string, service: string) => text
    .replaceAll("{firm}", firm.company.name)
    .replaceAll("{service}", label(service).toLowerCase())
    .replaceAll("{proof}", proof);
  const tone = GENERIC_TEMPLATES[firm.tone];
  const templates: Rubrik["templates"] = services.flatMap((s) => [
    { id: `${s.key}-tg`, service: s.key, channel: "telegram" as const, body: personalise(tone.telegram, s.key) },
    { id: `${s.key}-email`, service: s.key, channel: "email" as const, subject: personalise(tone.subject, s.key), body: personalise(tone.email, s.key) },
  ]);
  // Telegram/email/X/LinkedIn in the firm's order
  templates.sort((a, b) => rank(firm.channels, a.channel) - rank(firm.channels, b.channel));

  // Prices are the firm's own: the playbook's tiers and day rates are another company's pricing.
  const minimums: Record<string, number> = {};
  if (firm.deal.minUsd > 0) for (const k of keys) minimums[k] = firm.deal.minUsd;

  return {
    ...base,
    name: firm.company.name,
    services,
    triggers,
    templates,
    claims: [],
    competitors: firm.competitors.map((name) => ({ name, strengths: "", edge: "" })),
    pricing: { fixedTiers: [], minimums },
  };
}

const rank = (order: string[], c: string) => { const i = order.indexOf(c); return i < 0 ? 99 : i; };
const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/* ---------------- fit: project-level signals ---------------- */

export interface FitNote { text: string; effect: "cap" | "lower" | "boost" | "note"; cap?: number }

export interface ProjectFit {
  notes: FitNote[];               // apply to every service
  languages: string[];            // the project's, lowercased
  chains: string[];
}

const SEGMENT_LABEL: Record<string, string> = {
  defi: "DeFi", dex: "DEXs", lending: "lending", staking: "staking", stablecoin: "stablecoins", rwa: "RWA", l1: "L1s",
  l2: "L2s", appchain: "appchains", web3_infra: "infra", wallet: "wallets", cex: "exchanges", nft: "NFT", launchpad: "launchpads",
  token_project: "token projects", saas: "SaaS", fintech: "fintech", enterprise: "enterprise",
};
const STAGE_LABEL: Record<string, string> = { testnet: "on testnet", pre_mainnet: "about to launch", mainnet: "live", scaling: "scaling", idea: "an idea", unknown: "unknown" };

/** Known exclusion chips → what to look for on the project's own pages. Anything else is matched as typed. */
const EXCLUSION_PATTERNS: Record<string, RegExp> = {
  memecoins: /\bmeme ?coins?\b|\bmemecoin|\bmeme token/i,
  "gambling / casinos": /\bcasinos?\b|\bgambling\b|\bsportsbook\b|\bbetting\b/i,
  "unaudited forks": /\b(?:fork(?:ed)? (?:of|from)|a fork of)\b/i,
};
const ANONYMOUS = /^anonymous teams?$/i;
const UNDETECTABLE = /^sanctioned jurisdictions?$/i;

export function assessFirmFit(
  firm: FirmProfile,
  ctx: { profile: Profile; facts: Fact[]; sources: Source[]; projectDomain?: string },
): ProjectFit {
  const { profile: p, facts } = ctx;
  const notes: FitNote[] = [];

  // Ideal clients
  const known = p.segments.filter((s) => s !== "other");
  if (firm.icp.segments.length && known.length && !known.some((s) => firm.icp.segments.includes(s))) {
    notes.push({ effect: "cap", cap: 5, text: `Not one of your ideal client types (you chose ${firm.icp.segments.map((s) => SEGMENT_LABEL[s] ?? s).join(", ")}).` });
  }
  if (firm.icp.stages.length && p.stage !== "unknown" && !firm.icp.stages.includes(p.stage)) {
    notes.push({ effect: "lower", text: `The project is ${STAGE_LABEL[p.stage] ?? p.stage}; you prefer ${firm.icp.stages.map((s) => STAGE_LABEL[s] ?? s).join(" or ")}.` });
  }
  if (firm.icp.minRaisedUsd) {
    if (p.fundingUsd !== undefined && p.fundingUsd < firm.icp.minRaisedUsd) {
      notes.push({ effect: "cap", cap: 4, text: `Raised ${usd(p.fundingUsd)}, below your ${usd(firm.icp.minRaisedUsd)} minimum.` });
    } else if (p.fundingUsd === undefined) {
      notes.push({ effect: "note", text: `Raise size unknown; you look for at least ${usd(firm.icp.minRaisedUsd)}.` });
    }
  }

  // Exclusions, checked against the project's own pages only (not news or other sites)
  const own = ctx.sources.filter((s) => s.kind === "page" && !s.fromHint && (!ctx.projectDomain || hostOf(s.url).endsWith(ctx.projectDomain)));
  const text = own.map((s) => s.text).join("\n");
  for (const ex of firm.exclusions) {
    if (UNDETECTABLE.test(ex)) continue; // can't be read from public pages; left to the rep
    if (ANONYMOUS.test(ex)) {
      const named = p.contacts.some((c) => c.name && c.affiliation === "strong");
      if (!named) notes.push({ effect: "cap", cap: 5, text: "No named team member found, and you excluded anonymous teams." });
      continue;
    }
    const re = EXCLUSION_PATTERNS[ex.toLowerCase()] ?? new RegExp(`\\b${ex.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const m = text.match(re);
    if (m) notes.push({ effect: "cap", cap: 3, text: `The project's site mentions "${m[0]}", and you excluded ${ex}.` });
  }

  // Capacity
  if (firm.capacity === "booked_out") notes.push({ effect: "cap", cap: 6, text: "You're booked out: nurture this lead rather than pitch it now." });
  if (firm.capacity === "1_2_months") notes.push({ effect: "note", text: "You can start in 1–2 months: pitch for a start date after that." });

  // Incumbents: a competitor already audited them
  const auditText = facts.filter((f) => f.key === FK.audit).map((f) => `${f.quote ?? ""} ${JSON.stringify(f.value)}`).join(" ").toLowerCase();
  for (const c of firm.competitors) {
    if (c.length >= 3 && auditText.includes(c.toLowerCase())) notes.push({ effect: "note", text: `Previously audited by ${c}, a competitor you named: expect an incumbent.` });
  }

  const languages = [...new Set([...p.languages, ...facts.filter((f) => f.key === FK.language).map((f) => String(f.value))].map((l) => l.toLowerCase()))];
  const chains = [...new Set(facts.filter((f) => f.key === FK.chains).flatMap((f) => (Array.isArray(f.value) ? f.value.map(String) : [String(f.value)])))];
  return { notes, languages, chains };
}

const hostOf = (u: string) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ""; } };

/* ---------------- fit: per service ---------------- */

/** EVM chains: a firm that audits Ethereum code audits these too. */
const EVM = /^(?:ethereum|arbitrum|optimism|base|polygon|bsc|binance|bnb|avalanche|avax|zksync|linea|scroll|blast|mantle|mode|gnosis|fantom|sonic|celo|metis|moonbeam|cronos|kava|manta|taiko|berachain|unichain|ink|soneium|abstract|polygon zkevm|op mainnet|world chain|sei evm|hyperevm)/i;
const chainKey = (c: string) => c.toLowerCase().replace(/\s+(?:era|mainnet|chain|l1|network)$/, "").replace(/^bsc$|^binance$/, "bnb");
const langKeys = (l: string) => l.toLowerCase().split(/\s*\/\s*/).map((x) => x.replace(/^c\+\+$/, "c++"));

export interface FirmAdjustment { needDelta: number; payThresholdUsd?: number; notes: FitNote[] }

export function firmAdjustments(service: ServiceDef, firm: FirmProfile, fit: ProjectFit, estimateUsd?: number): FirmAdjustment {
  const notes: FitNote[] = [...fit.notes];
  let needDelta = notes.some((n) => n.effect === "lower") ? -2 : 0;

  const i = firm.services.indexOf(service.key as FirmProfile["services"][number]);
  if (i === 0) { needDelta += 1; notes.push({ effect: "boost", text: "Your lead service." }); }
  else if (i === 1) needDelta += 0.5;

  if (service.category === "web3_code") {
    const firmLangs = firm.languages.flatMap(langKeys);
    if (firmLangs.length && fit.languages.length && !fit.languages.some((l) => firmLangs.includes(l))) {
      notes.push({ effect: "cap", cap: 3, text: `Written in ${fit.languages.join(", ")}, which you don't list.` });
    }
    const firmChains = firm.chains.map(chainKey);
    const evmFirm = firm.chains.some((c) => EVM.test(c));
    if (firmChains.length && fit.chains.length) {
      const match = fit.chains.some((c) => firmChains.some((f) => chainKey(c).includes(f) || f.includes(chainKey(c))) || (evmFirm && EVM.test(c)));
      if (!match) notes.push({ effect: "cap", cap: 4, text: `Deployed on ${fit.chains.slice(0, 3).join(", ")}, outside the chains you cover.` });
    }
  }

  if (estimateUsd !== undefined && firm.deal.minUsd > 0 && estimateUsd < firm.deal.minUsd) {
    notes.push({ effect: "cap", cap: 5, text: `Estimated at ~${usd(estimateUsd)}, below your ${usd(firm.deal.minUsd)} minimum.` });
  }
  // Ability to pay, measured against the firm's own deal size: a project should have raised
  // roughly 40× the engagement to buy it comfortably.
  const target = firm.deal.sweetSpotUsd?.[0] || firm.deal.minUsd;
  return { needDelta, payThresholdUsd: target > 0 ? target * 40 : undefined, notes };
}

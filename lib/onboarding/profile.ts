import { z } from "zod";
import { Channel, Segment, Stage } from "@/lib/domain/types";

/**
 * A security firm's profile, built during onboarding: partly detected from public sources
 * (website, audit reports, GitHub), then confirmed and completed by someone at the firm.
 * Scoring and outreach are tailored to it.
 */

/** Services a security firm can sell. Keys are stable; labels are what people see. */
export const FIRM_SERVICES = [
  { key: "smart_contract_audit", label: "Smart contract audit", pattern: /smart[- ]contracts?\s+(?:security\s+)?(?:audits?|reviews?)|solidity audit|contract audit/i },
  { key: "protocol_audit", label: "Blockchain / protocol audit", pattern: /(?:blockchain|protocol|l1|l2|node|client|consensus|bridge)\s+(?:security\s+)?(?:audits?|reviews?)/i },
  { key: "zk_audit", label: "ZK circuit audit", pattern: /(?:zk|zero[- ]knowledge)\s+(?:circuits?\s+)?(?:audits?|reviews?|security)|circuit audit/i },
  { key: "formal_verification", label: "Formal verification", pattern: /formal verification/i },
  { key: "fuzzing", label: "Fuzzing / invariant testing", pattern: /\bfuzz(?:ing)?\b|invariant testing/i },
  { key: "pentest", label: "Penetration testing", pattern: /penetration test|\bpen[- ]?test/i },
  { key: "red_team", label: "Red teaming", pattern: /red[- ]team/i },
  { key: "wallet_audit", label: "Wallet / dApp security review", pattern: /wallet (?:security|audit)|dapp (?:security|audit)|front[- ]?end (?:security|audit)/i },
  { key: "tokenomics_review", label: "Tokenomics review", pattern: /tokenomics/i },
  { key: "kyc", label: "Team KYC", pattern: /\bkyc\b/i },
  { key: "monitoring", label: "On-chain monitoring", pattern: /(?:on[- ]chain|real[- ]time|threat) monitoring/i },
  { key: "incident_response", label: "Incident response", pattern: /incident response|war[- ]room/i },
  { key: "bug_bounty", label: "Bug bounty / contests", pattern: /bug bount|audit contest|competitive audit/i },
  { key: "soc2", label: "SOC 2", pattern: /\bsoc\s?2\b/i },
  { key: "iso_cert", label: "ISO 27001", pattern: /iso\s?\/?\s?(?:iec\s?)?27001/i },
  { key: "advisory", label: "Security advisory / vCISO", pattern: /advisory|vciso|virtual ciso|security consult/i },
] as const;
export type FirmServiceKey = (typeof FIRM_SERVICES)[number]["key"];
export const FirmServiceKey = z.enum(FIRM_SERVICES.map((s) => s.key) as [FirmServiceKey, ...FirmServiceKey[]]);

export const LANGUAGES = [
  { key: "Solidity", pattern: /\bsolidity\b/i },
  { key: "Vyper", pattern: /\bvyper\b/i },
  { key: "Rust", pattern: /\brust\b/i },
  { key: "Move", pattern: /\bmove\b(?=[^.]{0,40}(?:language|contracts?|modules?|sui|aptos))|\bmove language\b/i },
  { key: "Cairo", pattern: /\bcairo\b/i },
  { key: "Go", pattern: /\bgolang\b|\bgo\b(?=[^.]{0,20}(?:code|client|node))/i },
  { key: "TypeScript", pattern: /\btypescript\b/i },
  { key: "Circom", pattern: /\bcircom\b/i },
  { key: "Noir", pattern: /\bnoir\b/i },
  { key: "Huff", pattern: /\bhuff\b/i },
  { key: "FunC / Tact", pattern: /\bfunc\b(?=[^.]{0,30}ton)|\btact\b/i },
  { key: "Plutus / Aiken", pattern: /\bplutus\b|\baiken\b/i },
  { key: "C / C++", pattern: /\bc\+\+|\bcpp\b/i },
] as const;

export const CHAINS = [
  { key: "Ethereum", pattern: /\bethereum\b|\bevm\b/i },
  { key: "Arbitrum", pattern: /\barbitrum\b/i },
  { key: "Optimism", pattern: /\boptimism\b/i },
  { key: "Base", pattern: /\bbase (?:chain|network|mainnet)\b|\bon base\b/i },
  { key: "Polygon", pattern: /\bpolygon\b/i },
  { key: "BNB Chain", pattern: /\bbnb\b|\bbsc\b|binance smart chain/i },
  { key: "Avalanche", pattern: /\bavalanche\b/i },
  { key: "zkSync", pattern: /\bzksync\b/i },
  { key: "Starknet", pattern: /\bstarknet\b/i },
  { key: "Solana", pattern: /\bsolana\b/i },
  { key: "Sui", pattern: /\bsui\b/i },
  { key: "Aptos", pattern: /\baptos\b/i },
  { key: "Cosmos", pattern: /\bcosmos\b|\bcosmwasm\b/i },
  { key: "Polkadot", pattern: /\bpolkadot\b|\bsubstrate\b/i },
  { key: "NEAR", pattern: /\bnear protocol\b|\bnear\b(?=[^.]{0,20}(?:chain|contracts?))/i },
  { key: "TON", pattern: /\bton\b(?=[^.]{0,20}(?:blockchain|chain|contracts?))|the open network/i },
  { key: "Bitcoin", pattern: /\bbitcoin\b|\bbtc l2\b/i },
  { key: "Cardano", pattern: /\bcardano\b/i },
  { key: "Tron", pattern: /\btron\b/i },
  { key: "Hyperliquid", pattern: /\bhyperliquid\b/i },
] as const;

/** Headcount bands. The band, not an exact number, is what drives tailoring. */
export const TEAM_SIZES = ["1-5", "6-15", "16-50", "51-150", "150+"] as const;
export const TeamSize = z.enum(TEAM_SIZES);
export type TeamSize = z.infer<typeof TeamSize>;

export const FirmTier = z.enum(["boutique", "mid", "large"]);
export type FirmTier = z.infer<typeof FirmTier>;

export function tierFor(size?: TeamSize, auditsPerYear?: number): FirmTier {
  const bySize: FirmTier | undefined = !size ? undefined : size === "1-5" || size === "6-15" ? "boutique" : size === "16-50" ? "mid" : "large";
  const byAudits: FirmTier | undefined = auditsPerYear === undefined ? undefined : auditsPerYear < 30 ? "boutique" : auditsPerYear <= 120 ? "mid" : "large";
  const rank = { boutique: 0, mid: 1, large: 2 } as const;
  if (bySize && byAudits) return rank[bySize] >= rank[byAudits] ? bySize : byAudits; // the bigger signal wins
  return bySize ?? byAudits ?? "boutique";
}

export function sizeFromHeadcount(n: number): TeamSize {
  return n <= 5 ? "1-5" : n <= 15 ? "6-15" : n <= 50 ? "16-50" : n <= 150 ? "51-150" : "150+";
}

/** Email providers anyone can sign up to — they prove nothing about employment. */
const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|pm|tutanota|tuta|gmx|mail|yandex|zoho|hey|fastmail|qq|163|126)\.[a-z.]+$/i;
export const isFreeMail = (domain: string) => FREE_MAIL.test(domain);

export function emailDomain(email: string): string | undefined {
  const m = email.trim().toLowerCase().match(/^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/);
  return m?.[1];
}

/** The site's registrable domain: "https://www.halborn.com/x" → "halborn.com". */
export function siteDomain(website: string): string | undefined {
  try {
    const u = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/** The email belongs to the site's domain or one of its subdomains ("jane@eu.firm.io" ↔ firm.io). */
export function emailMatchesSite(email: string, website: string): boolean {
  const ed = emailDomain(email);
  const sd = siteDomain(website);
  if (!ed || !sd || isFreeMail(ed)) return false;
  const base = (d: string) => d.split(".").slice(-2).join(".");
  return ed === sd || ed.endsWith(`.${sd}`) || sd.endsWith(`.${ed}`) || base(ed) === base(sd);
}

const Url = z.string().trim().max(300);

export const FirmProfile = z.object({
  version: z.literal(1),
  // Step 1: who (absent for a quick setup from the front page: just the firm's website)
  person: z.object({
    name: z.string().trim().min(1).max(80),
    role: z.enum(["bd", "founder", "auditor", "ops", "other"]),
    email: z.string().trim().max(200),
    handle: z.string().trim().max(100).default(""),  // X, GitHub or LinkedIn
  }).optional(),
  verification: z.object({
    level: z.enum(["unverified", "domain", "verified"]),
    checks: z.array(z.string()).default([]),
    at: z.string().optional(),
  }).default({ level: "unverified", checks: [] }),
  // Step 2: sources
  company: z.object({
    name: z.string().trim().min(1).max(100),
    website: Url,
    teamPage: Url.default(""),
    github: Url.default(""),
    reports: Url.default(""),
    docs: Url.default(""),
    x: Url.default(""),
    contests: Url.default(""),
  }),
  // Step 3: confirmed profile
  services: z.array(FirmServiceKey).min(1),     // ranked: first = sell first
  languages: z.array(z.string()).default([]),
  chains: z.array(z.string()).default([]),
  teamSize: TeamSize.optional(),
  tier: FirmTier.default("boutique"),
  auditsPerYear: z.number().int().min(0).max(5000).optional(),
  notableClients: z.array(z.string().max(80)).max(20).default([]),
  // Step 4: preferences
  deal: z.object({
    minUsd: z.number().min(0).default(0),
    sweetSpotUsd: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
  }).prefault({}),
  capacity: z.enum(["available_now", "2_4_weeks", "1_2_months", "booked_out"]).default("available_now"),
  icp: z.object({
    segments: z.array(Segment).default([]),
    stages: z.array(Stage).default([]),
    minRaisedUsd: z.number().min(0).optional(),
  }).prefault({}),
  exclusions: z.array(z.string().max(60)).max(20).default([]),
  competitors: z.array(z.string().max(60)).max(10).default([]),
  channels: z.array(Channel).min(1).default(["telegram", "email"]),
  tone: z.enum(["technical", "friendly", "formal", "brief"]).default("technical"),
  sampleMessages: z.array(z.string().max(2000)).max(3).default([]),
  updatedAt: z.string(),
});
export type FirmProfile = z.infer<typeof FirmProfile>;

/**
 * A profile from the firm's website alone (front-page setup): its detected services and stack,
 * defaults for everything else. The full setup at /onboarding adds verification and preferences.
 */
export function quickProfile(d: DetectedFirm, website: string, services: FirmServiceKey[]): FirmProfile {
  return FirmProfile.parse({
    version: 1,
    company: {
      name: d.name ?? siteDomain(website) ?? website, website,
      teamPage: d.teamPage ?? "", github: d.github ?? "", reports: d.reportsPage ?? "", x: d.x ?? "",
    },
    services,
    languages: d.languages.slice(0, 8),
    chains: d.chains.slice(0, 10),
    teamSize: d.teamSize,
    tier: d.tier ?? tierFor(d.teamSize, d.audits ? (d.audits.perYear ?? Math.round(d.audits.total / 5)) : undefined),
    auditsPerYear: d.audits?.perYear,
    updatedAt: new Date().toISOString(),
  });
}

/** What detection found, before the person confirms it. Every field is optional. */
export interface DetectedFirm {
  name?: string;
  domain?: string;
  teamPage?: string;
  reportsPage?: string;
  github?: string;
  x?: string;
  services: { key: FirmServiceKey; evidence: string }[];
  languages: string[];
  chains: string[];
  headcount?: { count: number; source: string };
  teamSize?: TeamSize;
  audits?: { total: number; perYear?: number; byYear: Record<string, number>; source: string; recent: string[] };
  tier?: FirmTier;
  people: { name: string; handle?: string }[];    // from the team page, used for identity checks
  notes: string[];                                // what we couldn't read, and why
}

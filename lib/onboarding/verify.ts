/**
 * Proving someone works at the firm, without a database:
 *  1. Email: a 6-digit code sent to an address on the firm's own domain. The code's hash and
 *     expiry travel in an HMAC-signed token (an httpOnly cookie), so the server keeps no state.
 *  2. Identity: their name or handle appears on the firm's team page, or GitHub confirms they're
 *     a public member of the firm's org.
 * Email alone gives "domain"; email plus an identity check gives "verified".
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { createFetcher, extractLinks, extractXHandles, htmlToText, type Fetcher } from "@/lib/connectors/web";
import { githubIsPublicMember, parseGithubOwner } from "@/lib/connectors/github";
import { emailDomain, emailMatchesSite, siteDomain } from "./profile";

const CODE_TTL_MS = 10 * 60_000;
export const SESSION_TTL_S = 30 * 24 * 3600;

let devSecret: string | undefined;
function secret(): string {
  const s = process.env.ONBOARDING_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("ONBOARDING_SECRET must be set (32+ random characters) to verify emails.");
  return (devSecret ??= randomBytes(32).toString("hex")); // dev only: codes stop working after a restart
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString("utf8");
const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

export function seal(payload: object): string {
  const body = b64(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function unseal<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try { return JSON.parse(unb64(body)) as T; } catch { return null; }
}

const codeHash = (code: string, email: string) => createHash("sha256").update(`${code}:${email}`).digest("hex");

interface CodeToken { e: string; d: string; h: string; x: number }

/** Too many codes for one address in an hour → refuse (per server instance). */
const sent = new Map<string, number[]>();
function allowSend(email: string): boolean {
  const now = Date.now();
  const recent = (sent.get(email) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 5) return false;
  sent.set(email, [...recent, now]);
  return true;
}

export type IssueResult = { ok: true; token: string; code: string } | { ok: false; error: string };

export function issueCode(rawEmail: string, website: string): IssueResult {
  const email = rawEmail.trim().toLowerCase();
  const domain = emailDomain(email);
  if (!domain) return { ok: false, error: "That doesn't look like an email address." };
  if (!emailMatchesSite(email, website)) {
    return { ok: false, error: `Use your work email at ${siteDomain(website) ?? "your company's domain"}. Personal addresses (Gmail, Proton…) can't prove you work there.` };
  }
  if (!allowSend(email)) return { ok: false, error: "Too many codes sent to this address. Try again in an hour." };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const token = seal({ e: email, d: domain, h: codeHash(code, email), x: Date.now() + CODE_TTL_MS } satisfies CodeToken);
  return { ok: true, token, code };
}

/** Wrong guesses per token (per server instance); 5 and the code is dead. */
const attempts = new Map<string, number>();
/** Codes already used (per server instance), so a copied token can't be replayed. */
const used = new Map<string, number>();

export function checkCode(token: string | undefined, rawCode: string): { ok: true; email: string; domain: string } | { ok: false; error: string } {
  const t = unseal<CodeToken>(token);
  if (!t) return { ok: false, error: "No code is pending. Send a new one." };
  if (Date.now() > t.x) return { ok: false, error: "That code has expired. Send a new one." };
  if (used.has(t.h)) return { ok: false, error: "That code was already used. Send a new one." };
  const tries = attempts.get(t.h) ?? 0;
  if (tries >= 5) return { ok: false, error: "Too many wrong attempts. Send a new code." };
  const code = rawCode.replace(/\D/g, "");
  if (codeHash(code, t.e) !== t.h) {
    attempts.set(t.h, tries + 1);
    return { ok: false, error: "That code isn't right." };
  }
  attempts.delete(t.h);
  for (const [h, exp] of used) if (Date.now() > exp) used.delete(h);
  used.set(t.h, t.x);
  return { ok: true, email: t.e, domain: t.d };
}

/* ---------------- identity ---------------- */

export interface ParsedHandle { x?: string; github?: string; linkedin?: string; bare?: string }

/** "@jane", "x.com/jane", "github.com/jane", "linkedin.com/in/jane-doe" → which network, which name. */
export function parseHandle(raw: string): ParsedHandle {
  const s = raw.trim();
  if (!s) return {};
  const gh = s.match(/github\.com\/([A-Za-z0-9-]{1,39})/i)?.[1];
  if (gh) return { github: gh };
  const x = s.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i)?.[1];
  if (x) return { x };
  const li = s.match(/linkedin\.com\/in\/([A-Za-z0-9-_%]+)/i)?.[1];
  if (li) return { linkedin: li.toLowerCase() };
  const bare = s.replace(/^@/, "").match(/^[A-Za-z0-9_-]{1,39}$/)?.[0];
  return bare ? { bare } : {};
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export interface IdentityInput { name: string; handle: string; teamPage?: string; github?: string }
export interface IdentityResult { checks: string[]; misses: string[] }

export async function checkIdentity(input: IdentityInput, fetcher: Fetcher = createFetcher({ timeoutMs: 8_000 })): Promise<IdentityResult> {
  const checks: string[] = [];
  const misses: string[] = [];
  const h = parseHandle(input.handle);

  if (input.teamPage) {
    const page = await fetcher.get(input.teamPage);
    if (!page) misses.push("We couldn't read the team page.");
    else {
      const text = ` ${norm(htmlToText(page.html))} `;
      const links = extractLinks(page.html, page.url);
      const xs = extractXHandles(links).map((x) => x.toLowerCase());
      const lis = links.map((l) => l.match(/linkedin\.com\/in\/([A-Za-z0-9-_%]+)/i)?.[1]?.toLowerCase()).filter(Boolean);
      const name = norm(input.name);
      const nameHit = name.length >= 3 && text.includes(` ${name} `);
      const handle = (h.x ?? h.bare)?.toLowerCase();
      const handleHit = (!!handle && xs.includes(handle)) || (!!h.linkedin && lis.includes(h.linkedin))
        || (!!handle && handle.length >= 4 && text.includes(` ${norm(handle)} `));
      if (nameHit) checks.push("Your name is on the team page");
      if (handleHit) checks.push("Your handle is linked from the team page");
      if (!nameHit && !handleHit) misses.push("We didn't find your name or handle on the team page.");
    }
  }

  const org = parseGithubOwner(input.github);
  const user = h.github ?? h.bare;
  if (org && user) {
    const member = await githubIsPublicMember(org, user);
    if (member) checks.push(`GitHub confirms @${user} is a public member of ${org}`);
    else if (member === false && h.github) misses.push(`@${user} isn't a public member of the ${org} GitHub org (membership may be private).`);
  }
  return { checks, misses };
}

export interface FirmSession { email: string; domain: string; level: "domain" | "verified"; checks: string[]; at: string }

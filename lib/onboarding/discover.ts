/**
 * Reads a security firm's public footprint (website, team page, published reports, GitHub) and
 * proposes a profile for the person onboarding to confirm. Passive reads only, through the same
 * SSRF-guarded fetcher the pipeline uses. Nothing here is trusted until a person confirms it.
 */
import {
  createFetcher, extractLinks, extractSiteName, extractTitle, extractXHandles, pageText, type Fetcher,
} from "@/lib/connectors/web";
import { githubPublicMemberCount, githubReportFiles, parseGithubOwner } from "@/lib/connectors/github";
import { brandFromDomain, pickProjectName } from "@/lib/pipeline/util";
import {
  CHAINS, FIRM_SERVICES, LANGUAGES, siteDomain, sizeFromHeadcount, tierFor, type DetectedFirm,
} from "./profile";

export interface DiscoverInput { website: string; github?: string; reports?: string; teamPage?: string }

const TEAM_PATH = /\/(?:team|about(?:-us)?|people|company|who-we-are|our-team|leadership)(?:[/?#]|$)/i;
const REPORTS_PATH = /\/(?:audits?|portfolio|reports?|publications?|security-reports?|reviews|case-studies|our-work)(?:[/?#]|$)/i;
const SERVICES_PATH = /\/(?:services?|solutions?|offerings?|smart-contract-audit|blockchain-security|penetration-testing|what-we-do)(?:[/?#-]|$)/i;

const toUrl = (s: string) => {
  const raw = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try { return new URL(raw).toString(); } catch { return raw; }
};
const onSite = (url: string, domain: string) => {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return h === domain || h.endsWith(`.${domain}`);
  } catch { return false; }
};

export async function discoverFirm(input: DiscoverInput, fetcher: Fetcher = createFetcher({ timeoutMs: 8_000 })): Promise<DetectedFirm> {
  const notes: string[] = [];
  const domain = siteDomain(input.website);
  const found: DetectedFirm = { domain, services: [], languages: [], chains: [], people: [], notes };
  if (!domain) { notes.push("That website address doesn't look valid."); return found; }

  const home = await fetcher.get(toUrl(input.website));
  if (!home) notes.push("We couldn't read the website (it may block automated visitors). Fill in the details below by hand.");
  const homeLinks = home ? extractLinks(home.html, home.url) : [];
  found.name = home ? pickProjectName(extractTitle(home.html), extractSiteName(home.html), domain) : undefined;
  found.name ??= brandFromDomain(domain)?.replace(/^./, (c) => c.toUpperCase());

  const sameSite = homeLinks.filter((l) => onSite(l, domain));
  const pick = (re: RegExp) => sameSite.find((l) => re.test(new URL(l).pathname));
  found.teamPage = input.teamPage?.trim() ? toUrl(input.teamPage.trim()) : pick(TEAM_PATH);
  found.reportsPage = input.reports?.trim() ? toUrl(input.reports.trim()) : pick(REPORTS_PATH);
  const servicePages = [...new Set(sameSite.filter((l) => SERVICES_PATH.test(new URL(l).pathname)))].slice(0, 3);

  const ghOwner = parseGithubOwner(input.github?.trim() || homeLinks.find((l) => /github\.com\/[A-Za-z0-9-]+\/?$/i.test(l)));
  found.github = ghOwner ? `https://github.com/${ghOwner}` : undefined;
  const brand = brandFromDomain(domain) ?? "";
  const handles = extractXHandles(homeLinks);
  const ownX = handles.find((h) => h.toLowerCase().includes(brand.toLowerCase())) ?? (handles.length === 1 ? handles[0] : undefined);
  if (ownX) found.x = `https://x.com/${ownX}`;

  // Read the pages we found, plus GitHub, in parallel.
  const reportsIsGithub = !!found.reportsPage && /github\.com/i.test(found.reportsPage);
  const [team, reports, services, ghReports, ghMembers] = await Promise.all([
    found.teamPage ? fetcher.get(found.teamPage) : null,
    found.reportsPage && !reportsIsGithub ? fetcher.get(found.reportsPage) : null,
    Promise.all(servicePages.map((u) => fetcher.get(u))),
    (() => {
      const owner = reportsIsGithub ? parseGithubOwner(found.reportsPage) : ghOwner;
      return owner ? githubReportFiles(owner) : Promise.resolve([]);
    })(),
    ghOwner ? githubPublicMemberCount(ghOwner) : Promise.resolve(null),
  ]);
  if (found.teamPage && !team) notes.push(`We couldn't read the team page (${found.teamPage}).`);
  if (!found.teamPage) notes.push("We didn't find a team page. Add its link if you have one; it helps verify you.");

  const pages = [home, team, reports, ...services].filter((p): p is NonNullable<typeof p> => !!p);
  const siteText = pages.map((p) => pageText(p.html)).join("\n");
  const reportNames = ghReports.flatMap((r) => r.files.map((f) => f.path));
  const allText = `${siteText}\n${reportNames.join("\n")}`;

  // Services: anything the site says it offers, in the order the site first mentions it.
  found.services = FIRM_SERVICES
    .map((s) => ({ s, m: siteText.match(s.pattern) }))
    .filter((x) => x.m)
    .sort((a, b) => (a.m!.index ?? 0) - (b.m!.index ?? 0))
    .map(({ s, m }) => ({ key: s.key, evidence: around(siteText, m!.index ?? 0) }));

  // Languages and chains: most-mentioned first, across the site and report filenames.
  found.languages = ranked(LANGUAGES, allText);
  found.chains = ranked(CHAINS, allText);

  // Team: people linked from the team page (LinkedIn profiles, X handles other than the firm's own).
  if (team) {
    const links = extractLinks(team.html, team.url);
    const linkedin = new Set(links.map((l) => l.match(/linkedin\.com\/in\/([A-Za-z0-9-_%]+)/i)?.[1]?.toLowerCase()).filter(Boolean));
    const xs = extractXHandles(links).filter((h) => h.toLowerCase() !== ownX?.toLowerCase());
    found.people = [...xs.map((h) => ({ name: h, handle: h })), ...[...linkedin].map((s) => ({ name: s! }))];
    const count = Math.max(linkedin.size, xs.length);
    if (count >= 2) found.headcount = { count, source: "people linked from the team page" };
  }
  if (ghMembers && ghMembers > (found.headcount?.count ?? 0)) {
    found.headcount = { count: ghMembers, source: "public members of the GitHub org" };
  }
  if (found.headcount) found.teamSize = sizeFromHeadcount(found.headcount.count);

  // Audits: published reports on GitHub, else report links on the reports page.
  const ghFiles = ghReports.flatMap((r) => r.files);
  if (ghFiles.length) {
    found.audits = countAudits(ghFiles.map((f) => f.path), `${ghReports.map((r) => r.repo).join(", ")}`, brand);
  } else if (reports) {
    const links = extractLinks(reports.html, reports.url).filter((l) => /\.pdf(?:$|\?)/i.test(l) || /audit|report/i.test(new URL(l).pathname.split("/").pop() ?? ""));
    const unique = [...new Set(links)].filter((l) => l !== reports.url);
    if (unique.length) found.audits = countAudits(unique.map((l) => decodeURIComponent(new URL(l).pathname)), reports.url, brand);
  }
  if (!found.audits) notes.push("We didn't find published audit reports. Add the link if you publish them; it's the best signal of your size and specialities.");

  if (found.teamSize || found.audits) found.tier = tierFor(found.teamSize, yearlyHint(found.audits));
  return found;
}

/**
 * Audits a year for sizing: the measured rate, else the total spread over ~5 years (most firms'
 * public archives go back about that far). Only used to place the firm in a tier, never shown as a fact.
 */
export function yearlyHint(a?: DetectedFirm["audits"]): number | undefined {
  return a?.perYear ?? (a ? Math.round(a.total / 5) : undefined);
}

function around(text: string, i: number, pad = 70): string {
  const s = Math.max(0, i - pad);
  return `${s > 0 ? "…" : ""}${text.slice(s, i + pad).replace(/\s+/g, " ").trim()}…`;
}

function ranked(list: readonly { key: string; pattern: RegExp }[], text: string): string[] {
  return list
    .map((x) => ({ key: x.key, n: [...text.matchAll(new RegExp(x.pattern.source, "gi"))].length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.key);
}

const YEAR = /(?:^|[^0-9])(20[12][0-9])(?:[^0-9]|$)/;

/**
 * Report paths/URLs → totals, a per-year breakdown (from years in the path or filename) and the
 * most recent client-looking names, e.g. "2024/Morpho-Blue-Audit.pdf" → "Morpho Blue".
 * The yearly rate is only estimated when most reports carry a year; otherwise a handful of
 * dated files would stand in for hundreds of undated ones.
 */
export function countAudits(paths: string[], source: string, firmBrand = ""): NonNullable<DetectedFirm["audits"]> {
  const byYear: Record<string, number> = {};
  const dated: { year: number; name: string }[] = [];
  let withYear = 0;
  for (const p of paths) {
    const y = p.match(YEAR)?.[1];
    if (y) { byYear[y] = (byYear[y] ?? 0) + 1; withYear++; }
    dated.push({ year: y ? Number(y) : 0, name: clientName(p, firmBrand) });
  }
  const now = new Date().getFullYear();
  const years = Object.keys(byYear).map(Number).filter((y) => y <= now);
  let perYear: number | undefined;
  if (withYear >= paths.length * 0.6) {
    if (byYear[now - 1]) perYear = byYear[now - 1];                     // last full year
    else if (years.length >= 2) {
      const span = Math.max(...years) - Math.min(...years) + 1;
      perYear = Math.round(years.reduce((n, y) => n + byYear[y], 0) / span);
    }
  }
  const recent = clientsFrom(dated.sort((a, b) => b.year - a.year).map((d) => d.name)).slice(0, 12);
  return { total: paths.length, perYear, byYear, source, recent };
}

/**
 * Report names → client names, most recent first. Several reports for one client ("Layer Zero OFT
 * Wrapper", "Layer Zero Core") collapse to the words they share ("Layer Zero").
 */
export function clientsFrom(names: string[]): string[] {
  const ok = names.filter((n) => n.length >= 2 && n.length <= 40);
  const lead = (n: string) => n.split(" ").slice(0, 2).join(" ");
  const counts = new Map<string, number>();
  for (const n of ok) counts.set(lead(n).toLowerCase(), (counts.get(lead(n).toLowerCase()) ?? 0) + 1);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const n of ok) {
    const name = (counts.get(lead(n).toLowerCase()) ?? 0) > 1 ? lead(n) : n;
    if (!seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); out.push(name); }
  }
  return out;
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const FILLER = new RegExp(
  String.raw`\b(?:final|draft|audit(?:s|ing)?|reports?|security\s*reviews?|security|reviews?|assessment|smart|contracts?|code|pentest|penetration|testing|test|by|the|and|for|of|public|fixed|updated?|mitigations?|re-?audit|summary|\d{1,2}(?:st|nd|rd|th)?|20[12]\d|${MONTHS})\b`,
  "gi",
);

export function clientName(path: string, firmBrand = ""): string {
  const file = path.split("/").pop() ?? path;
  let s = file
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/securityreview|smartcontract|auditreport/gi, " ")
    .replace(/[()[\]{},;]+/g, " ");
  if (firmBrand.length >= 3) s = s.replace(new RegExp(String.raw`\b${firmBrand.replace(/[^a-z0-9]/gi, "")}\b`, "gi"), " ");
  return s.replace(FILLER, " ").replace(/\s+/g, " ").trim();
}

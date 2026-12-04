/**
 * Resolve, for a contract address: find where it's deployed and read its verified source, record
 * what the code says as facts, then find the project's website (DefiLlama's listing for the
 * address, or the domain in the source's security contact) and continue as for a website.
 * With no website, the analysis continues from the contract alone.
 */
import { lookupContract, EVM_CHAINS, type ContractInfo, type ContractInput } from "@/lib/connectors/contract";
import { findProtocolByAddress, siteOrigin } from "@/lib/connectors/defillama";
import { FK } from "@/lib/domain/fact-keys";
import type { Fact, Segment } from "@/lib/domain/types";
import type { AnalysisContext, StepDeps } from "../types";
import { newId, rootDomain } from "../util";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** What the code does → segment guesses (inferences; DefiLlama's category overrides them). */
const FEATURE_SEGMENTS: [string, Segment[]][] = [
  ["lending", ["lending", "defi"]], ["dex", ["dex", "defi"]], ["vault", ["defi"]], ["staking", ["staking", "defi"]],
  ["bridge", ["web3_infra"]], ["erc721", ["nft"]], ["governance", ["defi"]], ["erc20", ["token_project"]],
];

export function contractFacts(c: ContractInfo, now: Date): Fact[] {
  const p = c.primary;
  if (!p) return [];
  const url = `${p.chain.explorer}${c.address}`;
  const at = now.toISOString();
  const f = (x: Omit<Fact, "id">): Fact => ({ id: newId("fact"), ...x });
  const out: Fact[] = [
    f({
      key: FK.contract, kind: "fact", confidence: 0.95, sourceUrl: url, observedAt: at,
      value: { address: c.address, chain: p.chain.name, verified: p.verified, name: p.name, implementation: p.implementation, chains: c.deployments.map((d) => d.chain.name) },
      quote: `${p.name ?? "Contract"} ${short(c.address)} on ${c.deployments.map((d) => d.chain.name).join(", ")}${p.verified ? " · source verified on Sourcify" : " · source not verified on Sourcify"}${p.implementation ? ` · upgradeable proxy → ${short(p.implementation)}` : ""}`,
    }),
    f({ key: FK.chains, kind: "fact", confidence: 0.95, sourceUrl: url, value: c.deployments.map((d) => d.chain.name), quote: `Deployed on ${c.deployments.map((d) => d.chain.name).join(", ")}` }),
    f({ key: FK.stage, kind: "fact", confidence: 0.9, sourceUrl: url, value: "mainnet", quote: `Contract deployed on ${p.chain.name}` }),
  ];
  if (p.language) out.push(f({ key: FK.language, kind: "fact", confidence: 0.95, sourceUrl: url, value: p.language.toLowerCase(), quote: `${p.language} (${p.compiler ?? "compiler unknown"})` }));
  if (p.ownLoc) out.push(f({ key: FK.codeLoc, kind: "fact", confidence: 0.9, sourceUrl: url, value: p.ownLoc, quote: `${p.ownLoc.toLocaleString()} lines of verified ${p.language ?? ""} source, libraries excluded`.replace(/\s+,/, ",") }));
  if (c.features.includes("erc20")) out.push(f({ key: FK.token, kind: "inference", confidence: 0.7, sourceUrl: url, value: true, quote: "The contract implements ERC-20 transfers" }));
  const seg = FEATURE_SEGMENTS.find(([k]) => c.features.includes(k));
  for (const s of seg?.[1] ?? []) {
    out.push(f({ key: FK.segment, kind: "inference", confidence: 0.6, sourceUrl: url, value: s, quote: `Contract code looks like ${seg![0]} (${c.features.filter((x) => x !== "upgradeable").join(", ")})` }));
  }
  return out;
}

export async function resolveContract(
  ctx: AnalysisContext,
  deps: StepDeps,
  input: ContractInput,
  resolveSite: (website: string) => Promise<Partial<AnalysisContext>>,
): Promise<Partial<AnalysisContext>> {
  const raw = ctx.input.raw.trim();
  const c = await lookupContract(input);
  if (!c.deployments.length) {
    const where = input.chainId ? EVM_CHAINS.find((x) => x.id === input.chainId)?.name : EVM_CHAINS.map((x) => x.name).join(", ");
    return {
      input: { raw, type: "contract" },
      halted: { stage: "resolve", reason: `No contract found at ${short(input.address)} on ${where}. If it's a wallet, or on another chain, paste the project's website instead.` },
    };
  }
  const facts = contractFacts(c, deps.now);
  const notes: string[] = [];
  const warnings: string[] = [];
  if (!c.primary?.verified) warnings.push("The contract's source isn't verified on Sourcify, so its code couldn't be read. Unverified code is itself a risk users and auditors will flag.");

  // The project's website: DefiLlama's listing for this address, else the source's own contact domain.
  let website: string | undefined;
  const listed = await findProtocolByAddress([c.address, ...c.deployments.map((d) => d.implementation).filter((x): x is string => !!x)]);
  if (listed?.url) { website = siteOrigin(listed.url); notes.push(`Matched the contract to ${listed.name} on DefiLlama.`); }
  if (!website) {
    for (const d of c.contactDomains.slice(0, 3)) {
      const site = `https://${rootDomain(d) ?? d}/`;
      if (await deps.fetcher.get(site)) { website = site; notes.push(`Found the website from the contract's source (${d}).`); break; }
    }
  }

  const base = { input: { raw, type: "contract" as const }, contract: c };
  if (website) {
    const r = await resolveSite(website);
    if (!r.halted) {
      return {
        ...r, ...base,
        project: { ...r.project, resolutionConfidence: Math.min(r.project?.resolutionConfidence ?? 0.8, 0.8) },
        facts: [...facts, ...(r.facts ?? [])],
        notes: [...(r.notes ?? ctx.notes), ...notes],
        warnings: [...(r.warnings ?? ctx.warnings), ...warnings],
      };
    }
    notes.push(`${website} couldn't be read, so this analysis uses the contract alone.`);
  }

  const github = c.githubOrgs[0] ? `https://github.com/${c.githubOrgs[0]}` : undefined;
  return {
    ...base,
    project: { name: c.primary?.name ?? `Contract ${short(c.address)}`, github, resolutionConfidence: 0.6 },
    facts,
    notes: [...ctx.notes, ...notes, "No project website was found for this contract. Add it as a hint (or analyze the website) to include the team, news and audits."],
    warnings: [...ctx.warnings, ...warnings],
  };
}

/**
 * Smart contracts by address (EVM). Free sources only:
 *  - public RPC nodes (publicnode.com): is there code at this address, and is it an EIP-1967 proxy?
 *  - Sourcify: verified source, contract name, language, compiler, deployment.
 * Read-only calls (eth_getCode, eth_getStorageAt). Never sends a transaction.
 */

export interface EvmChain { id: number; name: string; rpc: string; explorer: string }

/** Chains checked for a bare address, most common first. Names match DefiLlama's. */
export const EVM_CHAINS: EvmChain[] = [
  { id: 1, name: "Ethereum", rpc: "https://ethereum-rpc.publicnode.com", explorer: "https://etherscan.io/address/" },
  { id: 8453, name: "Base", rpc: "https://base-rpc.publicnode.com", explorer: "https://basescan.org/address/" },
  { id: 42161, name: "Arbitrum", rpc: "https://arbitrum-one-rpc.publicnode.com", explorer: "https://arbiscan.io/address/" },
  { id: 10, name: "Optimism", rpc: "https://optimism-rpc.publicnode.com", explorer: "https://optimistic.etherscan.io/address/" },
  { id: 56, name: "BSC", rpc: "https://bsc-rpc.publicnode.com", explorer: "https://bscscan.com/address/" },
  { id: 137, name: "Polygon", rpc: "https://polygon-bor-rpc.publicnode.com", explorer: "https://polygonscan.com/address/" },
  { id: 43114, name: "Avalanche", rpc: "https://avalanche-c-chain-rpc.publicnode.com", explorer: "https://snowtrace.io/address/" },
  { id: 100, name: "Gnosis", rpc: "https://gnosis-rpc.publicnode.com", explorer: "https://gnosisscan.io/address/" },
  { id: 59144, name: "Linea", rpc: "https://linea-rpc.publicnode.com", explorer: "https://lineascan.build/address/" },
  { id: 534352, name: "Scroll", rpc: "https://scroll-rpc.publicnode.com", explorer: "https://scrollscan.com/address/" },
];

const CHAIN_ALIASES: Record<string, number> = {
  eth: 1, ethereum: 1, mainnet: 1, etherscan: 1, base: 8453, basescan: 8453, arb: 42161, arbitrum: 42161, arbiscan: 42161,
  op: 10, optimism: 10, bsc: 56, bnb: 56, bscscan: 56, polygon: 137, matic: 137, polygonscan: 137, avax: 43114, avalanche: 43114,
  snowtrace: 43114, gnosis: 100, gnosisscan: 100, linea: 59144, lineascan: 59144, scroll: 534352, scrollscan: 534352,
};

export interface ContractInput { address: string; chainId?: number }

/**
 * "0xabc…", "base:0xabc…", or an explorer link ("https://basescan.org/address/0xabc…") → address
 * and the chain if it says one. Anything else → null.
 */
export function parseContractInput(raw: string): ContractInput | null {
  const s = raw.trim();
  const addr = s.match(/0x[a-fA-F0-9]{40}(?![a-fA-F0-9])/)?.[0];
  if (!addr) return null;
  if (/^0x[a-fA-F0-9]{40}$/.test(s)) return { address: addr };
  const prefix = s.match(/^([a-z]+):0x/i)?.[1]?.toLowerCase();
  if (prefix) return CHAIN_ALIASES[prefix] ? { address: addr, chainId: CHAIN_ALIASES[prefix] } : { address: addr };
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/\/(?:address|token|contract)s?\/0x/i.test(u.pathname)) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    // optimistic.etherscan.io is Optimism, not Ethereum
    const label = host.startsWith("optimistic.") ? "op" : host.split(".").find((p) => CHAIN_ALIASES[p]);
    return { address: addr, chainId: label ? CHAIN_ALIASES[label] : 1 };
  } catch {
    return null;
  }
}

export interface ContractSource { path: string; content: string }

export interface ContractDeployment {
  chain: EvmChain;
  verified: boolean;
  match?: string;                 // Sourcify: "exact_match" | "match"
  name?: string;
  language?: string;
  compiler?: string;
  deployedBlock?: string;
  /** EIP-1967 proxy → the implementation it delegates to (source read from there). */
  implementation?: string;
  ownLoc?: number;                // lines of the project's own code (libraries excluded)
  sourcePaths: string[];
}

export interface ContractInfo {
  address: string;
  deployments: ContractDeployment[];   // chains where there's code at this address
  primary?: ContractDeployment;        // verified first, then the first chain found
  /** Domains named in the source (security contacts, project links), most specific first. */
  contactDomains: string[];
  /** GitHub orgs linked from the source comments. */
  githubOrgs: string[];
  features: string[];                  // "erc20", "erc721", "lending", "dex", "staking", "governance", "upgradeable"
}

const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

async function rpc<T>(chain: EvmChain, method: string, params: unknown[]): Promise<T | null> {
  try {
    const res = await fetch(chain.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: T };
    return body.result ?? null;
  } catch {
    return null;
  }
}

interface SourcifyContract {
  match?: string | null;
  compilation?: { name?: string; language?: string; compilerVersion?: string; fullyQualifiedName?: string };
  deployment?: { blockNumber?: string };
  sources?: Record<string, { content: string }>;
}

async function sourcify(chainId: number, address: string): Promise<SourcifyContract | null> {
  try {
    const res = await fetch(`https://sourcify.dev/server/v2/contract/${chainId}/${address}?fields=compilation,deployment,sources`, {
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as SourcifyContract;
    return body.match ? body : null;
  } catch {
    return null;
  }
}

/**
 * Libraries everyone imports: not the project's code, so they don't count toward its size. Named
 * libraries only: many projects keep their own code under lib/ (Aave: lib/aave-v3-origin/…).
 */
const LIBRARY_PATH = /openzeppelin|solmate|solady|forge-std|ds-test|prb-math|@chainlink|chainlink-brownie|@uniswap\/(?:v[23]-core|lib)|permit2\/|(?:^|\/)node_modules\/|(?:^|\/)dependencies\//i;
export const isLibraryPath = (p: string) => LIBRARY_PATH.test(p);

/** Non-blank, non-comment lines. */
export function countLoc(code: string): number {
  let n = 0;
  let block = false;
  for (const raw of code.split(/\r?\n/)) {
    let line = raw.trim();
    if (block) {
      const end = line.indexOf("*/");
      if (end < 0) continue;
      block = false;
      line = line.slice(end + 2).trim();
    }
    if (line.startsWith("/*")) {
      if (!line.includes("*/")) block = true;
      continue;
    }
    if (!line || line.startsWith("//") || line.startsWith("*")) continue;
    n++;
  }
  return n;
}

const NOT_PROJECT_DOMAINS = /(?:^|\.)(?:github\.com|githubusercontent\.com|openzeppelin\.com|ethereum\.org|eips\.ethereum\.org|soliditylang\.org|docs\.soliditylang\.org|consensys\.net|example\.com|gnu\.org|opensource\.org|spdx\.org|wikipedia\.org|medium\.com|twitter\.com|x\.com|t\.me|discord\.gg|youtube\.com|etherscan\.io|uniswap\.org|chain\.link|chainlink|solady|transmissions11|paradigm\.xyz|hackmd\.io|notion\.so|arxiv\.org|creativecommons\.org)$/i;

/** Domains a contract's own comments point to: `@custom:contact security@x.org`, author sites, docs links. */
export function domainsInSource(code: string): { domains: string[]; githubOrgs: string[] } {
  const scored = new Map<string, number>();
  const add = (d: string, w: number) => {
    const host = d.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) || NOT_PROJECT_DOMAINS.test(host)) return;
    scored.set(host, (scored.get(host) ?? 0) + w);
  };
  for (const m of code.matchAll(/@custom:(?:contact|security-contact)\s+(?:mailto:)?[\w.+-]*@?([\w-]+(?:\.[\w-]+)+)/gi)) add(m[1], 10);
  for (const m of code.matchAll(/@author\s+[^\n]*?\b(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})\b/gi)) add(m[1], 4);
  for (const m of code.matchAll(/[\w.+-]+@((?:[\w-]+\.)+[a-z]{2,})/gi)) add(m[1], 3);
  for (const m of code.matchAll(/https?:\/\/((?:[\w-]+\.)+[a-z]{2,})/gi)) add(m[1], 1);
  const githubOrgs = [...new Set([...code.matchAll(/github\.com\/([A-Za-z0-9-]{1,39})(?:\/|\b)/g)].map((m) => m[1]))]
    .filter((o) => !/^(?:OpenZeppelin|transmissions11|Vectorized|foundry-rs|ethereum|smartcontractkit|Uniswap|dapphub|crytic|code-423n4)$/i.test(o));
  return { domains: [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d), githubOrgs };
}

const FEATURE_PATTERNS: [string, RegExp][] = [
  ["erc20", /function\s+transferFrom\s*\(|\bIERC20\b|\bERC20\b/],
  ["erc721", /\bERC721\b|function\s+safeTransferFrom\s*\([^)]*uint256\s+tokenId/],
  ["lending", /\b(?:borrow|repay|liquidat\w*|collateral)\b/i],
  ["dex", /\b(?:swap|addLiquidity|removeLiquidity|getAmountsOut|sqrtPriceX96)\b/],
  ["staking", /\b(?:stake|unstake|rewardPerToken|withdrawStake)\b/],
  ["governance", /\b(?:propose|castVote|quorum|timelock)\b/i],
  ["bridge", /\b(?:bridge|relayMessage|sendMessage|lzReceive|ccipReceive)\b/],
  ["vault", /\bERC4626\b|function\s+deposit\s*\(\s*uint256\s+assets/],
];

/** What the project's own code does, read from its source (library code excluded). */
export function contractFeatures(sources: ContractSource[]): string[] {
  const own = sources.filter((s) => !isLibraryPath(s.path)).map((s) => s.content).join("\n");
  const all = sources.map((s) => s.content).join("\n");
  const out = FEATURE_PATTERNS.filter(([k, re]) => re.test(k === "erc20" || k === "erc721" ? all : own)).map(([k]) => k);
  return out;
}

async function deployment(chain: EvmChain, address: string): Promise<{ d: ContractDeployment; sources: ContractSource[] } | null> {
  const code = await rpc<string>(chain, "eth_getCode", [address, "latest"]);
  // no code = a wallet; 0xef0100… = a wallet delegating to code (EIP-7702), not a contract
  if (!code || code === "0x" || code.toLowerCase().startsWith("0xef0100")) return null;
  const slot = await rpc<string>(chain, "eth_getStorageAt", [address, IMPL_SLOT, "latest"]);
  const impl = slot && /[1-9a-f]/i.test(slot.slice(-40)) ? `0x${slot.slice(-40)}` : undefined;
  // a proxy's own source is boilerplate; the implementation holds the logic
  const own = await sourcify(chain.id, address);
  const logic = impl ? (await sourcify(chain.id, impl)) ?? own : own;
  const sources = Object.entries(logic?.sources ?? {}).map(([path, s]) => ({ path, content: s.content }));
  const ownLoc = sources.length ? sources.filter((s) => !isLibraryPath(s.path)).reduce((n, s) => n + countLoc(s.content), 0) : undefined;
  return {
    d: {
      chain, verified: !!logic, match: logic?.match ?? undefined, name: logic?.compilation?.name ?? own?.compilation?.name,
      language: logic?.compilation?.language, compiler: logic?.compilation?.compilerVersion,
      deployedBlock: own?.deployment?.blockNumber ?? logic?.deployment?.blockNumber,
      implementation: impl, ownLoc, sourcePaths: sources.map((s) => s.path),
    },
    sources,
  };
}

/** Where is this address deployed, is it verified, and what does its code say about the project? */
export async function lookupContract(input: ContractInput): Promise<ContractInfo> {
  const chains = input.chainId ? EVM_CHAINS.filter((c) => c.id === input.chainId) : EVM_CHAINS;
  const found = (await Promise.all(chains.map((c) => deployment(c, input.address)))).filter((x): x is NonNullable<typeof x> => !!x);
  const deployments = found.map((f) => f.d);
  const primaryIdx = Math.max(0, found.findIndex((f) => f.d.verified));
  const sources = found[primaryIdx]?.sources ?? [];
  const { domains, githubOrgs } = domainsInSource(sources.filter((s) => !isLibraryPath(s.path)).map((s) => s.content).join("\n"));
  const features = contractFeatures(sources);
  if (deployments.some((d) => d.implementation)) features.push("upgradeable");
  return { address: input.address, deployments, primary: deployments[primaryIdx], contactDomains: domains, githubOrgs, features };
}

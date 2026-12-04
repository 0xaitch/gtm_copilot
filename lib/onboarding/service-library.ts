/**
 * Defaults for services a firm sells that the base playbook doesn't define: who buys them, when,
 * at what ticket size, and which triggers signal a need. A playbook's own definition always wins.
 */
import type { Segment, Stage, TriggerType } from "@/lib/domain/types";
import type { ServiceDef } from "@/lib/rubrik/schema";
import type { FirmServiceKey } from "./profile";

type Def = Pick<ServiceDef, "category" | "ticketBand" | "icpSegments" | "hotStages" | "personas"> & { triggers: TriggerType[] };

const DEFI: Segment[] = ["defi", "dex", "lending", "staking", "rwa", "stablecoin", "launchpad", "token_project", "nft", "nft_marketplace", "dapp", "wallet"];
const CHAINS: Segment[] = ["l1", "l2", "appchain", "web3_infra"];
const WEB2: Segment[] = ["saas", "fintech", "healthtech", "ecommerce", "govtech", "enterprise"];
const PRE: Stage[] = ["testnet", "pre_mainnet"];
const LIVE: Stage[] = ["mainnet", "scaling"];
const ENG = { primary: ["CTO", "Head of Engineering", "Smart Contract Lead", "Head of Technology", "CISO"], secondary: ["Co-founder", "CEO"] };
const SEC = { primary: ["CISO", "Head of Security", "CTO", "Head of Engineering"], secondary: ["Co-founder", "COO"] };
const EXEC = { primary: ["CEO", "Co-founder", "COO"], secondary: ["CTO"] };
const COMPLIANCE = { primary: ["Chief Compliance Officer", "Head of Legal", "CISO", "CTO", "COO"], secondary: ["CEO"] };
const CODE_TRIGGERS: TriggerType[] = ["testnet_launch", "mainnet_launch", "token_launch", "product_launch", "funding", "own_incident", "ecosystem_incident", "security_hiring"];
const LIVE_TRIGGERS: TriggerType[] = ["mainnet_launch", "growth_spike", "own_incident", "ecosystem_incident", "funding", "new_security_leader", "security_hiring"];

export const SERVICE_LIBRARY: Record<FirmServiceKey, Def> = {
  smart_contract_audit: { category: "web3_code", ticketBand: "mid", icpSegments: DEFI, hotStages: PRE, personas: ENG, triggers: CODE_TRIGGERS },
  protocol_audit: { category: "web3_code", ticketBand: "high", icpSegments: CHAINS, hotStages: PRE, personas: ENG, triggers: CODE_TRIGGERS },
  zk_audit: { category: "web3_code", ticketBand: "high", icpSegments: ["l2", "l1", "appchain", "web3_infra", "wallet"], hotStages: PRE, personas: ENG, triggers: CODE_TRIGGERS },
  formal_verification: { category: "web3_code", ticketBand: "high", icpSegments: ["defi", "lending", "stablecoin", "dex", "staking", ...CHAINS], hotStages: PRE, personas: ENG, triggers: CODE_TRIGGERS },
  fuzzing: { category: "web3_code", ticketBand: "mid", icpSegments: [...DEFI, ...CHAINS], hotStages: PRE, personas: ENG, triggers: CODE_TRIGGERS },
  pentest: { category: "offensive", ticketBand: "mid", icpSegments: ["cex", "wallet", "dapp", "defi", "launchpad", "nft_marketplace", ...WEB2], hotStages: ["pre_mainnet", ...LIVE], personas: SEC, triggers: LIVE_TRIGGERS },
  red_team: { category: "offensive", ticketBand: "high", icpSegments: ["cex", "wallet", "web3_infra", "fintech", "enterprise"], hotStages: LIVE, personas: SEC, triggers: LIVE_TRIGGERS },
  wallet_audit: { category: "offensive", ticketBand: "mid", icpSegments: ["wallet", "dapp", "cex", "defi"], hotStages: ["pre_mainnet", "mainnet"], personas: ENG, triggers: CODE_TRIGGERS },
  tokenomics_review: { category: "advisory", ticketBand: "low", icpSegments: ["token_project", "defi", "launchpad", "l1", "l2"], hotStages: PRE, personas: EXEC, triggers: ["token_launch", "funding", "testnet_launch"] },
  kyc: { category: "advisory", ticketBand: "low", icpSegments: ["token_project", "launchpad", "defi", "nft"], hotStages: PRE, personas: EXEC, triggers: ["token_launch", "funding", "testnet_launch", "mainnet_launch"] },
  monitoring: { category: "managed", ticketBand: "mid", icpSegments: ["defi", "lending", "dex", "stablecoin", "staking", "rwa", "l2", "web3_infra"], hotStages: LIVE, personas: SEC, triggers: LIVE_TRIGGERS },
  incident_response: { category: "managed", ticketBand: "custom", icpSegments: [...DEFI, ...CHAINS, "cex"], hotStages: LIVE, personas: SEC, triggers: ["own_incident", "ecosystem_incident", "growth_spike", "new_security_leader"] },
  bug_bounty: { category: "managed", ticketBand: "mid", icpSegments: [...DEFI, ...CHAINS], hotStages: LIVE, personas: SEC, triggers: ["mainnet_launch", "growth_spike", "ecosystem_incident", "own_incident", "funding"] },
  soc2: { category: "compliance", ticketBand: "mid", icpSegments: ["web3_infra", "cex", "wallet", "rwa", "stablecoin", ...WEB2], hotStages: LIVE, personas: COMPLIANCE, triggers: ["funding", "regulation", "growth_spike", "partnership", "new_security_leader"] },
  iso_cert: { category: "compliance", ticketBand: "custom", icpSegments: ["cex", "web3_infra", ...WEB2], hotStages: ["scaling"], personas: COMPLIANCE, triggers: ["regulation", "growth_spike", "partnership", "funding"] },
  advisory: { category: "advisory", ticketBand: "mid", icpSegments: [...DEFI, ...CHAINS, "cex", ...WEB2], hotStages: ["pre_mainnet", ...LIVE], personas: EXEC, triggers: ["funding", "new_security_leader", "own_incident", "growth_spike", "regulation"] },
};

/**
 * Short outreach for services without a playbook template, in the firm's chosen tone.
 * [Name], [Project] and [trigger] are filled per analysis; {firm}, {service} and {proof} per firm.
 */
export const GENERIC_TEMPLATES: Record<"technical" | "friendly" | "formal" | "brief", { telegram: string; subject: string; email: string }> = {
  technical: {
    telegram: "Hey [Name], saw [Project] just [trigger]. {firm} does {service}{proof}. Happy to share how we'd scope it for your codebase if useful.",
    subject: "{service} for [Project]",
    email: "Hi [Name],\n\nSaw [Project] just [trigger]. At this stage the risk usually sits in the newest code paths and integrations, which is where our {service} focuses.\n\n{firm}{proof}. If it helps, we can look at your scope and give you a timeline and estimate this week.\n\nBest,",
  },
  friendly: {
    telegram: "gm [Name]! Congrats, saw [Project] just [trigger] 🎉 We're {firm}{proof}. Would love to help with {service} if it's on your list. Open to a quick chat?",
    subject: "Congrats on the news, [Project]",
    email: "Hi [Name],\n\nCongrats, saw [Project] just [trigger]. We're {firm}{proof}, and {service} is what we do best.\n\nIf it's on your roadmap, would you be up for a 20-minute chat?\n\nCheers,",
  },
  formal: {
    telegram: "Hello [Name], I'm reaching out from {firm}. Given [trigger], we'd welcome the chance to discuss {service} for [Project]{proof}.",
    subject: "{service}: {firm} for [Project]",
    email: "Dear [Name],\n\nGiven [trigger], I'm writing to introduce {firm}. We provide {service}{proof}.\n\nWe would welcome a short call to understand your requirements and timeline.\n\nKind regards,",
  },
  brief: {
    telegram: "Hi [Name], saw [Project] just [trigger]. {firm} does {service}{proof}. Worth a quick call?",
    subject: "{service} for [Project]?",
    email: "Hi [Name],\n\nSaw [Project] just [trigger]. {firm} does {service}{proof}. Worth a 15-minute call?\n\nThanks,",
  },
};

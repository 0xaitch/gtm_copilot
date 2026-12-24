# Security GTM Copilot

**Which Web3 projects are likely to buy a security service right now — and who do I talk to?**

**Live app: [security-gtm-copilot.vercel.app](https://security-gtm-copilot.vercel.app)**

Selling audits, pentests or SOC 2 to crypto projects usually means hours of manual research per lead:
checking the website, GitHub, past audits, funding news, launch dates, and hunting for the right person.
Most of that time goes to projects that just finished an audit or aren't ready to buy.

This copilot does that research in about 10 seconds. Paste a project's **website**, **X handle** or
**contract address**, and it returns, for each security service that fits the project:

- a **1–10 score**, with the reasoning broken down
- **why now**: dated, sourced events (a raise, a mainnet launch, a new product, an incident)
- **decision makers** found in public sources, with how sure it is they work there
- **where to engage**, questions to qualify the lead, and what to research next

---

## Two ways to use it

### For security firms: reports tailored to what you sell

Enter your firm's website on the home page. The copilot reads your site (services page, reports, GitHub)
and detects which of 16 services you offer. You check the list, add or remove any, and from then on
every report ranks **only your services**.

Tailoring goes beyond hiding services. Each report also checks whether the project fits **your** firm:

| Check | Example effect |
|---|---|
| Lead service | The service you lead with gets a small boost |
| Languages and chains | A Rust project scores low for a Solidity-only firm (EVM chains are treated as one family) |
| Ideal clients and stages | A project outside the segments or stages you prefer is capped or lowered |
| Minimum deal size | A project too small for your minimum is capped, with the reason shown |
| Exclusions | Projects matching your exclusions (e.g. anonymous teams) are capped, using the project's own pages only |
| Capacity | If you're booked out, scores are capped so nothing looks urgent |
| Incumbents | If a competitor you named already audits the project, it's noted |

Every adjustment appears on the report as a **firm fit** note, so you can see why a score moved. Outreach
drafts use generic templates written in your firm's tone.

For more, the **full setup** (`/onboarding`) is a 5-step questionnaire: your role, ideal clients, deal
sizes, capacity, competitors and tone. It also verifies you belong to the firm with a code sent to your
work email, plus a check against the firm's team page and GitHub organization. Reports read the profile
from your browser, and a copy is saved to the database (one record per browser). A firm only shows as
verified when the signed verification cookie proves it, not because the profile says so.

### Admin page

`/admin` (behind `ADMIN_TOKEN`) shows how many people are on the site right now, live, through
Supabase Realtime presence. It also shows which pages they're on, whether they set up a firm, and every
saved firm profile with its services and verification. Presence sends only the page path and whether a
firm is set up. Nothing about visitors is stored.

### For projects: what security does my project need?

Without a firm set up, the copilot shows the **project view**: all 16 services, ranked by how much the
project needs each one. Scores here weigh need, coverage gap and timing only, since budget and
reachability don't matter to the project itself.

Projects can paste a **contract address** (a bare address, `base:0x…`, or an Etherscan-style explorer
link). The copilot:

- finds where the contract is deployed across 10 EVM chains, using public RPC nodes
- follows upgradeable proxies to their implementation
- reads the verified source from Sourcify and counts the project's own lines of code, excluding libraries
  like OpenZeppelin
- recognises what the code does (lending, DEX, vault, staking, bridge, NFT, governance, token)
- finds the project's website through DefiLlama, or through the security contact in the source code,
  and then runs the full analysis

A wallet address (including EIP-7702 delegated wallets) is rejected with a clear message rather than
analysed as a contract.

---

## Example

Input: `pendle.finance` (run on 21 Nov 2026)

| Service | Score | Why |
|---|---|---|
| **Pentest** | **8/10**, priority A | Three dated partnership / product announcements since mid-October (Ethena, Janus Henderson, tokenized stocks); no pentest found |
| Tokenomics review | 5/10 | Has a token, but no recent token event |
| Smart contract audit | **3/10** | Recent audit coverage found, so the score is capped on purpose — not worth pitching now |

Also found: ~$918M TVL, ~42K lines of Solidity, active Telegram, 2 team members (one named with a role on
the website, one top GitHub contributor whose bio names the project).

The low audit score is the point. A naive tool would say "big DeFi protocol → pitch an audit." This one
sees the recent audit coverage and points to the service with an actual gap.

Input: `0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb`, the Morpho contract (project view, run on 4 Dec 2026)

The copilot found the contract on Ethereum, Base and BSC, with verified Solidity 0.8.19 and 678 lines of
Morpho's own code. It recognised a lending contract, found `morpho.org` through the `security@morpho.org`
contact in the source, and checked all 16 services. Pentest, wallet/dApp review, monitoring and incident
response ranked highest. The smart contract audit scored 3, because Morpho is already well audited.

<!-- Add a screenshot here: ![Analysis of pendle.finance](docs/screenshot.png) -->

---

## How it decides

Every score is calculated in plain code, not by an LLM, so the same input always gives the same score and
every number can be explained.

| Factor | Weight | Question it answers |
|---|---|---|
| **Need** | 30% | Does this kind of project need this service? (a lending protocol needs audits; an exchange needs SOC 2) |
| **Gap** | 25% | Do they already have it? Covered recently → low. Old audit but code has shipped since → stale → high |
| **Timing** | 25% | Is something happening now? Funding, launches, incidents — each fades over time (a raise matters for ~90 days) |
| **Pay** | 10% | Can they afford it? TVL, funding, investor backing |
| **Reach** | 10% | Did we find someone to talk to? A CTO with an X handle beats "no team found" |

Two guardrails stop over-confident scores:

- **Recently covered → capped at 3.** Don't pitch an audit to a team that just had one.
- **No verified, dated trigger → capped at 6.** A high score needs a real "why now", not just a good fit.

When a firm is set up, its **firm fit** checks (see above) can add further caps. Each cap names its reason
on the report. In the project view, the weights change to need 40%, gap 40% and timing 20%.

Specialist services need specialist evidence. A general audit doesn't count as formal verification, a
ZK circuit audit or fuzzing, so a project with only general audits shows those as partly covered.

Confidence (high / medium / low) is reported **separately** from the score: a 7/10 built on thin data is
labelled as such rather than quietly inflated or deflated.

---

## Design decisions

**Every fact has a source and a date.** Each finding stores the URL, the exact quote, when it was observed,
and whether it's a fact or an inference. Undated claims ("we've raised from top VCs") are never treated as
recent events.

**Wrong data is worse than missing data.** Most of the work went into *not* attributing things to the wrong
project. Examples of bugs found by running it on real projects, and fixed:

- *"Variational raises $110M to take on Hyperliquid"* was being counted as Hyperliquid's raise. News now
  only counts when the project is the subject of the headline.
- A site behind bot protection was named "Vercel Security Checkpoint". Challenge pages are now detected and
  the copilot falls back to structured data.
- `@berachain` resolved to a small lending app that shares the handle. Listings are now matched by project
  family and name, not by size.

**Free by default.** The X API costs money, so the default stack uses only free sources: DefiLlama, GitHub,
Google News, project blogs (RSS), public Telegram channels, governance forums and Farcaster. The X API is
optional. No scraping of X or LinkedIn. And because a BD person often already has the project's X profile
open, there's an optional **hints** box: paste team handles or links you spotted, and the copilot checks
them like any other lead (shown as "added by you" if nothing public confirms them).

**Filter before spending.** Projects outside the target market (e.g. Web2 sites when targeting Web3) stop
early, before any paid lookups.

**People are hard to find, so say how sure we are.** Each decision maker is marked *strong* (e.g. named
with a role on the project's own site, or bio states a role + the project) or *medium* (e.g. bio mentions
the project, no role), with the evidence shown.

---

## Measuring accuracy

[`eval/`](eval/) is a Python notebook that checks whether the scores predict buying: it snapshots scores
for a list of projects, compares them with a BD person's own A/B/C calls, and — once real outcomes are in
(audit announced, replied, meeting) — measures AUC and hit rate by score band, and fits better scoring
weights. Outcomes only count if they happen *after* the snapshot, so the check can't peek at the answer.

---

## Known limits

- Sites behind aggressive bot protection give thin results — usually no team found.
- Projects that rebranded and changed X handle (e.g. EigenLayer → EigenCloud) can't be resolved from the
  old handle without the paid X API; paste the website instead.
- Funding amounts come from news headlines only — the good funding databases are paid.
- Extraction from websites is keyword-based for now; an LLM step is planned.

---

## Technical reference

Built with Next.js 16, React 19, TypeScript, Zod and Vitest.

### Pipeline

```
resolve → discover → collect → extract → enrich → profile → filter (scope + ICP)
        → social → people → posture → triggers → score → thesis → gate → brief
```

| Step | File (`lib/pipeline/steps/`) | What it does |
|---|---|---|
| resolve | `resolve.ts`, `resolve-contract.ts` | Website, X handle or contract address → canonical project. Handle lookup: DefiLlama exact → X API (optional) → GitHub org profile → DefiLlama fuzzy. Contract: deployments, verified source, then website via DefiLlama or the source's contact domain |
| discover | `discover.ts` | Finds docs, security, team and blog pages (with fallbacks for JavaScript-only sites) |
| collect | `collect.ts` | Fetches pages through the SSRF guard |
| extract | `extract.ts` | Segments, stage, claims, contacts from page text |
| enrich | `enrich.ts` | DefiLlama (category, TVL, chains, audits, incidents) + GitHub (activity, languages, code size, audit repos) |
| profile | `profile.ts` | Merges everything; structured data beats keyword guesses |
| filter | `filter.ts` | Target market + ICP — runs before any paid lookups |
| social | `social.ts` | News, project blog feeds, Telegram, governance forum, X (optional) → dated events |
| people | `people.ts` | Team from your hints, website links, GitHub contributors and public org members, forum team groups, Farcaster, Bluesky → role + affiliation |
| posture | `posture.ts` | Per service: covered / stale / partial / none / unknown |
| triggers | `triggers.ts` | Dated "why now" events; undated → unverified |
| score | `lib/scoring/score.ts` | Weighted score with caps (see above) |
| thesis, gate | `thesis.ts`, `gate.ts` | Written reasoning for scores ≥ 5, checked against the evidence |
| brief | `brief.ts` | Priority A/B/C, why now, decision makers, where to engage, questions, next research |

### Data sources

| Source | Key needed | Used for |
|---|---|---|
| Project website | — | Segments, stage, claims, team, links |
| DefiLlama `/protocols`, `/hacks` | — | X handle → website, category, TVL, chains, audit links, incidents |
| GitHub | optional `GITHUB_TOKEN` (raises rate limit) | Code activity, contract size, audit repos, contributors, public org members; X handle → org → website |
| Project blogs (RSS/Atom) | — | Dated announcements from the site's feed, Medium, Substack, Mirror, Paragraph |
| Google News RSS | — | Funding, launches, partnerships (project must be the subject) |
| Telegram public channel preview | — | Dated announcements |
| Governance forums (Discourse) | — | Team groups, latest proposals |
| Farcaster via Neynar | free `NEYNAR_API_KEY` | Project account → people it follows; bios for X handles |
| Bluesky public API | — | People search (bio must name the project and a role) |
| X API v2 | optional, paid `X_BEARER_TOKEN` | Posts, affiliates, bios |
| Public EVM RPC nodes (publicnode) | — | Where a contract is deployed, and proxy implementations |
| Sourcify | — | Verified contract source, compiler and language |
| Supabase (free plan) | `SUPABASE_*` (set by the Vercel Marketplace) | Saved firm profiles (`supabase/migrations/0002_firm_profiles.sql`) and the live user count |
| Resend | optional `RESEND_API_KEY`, `MAIL_FROM` | Emails the firm verification code (in development the code is shown on screen) |

### Firm profiles

| File | What it does |
|---|---|
| `lib/onboarding/discover.ts` | Reads a firm's site and GitHub: services, languages, chains, audit count, clients |
| `lib/onboarding/profile.ts` | The firm profile schema and the 16 services |
| `lib/onboarding/service-library.ts` | Generic segments, triggers, personas and outreach templates for each service |
| `lib/onboarding/tailor.ts` | Builds the firm's config, the project-view config, and the firm fit checks |
| `lib/onboarding/verify.ts` | Signed, single-use email codes and the team page / GitHub identity check |

The firm's config is built from the firm's own profile plus generic service knowledge. Nothing
vendor-specific from the default config (product names, claims, prices, clients) reaches another firm.

### Configuration (the "rubrik")

Everything vendor-specific lives in `rubrik/presets/*.yaml`, validated by `lib/rubrik/schema.ts`:
services offered, target segments per service, buying triggers (with weight and how fast they fade),
buyer personas, pricing, scoring weights and caps. The included `web3-security.yaml` uses illustrative
placeholder numbers. Keep real configs in `rubrik/private/` (git-ignored).

### Audit Radar: daily leads that feed into scans

[Audit Radar](https://github.com/0xaitch/audit-radar#readme) is a companion lead tracker. Every day it reads
DefiLlama and GitHub, finds crypto projects whose code is moving towards an audit, ranks them, and sends the
best ones here for a full scan through `POST /api/analyze`. Its README explains the whole architecture:
collection, scoring, scans, CRM and outreach.

It identifies itself with the `x-scan-key` header. When `SCAN_KEY` is set here, a matching key marks the
caller as trusted, and a wrong key is refused with 401. Requests without the header work exactly as they do
for any visitor (`lib/scan-key.ts`).

### Run locally

Requires Node 22 or newer.

```bash
npm install
cp .env.example .env.local   # optional: add NEYNAR_API_KEY, GITHUB_TOKEN, ONBOARDING_SECRET
npm run dev                  # http://127.0.0.1:3000
npm test
```

On Windows PowerShell, use `npm.cmd run dev` if script execution is blocked.

### Security

- The app listens on 127.0.0.1 only — not reachable from other machines.
- Every URL it fetches goes through an SSRF guard: http(s) and standard ports only, every resolved IP must
  be public, redirects are re-checked before following (`lib/connectors/web.ts`).
- Passive reads of public data only — no scanning or probing of prospects' infrastructure.
- API errors return a generic message; details stay in the server log.
- API keys are read only from `.env.local` (git-ignored) and sent only to their own API.
- Email verification codes are signed (HMAC), expire, allow 5 attempts and work once. Requests are rate
  limited. `ONBOARDING_SECRET` is required in production.

### Roadmap

- [ ] LLM extraction step (better segments, people and dates from messy pages)
- [ ] Save analyses and briefs (Supabase schema in `supabase/migrations/`) with auth
- [ ] Prospect list view and CRM export
- [ ] Upload a sales playbook → generate the rubrik config
- [x] Outreach drafting
- [x] Firm onboarding with email verification
- [x] Reports tailored to each firm's services, with firm fit checks
- [x] Project view and contract address analysis
- [ ] Non-EVM contracts (Solana, Move chains)
- [x] Save firm profiles to a database, with a live admin page
- [ ] Sign-in, so a firm profile follows the user across devices

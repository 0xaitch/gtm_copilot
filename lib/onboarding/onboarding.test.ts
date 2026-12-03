import { describe, expect, it } from "vitest";
import type { Fetcher } from "@/lib/connectors/web";
import { clientName, clientsFrom, countAudits, discoverFirm } from "./discover";
import { emailMatchesSite, sizeFromHeadcount, tierFor } from "./profile";
import { checkCode, checkIdentity, issueCode, parseHandle, seal, unseal } from "./verify";

describe("work email ↔ company website", () => {
  it("accepts the site's domain and its subdomains", () => {
    expect(emailMatchesSite("jane@halborn.com", "https://www.halborn.com/")).toBe(true);
    expect(emailMatchesSite("jane@eu.firm.io", "firm.io")).toBe(true);
    expect(emailMatchesSite("jane@firm.io", "app.firm.io")).toBe(true);
  });
  it("rejects personal providers and other companies", () => {
    expect(emailMatchesSite("jane@gmail.com", "gmail.com")).toBe(false);
    expect(emailMatchesSite("jane@proton.me", "firm.io")).toBe(false);
    expect(emailMatchesSite("jane@otherfirm.io", "firm.io")).toBe(false);
    expect(emailMatchesSite("jane@notfirm.io", "firm.io")).toBe(false);
  });
});

describe("size and tier", () => {
  it("bands headcount", () => {
    expect(sizeFromHeadcount(4)).toBe("1-5");
    expect(sizeFromHeadcount(30)).toBe("16-50");
    expect(sizeFromHeadcount(400)).toBe("150+");
  });
  it("takes the bigger of the size and throughput signals", () => {
    expect(tierFor("6-15", 10)).toBe("boutique");
    expect(tierFor("6-15", 80)).toBe("mid");
    expect(tierFor("51-150")).toBe("large");
    expect(tierFor(undefined, 200)).toBe("large");
  });
});

describe("published reports", () => {
  it("reads client names out of report filenames", () => {
    expect(clientName("2024/Morpho-Blue-Audit-Final.pdf")).toBe("Morpho Blue");
    expect(clientName("reports/PendleV2_SecurityReview_2023-06.pdf")).toBe("Pendle V2");
  });
  it("counts per year and estimates a yearly rate", () => {
    const y = new Date().getFullYear();
    const a = countAudits([`${y - 1}/Acme.pdf`, `${y - 1}/Beta.pdf`, `${y - 2}/Gamma.pdf`, "Delta.pdf"], "repo");
    expect(a.total).toBe(4);
    expect(a.perYear).toBe(2);
    expect(a.recent.slice(0, 2).sort()).toEqual(["Acme", "Beta"]);
  });
});

describe("detecting a firm from its site", () => {
  const pages: Record<string, string> = {
    "https://firm.io/": `<title>Firm Security | Smart contract audits</title>
      <a href="/team">Team</a><a href="/audits">Audits</a><a href="/services">Services</a>
      <a href="https://x.com/firmsec">X</a>`,
    "https://firm.io/services": "<p>We offer smart contract audits for Solidity and Rust on Ethereum and Solana, plus penetration testing.</p>",
    "https://firm.io/team": `<h2>Jane Doe</h2><a href="https://x.com/0xjane">x</a><a href="https://linkedin.com/in/jane-doe">li</a>
      <h2>Bob</h2><a href="https://x.com/bobsec">x</a><a href="https://linkedin.com/in/bob">li</a><a href="https://x.com/firmsec">us</a>`,
    "https://firm.io/audits": `<a href="/r/2025-Acme-Audit.pdf">Acme</a><a href="/r/2025-Zeta-Report.pdf">Zeta</a>`,
  };
  const fetcher: Fetcher = { get: async (u) => (pages[u] ? { url: u, status: 200, html: pages[u] } : null) };

  it("finds services, stack, team and reports", async () => {
    const f = await discoverFirm({ website: "firm.io" }, fetcher);
    expect(f.name).toBe("Firm Security");
    expect(f.x).toBe("https://x.com/firmsec");
    expect(f.services.map((s) => s.key)).toEqual(expect.arrayContaining(["smart_contract_audit", "pentest"]));
    expect(f.languages).toEqual(expect.arrayContaining(["Solidity", "Rust"]));
    expect(f.chains).toEqual(expect.arrayContaining(["Ethereum", "Solana"]));
    expect(f.headcount?.count).toBe(2);           // the firm's own X account isn't a person
    expect(f.teamSize).toBe("1-5");
    expect(f.audits?.total).toBe(2);
    expect(f.audits?.recent).toEqual(expect.arrayContaining(["Acme", "Zeta"]));
  });

  it("finds the person on the team page by name or handle", async () => {
    const byName = await checkIdentity({ name: "jane doe", handle: "", teamPage: "https://firm.io/team" }, fetcher);
    expect(byName.checks).toHaveLength(1);
    const byHandle = await checkIdentity({ name: "J", handle: "x.com/bobsec", teamPage: "https://firm.io/team" }, fetcher);
    expect(byHandle.checks[0]).toMatch(/handle/);
    const nobody = await checkIdentity({ name: "Mallory", handle: "@mallory", teamPage: "https://firm.io/team" }, fetcher);
    expect(nobody.checks).toHaveLength(0);
    expect(nobody.misses).toHaveLength(1);
  });
});

describe("email codes", () => {
  it("parses handles from any network", () => {
    expect(parseHandle("@0xjane")).toEqual({ bare: "0xjane" });
    expect(parseHandle("https://github.com/jane")).toEqual({ github: "jane" });
    expect(parseHandle("x.com/jane_")).toEqual({ x: "jane_" });
    expect(parseHandle("linkedin.com/in/Jane-Doe")).toEqual({ linkedin: "jane-doe" });
  });

  it("refuses tampered tokens", () => {
    const t = seal({ a: 1 });
    expect(unseal(t)).toEqual({ a: 1 });
    const [body, mac] = t.split(".");
    expect(unseal(`${Buffer.from('{"a":2}').toString("base64url")}.${mac}`)).toBeNull();
    expect(unseal(`${body}.x${mac.slice(1)}`)).toBeNull();
  });

  it("issues only to work emails and checks the code once", () => {
    expect(issueCode("me@gmail.com", "firm.io").ok).toBe(false);
    const r = issueCode("jane@firm.io", "firm.io");
    if (!r.ok) throw new Error(r.error);
    const wrong = r.code === "000000" ? "111111" : "000000";
    expect(checkCode(r.token, wrong).ok).toBe(false);
    expect(checkCode(r.token, r.code)).toEqual({ ok: true, email: "jane@firm.io", domain: "firm.io" });
    expect(checkCode(r.token, r.code).ok).toBe(false); // single use
  });

  it("locks a code after five wrong guesses", () => {
    const r = issueCode("bob@firm.io", "firm.io");
    if (!r.ok) throw new Error(r.error);
    const wrong = r.code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) checkCode(r.token, wrong);
    expect(checkCode(r.token, r.code).ok).toBe(false);
  });
});

describe("report filenames from real repos", () => {
  it("drops the firm's own name, dates and filler", () => {
    expect(clientName("Rabbit X - December 2023 - Zellic.pdf", "zellic")).toBe("Rabbit X");
    expect(clientName("GammaSwap V1 Core Implementations (August, 2023) - Zellic.pdf", "zellic")).toBe("Gamma Swap V1 Core Implementations");
    expect(clientName("2025-01-bron-mcp-securityreview.pdf")).toBe("bron mcp");
  });
  it("doesn't estimate a yearly rate from a few dated files", () => {
    const paths = [...Array.from({ length: 20 }, (_, i) => `Client${i}.pdf`), "2025-x.pdf"];
    expect(countAudits(paths, "repo").perYear).toBeUndefined();
  });
});

describe("client suggestions", () => {
  it("merges several reports for the same client", () => {
    expect(clientsFrom(["Layer Zero OFT Wrapper", "Maia DAO", "Layer Zero Core", "Maia DAO Ulysses Protocol", "Rabbit X"]))
      .toEqual(["Layer Zero", "Maia DAO", "Rabbit X"]);
  });
});

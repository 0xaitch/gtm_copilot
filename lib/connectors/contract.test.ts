import { describe, expect, it } from "vitest";
import { contractFeatures, countLoc, domainsInSource, isLibraryPath, parseContractInput, type ContractInfo } from "./contract";
import { contractFacts } from "@/lib/pipeline/steps/resolve-contract";

const A = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb";

describe("contract address input", () => {
  it("reads bare addresses, chain prefixes and explorer links", () => {
    expect(parseContractInput(A)).toEqual({ address: A });
    expect(parseContractInput(`base:${A}`)).toEqual({ address: A, chainId: 8453 });
    expect(parseContractInput(`https://basescan.org/address/${A}#code`)).toEqual({ address: A, chainId: 8453 });
    expect(parseContractInput(`https://etherscan.io/token/${A}`)).toEqual({ address: A, chainId: 1 });
    expect(parseContractInput(`https://optimistic.etherscan.io/address/${A}`)).toEqual({ address: A, chainId: 10 });
  });
  it("leaves websites, handles and short hex alone", () => {
    expect(parseContractInput("morpho.org")).toBeNull();
    expect(parseContractInput("@pendle_fi")).toBeNull();
    expect(parseContractInput("0xabc")).toBeNull();
    expect(parseContractInput(`https://blog.example.com/posts/${A}`)).toBeNull();
  });
});

describe("reading verified source", () => {
  it("counts code lines, not comments or blanks", () => {
    expect(countLoc(`// SPDX\n/**\n * doc\n */\ncontract A {\n\n  uint x; // note\n  /* inline */\n}\n`)).toBe(3);
  });
  it("treats named libraries as libraries, but a project's own lib/ folder as its code", () => {
    expect(isLibraryPath("lib/openzeppelin-contracts/contracts/token/ERC20/ERC20.sol")).toBe(true);
    expect(isLibraryPath("node_modules/@chainlink/contracts/src/Feed.sol")).toBe(true);
    expect(isLibraryPath("lib/aave-v3-origin/src/contracts/protocol/pool/Pool.sol")).toBe(false);
    expect(isLibraryPath("src/Morpho.sol")).toBe(false);
  });
  it("finds the project's own domain and GitHub org in comments", () => {
    const code = `/// @title Morpho\n/// @author Morpho Labs\n/// @custom:contact security@morpho.org\n// see https://docs.openzeppelin.com/x and https://github.com/morpho-org/morpho-utils\n`;
    const r = domainsInSource(code);
    expect(r.domains[0]).toBe("morpho.org");
    expect(r.domains).not.toContain("docs.openzeppelin.com");
    expect(r.githubOrgs).toEqual(["morpho-org"]);
  });
  it("recognises what the code does from the project's own files", () => {
    const f = contractFeatures([
      { path: "src/Pool.sol", content: "function borrow(uint a) {} function liquidate() {}" },
      { path: "lib/openzeppelin-contracts/ERC20.sol", content: "function transferFrom(address a) {} function swap() {}" },
    ]);
    expect(f).toContain("lending");
    expect(f).toContain("erc20");      // token standards count wherever they come from
    expect(f).not.toContain("dex");    // a library's swap() isn't the project's
  });
});

describe("contract facts", () => {
  const chain = { id: 1, name: "Ethereum", rpc: "", explorer: "https://etherscan.io/address/" };
  const info = (over: Partial<ContractInfo["deployments"][number]> = {}): ContractInfo => {
    const d = { chain, verified: true, match: "exact_match", name: "Pool", language: "Solidity", compiler: "0.8.20", ownLoc: 1200, sourcePaths: [], ...over };
    return { address: A, deployments: [d], primary: d, contactDomains: [], githubOrgs: [], features: ["lending", "erc20"] };
  };
  it("records size, language, chain and a segment guess", () => {
    const facts = contractFacts(info(), new Date("2026-12-01"));
    const by = (k: string) => facts.filter((f) => f.key === k);
    expect(by("code_loc")[0]).toMatchObject({ value: 1200, kind: "fact" });
    expect(by("language")[0].value).toBe("solidity");
    expect(by("chains")[0].value).toEqual(["Ethereum"]);
    expect(by("segment").map((f) => f.value)).toEqual(["lending", "defi"]);
    expect(by("segment")[0].kind).toBe("inference");
  });
  it("says so when the source isn't verified, and flags upgradeable proxies", () => {
    const facts = contractFacts(info({ verified: false, ownLoc: undefined, language: undefined, implementation: "0x1234567890123456789012345678901234567890" }), new Date());
    expect(facts.find((f) => f.key === "contract")?.quote).toMatch(/not verified.*upgradeable proxy/);
    expect(facts.some((f) => f.key === "code_loc")).toBe(false);
  });
});

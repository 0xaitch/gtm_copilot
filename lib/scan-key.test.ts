import { describe, expect, it } from "vitest";
import { callerOf } from "./scan-key";

const req = (key?: string) =>
  new Request("https://x.test/api/analyze", { method: "POST", headers: key ? { "x-scan-key": key } : {} });

describe("callerOf", () => {
  it("treats requests without a key as public", () => {
    expect(callerOf(req(), "s3cret")).toBe("public");
  });
  it("recognises the right key", () => {
    expect(callerOf(req("s3cret"), "s3cret")).toBe("trusted");
  });
  it("refuses a wrong key", () => {
    expect(callerOf(req("nope"), "s3cret")).toBe("invalid");
  });
  it("ignores the header when no key is configured", () => {
    expect(callerOf(req("anything"), undefined)).toBe("public");
  });
});

import { describe, expect, it } from "vitest";

import { buildCsvContent } from "./csv";

describe("buildCsvContent", () => {
  it("formats RFC 4180 quotes, commas, and nulls cleanly", () => {
    const csv = buildCsvContent(
      ["name", "note", "amount"],
      [{ name: "Acme, Inc.", note: 'He said "hi"', amount: null }],
    );
    expect(csv).toBe('name,note,amount\r\n"Acme, Inc.","He said ""hi""",');
  });

  it("prefixes formula-triggering text without mutating negative numbers", () => {
    const csv = buildCsvContent(
      ["formula", "delta", "neg_str"],
      [{ formula: "=SUM(A1:A2)", delta: -42.5, neg_str: "-12.3" }],
    );
    expect(csv).toBe("formula,delta,neg_str\r\n'=SUM(A1:A2),-42.5,-12.3");
  });
});

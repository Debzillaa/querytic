import { describe, expect, it } from "vitest";

import { formatBytes, formatNumber, formatPercent } from "./format";

describe("format utilities", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(null)).toBe("—");
  });

  it("formats numbers and percentages", () => {
    expect(formatNumber(12345.678, 2)).toBe("12,345.68");
    expect(formatPercent(12.345, 1)).toBe("12.3%");
    expect(formatPercent(undefined)).toBe("—");
  });
});

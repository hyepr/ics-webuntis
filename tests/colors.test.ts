import { describe, it, expect, vi, afterEach } from "vitest";
import { resolveColorHex } from "../src/google/colors";

describe("resolveColorHex", () => {
  it("passes through a valid hex value, lowercased", () => {
    expect(resolveColorHex("#ABCDEF")).toBe("#abcdef");
  });

  it("resolves known CSS3 keywords", () => {
    expect(resolveColorHex("green")).toBe("#008000"); // not lime (#00ff00) - classic CSS gotcha
    expect(resolveColorHex("coral")).toBe("#ff7f50");
    expect(resolveColorHex("darkblue")).toBe("#00008b");
  });

  it("is case-insensitive for keyword names", () => {
    expect(resolveColorHex("Coral")).toBe("#ff7f50");
  });

  afterEach(() => vi.restoreAllMocks());

  it("warns and returns undefined for an unknown value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveColorHex("not-a-color")).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });
});

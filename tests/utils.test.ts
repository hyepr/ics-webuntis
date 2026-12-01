import { describe, it, expect } from "vitest";
import {
  strikethroughText,
  markCancelled,
  normalizeSubjects,
  resolveSubjectOverride,
} from "../src/utils";

describe("strikethroughText", () => {
  it("inserts a combining long stroke overlay after every character", () => {
    expect(strikethroughText("Ab")).toBe("A̶b̶");
  });

  it("handles an empty string", () => {
    expect(strikethroughText("")).toBe("");
  });

  it("handles multi-byte / emoji characters as single units", () => {
    // Array.from splits by code point, so an emoji isn't torn apart by the combining mark
    expect(strikethroughText("❌")).toBe("❌̶");
  });
});

describe("markCancelled", () => {
  it("prefixes with the cross mark", () => {
    expect(markCancelled("Math")).toBe("❌ Math");
  });
});

describe("normalizeSubjects", () => {
  it("trims, lowercases, dedupes and sorts", () => {
    expect(normalizeSubjects([" 2KU1", "2ku1", "2B3"])).toEqual(["2b3", "2ku1"]);
  });

  it("handles undefined input", () => {
    expect(normalizeSubjects(undefined)).toEqual([]);
  });
});

describe("resolveSubjectOverride", () => {
  const overrides = { "2ku1": "Kunst", "2_WR6": "Wirtschaft und Recht" };

  it("matches case- and whitespace-insensitively", () => {
    expect(resolveSubjectOverride(" 2KU1 ", overrides)).toBe("Kunst");
  });

  it("returns undefined when there's no match", () => {
    expect(resolveSubjectOverride("2m1", overrides)).toBeUndefined();
  });

  it("returns undefined when overrides is undefined", () => {
    expect(resolveSubjectOverride("2ku1", undefined)).toBeUndefined();
  });
});

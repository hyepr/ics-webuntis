import { describe, it, expect } from "vitest";
import { mergeLessons } from "../src/merge";
import { Lesson } from "../src/types";

function lesson(partial: Partial<Lesson>): Lesson {
  return {
    startTime: 800,
    endTime: 845,
    subject: "2m1",
    teacher: ["Smith"],
    room: "101",
    class: ["10a"],
    date: new Date(2026, 0, 12),
    lstext: "No Text",
    status: "confirmed",
    ...partial,
  };
}

describe("mergeLessons", () => {
  it("merges two back-to-back periods of the same lesson into one block", () => {
    const a = lesson({ startTime: 800, endTime: 845 });
    const b = lesson({ startTime: 845, endTime: 930 });

    const merged = mergeLessons([a, b], 0, 2400);

    expect(merged).toHaveLength(1);
    expect(merged[0].startTime).toBe(800);
    expect(merged[0].endTime).toBe(930);
  });

  it("does not merge periods of different subjects even if adjacent", () => {
    const a = lesson({ startTime: 800, endTime: 845, subject: "2m1" });
    const b = lesson({ startTime: 845, endTime: 930, subject: "2d1" });

    const merged = mergeLessons([a, b], 0, 2400);

    expect(merged).toHaveLength(2);
  });

  it("does not merge periods separated by a gap larger than the tolerance", () => {
    const a = lesson({ startTime: 800, endTime: 845 });
    const b = lesson({ startTime: 1000, endTime: 1045 });

    const merged = mergeLessons([a, b], 0, 2400);

    expect(merged).toHaveLength(2);
  });

  it("clamps lesson times to the school day and drops periods entirely outside it", () => {
    const withinDay = lesson({ startTime: 800, endTime: 845 });
    const beforeSchool = lesson({ startTime: 600, endTime: 700 });

    const merged = mergeLessons([withinDay, beforeSchool], 750, 1600);

    expect(merged).toHaveLength(1);
    expect(merged[0].startTime).toBe(800);
  });

  it("returns an empty array for no lessons", () => {
    expect(mergeLessons([], 0, 2400)).toEqual([]);
  });
});

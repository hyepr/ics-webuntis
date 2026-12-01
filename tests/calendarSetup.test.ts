import { describe, it, expect, vi, beforeEach } from "vitest";

const calendarsGet = vi.fn();
const calendarsPatch = vi.fn();

vi.mock("googleapis", () => ({
  google: {
    calendar: () => ({
      calendars: {
        get: calendarsGet,
        patch: calendarsPatch,
      },
    }),
  },
}));

import { ensureSubjectLabels } from "../src/google/calendarSetup";

const fakeAuth = {} as any;

function withLabels(eventLabels: Array<Record<string, unknown>>) {
  calendarsGet.mockResolvedValue({ data: { labelProperties: { eventLabels } } });
}

describe("ensureSubjectLabels", () => {
  beforeEach(() => {
    calendarsGet.mockReset();
    calendarsPatch.mockReset();
  });

  it("creates a new label for a subject with no existing label", async () => {
    withLabels([]);

    const result = await ensureSubjectLabels(fakeAuth, "cal1", { "2_m1": "#3f51b5" });

    expect(calendarsPatch).toHaveBeenCalledTimes(1);
    const sentLabels = calendarsPatch.mock.calls[0][0].requestBody.labelProperties.eventLabels;
    expect(sentLabels).toHaveLength(1);
    expect(sentLabels[0]).toMatchObject({ name: "2_m1", backgroundColor: "#3f51b5" });
    expect(result["2_m1"]).toBe(sentLabels[0].id);
  });

  it("does not patch when the existing label already has the configured color", async () => {
    withLabels([{ id: "existing-id", name: "2_m1", backgroundColor: "#3f51b5" }]);

    const result = await ensureSubjectLabels(fakeAuth, "cal1", { "2_m1": "#3f51b5" });

    expect(calendarsPatch).not.toHaveBeenCalled();
    expect(result["2_m1"]).toBe("existing-id");
  });

  it("recolors an existing label in place when the configured color changes", async () => {
    withLabels([{ id: "existing-id", name: "2_m1", backgroundColor: "#0000ff" }]);

    const result = await ensureSubjectLabels(fakeAuth, "cal1", { "2_m1": "#3f51b5" });

    expect(calendarsPatch).toHaveBeenCalledTimes(1);
    const sentLabels = calendarsPatch.mock.calls[0][0].requestBody.labelProperties.eventLabels;
    expect(sentLabels).toHaveLength(1);
    expect(sentLabels[0]).toMatchObject({
      id: "existing-id",
      name: "2_m1",
      backgroundColor: "#3f51b5",
    });
    expect(result["2_m1"]).toBe("existing-id");
  });

  it("leaves labels for subjects no longer configured untouched", async () => {
    withLabels([{ id: "old-id", name: "2_old", backgroundColor: "#abcdef" }]);

    const result = await ensureSubjectLabels(fakeAuth, "cal1", {});

    expect(calendarsPatch).not.toHaveBeenCalled();
    // Still reported (so events for that subject keep their existing label)
    // but its color is never touched since it's absent from subjectColors.
    expect(result).toEqual({ "2_old": "old-id" });
  });
});

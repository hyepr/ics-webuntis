import { describe, it, expect } from "vitest";
import { buildGoogleEvent, computeEventId, contentHash } from "../src/google/eventBuilder";
import { Lesson } from "../src/types";

const t = ((key: string) => {
  const labels: Record<string, string> = {
    "calendar.subject": "Fach",
    "calendar.teacher": "Lehrer",
    "calendar.room": "Raum",
    "calendar.class": "Klasse",
    "calendar.timetable": "Stundenplan",
    "calendar.status": "Status",
    "calendar.unknown_teacher": "Unbekannter Lehrer",
    "calendar.unknown_class": "Unbekannte Klasse",
    "calendar.break": "Pause",
  };
  return labels[key] ?? key;
}) as any;

function lesson(partial: Partial<Lesson>): Lesson {
  return {
    startTime: 800,
    endTime: 845,
    subject: "2_m1",
    teacher: ["Schmidt"],
    room: "101",
    class: ["13Q"],
    date: new Date(2026, 0, 12),
    lstext: "No Text",
    status: "confirmed",
    ...partial,
  };
}

const baseOptions = {
  timezone: "Europe/Berlin",
  subjectTitles: { "2_m1": "Mathe" },
  labelIdBySubject: { "2_m1": "subj-2_m1" },
  ownClassName: "13Q",
  requestedTimetable: "oskar",
  syncMarker: "1",
};

describe("computeEventId", () => {
  it("is deterministic for the same lesson", () => {
    const a = computeEventId(lesson({}));
    const b = computeEventId(lesson({}));
    expect(a).toBe(b);
  });

  it("matches Google's event id charset [a-v0-9] and length bounds", () => {
    const id = computeEventId(lesson({}));
    expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  it("stays the same when only the cancellation status changes", () => {
    const confirmed = computeEventId(lesson({ status: "confirmed" }));
    const cancelled = computeEventId(lesson({ status: "cancelled" }));
    expect(confirmed).toBe(cancelled);
  });

  it("differs when the time slot changes", () => {
    const a = computeEventId(lesson({ startTime: 800, endTime: 845 }));
    const b = computeEventId(lesson({ startTime: 900, endTime: 945 }));
    expect(a).not.toBe(b);
  });
});

describe("buildGoogleEvent", () => {
  it("uses the subjectTitles override, label and own-class filtering in the summary", () => {
    const { requestBody } = buildGoogleEvent(lesson({}), t, baseOptions);

    expect(requestBody.summary).toBe("Mathe (Schmidt)"); // own class "13Q" filtered out of the title
    expect((requestBody as any).eventLabelId).toBe("subj-2_m1");
    expect(requestBody.start).toMatchObject({
      dateTime: "2026-01-12T08:00:00",
      timeZone: "Europe/Berlin",
    });
    expect(requestBody.end).toMatchObject({
      dateTime: "2026-01-12T08:45:00",
    });
  });

  it("sets eventLabelId to an explicit empty string (not omitted) when no color is configured for the subject", () => {
    const { requestBody } = buildGoogleEvent(lesson({ subject: "2_unknown" }), t, baseOptions);
    expect((requestBody as any).eventLabelId).toBe("");
  });

  it("marks cancelled lessons with a cross and a real strikethrough", () => {
    const { requestBody } = buildGoogleEvent(lesson({ status: "cancelled" }), t, baseOptions);

    expect(requestBody.summary).toContain("❌");
    expect(requestBody.summary).toContain("̶");
    // status stays "confirmed" on purpose - Google deletes/hides events with status "cancelled"
    expect(requestBody.status).toBe("confirmed");
  });

  it("renders an all-day lesson as a date-only range spanning to the day after endDate", () => {
    const holiday = lesson({
      allDay: true,
      date: new Date(2026, 1, 1),
      endDate: new Date(2026, 1, 3),
      lstext: "Winterferien",
    });

    const { requestBody } = buildGoogleEvent(holiday, t, baseOptions);

    expect(requestBody.start).toEqual({ date: "2026-02-01" });
    expect(requestBody.end).toEqual({ date: "2026-02-04" }); // exclusive end, day after the last day
  });

  it("marks an exam distinctly from a regular lesson and folds its details into the title", () => {
    const exam = lesson({
      kind: "exam",
      subject: "2_m1",
      lstext: "Schulaufgabe: Integralrechnung",
    });

    const { requestBody } = buildGoogleEvent(exam, t, baseOptions);

    expect(requestBody.summary).toContain("📝");
    expect(requestBody.summary).toContain("Schulaufgabe: Integralrechnung");
    expect(requestBody.summary).not.toBe(
      buildGoogleEvent(lesson({}), t, baseOptions).requestBody.summary,
    );
  });

  it("marks homework and holidays distinctly in an all-day title", () => {
    const homework = lesson({
      kind: "homework",
      allDay: true,
      subject: "Homework",
      lstext: "S. 42, Aufgabe 3",
    });
    const holiday = lesson({
      kind: "holiday",
      allDay: true,
      subject: "Winterferien",
      lstext: "Winterferien",
    });

    expect(buildGoogleEvent(homework, t, baseOptions).requestBody.summary).toBe(
      "📚 S. 42, Aufgabe 3",
    );
    expect(buildGoogleEvent(holiday, t, baseOptions).requestBody.summary).toBe("🏖 Winterferien");
  });

  it("includes extra WebUntis fields in the description when present", () => {
    const { requestBody } = buildGoogleEvent(
      lesson({ substText: "Vertretung wegen Krankheit", info: "Raumtausch" }),
      t,
      baseOptions,
    );

    expect(requestBody.description).toContain("Vertretungstext: Vertretung wegen Krankheit");
    expect(requestBody.description).toContain("Info: Raumtausch");
  });

  it("produces the same contentHash for unchanged lessons and a different one after a real change", () => {
    const built1 = buildGoogleEvent(lesson({}), t, baseOptions);
    const built2 = buildGoogleEvent(lesson({}), t, baseOptions);
    expect(contentHash(built1.requestBody)).toBe(contentHash(built2.requestBody));

    const changed = buildGoogleEvent(lesson({ room: "202" }), t, baseOptions);
    // room isn't part of the visible summary, but description/location changes should still bust the hash
    expect(contentHash(changed.requestBody)).not.toBe(contentHash(built1.requestBody));
  });
});

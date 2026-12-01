import crypto from "crypto";
import { calendar_v3 } from "googleapis";
import { TFunction } from "i18next";
import { Lesson } from "../types";
import { resolveSubjectOverride, markCancelled, strikethroughText } from "../utils";

export interface EventBuilderOptions {
  timezone: string;
  subjectTitles?: Record<string, string>;
  labelIdBySubject: Record<string, string>;
  ownClassName?: string;
  requestedTimetable: string;
  /* Marks events as created by this sync so a later run can tell its own events
   * apart from anything else on the dedicated calendar when deciding what to delete */
  syncMarker: string;
}

export interface BuiltEvent {
  id: string;
  requestBody: calendar_v3.Schema$Event;
}

/*
 * Deterministic, idempotent Google Calendar event ID derived from the
 * lesson's identity (NOT its cancellation status, so a lesson flipping
 * between confirmed/cancelled/irregular updates the same event instead of
 * creating a new one). Must match Google's id charset: [a-v0-9], 5-1024 chars.
 */
export function computeEventId(lesson: Lesson): string {
  const key = [
    lesson.date.toDateString(),
    lesson.endDate?.toDateString() ?? "",
    lesson.allDay ? "allday" : `${lesson.startTime}-${lesson.endTime}`,
    lesson.subject,
    lesson.teacher.join(","),
    lesson.room,
    lesson.class.join(","),
    lesson.lstext,
  ].join("|");

  const hash = crypto.createHash("sha1").update(key).digest("hex");
  return `evt${hash}`;
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

/* "YYYY-MM-DDTHH:mm:ss" in local wall-clock time, paired with a separate IANA timeZone field */
function localDateTime(date: Date, hour: number, minute: number): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(hour)}:${pad(minute)}:00`;
}

function localDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/*
 * A visible marker per entry kind, so an exam can never be mistaken for a
 * regular lesson at a glance (the whole point of tracking it separately),
 * and homework/holidays are easy to scan in a day full of lesson blocks.
 */
const KIND_PREFIX: Record<NonNullable<Lesson["kind"]>, string> = {
  lesson: "",
  exam: "📝 ",
  homework: "📚 ",
  holiday: "🏖 ",
  break: "☕ ",
};

export function buildGoogleEvent(
  lesson: Lesson,
  t: TFunction,
  options: EventBuilderOptions,
): BuiltEvent {
  const {
    timezone,
    subjectTitles,
    labelIdBySubject,
    ownClassName,
    requestedTimetable,
    syncMarker,
  } = options;

  const normalizedOwnClass = ownClassName?.trim().toLowerCase();
  const isCancelled = lesson.status === "cancelled";
  const kind = lesson.kind ?? "lesson";
  const prefix = KIND_PREFIX[kind];

  const titleOverride = resolveSubjectOverride(lesson.subject, subjectTitles);

  let summary: string;
  let description: string;

  if (lesson.allDay) {
    const title = prefix + (titleOverride ?? lesson.lstext);
    summary = isCancelled ? markCancelled(title) : title;
    description = [
      `${t("calendar.timetable")}: ${requestedTimetable}`,
      `${t("calendar.status")}: ${lesson.status}`,
    ].join("\n");
  } else {
    const unknownTeacher = t("calendar.unknown_teacher");
    const unknownClass = t("calendar.unknown_class");

    const teacherCount = lesson.teacher.length;
    const teacherList = lesson.teacher.slice(0, 3).join(", ");
    const teacherSummary =
      teacherCount > 3 ? `${teacherList} ...+${teacherCount - 3}` : teacherList;

    const classesForTitle = normalizedOwnClass
      ? lesson.class.filter((c) => c.trim().toLowerCase() !== normalizedOwnClass)
      : lesson.class;
    const classCount = classesForTitle.length;
    const classList = classesForTitle.slice(0, 3).join(", ");
    const classSummary = classCount > 3 ? `${classList} ...+${classCount - 3}` : classList;

    const subjectName =
      titleOverride ?? (lesson.subject === "Event" ? lesson.lstext : lesson.subject);
    // Exams carry their actual substance (type/name/text) in lstext, not in the
    // subject code - fold it into the title, that's the whole point of a 📝 entry
    const subjectText =
      kind === "exam" ? `${prefix}${subjectName}: ${lesson.lstext}` : `${prefix}${subjectName}`;

    const hasTeacherSummary = !!teacherSummary && teacherSummary !== unknownTeacher;
    const hasClassSummary = !!classSummary && classSummary !== unknownClass;

    const plainSummary = [
      subjectText,
      hasTeacherSummary && `(${teacherSummary})`,
      hasTeacherSummary && hasClassSummary && "-",
      hasClassSummary && `(${classSummary})`,
    ]
      .filter(Boolean)
      .join(" ");

    summary = isCancelled ? markCancelled(strikethroughText(plainSummary)) : plainSummary;

    description = [
      `${t("calendar.subject")}: ${lesson.subject}`,
      `${t("calendar.teacher")}: ${lesson.teacher.join(", ") || unknownTeacher}`,
      `${t("calendar.room")}: ${lesson.room}`,
      `${t("calendar.class")}: ${lesson.class.join(", ") || unknownClass}`,
      `${t("calendar.timetable")}: ${requestedTimetable}`,
      `${t("calendar.status")}: ${lesson.status}`,
      lesson.info ? `Info: ${lesson.info}` : undefined,
      lesson.substText ? `Vertretungstext: ${lesson.substText}` : undefined,
      lesson.bkText ? `Buchungstext: ${lesson.bkText}` : undefined,
      lesson.bkRemark ? `Bemerkung: ${lesson.bkRemark}` : undefined,
      `lstext: ${lesson.lstext}`,
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n");
  }

  const normalizedSubject = lesson.subject.trim().toLowerCase();
  const labelId = labelIdBySubject[normalizedSubject];

  const requestBody: calendar_v3.Schema$Event = {
    summary,
    description,
    location: lesson.allDay ? undefined : lesson.room,
    status: "confirmed",
    // Explicitly "" (not omitted) when there's no matching label: events.patch
    // only treats a field as "clear this" when it's set to its empty value, not
    // when it's left out of the request body - omitting it would leave a stale
    // label in place if a subject's color is later removed from the config.
    eventLabelId: labelId ?? "",
  };

  if (lesson.allDay) {
    const end = lesson.endDate ? addDays(lesson.endDate, 1) : addDays(lesson.date, 1);
    requestBody.start = { date: localDateOnly(lesson.date) };
    requestBody.end = { date: localDateOnly(end) };
  } else {
    const startHour = Math.floor(lesson.startTime / 100);
    const startMinute = lesson.startTime % 100;
    const endHour = Math.floor(lesson.endTime / 100);
    const endMinute = lesson.endTime % 100;

    requestBody.start = {
      dateTime: localDateTime(lesson.date, startHour, startMinute),
      timeZone: timezone,
    };
    requestBody.end = {
      dateTime: localDateTime(lesson.date, endHour, endMinute),
      timeZone: timezone,
    };
  }

  requestBody.extendedProperties = {
    private: {
      webuntisSync: syncMarker,
      webuntisStatus: lesson.status,
      contentHash: contentHash(requestBody),
    },
  };

  return { id: computeEventId(lesson), requestBody };
}

/*
 * Hash of the fields that actually render differently to the user, so the
 * sync loop can skip patching events whose underlying WebUntis data hasn't
 * changed since the last run.
 */
export function contentHash(body: calendar_v3.Schema$Event): string {
  const relevant = {
    summary: body.summary,
    description: body.description,
    location: body.location,
    start: body.start,
    end: body.end,
    eventLabelId: (body as any).eventLabelId,
  };
  return crypto.createHash("sha1").update(JSON.stringify(relevant)).digest("hex");
}

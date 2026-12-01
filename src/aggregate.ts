import { TFunction } from "i18next";
import { Lesson, User } from "./types";
import { fetchTimetable, fetchHolidays, fetchExams, fetchHomework } from "./webuntis";
import { generateBreakLessons } from "./breaks";

export interface AggregateOptions {
  showHolidays?: boolean;
  showExams?: boolean;
  showHomework?: boolean;
  showBreaks?: boolean;
}

/*
 * Fetches and combines every entry type we turn into calendar events for one
 * user: lessons, holidays, generated break slots, exams and homework.
 */
export async function fetchAllEntries(
  user: User,
  startDate: Date,
  endDate: Date,
  t: TFunction,
  options: AggregateOptions = {},
): Promise<Lesson[]> {
  const {
    showHolidays = user.showHolidays ?? true,
    showExams = true,
    showHomework = true,
    showBreaks = true,
  } = options;

  const [lessons, holidays, exams, homework] = await Promise.all([
    fetchTimetable(user, startDate, endDate).catch((err) => {
      if (err?.code === 404 && err?.reason === "empty_range") {
        return [] as Lesson[];
      }
      throw err;
    }),
    showHolidays ? fetchHolidays(user, startDate, endDate) : [],
    showExams ? fetchExams(user, startDate, endDate) : [],
    showHomework ? fetchHomework(user, startDate, endDate) : [],
  ]);

  const breaks = showBreaks
    ? generateBreakLessons(startDate, endDate, holidays, t("calendar.break"))
    : [];

  return [...lessons, ...holidays, ...breaks, ...exams, ...homework];
}

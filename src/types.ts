export interface User {
  school: string;
  username: string;
  password: string;
  baseurl: string;
  friendlyName: string;
  /* If non-empty, only lessons whose WebUntis subject identifier (e.g. "2b3") is in this list are included */
  subjectsWhitelist?: string[];
  /* Lessons whose WebUntis subject identifier is in this list are always excluded, even if also whitelisted */
  subjectsBlacklist?: string[];
  language?: "en" | "de";
  showHolidays?: boolean;
  accessToken?: string;
  /* Maps WebUntis subject identifiers (e.g. "2ku1") to a custom, human-readable event title */
  subjectTitles?: Record<string, string>;
  /* Maps WebUntis subject identifiers (e.g. "2ku1") to a CSS3 color name or "#rrggbb" hex, used as the subject's Google Calendar label color */
  subjectColors?: Record<string, string>;
  /* Name of the dedicated Google Calendar this user's lessons are synced into, created automatically if missing. Defaults to "WebUntis - <friendlyName>" */
  googleCalendarName?: string;
}

export interface Config {
  daysBefore: number;
  daysAfter: number;
  /* Unused since the ICS/cache layer was replaced by native Google Calendar sync; kept optional for backwards compatibility with existing config files */
  cacheDuration?: number;
  timezone?: string;
  /* How often (in seconds) to re-sync every user's Google Calendar. Defaults to 300 (5 minutes) */
  syncIntervalSeconds?: number;
  users: User[];
}

export interface Lesson {
  startTime: number;
  endTime: number;
  subject: string;
  teacher: string[];
  room: string;
  class: string[];
  date: Date;
  endDate?: Date;
  lstext: string;
  status: string;
  /* Renders as all day event */
  allDay?: boolean;
  /* Additional raw WebUntis fields, surfaced where available for richer event descriptions */
  info?: string;
  substText?: string;
  bkText?: string;
  bkRemark?: string;
  /* What kind of entry this is, so it renders distinctly (e.g. an exam must not look like a regular lesson). Defaults to "lesson" */
  kind?: "lesson" | "exam" | "homework" | "holiday" | "break";
}

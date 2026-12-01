import { calendar_v3, google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { TFunction } from "i18next";
import { User } from "../types";
import { fetchAllEntries } from "../aggregate";
import { getAuthorizedClient } from "./auth";
import { ensureCalendar, ensureSubjectLabels } from "./calendarSetup";
import { buildGoogleEvent, BuiltEvent } from "./eventBuilder";

/*
 * Identifies events this sync created, so a run that no longer wants a given
 * lesson (cancelled-and-removed upstream, outside the date window, etc.) can
 * tell its own events apart from anything else a user might put on the same
 * calendar, before deleting what's no longer desired.
 */
const SYNC_MARKER = "1";

export interface SyncResult {
  friendlyName: string;
  calendarId: string;
  inserted: number;
  updated: number;
  deleted: number;
  unchanged: number;
}

function calendarClient(auth: OAuth2Client): calendar_v3.Calendar {
  return google.calendar({ version: "v3", auth });
}

async function listOwnEvents(
  cal: calendar_v3.Calendar,
  calendarId: string,
  timeMin: Date,
  timeMax: Date,
): Promise<Map<string, calendar_v3.Schema$Event>> {
  const events = new Map<string, calendar_v3.Schema$Event>();
  let pageToken: string | undefined;

  do {
    const res = await cal.events.list({
      calendarId,
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: true,
      maxResults: 2500,
      privateExtendedProperty: [`webuntisSync=${SYNC_MARKER}`],
      pageToken,
    });
    for (const event of res.data.items ?? []) {
      if (event.id) events.set(event.id, event);
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return events;
}

export async function syncUserCalendar(
  user: User,
  startDate: Date,
  endDate: Date,
  timezone: string,
  t: TFunction,
): Promise<SyncResult> {
  const auth = getAuthorizedClient(user.friendlyName);
  const calendarName = user.googleCalendarName || `WebUntis - ${user.friendlyName}`;
  const calendarId = await ensureCalendar(auth, user.friendlyName, calendarName, timezone);
  const labelIdBySubject = await ensureSubjectLabels(auth, calendarId, user.subjectColors);

  const entries = await fetchAllEntries(user, startDate, endDate, t, {
    showHolidays: user.showHolidays,
  });

  const desired = new Map<string, BuiltEvent>();
  for (const lesson of entries) {
    const built = buildGoogleEvent(lesson, t, {
      timezone,
      subjectTitles: user.subjectTitles,
      labelIdBySubject,
      ownClassName: user.username,
      requestedTimetable: user.friendlyName,
      syncMarker: SYNC_MARKER,
    });
    desired.set(built.id, built);
  }

  const cal = calendarClient(auth);
  // Padded by a day on each side so a DST shift or any other sub-day offset
  // between the server clock and `timezone` can never push an event right
  // at the edge of the range outside this listing (see index.ts getDateRange).
  const listMin = new Date(startDate);
  listMin.setDate(listMin.getDate() - 1);
  const listMax = new Date(endDate);
  listMax.setDate(listMax.getDate() + 1);
  const existing = await listOwnEvents(cal, calendarId, listMin, listMax);

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let deleted = 0;

  const writes: Array<() => Promise<void>> = [];

  for (const [id, built] of desired) {
    const existingEvent = existing.get(id);
    const newHash = built.requestBody.extendedProperties?.private?.contentHash;
    const oldHash = existingEvent?.extendedProperties?.private?.contentHash;

    if (!existingEvent) {
      writes.push(async () => {
        await cal.events.insert({
          calendarId,
          eventLabelVersion: 1,
          requestBody: { id, ...built.requestBody },
        });
        inserted++;
      });
    } else if (newHash !== oldHash) {
      writes.push(async () => {
        await cal.events.patch({
          calendarId,
          eventId: id,
          eventLabelVersion: 1,
          requestBody: built.requestBody,
        });
        updated++;
      });
    } else {
      unchanged++;
    }
  }

  for (const id of existing.keys()) {
    if (desired.has(id)) continue;
    writes.push(async () => {
      await cal.events.delete({ calendarId, eventId: id });
      deleted++;
    });
  }

  // Each write targets a different event id, so they're independent and safe to
  // run concurrently - batched rather than all at once, to stay well clear of
  // the Calendar API's per-user write quota on a first sync with many entries.
  await runBatched(writes, 15);

  return { friendlyName: user.friendlyName, calendarId, inserted, updated, deleted, unchanged };
}

async function runBatched(tasks: Array<() => Promise<void>>, batchSize: number): Promise<void> {
  for (let i = 0; i < tasks.length; i += batchSize) {
    await Promise.all(tasks.slice(i, i + batchSize).map((task) => task()));
  }
}

import crypto from "crypto";
import { calendar_v3, google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { getCachedCalendarId, setCachedCalendarId } from "./auth";
import { resolveColorHex } from "./colors";

function calendarClient(auth: OAuth2Client): calendar_v3.Calendar {
  return google.calendar({ version: "v3", auth });
}

/*
 * Finds the dedicated sync calendar for this user by name, creating it if it
 * doesn't exist yet. The ID is cached in the user's token file so repeated
 * runs don't create duplicates even if the calendar gets renamed later.
 */
export async function ensureCalendar(
  auth: OAuth2Client,
  friendlyName: string,
  calendarName: string,
  timezone: string,
): Promise<string> {
  const cached = getCachedCalendarId(friendlyName);
  const cal = calendarClient(auth);

  if (cached) {
    try {
      await cal.calendars.get({ calendarId: cached });
      return cached;
    } catch {
      // Cached calendar no longer exists (e.g. deleted by hand) - fall through and recreate
    }
  }

  const list = await cal.calendarList.list();
  const existing = list.data.items?.find((c) => c.summary === calendarName);
  if (existing?.id) {
    setCachedCalendarId(friendlyName, existing.id);
    return existing.id;
  }

  const created = await cal.calendars.insert({
    requestBody: { summary: calendarName, timeZone: timezone },
  });
  const id = created.data.id;
  if (!id) throw new Error("Google Calendar did not return an ID for the created calendar");

  setCachedCalendarId(friendlyName, id);
  return id;
}

/*
 * Ensures every subject in `subjectColors` has a matching Calendar Label on
 * the given calendar (RFC: labelProperties.eventLabels, see
 * https://developers.google.com/workspace/calendar/api/guides/labels).
 * Labels supersede the legacy 11-color colorId and support arbitrary hex
 * colors. Config is the source of truth for a configured subject's color -
 * an existing label is recolored in place when the config value changes.
 * Labels with no matching subject in the config (Google's own built-ins, or
 * ones for a subject no longer configured) are left untouched.
 *
 * Returns a map of normalized subject identifier -> labelId.
 */
export async function ensureSubjectLabels(
  auth: OAuth2Client,
  calendarId: string,
  subjectColors: Record<string, string> | undefined,
): Promise<Record<string, string>> {
  const cal = calendarClient(auth);
  const current = await cal.calendars.get({ calendarId });
  const existingLabels = current.data.labelProperties?.eventLabels ?? [];

  // Google requires label ids to be UUIDs, so subjects are identified by
  // `name` instead (Google's own built-in labels have no `name`, so they
  // never collide with a subject lookup here).
  const labelIdBySubject: Record<string, string> = {};
  const labelByNormalizedName = new Map<string, calendar_v3.Schema$EventLabel>();
  for (const label of existingLabels) {
    if (label.name && label.id) {
      const normalized = label.name.trim().toLowerCase();
      labelIdBySubject[normalized] = label.id;
      labelByNormalizedName.set(normalized, label);
    }
  }

  let changed = false;
  const newLabels: calendar_v3.Schema$EventLabel[] = [];
  for (const [subject, color] of Object.entries(subjectColors ?? {})) {
    const normalized = subject.trim().toLowerCase();
    const hex = resolveColorHex(color);
    if (!hex) continue;

    const existingLabel = labelByNormalizedName.get(normalized);
    if (existingLabel) {
      if (existingLabel.backgroundColor !== hex) {
        existingLabel.backgroundColor = hex;
        changed = true;
      }
      continue;
    }

    const labelId = crypto.randomUUID();
    newLabels.push({ id: labelId, name: subject, backgroundColor: hex });
    labelIdBySubject[normalized] = labelId;
    changed = true;
  }

  if (!changed) return labelIdBySubject;

  // calendars.update is a full PUT and requires the whole Calendar resource
  // (including the required `summary` field); calendars.patch applies only
  // the fields given, which is what a labelProperties-only change needs.
  await cal.calendars.patch({
    calendarId,
    requestBody: {
      labelProperties: {
        eventLabels: [...existingLabels, ...newLabels],
      },
    },
  });

  return labelIdBySubject;
}

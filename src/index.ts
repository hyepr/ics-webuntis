import express from "express";
import i18next from "./i18n";
import { configManager } from "./config";
import { syncUserCalendar } from "./google/sync";
import accessHandler from "./accessHandler";
import { User } from "./types";

/*
 * Normalized to midnight so the range is day-granular and reproducible
 * regardless of what time of day the sync happens to run - WebUntis-side
 * fetches only ever look at the Y/M/D components anyway, but Google's
 * events.list (google/sync.ts), used to diff against existing events, is
 * instant-precise, so a leaked time-of-day there would make that window
 * drift and could exclude events right at the edge of the range from the
 * diff. google/sync.ts additionally pads its own events.list call by a day
 * on each side, so `endDate` here stays an inclusive day bound, consistent
 * with how fetchTimetable/fetchHolidays/generateBreakLessons already treat it.
 */
function getDateRange(): { startDate: Date; endDate: Date } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - configManager.config.daysBefore);
  const endDate = new Date(today);
  endDate.setDate(today.getDate() + configManager.config.daysAfter);
  return { startDate, endDate };
}

async function syncOne(user: User) {
  const t = i18next.getFixedT(user.language || "de");
  const { startDate, endDate } = getDateRange();
  const timezone = configManager.config.timezone || "Europe/Berlin";
  const result = await syncUserCalendar(user, startDate, endDate, timezone, t);
  console.log(
    `[sync] ${result.friendlyName}: +${result.inserted} ~${result.updated} -${result.deleted} =${result.unchanged}`,
  );
  return result;
}

async function syncAll() {
  // Users are fully independent (separate WebUntis accounts, separate Google
  // calendars), so there's nothing to serialize them on.
  await Promise.all(
    configManager.config.users.map(async (user) => {
      try {
        await syncOne(user);
      } catch (err: any) {
        if (err?.notAuthorized) {
          console.warn(`[sync] Skipping ${user.friendlyName}: ${err.message}`);
        } else {
          console.error(`[sync] Failed for ${user.friendlyName}:`, err);
        }
      }
    }),
  );
}

async function main() {
  await configManager.init();
  console.log(`Loaded config from ${configManager.configPath}`);

  const app = express();

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  // Manual trigger for one user, e.g. for debugging or a cron-less first run
  app.get("/sync/:name", accessHandler, async (req, res) => {
    const name = String(req.params.name).toLowerCase();
    const user = configManager.config.users.find((u) => u.friendlyName.toLowerCase() === name);
    if (!user) return res.status(404).json({ error: "user not found" });

    try {
      const result = await syncOne(user);
      res.json(result);
    } catch (err: any) {
      res.status(err?.notAuthorized ? 401 : 500).json({
        error: err?.message ?? "sync failed",
      });
    }
  });

  const PORT = Number(process.env.PORT) || 7464;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

  const intervalSeconds = configManager.config.syncIntervalSeconds ?? 300;
  console.log(`Starting Google Calendar sync every ${intervalSeconds}s`);
  await syncAll();
  setInterval(syncAll, intervalSeconds * 1000);
}

main();

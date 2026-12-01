/*
 * Manual inspection script: logs in with one configured user's real WebUntis
 * credentials and dumps the raw timetable JSON for a short date range, so you
 * can see exactly which fields (info, substText, bkText, statflags, ...) your
 * school's WebUntis instance actually populates, without guessing from docs.
 *
 * Usage: npm run dump:timetable -- <friendlyName> [daysAhead=7]
 */
import { configManager } from "../src/config";
import { WebUntis } from "webuntis";

async function main() {
  const friendlyName = process.argv[2];
  const daysAhead = Number(process.argv[3] ?? 7);
  if (!friendlyName) {
    console.error("Usage: npm run dump:timetable -- <friendlyName> [daysAhead]");
    process.exit(1);
  }

  await configManager.init();
  const user = configManager.config.users.find(
    (u) => u.friendlyName.toLowerCase() === friendlyName.toLowerCase(),
  );
  if (!user) {
    console.error(`No user "${friendlyName}" in config`);
    process.exit(1);
  }

  const baseUrl = user.baseurl.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const untis = new WebUntis(user.school, user.username, user.password, baseUrl);
  await untis.login();

  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + daysAhead);

  const raw = await untis.getOwnTimetableForRange(start, end);
  console.log(JSON.stringify(raw, null, 2));

  await untis.logout();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

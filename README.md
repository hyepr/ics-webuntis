# ICS-WebUntis

ICS-WebUntis syncs your [WebUntis](https://www.untis.at/) timetable directly into your own Google Calendar, using the native Google Calendar API (OAuth) - not an ICS/"From URL" subscription.

It runs as a small background service: every few minutes it fetches your timetable, holidays, exams and homework from WebUntis, and creates/updates/deletes matching events on a dedicated Google Calendar in your account, with a distinct color per subject.

## Why not a subscribed ICS feed?

That's how this project used to work, and it has one Google Calendar limitation that can't be worked around: Google ignores the ICS `COLOR` property entirely for calendars added "From URL" - you can only pick one color for the whole subscribed calendar, never per subject. Writing events directly via the Calendar API has no such limitation, and also makes cancelled lessons, substitutions and other changes show up as actual updates to the same event instead of a brand new entry every refresh.

## Features

- Syncs your WebUntis timetable straight into a dedicated Google Calendar (created automatically)
- A distinct color per subject via Google Calendar [Labels](https://developers.google.com/workspace/calendar/api/guides/labels) (any hex color, not limited to the old 11-color palette)
- Cancelled lessons stay visible with a real, client-independent strikethrough title instead of disappearing
- Idempotent, incremental sync: only changed lessons cause an API write, nothing is torn down and rebuilt each run
- Holidays, exams and homework included alongside lessons
- Includes substitution text, lesson info notes, and other WebUntis fields in the event description
- Multiple users supported, each with their own Google account and dedicated calendar
- Optional per-user subject whitelist/blacklist, custom titles and colors
- German and English translations for description labels
- Single-container deployment with Docker

## Setup

### 1. Google Cloud project (one-time, in your browser)

1. Go to [console.cloud.google.com](https://console.cloud.google.com/) and create a new project.
2. Enable the **Google Calendar API** (APIs & Services -> Library -> search "Google Calendar API" -> Enable).
3. Go to **APIs & Services -> OAuth consent screen**. Under "User type", choose **Personal**. This is the key setting: a Personal-mode app never needs Google's app verification review, never shows an "unverified app" warning, and has no 7-day refresh-token expiry - but it is permanently locked to the single Google account that created it, which is exactly what you want for your own calendar. (Google docs: [Manage app audience](https://support.google.com/cloud/answer/15549945))
4. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**. Choose application type **Desktop app**. Download the resulting JSON file and save it as `google-credentials.json` in the project root (or point `GOOGLE_CREDENTIALS_FILE` at wherever you put it). Never commit this file - it's already in `.gitignore`.

### 2. Authorize (one-time, per configured user, on your own machine)

Run this **on your own computer**, not on the server - it briefly opens a local web server on `http://localhost` to receive the OAuth redirect, which only works if the browser completing the login runs on the same machine.

```bash
npm install
npm run google:auth -- <friendlyName>
```

Open the printed URL, log in with the Google account you used in step 1, and approve access. This saves a token file to `google-tokens/<friendlyName>.json`. Copy that file (and the whole `google-tokens/` folder) to the server before deploying - see `docker-compose.yml`, which mounts it as a volume.

Repeat for every user in your `config.json`.

### 3. Config file

`config.json` example:

```json
{
  "daysBefore": 7,
  "daysAfter": 14,
  "timezone": "Europe/Berlin",
  "syncIntervalSeconds": 300,
  "users": [
    {
      "school": "myschool",
      "username": "student1",
      "password": "secret",
      "baseurl": "https://mese.webuntis.com/",
      "friendlyName": "student1",
      "subjectsWhitelist": ["2b3", "2D1", "2M1"],
      "subjectsBlacklist": [],
      "language": "de",
      "showHolidays": true,
      "accessToken": "a-long-random-token-unrelated-to-your-webuntis-password",
      "googleCalendarName": "WebUntis",
      "subjectTitles": {
        "2ku1": "Kunst",
        "2WR6": "Wirtschaft und Recht"
      },
      "subjectColors": {
        "2ku1": "coral",
        "2WR6": "#00008b"
      }
    }
  ]
}
```

| Option                       | Type    | Default             | Required | Description                                                                                                                                                                                                               |
| :--------------------------- | :------ | :------------------ | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `daysBefore`                 | integer | `7`                 | No       | Number of days in the past to sync.                                                                                                                                                                                       |
| `daysAfter`                  | integer | `14`                | No       | Number of days in the future to sync.                                                                                                                                                                                     |
| `timezone`                   | string  | `Europe/Berlin`     | No       | IANA timezone name used for all synced events.                                                                                                                                                                            |
| `syncIntervalSeconds`        | integer | `300`               | No       | How often to re-sync every user's calendar.                                                                                                                                                                               |
| `users`                      | array   | `[]`                | Yes      | List of user objects.                                                                                                                                                                                                     |
| `users[].school`             | string  | -                   | Yes      | The school name as used in WebUntis.                                                                                                                                                                                      |
| `users[].username`           | string  | -                   | Yes      | The user account name.                                                                                                                                                                                                    |
| `users[].password`           | string  | -                   | Yes      | The user account password. **Use a password unrelated to `accessToken` below.**                                                                                                                                           |
| `users[].baseurl`            | string  | -                   | Yes      | The base URL of your WebUntis instance (e.g., `https://mese.webuntis.com/`).                                                                                                                                              |
| `users[].friendlyName`       | string  | -                   | Yes      | A unique local identifier for this user, also used as the authorized Google identity's key (`google-tokens/<friendlyName>.json`) and the manual sync trigger (`/sync/<friendlyName>`).                                    |
| `users[].subjectsWhitelist`  | array   | all subjects        | No       | Optional list of WebUntis subject identifiers (e.g. `2b3`) - if non-empty, only matching lessons are synced. Case-insensitive, trims whitespace.                                                                          |
| `users[].subjectsBlacklist`  | array   | none                | No       | Optional list of WebUntis subject identifiers to always exclude, even if also whitelisted.                                                                                                                                |
| `users[].language`           | string  | `de`                | No       | Language for the event description labels (`en` or `de`).                                                                                                                                                                 |
| `users[].showHolidays`       | boolean | `true`              | No       | Whether school holidays are synced as all-day events.                                                                                                                                                                     |
| `users[].accessToken`        | string  | -                   | No       | Token required to call `/sync/<friendlyName>` manually. **Generate a separate random value, e.g. `openssl rand -hex 24` - do not reuse your WebUntis password.**                                                          |
| `users[].googleCalendarName` | string  | `WebUntis - <name>` | No       | Name of the dedicated Google Calendar to sync into. Created automatically if it doesn't exist yet.                                                                                                                        |
| `users[].subjectTitles`      | object  | -                   | No       | Maps a WebUntis subject identifier to a custom, human-readable event title.                                                                                                                                               |
| `users[].subjectColors`      | object  | -                   | No       | Maps a WebUntis subject identifier to a color for that subject's Google Calendar Label - either a `"#rrggbb"` hex value or one of a handful of CSS3 names (`coral`, `darkblue`, `green`, ... see `src/google/colors.ts`). |

**Finding your subject identifiers:** request a manual sync once (see below) and check an event's description in Google Calendar - it includes a `Fach: ...` / `Subject: ...` line with the exact WebUntis code, or run `npm run dump:timetable -- <friendlyName>` to see the raw data.

### 4. Run

```bash
docker compose up -d
```

The service runs an initial sync immediately, then repeats every `syncIntervalSeconds`. A `GET /health` endpoint is available for container health checks, and `GET /sync/<friendlyName>?access_token=...` triggers an immediate manual sync for one user (useful right after changing a config value you want to see reflected right away).

### Deploying on Render.com (or any read-only-filesystem PaaS)

This repo deploys as a Render Web Service built from the Dockerfile. If you're already using Render's "Secret Files" for `config.json` (showing up as `/etc/secrets/config.json` in the logs), add the Google credentials the same way instead of mounting a Docker volume:

1. Render dashboard -> your service -> Environment -> **Secret Files** -> add one more file named exactly `google-credentials.json`, paste in the OAuth client secret JSON content from step 1 above.
2. Run `npm run google:auth -- <friendlyName>` locally (step 2 above), then add another Secret File named exactly `<friendlyname>.json` (lowercase, matching your config's `friendlyName`, e.g. `oskar.json`), paste in the content of the generated `google-tokens/<friendlyName>.json`.
3. Set these environment variables on the service: `GOOGLE_CREDENTIALS_FILE=/etc/secrets/google-credentials.json` and `GOOGLE_TOKENS_DIR=/etc/secrets` (no extra subdirectory - Secret Files are always flat files directly under `/etc/secrets/`, which is exactly where the per-user token file above needs to resolve to: `/etc/secrets/<friendlyname>.json`).
4. Redeploy. The sync log line should go from `[sync] Skipping <friendlyName>: No Google credentials found...` to `[sync] <friendlyName>: +N ~0 -0 =0`.

Whether Render's Secret Files are writable at runtime isn't documented either way - this app never depends on writing to them (see the comment on `writeStoredToken` in `src/google/auth.ts`): it always has what it needs from the refresh token in the Secret File alone, a failed write there is just logged and ignored, never fatal.

### Adding the synced calendar to your Google Calendar

Nothing to "subscribe" to - the dedicated calendar is created directly in your own Google account (the one you authorized with), so it appears automatically. If it's not visible:

- **Web** (calendar.google.com): left sidebar -> "My calendars" -> find `WebUntis - <friendlyName>` (or your `googleCalendarName`) -> make sure its checkbox is ticked.
- **Mobile app**: hamburger menu -> scroll to your account's calendar list -> toggle it on, then fully close and reopen the app if it doesn't appear right away.

If it's missing entirely, the first sync likely hasn't succeeded yet - check the service logs for a `[sync] <friendlyName>: +N ...` line (success) vs. a `[sync] Skipping <friendlyName>: ...` or `[sync] Failed for <friendlyName>: ...` line (see "Deploying on Render.com" above for the most common cause).

## Cancelled lessons

Cancelled lessons are kept visible on the calendar rather than deleted, with the title prefixed by "❌" and struck through using a real strikethrough character (`U+0336`), not a client-specific status flag - so it renders correctly in Google Calendar's own UI as well as on mobile.

## Development Setup

1. **Clone the repository:**

```bash
git clone https://github.com/NLion74/ics-webuntis

cd ics-webuntis
```

2. **Install dependencies:**

```bash
npm install
```

3. **Run the project locally:**

```bash
npm run dev
```

4. **Run the test suite:**

```bash
npm test
```

5. **Inspect the raw data your school's WebUntis instance returns** (useful when adding support for more fields):

```bash
npm run dump:timetable -- <friendlyName>
```

## Contributing

Feel free to contribute at any time! If so either create an issue to discuss your changes first or just open a Pull Request if you prefer.

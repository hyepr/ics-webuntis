import fs from "fs";
import path from "path";
import { google } from "googleapis";
import type { OAuth2Client, Credentials } from "google-auth-library";

/*
 * OAuth client secret downloaded from Google Cloud Console (APIs & Services ->
 * Credentials -> OAuth client ID -> type "Desktop app"), for a consent screen
 * configured with user type "Personal" - no Google verification needed, and
 * restricted to exactly the one Google account that created the project. See
 * README.md "Google Calendar Sync" for the step-by-step setup.
 */
const CREDENTIALS_PATH = path.resolve(
  process.env.GOOGLE_CREDENTIALS_FILE ?? "google-credentials.json",
);

const TOKENS_DIR = path.resolve(process.env.GOOGLE_TOKENS_DIR ?? "google-tokens");

export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/calendar"];

interface StoredToken {
  tokens: Credentials;
  /* Cached so we don't create a duplicate dedicated calendar on every restart */
  calendarId?: string;
}

interface ClientSecret {
  client_id: string;
  client_secret: string;
  redirect_uris: string[];
}

function loadClientSecret(): ClientSecret {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      `Google OAuth client secret not found at ${CREDENTIALS_PATH}. ` +
        `Download it from Google Cloud Console and set GOOGLE_CREDENTIALS_FILE, ` +
        `see README.md "Google Calendar Sync".`,
    );
  }
  const raw = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
  const data = raw.installed ?? raw.web;
  if (!data?.client_id || !data?.client_secret) {
    throw new Error(`Invalid Google OAuth client secret file at ${CREDENTIALS_PATH}`);
  }
  return {
    client_id: data.client_id,
    client_secret: data.client_secret,
    redirect_uris: data.redirect_uris ?? ["urn:ietf:wg:oauth:2.0:oob"],
  };
}

function tokenPath(friendlyName: string): string {
  return path.join(TOKENS_DIR, `${friendlyName.toLowerCase()}.json`);
}

function readStoredToken(friendlyName: string): StoredToken | undefined {
  const file = tokenPath(friendlyName);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/*
 * Best-effort: some deployment targets (e.g. Render's Secret Files) mount this
 * directory read-only, or don't persist runtime writes across restarts/redeploys
 * at all. That's fine - the stored refresh_token alone is enough for
 * google-auth-library to mint a fresh access token on every run, this write is
 * only a minor optimization (and a way to pick up a rotated refresh_token, the
 * rare case where Google reissues one), never load-bearing. Swallow failures
 * instead of crashing the sync loop over a non-essential disk write.
 */
export function writeStoredToken(friendlyName: string, data: StoredToken): void {
  try {
    fs.mkdirSync(TOKENS_DIR, { recursive: true });
    fs.writeFileSync(tokenPath(friendlyName), JSON.stringify(data, null, 2));
  } catch (err) {
    console.warn(
      `[google] Could not persist token/calendar cache for "${friendlyName}" to ${tokenPath(friendlyName)} (read-only storage?), continuing without it:`,
      err,
    );
  }
}

export function createOAuthClient(): OAuth2Client {
  const { client_id, client_secret, redirect_uris } = loadClientSecret();
  return new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
}

/*
 * Returns an authorized client for the given user, persisting refreshed
 * access tokens back to disk as googleapis rotates them.
 */
export function getAuthorizedClient(friendlyName: string): OAuth2Client {
  const stored = readStoredToken(friendlyName);
  if (!stored) {
    throw Object.assign(
      new Error(
        `No Google credentials found for "${friendlyName}". Run ` +
          `"npm run google:auth -- ${friendlyName}" once to authorize.`,
      ),
      { notAuthorized: true },
    );
  }

  const client = createOAuthClient();
  client.setCredentials(stored.tokens);

  client.on("tokens", (tokens) => {
    const merged = { ...stored.tokens, ...tokens };
    writeStoredToken(friendlyName, { ...stored, tokens: merged });
  });

  return client;
}

export function getCachedCalendarId(friendlyName: string): string | undefined {
  return readStoredToken(friendlyName)?.calendarId;
}

export function setCachedCalendarId(friendlyName: string, calendarId: string): void {
  const stored = readStoredToken(friendlyName);
  if (!stored) return;
  writeStoredToken(friendlyName, { ...stored, calendarId });
}

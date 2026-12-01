/*
 * One-time interactive Google OAuth setup for one configured user.
 *
 * IMPORTANT: run this on your own machine (not inside the deployed Docker
 * container), since it opens a browser flow that redirects back to
 * http://localhost on whichever machine the browser runs on. Afterwards,
 * copy the generated token file from ./google-tokens/<friendlyName>.json to
 * the server (see README.md "Google Calendar Sync").
 *
 * Usage: npm run google:auth -- <friendlyName>
 */
import http from "http";
import { AddressInfo } from "net";
import { createOAuthClient, writeStoredToken, GOOGLE_SCOPES } from "../src/google/auth";

async function main() {
  const friendlyName = process.argv[2];
  if (!friendlyName) {
    console.error("Usage: npm run google:auth -- <friendlyName>");
    process.exit(1);
  }

  const client = createOAuthClient();

  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const port = (server.address() as AddressInfo).port;
  const redirectUri = `http://localhost:${port}`;

  const authUrl = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GOOGLE_SCOPES,
    redirect_uri: redirectUri,
  });

  console.log(
    `\nOpen this URL in a browser and log in with the SAME Google account you used to create the Google Cloud project (Personal OAuth apps only allow that one account):\n`,
  );
  console.log(authUrl + "\n");

  const code = await new Promise<string>((resolve, reject) => {
    server.on("request", (req, res) => {
      const url = new URL(req.url ?? "", redirectUri);
      const authCode = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      res.end(
        error ? "Authorization failed, check the terminal." : "Authorized. You can close this tab.",
      );
      server.close();
      if (error) reject(new Error(error));
      else if (authCode) resolve(authCode);
      else reject(new Error("No authorization code in callback"));
    });
  });

  const { tokens } = await client.getToken({ code, redirect_uri: redirectUri });
  writeStoredToken(friendlyName, { tokens });

  console.log(`\nSaved token to google-tokens/${friendlyName.toLowerCase()}.json`);
  console.log(`Copy that file to the server's GOOGLE_TOKENS_DIR before deploying.\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

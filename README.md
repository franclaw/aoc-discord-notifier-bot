# Advent of Code Mattermost Notifier

A Node.js bot that checks an Advent of Code private leaderboard every 15 minutes
and posts changed scores, rankings, stars, and completion times to Mattermost.
Uses a Mattermost **incoming webhook**; no bot account, API token, or WebSocket
connection is required. Forked from Francis Duvivier's Discord notifier.

## Setup

Requires **Node.js 22 or newer** and npm.

1. In Mattermost, open **Integrations → Incoming Webhooks → Add Incoming Webhook**.
   Select the destination channel, name it `AoC Leaderboard Monitor`, and copy
   the generated URL. If this option is unavailable, ask your Mattermost admin
   to enable incoming webhooks. The webhook controls the destination and identity.
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env` and fill in:
   - `mattermostWebhookUrl`: the full URL, such as `https://chat.example.com/hooks/…`.
   - `aocCookie`: `session=…`, using your Advent of Code browser session cookie.
   - `leaderboardUrl`: your private leaderboard page URL, such as
     `https://adventofcode.com/2026/leaderboard/private/view/123456` (no `.json`).
4. Run `npm start` from the repository directory. Stop with Ctrl+C.

Environment variables override `config.json` (the same camelCase keys).
Keep secrets in the ignored `.env` file or your deployment's environment, not in
committed configuration. For deployment, use a process manager such as systemd.

## Behavior and storage

- Checks immediately on startup, then 15 minutes after each completed check,
  respecting AoC's minimum leaderboard polling interval.
- First run posts the current leaderboard (up to 40 changed members).
- Later runs only post changes, with a short summary, a fixed-width table,
  and a link to the full leaderboard. Oversized posts are truncated.
- Saves the last successfully notified snapshot in `data/aocleaderboard.json`.
  Preserve `data/` across restarts or container deployments to avoid reposting.
- A failed fetch or webhook post is logged and retried at the next check;
  a failed post does not advance the snapshot. An ambiguous timeout can cause
  a duplicate on retry (delivery is at-least-once, not exactly-once).
- `DONT_USE_PERMANENT_STORAGE=true` keeps snapshots in memory only.
- `KEEP_ALL_LEADERBOARDS=true` also archives previous snapshots in `data/old/`.
- `DUMMY_BOARD=true` uses alternating example boards every 10 seconds, without
  contacting AoC or writing snapshots. **It still posts to the configured webhook**;
  use a test channel. An AoC cookie is not required in dummy mode.

Display preferences are at the top of `src/boardProcessor.js`.

## Migrating from the Discord version

Replace `webhookID` and `webhookToken` with `mattermostWebhookUrl`, install with
`npm ci`, and use Node.js 22+. The AoC cookie, leaderboard URL, display settings,
and existing data snapshot remain compatible. Discord integration is removed.
The GitHub fork keeps its original repository name.

## Docker / Dokploy

Use the repository's `compose.yaml` as a Docker Compose deployment. In Dokploy,
select a Git source, branch `master`, and compose path `./compose.yaml`, then set
`mattermostWebhookUrl`, `aocCookie`, and `leaderboardUrl` in its Environment tab.
Deploy to build the Node.js 22 image. No domain or inbound ports are needed.
`TZ` controls displayed completion times and defaults to `Europe/Brussels` in Compose.
The named `leaderboard-data` volume preserves snapshots; do not delete it during
redeployments. The container runs as the non-root `node` user and restarts unless
explicitly stopped. Logs are rotated. For local Docker use, configure `.env` and
run `docker compose up -d --build`.

## Checks

Run `npm test` for local HTTP webhook integration tests, formatting/configuration
checks, leaderboard change detection, and retry/checkpoint behavior. Tests do not
contact Mattermost or Advent of Code. A real-channel smoke test requires your
Mattermost webhook and AoC credentials.

## License

MIT, as in the original project.

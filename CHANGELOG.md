# Changelog

Each release is tagged `vX.Y.Z` on its `chore: release X.Y.Z` commit.

## 0.6.0 - 2026-12-11

Changes:

- The usage displays speak one unit, "% left", and each ring follows its provider's tightest window instead of the weekly one.
- Exhausted and critical windows get a red track and a "!" badge, failed reads a dashed track and a short reason, and readings older than two refresh intervals show an "as of" time. An exhausted quota no longer looks like an empty, signed-out ring.
- The details list shows the provider in focus first, then the most urgent, then failures. Rows read like "Fable · 7d · 3% left · resets Sat 14:00". The provider tabs are gone.
- Usage is read through bb's `provider-usage.v1` sources, the same ones bb's own usage card reads, so Account Pooler pools and other plugins' usage sources appear. The per-host read stays as the fallback.
- Devin usage reports a stable account key, so bb merges one Devin account signed in on several machines.
- Desktop details open in a popover placed with CSS anchor positioning, phones get a modal bottom sheet. Focus moves in and returns to the trigger, Esc and the back gesture close it, and the invisible overlay that swallowed the next click is gone.
- Rings are meters with a spoken value, the pill's accessible name carries every value, tips also open on keyboard focus, the pill moves with the arrow keys and announces its new place, and animations respect reduced motion.
- Colors come only from bb's theme tokens, with text at 4.5:1 or better in light and dark.
- The new-thread rings sit in the composer's action row instead of an overlay placed on top of bb's layout.
- Requires bb 0.51 and plugin SDK 0.6.205 or newer. Marketplace metadata and a plugin overview are included.

Fixes:

- `credentials.toml` is parsed as TOML (top-level keys, both quote styles, comments). A valid `api_server_url` written with single quotes or followed by a comment was ignored, and the API key went to the default server. A present `api_server_url` must now be an `https:` URL, otherwise no request is sent.
- Devin reset timestamps are checked: milliseconds are no longer read as seconds, and implausible times are dropped.
- bb's usage panel no longer fails for every machine when one cannot list its providers. Disconnected machines and sandbox hosts are skipped there and in the plugin's displays.
- A manual refresh during a background poll runs right after it instead of returning the poll's cached result.
- A failed poll keeps the last good usage, marked as stale, instead of emptying every display.
- One account read on several machines shows the newer reading after a window reset, not the older one.
- Warn and critical thresholds of 0 are kept (they became 20 and 5), and the panel's provider tabs use the configured thresholds.
- The refresh interval is limited to 1 minute up to 1 day. A very large value made the displays poll about every millisecond.
- A pill position the browser refuses to store is kept until reload instead of snapping back.
- A provider filter that names a provider which no longer reports usage no longer flips to "show all" or hides everything.
- Failed usage reads are logged once per cause and retried with a growing wait instead of on every read.
- The panel abbreviates "Daily" and "Weekly" window labels to 1d and 7d.
- The weekly headline prefers the window the provider marks as weekly, so "Bi-weekly" no longer matches.
- After a resize, rotation or keyboard change the pill no longer stays at a position computed for the old viewport.
- The pill's popup is placed again when its content changes size.
- bb now rejects invalid values for the refresh interval, the thresholds, the custom color, the dock and the provider filter. Custom colors with 5 or 7 hex digits fall back to the default.
- The memoized panel rows are no longer rendered again on every update.

Maintenance:

- Node 24, the Node of bb's plugin host, in CI and development, without `--experimental-strip-types`.
- Stricter TypeScript checks, an oxlint step with the React hooks rules, and no unused `hono` and `@types/better-sqlite3`.
- The settings are defined once in `src/settings-schema.ts` for the server and the app.
- `app.tsx` only registers the app's slots. The displays are split into modules under `src/app/`, with their logic in plain `.ts` files covered by tests.
- The Devin API client version follows the package version.
- Tests no longer depend on the machine's Devin credentials, and cover the server entry, the Devin host dialect and the usage source's failure paths.

## 0.5.1 - 2026-12-11

- `@get-bb/plugin-sdk` 0.6.255, the SDK of the current bb.
- The thread-header usage rings keep the legacy `experimental_threadHeaderAction` slot while bb still offers it. The `placement: "header"` thread action can only draw an icon and a label, so it stays the fallback for a bb without the legacy slot.

## 0.5.0 - 2026-12-11

- Remove the Google Antigravity provider (`antigravity-cli`). bb now ships Antigravity as its own `acp-antigravity` provider when `agy` is installed, including its quota, so Antigravity appeared twice. Its dialect, skill discovery, usage reader, legacy `agy_acp_server` handling and the `antigravityCommand` and `antigravitySandbox` settings are gone. Threads started on `antigravity-cli` cannot be continued. Start new ones on bb's built-in provider.
- The plugin is now named "Devin for bb". Its id stays `agent-usage`, so settings and Devin threads carry over.
- The usage display keeps showing every provider that reports usage to bb, including bb's Antigravity.

## 0.4.0 - 2026-11-26

- Show the header usage rings on the new-thread composer too. The provider selected there leads the rings until the first message creates a thread.

## 0.3.2 - 2026-11-25

- Restore real quota rings in thread headers. The replacement header action could only show text and folded into the thread menu, while the setting still promised rings.
- Align usage setting labels and descriptions with both displays: the floating pill and the thread-header rings.
- Add `npm run contract`, a local check of what `agy acp` and `devin acp` report (capabilities, config options, modes, built-in commands, flags) against `contract/acp-contract.json`. It sends no prompt.
- Add Dependabot for npm and GitHub Actions.

## 0.3.1 - 2026-11-24

- Fix: files written by Antigravity opened with "HTTP 404: Path does not exist" on Windows, because agy reports them as `/C:/...`.
- Label swarm actions by what they do ("Added worker", "Stopped worker", "Named swarm") and show the swarm board tools (`read_board`, `post_message`, `swarm_wait`) as their own rows.

## 0.3.0 - 2026-11-24

- Plan and goal composer actions for both providers.
- Manual compaction for Antigravity. Devin stays off because it compacts after the `/compact` turn has ended.
- Reasoning levels match what each agent offers: Antigravity low to xhigh, Devin none to max.
- Devin settings `devinProcessModel` and `devinRefusalFallback`. Launch settings reach new threads without a plugin reload.
- `@get-bb/plugin-sdk` 0.6.189 (requires a bb that ships it).

## 0.2.1 - 2026-11-18

- Devin ACP dialect, Windows path and search polish for Antigravity, CI.

## 0.2.0 - 2026-11-18

- Antigravity ACP dialect, plugin skills and `@get-bb/plugin-sdk` 0.6.157.

Earlier releases: see the git history.

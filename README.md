# Devin for bb

A [bb](https://getbb.app) plugin that adds **Devin** as a provider over ACP and shows its plan
quota in bb's usage panel (Settings → Usage limits, the sidebar usage card, the thread header /
floating usage pill, and `bb settings usage`).

| Provider id | Agent | Usage windows |
| --- | --- | --- |
| `devin-cli` | Devin CLI (`devin acp`) | Daily and weekly quota, plan name |

Devin runs on bb's official ACP bridge (`@get-bb/plugin-sdk/provider-bridge/acp`), the same one
bb uses for its built-in ACP agents: models, per-model reasoning levels, session modes (`default`,
`accept-edits`, `auto`, `plan`), context window usage, and slash commands come directly from the
agent itself.

The plugin additionally registers a **Devin ACP dialect** (`src/devin-dialect.ts`): it reads
Devin's `_meta` tool names (`cognition.ai/inferenceToolName`), working directories
(`cognition.ai/cwd`), and command exit codes/signals (`terminal_exit`) while filtering synthetic
`tool://preview` blocks.

The usage display (floating pill and thread-header rings) shows every provider that reports usage
to bb, not only Devin. bb's own usage card lives in the sidebar footer and its settings page. The
pill and the rings add what that card does not: the quota of the provider a thread runs on, at a
glance next to the thread, with the most urgent limit called out.

### Google Antigravity

Up to 0.4.0 this plugin also registered Google Antigravity (`antigravity-cli`). bb now ships
Antigravity itself as `acp-antigravity` whenever the `agy` CLI is installed, including its quota in
the usage panel, so the plugin no longer registers it and each agent appears once. Threads started
on the old `antigravity-cli` provider cannot be continued after the update. Start new Antigravity
threads on bb's built-in provider.

Composer actions:

- **Plan and goal**: `/plan` and `/goal` go to Devin's own slash commands of the same name.
- **Manual compaction** stays off: Devin finishes its `/compact` turn at once and compacts in the
  background, where a new prompt cancels it. Typing `/compact` still works if you wait for
  "Context compacted".

Devin has two optional launch settings, applied to new threads:

- `devinProcessModel`: `default`, `daemon` or `in-process` (`devin acp --process-model`).
- `devinRefusalFallback`: comma-separated models Devin switches to, in order, when a
  provider refuses a request under its usage policy (`devin acp --refusal-fallback`).

## Requirements

On every bb machine that runs Devin: the [Devin CLI](https://docs.devin.ai/cli), signed in with
`devin auth login`.

## Install

```sh
bb plugin install https://github.com/K7Adam/bb-plugin-agent-usage.git
```

If `devin` is not on PATH, set the command, then reload the plugin:

```sh
bb plugin config agent-usage set devinCommand "C:/Users/me/AppData/Local/devin/cli/bin/devin.exe"
bb plugin reload agent-usage
```

The provider is listed only on machines where its command is installed.

If you added Devin under the ACP plugin's **Custom agents** before, remove that entry so it appears
once.

## Where usage is shown

Desktop and mobile are set separately (Settings → Devin for bb):

| Setting | Options | Default |
| --- | --- | --- |
| `overlayPlacementDesktop` | `floating`, `header`, `off` | `floating` |
| `overlayPlacementMobile` | `header`, `floating`, `off` | `header` |

- **floating**: the draggable pill. Its position is stored on each device, separately for desktop and
  mobile (browser storage), so dragging it on one device no longer moves it on another.
  `overlayPosition` and `overlayDock` are only the starting point for a device that has not been
  arranged yet. Dragging the pill onto the dismiss target turns it off for that form factor only.
- **header**: small rings in each thread's header, leading with the thread's own provider. bb
  0.52 still draws them through the legacy `experimental_threadHeaderAction` slot. A bb without it
  gets the same rings as a segment of the context row above the composer
  (`experimental_threadContextSegment`). The new-thread composer shows them in its action row,
  leading with the provider selected there. On a phone only the thread's provider shows, the rest
  folds into "+n" (red with "!" when a folded provider is critical).
- Viewports up to 520px wide count as mobile.

What the rings and details show:

- One unit everywhere: the share **left**. Each ring follows its tightest window by default
  (`overlayHeadline`: `tightest`, or `weekly` / `first`), so Claude's ring shows the Fable limit
  when that is the one running out.
- Below `overlayWarnBelow` a ring turns amber, below `overlayCritBelow` red with a "!" badge, and a
  used-up window keeps a red track. A failed read shows a dashed ring and a short reason. A reading
  older than two refresh intervals (at least 10 minutes) shows when it was taken.
- Activating the rings or the pill opens the details: a popover next to them on a desktop, a bottom
  sheet on a phone. The provider in focus comes first, then the most urgent, then failed reads. Each
  row reads like "Fable · 7d · 3% left · resets Sat 14:00".
- The pill and the rings carry every value in their accessible name, each ring in the details is a
  meter, and the tip with the same text opens on hover and on keyboard focus. The arrow keys move
  the pill (Shift moves it further), and a screen reader hears where it went.
- Colors come from bb's theme tokens only, and motion stops when the system asks for reduced motion.

Display settings that bb checks before it saves them:

| Setting | Allowed values | Default |
| --- | --- | --- |
| `overlayRefreshMinutes` | 0 to 1440. 0 turns background polling off, other values below 1 count as 1 | 2 |
| `overlayWarnBelow`, `overlayCritBelow` | 0 to 100 (% remaining). 0 is allowed and only colors an empty window | 20, 5 |
| `overlayCustomColor` | a CSS hex color: 3, 4, 6 or 8 digits | `#8b5cf6` |
| `overlayDock` | `edge:fraction` such as `right:0.62`, or empty | empty |
| `overlayProviders` | comma-separated provider ids, or empty for all | empty |

## How usage is read

| | Source | Credential |
| --- | --- | --- |
| Devin | `POST {api_server_url}/exa.seat_management_pb.SeatManagementService/GetUserStatus`, the call the Devin CLI makes | `windsurf_api_key` from the CLI's `credentials.toml` (`%APPDATA%\devin` on Windows, `~/.local/share/devin` elsewhere); sent only to the https server named in that file |

- Reads run on the machine that hosts the agent (the provider bridge), so several bb machines each report their own account.
- `credentials.toml` is read as TOML: top-level keys only, both quote styles, comments allowed. A
  present `api_server_url` must be an `https:` URL without credentials, query or fragment.
  Otherwise no request is sent.
- Reset times are checked: Devin's Unix timestamps are accepted in seconds or milliseconds, and a
  time far outside the plausible range is dropped, so the window shows no reset time.

Caching differs between bb's own usage views and this plugin's displays:

- **bb's usage panel, sidebar card and `bb settings usage`** read the plugin's `provider-usage.v1`
  source. It reuses a good result for **110 seconds** (just under the default 2-minute overlay
  refresh). **Refresh** forces a fresh read, throttled to at most once every 30 seconds. A failing
  read is logged once and retried after 30 seconds, then after a doubling wait up to 110 seconds. A
  manual refresh always tries again.
- **The floating pill and the header rings** read the same `provider-usage.v1` sources as bb's card
  (every plugin that publishes one, Account Pooler pools included) every `overlayRefreshMinutes`,
  so both show the same numbers. On a bb without RPC discovery they ask each host's
  `usageLimits` instead. All displays in one window share one read, reused for 15 seconds. A
  manual refresh during a background read runs right after it. When a provider's read fails, its
  last good values stay, marked with the time they were read.
- Disconnected machines and sandbox (ephemeral) hosts are skipped. A machine that cannot list its
  providers does not hide the others: bb's panel leaves it out and the plugin logs it, and the
  displays name it in their error line.

The source is undocumented and may change without notice.

## Develop

Use Node 24, the Node that bb's plugin host runs.

```sh
npm install
npm test           # node --test with Node's built-in type stripping
npm run typecheck
npm run lint       # oxlint, including the React hooks rules
bb plugin build .
bb plugin install . --yes
bb plugin dev .    # rebuild and reload on change
npm run preview    # after bb plugin build: writes scripts/preview/out/index.html
```

The preview renders the real displays with fixture usage in a mock thread, with bb's installed
theme CSS. Query parameters pick the case: `scenario` (`ok`, `warn`, `critical`, `exhausted`,
`failed`, `stale`, `many`), `theme` (`light`, `dark`), `placement` (`floating`, `header`),
`focus` (the thread's provider id) and `page=settings`.

`npm run contract` starts `devin acp` on this machine, runs only `initialize` and `session/new`
(no prompt), and compares capabilities, config options, modes, built-in commands and `acp --help`
flags with `contract/acp-contract.json`. It exits with 1 and lists the drift when the agent changed.
Review the change, adapt the plugin if needed, then refresh the snapshot with
`npm run contract -- --update`. The Devin CLI must be installed and signed in, so this runs locally,
not in CI.

Layout: `server.ts` registers the settings, the provider and the usage source, `src/host.ts` the
Devin dialect, and `app.tsx` only registers the app's slots. The displays live in `src/app/`: React
components in `.tsx` files, everything they compute in plain `.ts` modules that the tests load
directly. `src/settings-schema.ts` holds every setting (keys, options, defaults and validators) for
both the server and the app. The Devin API client version is the package version.

CI runs the typecheck, the lint and the tests. It cannot build the bundle, because the `bb` CLI is
not available there, so run `bb plugin build .` locally before a release.

Releases: bump the version in a `chore: release X.Y.Z` commit, add the entry to `CHANGELOG.md`, and tag
that commit `vX.Y.Z`.

The usage source is adapted from [bb-plugin-grok-build-usage](https://github.com/MacHatter1/bb-plugin-grok-build-usage) (MIT).
The Devin logo is from the ACP registry.

## License

MIT

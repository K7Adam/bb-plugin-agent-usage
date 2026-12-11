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
to bb, not only Devin.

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
- **header**: small rings in each thread's header row, leading with the thread's own provider. The
  same rings sit at the top right of the new-thread composer, leading with the provider selected
  there. They hide while that screen's right side panel is open, whose tab strip owns the top right.
  On a phone the providers closest to their limit follow it, the rest collapses to "+n", and
  a tap opens the details as a bottom sheet. On a desktop every ring, with a popover anchored to the
  rings.
- Viewports up to 520px wide count as mobile.

## How usage is read

| | Source | Credential |
| --- | --- | --- |
| Devin | `POST {api_server_url}/exa.seat_management_pb.SeatManagementService/GetUserStatus`, the call the Devin CLI makes | `windsurf_api_key` from the CLI's `credentials.toml` (`%APPDATA%\devin` on Windows, `~/.local/share/devin` elsewhere); sent only to the https server named in that file |

- Reads run on the machine that hosts the agent (the provider bridge), so several bb machines each report their own account.
- A good result is reused for **110 seconds** (just under the default 2-minute overlay refresh). **Refresh** in the panel forces a fresh read, throttled to at most once every 30 seconds.

The source is undocumented and may change without notice.

## Develop

```sh
npm install
npm test           # node --test with type stripping
npm run typecheck
bb plugin build .
bb plugin install . --yes
bb plugin dev .    # rebuild and reload on change
```

`npm run contract` starts `devin acp` on this machine, runs only `initialize` and `session/new`
(no prompt), and compares capabilities, config options, modes, built-in commands and `acp --help`
flags with `contract/acp-contract.json`. It exits with 1 and lists the drift when the agent changed.
Review the change, adapt the plugin if needed, then refresh the snapshot with
`npm run contract -- --update`. The Devin CLI must be installed and signed in, so this runs locally,
not in CI.

Releases: bump the version in a `chore: release X.Y.Z` commit, add the entry to `CHANGELOG.md`, and tag
that commit `vX.Y.Z`.

The usage source is adapted from [bb-plugin-grok-build-usage](https://github.com/MacHatter1/bb-plugin-grok-build-usage) (MIT).
The Devin logo is from the ACP registry.

## License

MIT

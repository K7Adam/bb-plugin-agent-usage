---
name: devin-for-bb
description: Configure and troubleshoot the Devin for bb plugin (id agent-usage) - the Devin ACP provider (`devin-cli`), its launch settings, and the usage pill and thread-header rings that show how much quota is left for every provider. Use when the user asks to set up or fix Devin in bb, change the Devin command, process model or refusal fallback, move, hide or restyle the usage display, or explain what a usage ring shows.
---

# Devin for bb

The plugin registers Devin as the ACP provider `devin-cli` and shows the remaining
plan quota of every provider that reports usage to bb, in a floating pill or in
rings in each thread's header.

Read and change its settings with the bb CLI, never by editing files:

```sh
bb plugin config agent-usage                 # list every setting with its value
bb plugin config agent-usage set <key> <value>
bb plugin config agent-usage unset <key>     # back to the default
```

## Devin provider

| Setting | Values | Notes |
| --- | --- | --- |
| `devinCommand` | name on PATH or absolute path, default `devin` | New threads use a change at once. The health check, usage read and model list use it after `bb plugin reload agent-usage`. |
| `devinProcessModel` | `default`, `daemon`, `in-process` | `devin acp --process-model`, new threads only |
| `devinRefusalFallback` | comma-separated model ids, empty is off | `devin acp --refusal-fallback`, new threads only |

- Devin must be installed and signed in on the machine that runs the thread:
  `devin auth login`. The provider is only listed where its command is found.
- Devin's quota comes from the same `GetUserStatus` call the Devin CLI makes, with the
  CLI's own credentials. It shows in bb's usage panel, the sidebar usage card and
  `bb settings usage`.
- Manual compaction stays off for Devin: its `/compact` finishes the turn at once and
  compacts in the background, where a new prompt would cancel it.
- If Devin also shows up as a custom agent of bb's ACP plugin, remove that entry.

## Usage display

| Setting | Values | Default |
| --- | --- | --- |
| `overlayPlacementDesktop` | `floating`, `header`, `off` | `floating` |
| `overlayPlacementMobile` | `header`, `floating`, `off` (viewports up to 520px) | `header` |
| `overlayHeadline` | `tightest`, `weekly`, `first`: the window that drives each ring | `tightest` |
| `overlayWarnBelow`, `overlayCritBelow` | 0 to 100, percent **left** | 20, 5 |
| `overlayRefreshMinutes` | 0 to 1440, 0 turns polling off | 2 |
| `overlayProviders` | comma-separated provider ids, empty for all | empty |
| `overlayColorMode` | `adaptive`, `monochrome`, `severity`, `accent`, `custom` | `adaptive` |

Settings labelled "Pill ·" only change the floating pill. The pill's position is
stored per device (drag it, use the arrow keys on it, or pick a zone in the settings
preview), so `overlayPosition` and `overlayDock` are only the start for a new device.
Dropping the pill on the dismiss target sets that form factor's placement to `off`.

How to read the display:

- Every number is the share **left** of a limit window. A ring follows its tightest
  window unless `overlayHeadline` says otherwise.
- Amber at or below the warn threshold, red with a "!" at or below the critical one,
  a red track when a window is used up. A dashed ring is a provider whose usage could
  not be read (not signed in, expired session, error). "as of 14:05" marks a reading
  older than two refresh intervals.
- In the header the thread's own provider comes first. On a phone it is the only ring
  and the rest is "+n" (red with "!" when one of them is critical).
- The displays read the same `provider-usage.v1` sources as bb's own usage card, so
  both show the same numbers. Account Pooler pools appear as their own entries.

## Troubleshooting

- No ring for a provider: check `overlayProviders`, then `bb settings usage` to see
  whether bb has usage for it at all.
- Devin shows "Not signed in": run `devin auth login` on that machine.
- Numbers look old: the details footer says when they were read and whether the last
  refresh failed. Use its refresh button, or lower `overlayRefreshMinutes`.

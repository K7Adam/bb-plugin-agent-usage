# Changelog

Each release is tagged `vX.Y.Z` on its `chore: release X.Y.Z` commit.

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

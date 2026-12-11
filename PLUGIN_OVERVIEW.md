# Devin for bb

Run **Devin** as a bb provider over ACP, and keep an eye on the plan quota of every agent you use.

## Devin as a provider

Devin runs on bb's ACP bridge, so models, reasoning levels, session modes, context usage and slash
commands come straight from the Devin CLI. A Devin dialect adds its tool names, working
directories and command exit codes to the timeline. Devin's daily and weekly quota show up in bb's
own usage panel, the sidebar usage card and `bb settings usage`.

Needs the [Devin CLI](https://docs.devin.ai/cli), signed in with `devin auth login`, on every
machine that runs Devin.

## Usage at a glance

A floating pill, or small rings in each thread's header, show how much is **left** for every
provider that reports usage to bb: Claude Code, Codex, Devin, Antigravity, Account Pooler pools and
more.

- Each ring follows the window that runs out first, so a nearly used-up model limit is not hidden
  behind a healthy weekly number.
- Amber below your warn threshold, red with a "!" below the critical one. Failed reads get a dashed
  ring and a reason, old readings say when they were taken.
- The thread's own provider leads. On a phone it is the only ring, the rest fold into "+n".
- Activate the rings for the details: every window with its share left and reset time, the most
  urgent first. A popover on a desktop, a bottom sheet on a phone.
- Works with a keyboard and a screen reader, follows bb's theme in light and dark, and respects
  reduced motion.

Desktop and phone have their own placement: floating pill, thread header, or off.

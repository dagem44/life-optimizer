# Running the five lives with the real AI

The simulation runs fine with no AI at all: every AI path falls back, which is also
exactly what someone sees before they connect one. That is worth running on its own.

This file is for the other half, where the simulated people really talk to Claude.

## The passcode stays with Dagem

Nobody but Dagem needs to type, copy, read or be told the passcode. Not Alexis, not Muse,
not Claude, and not a chat window. The path below exists so that stays true.

## Dagem, once

On the machine that has the passcode, with the app running (`npm run dev`):

    node sim/connect.mjs

A browser window opens. Sign in, open Settings, connect Claude the way you normally do.
The script never touches the passcode box: you type it, into the app's own form, the same
as any other day. When the connection goes green it writes `sim/.connection.json` with
owner-only permissions, prints the server address but not the passcode, and closes.

That file is gitignored. It holds a passcode, so treat it like one: it stays on that
machine, and delete it when the testing is done.

## Anyone, afterwards

    node sim/run.mjs 5 14 --ai

Five lives, fourteen days, talking to the real Claude. The run reads the saved connection
and hands it to each simulated person's browser. If the file isn't there it says so and
stops rather than quietly running a test of nothing.

Without `--ai`, nothing is sent and nothing is spent.

## What it costs

Five lives over six days made about 80 requests to the worker, of which roughly half were
`/chat`. Fourteen days is around twice that. The cap is five lives whatever number you
pass; raise it deliberately with `SIM_AI_LIVES=n` if you mean to spend more.

Watch it on the Anthropic Console the first time rather than trusting that estimate.

## If it says there is no saved connection

Then `sim/connect.mjs` hasn't been run on that machine, or the file was deleted. That is
the only fix. Do not ask anyone for the passcode, and do not paste one into a script.

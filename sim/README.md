# Putting people through it

Three made-up people use the real app for a simulated month, a day at a time, in a real
browser with the clock moved forward. It writes down every place one of them gets stuck,
gets confused, or reaches for something that isn't there.

```sh
npm run dev -w frontend      # in one terminal
node sim/run.mjs 30          # in another
```

`sim/probe.mjs` walks one person slowly and prints what the browser sees at each step.
Use it when the runner finds nothing, because the likeliest reason is that the runner is
looking before the app has loaded, not that the app is perfect.

## What it covers, and what it can't

It covers signing up, asking for a day, finishing things, the record on the You page, and
whether a month of use leaves anything out of hand.

It does **not** cover the map, which needs the places service, or anything the AI does,
which needs a key. Both are absent here on purpose: that is also what a new person sees
before they set either up, so a run with nothing configured is a real test of the floor.

## The other half: does the AI actually suit different people?

This cannot run here, and shouldn't. It needs the Anthropic key, which lives on the
Cloudflare Worker and on the one laptop that deployed it. Run it there with Claude Code:

> Start the app with the Cloudflare brain connected. For each person in `sim/people.mjs`,
> make a fresh account and give it the life that person would have: their identity
> statement, a fortnight of plans finished or missed the way they would, and the things
> they'd have said in chat. Then ask it to plan a day, and read the plan.
>
> The question is not whether the plan is good. It is whether the three plans are
> **different from each other in the way the three people are different**. If the person
> who disappears for a week gets the same five quests as the one who opens it five times
> a day, the briefing isn't carrying who they are, and no amount of a better model fixes
> that.

One warning about judging it. Whoever reads those plans should not be whoever wrote the
prompts, including Claude: a prompt's author knows what it is fishing for and will read
the answer kindly. Ask for the three plans side by side with the names stripped off, and
see whether you can tell which is which.

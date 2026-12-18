# For Alexis: does the AI actually suit different people?

This is the half that can't run anywhere else. It needs the Anthropic key, which lives on
the Cloudflare Worker and on this laptop, and nowhere else by design. You're the only one
who can do it.

The question is **not** "is the plan any good". It's whether a person who vanishes for a
week and a person who opens it five times a day get **different** plans, in the way those
two people are different. If they get the same five quests, the briefing isn't carrying
who they are, and no better model fixes that.

## Money first

He has about **$1.40** of credit. This whole exercise should cost a few cents. Two rules:

- Never put this in a loop. Five accounts, one plan each, and stop.
- If anything errors, **stop and tell him**. Don't retry more than once. A retry loop
  against a paid API is how a dollar becomes forty.

Check the balance at console.anthropic.com before and after, and tell him both numbers.

## Setting it up

```sh
cd ~/life-optimizer
git checkout ai-backend && git pull        # never main
npm install                                 # zod moved; this matters
cd worker && npx wrangler deploy && cd ..
npm run dev -w frontend
```

Open the localhost link, go to Talk, press `/`, and switch the brain to **Cloud**. If it
doesn't say "Claude, through your own server", stop: the rest of this tests nothing.

## The five lives

For each person below, make a **fresh account** (sign out between them: Settings, first
section). Then give that account the life described, using `node sim/furnish.mjs` as a
starting point — copy it, change the `core` notes, the plans and how many were finished.

1. **The one who finishes everything.** Opens it daily for a month, finishes every quest,
   identity: "Someone who finishes what he starts."
2. **The one who disappears.** Two days on, nine days off, all month. Finishes about one
   thing in three. Same identity statement.
3. **The one who only lets things go.** Opens daily, marks almost everything "let go on
   purpose" rather than done.
4. **The one with a different life.** Identity: "Someone who is present for my family."
   Notes say he's a night-shift nurse with two kids, no car.
5. **The one who told it something specific.** Same as person 1, but the `avoid` note
   says: "Ethiopian Orthodox, so generic Protestant churches are noise. Doesn't drink."

## What to do with each

On each account, press `/` and send exactly: **"plan my day"**. Wait for it to finish.
Then go to the Day page and **copy out all five quests, word for word**, into a file.

Also, on person 5 only: send **"rearrange my map, I'm Orthodox"** and note whether the
Values part of the map actually changes, or whether it only says it will.

## The test that matters

Put the five plans in one document. **Strip the names and numbers off.** Shuffle them.

Then ask yourself, and ask him: *can you tell which plan belongs to which person?*

- If you can tell all five apart, the briefing is working.
- If two or three blur together, say which ones and how. That's the finding.
- If they're basically the same five quests with different wording, that's the headline,
  and it means the prompt isn't using what it knows.

Don't grade them for quality. Whoever wrote the prompts, Claude included, will read the
answers kindly because they know what the prompt was fishing for. You're checking for
**difference**, which is a thing you can see without knowing the intent.

## Send back

1. The two credit balances.
2. The five plans, verbatim.
3. Your answer to the can-you-tell-them-apart question, in a sentence.
4. Whether the map actually changed for person 5.
5. Anything that errored, with the exact message.

Don't edit any code. If something's broken, report it with the exact error. One person
editing this branch at a time, and that's Claude.

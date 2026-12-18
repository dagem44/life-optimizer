# For Kiro: what should be here that isn't?

Write a document. Don't touch the code, don't open a branch, don't fix anything. One
person edits this repo at a time and that's Claude. What's wanted from you is the thing
neither Claude nor Dagem can produce: a list made **without** knowing what's already
been built.

That constraint is the whole value. Claude wrote this app, so Claude's idea of "the
complete journey" is shaped by the journey it happened to build. Dagem has been in it all
week. You haven't. Use that while it lasts.

## Step one: do this before you read any code

Write the map cold. The app is a life-planning game: it plans your day, puts missions on
a map of your real city, and an AI keeps notes on who you're becoming.

Map every step a person takes, from the first time they hear about it to three months in.
At minimum, work through:

- Hearing about it, landing, deciding whether to bother
- Signing up. Forgetting the password. Signing up with an email they already used
- The first five minutes, before there's any data to show them
- A good day. A day they ignore it. Coming back after three weeks away
- Checking whether it's working: what have I actually done, am I any different
- Changing their mind: a goal that no longer fits, a person they stopped seeing
- Using it on a second device. Losing the first one
- Wanting their data out. Wanting their account gone
- Deciding to stop using it

For each step, write what **must** exist for it to work at all, and what a person would
reasonably expect to exist. Keep those two separate.

Then do the same for three apps in this space you know well. Habitica, Finch, Duolingo,
Strava, whichever you know. For each, list the features they all have. The overlap
between three competitors is the floor, and anything on that list and not in this app is
either a deliberate choice or an oversight.

**Save that document before step two.** If you read the code first you'll write down what
you saw and call it a map, and the exercise is worthless.

## Step two: now look

`git checkout ai-backend && git pull`. Read it. For each line of your map, mark one of:

- **Built**, and say where you found it
- **Built but hard to find**, and say where you looked first. These are as real as
  missing features: the sign-out had been there all along and Dagem spent an evening
  certain it didn't exist
- **Missing**
- **Deliberately not there**, if you can see from the code or the commit messages that
  it was decided against. Several things here are absent on purpose: no streaks, no
  points lost for a bad week, nothing that punishes a missed day. Don't recommend those
  back in. If you think one of them is wrong, argue it separately rather than listing it
  as a gap

## What to send back

One table: journey step, what should exist, what's there, which of the four marks.

Then the ten you'd fix first, in order, each with one sentence on what breaks for a real
person if it stays as it is. Order by that, not by how hard it is.

Be blunt about anything that looks half-finished. Dagem would rather hear it now than
after he's shown it to someone.

## What not to do

Don't write code. Don't open a PR. Don't run `npm install` or the dev server and start
fixing things. Don't propose a rewrite, an architecture change, or a different framework:
it ships and it works, and that's not the question being asked.

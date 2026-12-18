# For Muse: does this app look right?

You have a browser and eyes. That is the thing the automated runs can't do: they read
text and count elements, so they cheerfully pass a page where two things sit on top of
each other. Everything below is mechanical. You should not need to make a single
judgment call about whether something is "good" — only whether it is one of the listed
faults.

## Before you start

Don't run thousands of agents. Each one is a real browser, a laptop manages about eight,
and a thousand copies of the same walkthrough find the same single bug a thousand times.
One careful pass by someone looking at the screen is worth more here, which is why this
is your job and not the runner's.

```sh
npm install
npm run dev -w frontend        # leave running, note the localhost link
node sim/furnish.mjs           # fills an account with a month of a real life
```

The second command opens a browser already signed in, with a month of plans, eleven
people, finished and unfinished goals, a Sunday letter and some days he never touched.
**Review that account, not a fresh one.** An empty app hides almost every layout bug,
because nothing is long enough to overflow anything.

## The sweep

Visit each of these at **two window sizes**: a phone (390 × 844) and a laptop (1440 ×
900). Chrome's device toolbar does the phone size. That is 2 passes.

1. Room — the home screen
2. World — the map
3. Day
4. You
5. Body
6. Goals
7. Food
8. Reading
9. Settings
10. Debrief
11. Talk — press `/` to open it, send one message
12. On the Day page, tap a quest's words (not its checkbox) to open its card
13. On the You page, open "Where you actually went"
14. On the map, tap a dot, then tap a mission card
15. Settings, with the page scrolled to the very bottom

## What counts as broken

Screenshot anything that is one of these. Don't report anything that isn't.

- **Text on text.** Two things overlapping so either is hard to read.
- **Cut off.** A word, a button or a card clipped by the edge of the screen or by the bar
  at the bottom. Scroll to the bottom of every page: the bottom bar is the usual culprit.
- **Off the screen.** Something you have to scroll sideways to see. There should never be
  sideways scrolling on the phone size.
- **Unreadable.** Grey text on a background close to the same grey.
- **Squashed.** A button taller or shorter than the ones beside it, or text that has gone
  to one word per line.
- **A label with nothing in it**, or a word like `undefined`, `NaN`, `[object Object]`,
  or a raw date like `2027-01-04T12:00:00Z` shown to the reader.
- **A button that looks pressable and does nothing** when you press it.
- **Something that moves on its own** and doesn't settle within a second or two.

## What to send back

For each fault, one screenshot and one line in this shape:

> **Day page, phone.** The "Start, 2 min" button is behind the bottom bar and can't be
> tapped. Happens on every quest, not just the first.

Group them by page. Put the ones that stop you doing something at the top, the ones that
merely look wrong below. If a page is fine, say "Room, phone: fine" — knowing a page was
checked and passed is worth as much as a fault.

## The one judgment call

After the sweep, answer this in a sentence or two: **opening the Room for the first time,
what do you think this app is for?** If the answer isn't close to "it plans my day and
sends me out into my city", the home screen isn't saying what it should, and that is
worth more than any individual fault above.

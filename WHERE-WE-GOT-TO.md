# Where we got to — 18 December, overnight

Everything is on `ai-backend`. `main` is untouched. 320 unit tests and 65 browser tests
pass; 7 browser tests need network this machine does not have (see below).

## Do this first

**Pull and deploy both halves.** The worker's auth changed, so it needs redeploying
along with the app. You can do them in either order — the app falls back to the old
protocol against a server that hasn't been updated yet, and there's a test for that —
but until the worker is redeployed you're still on the old shared passcode.

```
git pull origin ai-backend
cd worker && npx wrangler deploy
cd .. && npm run dev
```

Nothing to re-enter. Your existing connection carries over.

## What changed while you slept

**The point of the app is now on the page that's about you.** The sentence you wrote —
who you want to be in a year — was behind a link, at the bottom of a tab, on another
page. It opens the You page now, set large, with the year as a line and today's position
on it. Underneath is the honest answer to it.

That answer already existed. `becoming()` weighs the record over a fortnight against the
fortnight before, refuses to praise when nothing moved, and says plainly when it has
nothing to go on. It was rendered on the Goals page and nowhere else. One real gap closed
while moving it: quests weren't one of the signs, so a month of finished days could sit
in the record while the page said nothing had moved.

**You can see the AI play.** It goes through your map every night, retires what you were
never going to do and puts up something new. It worked out exactly what it had changed
and threw the numbers away. It writes them down now, and the Day page opens with
"While you were asleep — took off your map / put up instead." That's the part that makes
this not a habit tracker, and it was invisible.

**One passcode for the whole server became one ticket per account.** Before, anyone
holding the passcode could read any account by naming it in a header. A ticket carries
the account inside it, signed, so the server stores nothing and a leaked ticket is one
account rather than everything. Checked in the real Workers runtime: one account's ticket
with another's name in the header returns an empty list.

**The map turns.** A compass bottom-right you can drag — sideways to spin, up and down to
lean the camera over, tap for north. On a trackpad, shift plus two fingers does the same,
because no browser sends a page a rotate gesture. You were right that rotation was table
stakes; you were also right that I should have built it without being asked.

**The room moves like a room.** It turned 26 degrees and nothing else. Now: drag to turn
and tilt, pinch to zoom, wheel to come closer, two taps to put it back.

**Everything about you stopped shouting.** Measured: three quarters of the text on a
screen was semibold or heavier. Weight means nothing when everything has it. Buttons
stepped back, and the clearest find was an inversion in the readings — the label was bold
and the number under it was regular. Quests finished now reads as **21**, not as *Quests
finished*.

**Later today.** Every planner people actually use has one action above all: move it, I
still want to do this. This had "mark it done" and "let it go", nothing in between.

**The app has an arrival.** Every other moment in here was animated — sheets rise,
finishing something throws sparks and buzzes — but opening it was a static page appearing
all at once. One sequence, once a session: the level badge settles, the lights fill in
behind it, then whatever card is waiting rises underneath. Moving between tabs never
replays it.

**The World page, which I had never seen.** The tiles come from a host this machine can't
reach, so the screen you use most had no layout tests and two faults sitting on it. A
stand-in style let the map initialise so everything built on top of it could be checked.
The compass I added was being squeezed into the bottom-right corner on a phone between
the attribution, the cards and the dock — it's top-right now, with the other map
controls. And on a laptop the mission cards crammed against the right edge with a quarter
of the screen empty each side, because the padding centres a single card: right on a
phone, wrong on a wide screen. Six new tests guard it without needing the network.

**Half the readings stopped being question marks.** Weight, time with people and places
you went all said "nothing on record" and each took a card, which for anyone who hasn't
used the map is three quarters of the section. They're one quiet line now, and the
readings with something behind them fit on a screen together.

Smaller: `#/reading` and nine other words you might type now land where you mean. The
World's controls stop running off the right edge. A phone is no longer told that Ollama
isn't running on this Mac. The Talk screen's invitation sits in the middle instead of on
the floor. On a laptop the readings are two-up instead of a stretched phone. "How far
should I push you?" is its own setting rather than looking like part of notifications,
and says what it changes: how far the map sends you.

## What I got wrong, so you know what to trust

Three of the "faults" I chased were my own test harness, not the app. The 24 no-plan and
13 empty-day findings were mine. The "0 finished / Level 1" was an empty account. On the
empty day I pushed until it was certain: a plan is written every time "Plan my day" is
pressed, at every hour including 3:50am. My sim fakes a 24-hour clock jump and straddles
the 4am day boundary. It now says how many days it skipped for that reason rather than
reporting them as bugs.

I also "fixed" room labels hiding behind the level badge, wrote a test, watched it pass,
and it was still broken — `display` on the label outranks the `hidden` attribute, and the
test happened to use an angle where nothing landed up there. Then the fix itself was
wrong: hiding a label that rises under the lights quietly removed a way into that screen,
because at the angle the room opens at on a laptop, People sits exactly there. It slides
down below the lights now instead of disappearing. An old test I hadn't read closely
caught that one.

And the compass needle "hanging 5px off the right edge" was my own detector measuring the
bounding box of a 3D transform. The button is fully on screen, the page doesn't scroll
sideways, the map clips. The detector now measures what a person can actually press.

## Not verified here

Seven end-to-end tests fail in my sandbox and I can't tell you they pass: the barcode
scanner, the food database, the map's real streets, and the AI conversation test. All
four need hosts this environment blocks. The map *canvas* initialises fine — only the
place data is missing. Run `npx playwright test` on your machine to find out.

## Still waiting on you

- **Web search** needs enabling in your Anthropic Console before live finds work.
- **Notifications** are dormant: `node worker/keys.mjs`, then `wrangler secret put VAPID_PRIVATE`.
- **The five AI lives**: `node sim/connect.mjs` once on the machine with the passcode,
  then anyone can run `node sim/run.mjs 5 14 --ai`. See `sim/FIVE-LIVES.md`.
- **Top up the API credit** before using it daily. You had $1.40.

## Where I'd go next

1. The World page is the one screen I couldn't judge, because map tiles are blocked here.
   It's also the screen you use most.
2. Motion. The pieces are there — GSAP, Lenis, view transitions — but no single
   orchestrated moment. One would do more than ten scattered effects.
3. The landing headline is "Stop living on autopilot". It's decent, but it could be any
   habit app — the actual idea, that an AI plays your life as a game and you're the
   character being built toward a sentence you wrote, is far more distinctive and isn't
   said anywhere a stranger would see it. Your call; it's your voice, not mine.
4. The Room's labels are the one place left where a card can sit on top of them. Only
   happens on Sundays, when the week letter is up.

# The server that talks to Claude

The published site is only files, so it can't keep a secret. This small server keeps your Claude key, checks your passcode, counts each call against a daily limit, and passes the conversation to Claude. It doesn't store or log what you write.

It runs on Cloudflare Workers. The free plan is enough. Claude itself is paid for by use.

## Set it up once

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a key from [Claude Console](https://platform.claude.com/). Set a monthly spend limit in the Console before anything else.

From the top of the project:

```bash
npm install
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put PASSCODE
```

`deploy` prints the server's address, like `https://life-optimizer-ai.your-name.workers.dev`. Each `secret put` asks you to paste the value. They go straight to Cloudflare and never into this folder. Make the passcode at least 16 characters, and don't reuse one.

## Connect the app

Open **Talk**, then **Connect Claude**. Enter the address and the passcode. Each device needs this once.

To fill in the address for everyone, add a repository variable on GitHub called `VITE_AI_URL`. The passcode is still needed.

## Settings

They are in `wrangler.jsonc`. Run `npx wrangler deploy` after a change.

| Name | What it does |
|---|---|
| `DAILY_CALLS` | Calls allowed each day. One message uses two: the reply, and what it remembers |
| `DAILY_DEEP_CALLS` | How many of those may use the stronger model. After that the everyday one answers |
| `CHAT_MODEL`, `DEEP_MODEL` | The everyday model, and the one for nightly talks and debriefs |
| `ALLOWED_ORIGINS` | Websites that may call this server |

Anyone with the passcode can spend your Claude credit, up to the daily limit. This is for you, not for the public. Other people need accounts and limits of their own first.

## Letting the app reach you

Notifications come from this same server, on an hourly schedule that says nothing almost
every time. You need one pair of keys for it.

```sh
node worker/keys.mjs
```

That prints two values. Put `VAPID_PUBLIC` into `wrangler.jsonc` under `vars` (it's public
by design: the browser needs it to subscribe), set `PUSH_CONTACT` there to your own
`mailto:` address, then:

```sh
npx wrangler secret put VAPID_PRIVATE
npx wrangler deploy
```

Then in the app: **Settings → Should I reach out?** Pick your hours and turn it on.

On an iPhone this only works once the app is on your Home Screen: open the site in Safari,
tap Share, then **Add to Home Screen**, and open it from there. Apple doesn't let a tab
send notifications, only an installed app.

You'll get two things and nothing else: your first quest in the morning, and a question
about how the day went at night. When there's no plan, or you've already done the debrief,
it stays quiet.

## What the server now holds

Your account lives here too, so your phone and your laptop are one life rather than two.
Photos stay on the device that took them. Everything is keyed to your account; the
passcode is still the only thing standing in front of it, so it remains yours alone.

## The night

Once a night, in your own small hours, the server reads the day you had, retires things
you were plainly never going to do, and puts up a few that fit who you are now. You wake
to a map that moved.

It costs one model call per account per night, on the deeper model: a fraction of a cent
for one person. Nothing happens on a night with nothing to think about, and nothing
happens at all until your app has synced once, which is how the server learns your
timezone.

Retiring means a drawer you can pull back from. Anything you pinned is never touched.

## What's on this week

One morning a week the server searches the web for things that are actually true near
you in the next few days: a free museum evening, something on at a venue, somewhere
hiring. They land on your map with the page they came from, so you can check any of them.

This one needs **web search turned on in your Anthropic Console**, and each search costs
a little on top of the tokens. Until you turn it on the call simply fails and nothing is
written, which is the right outcome for something you haven't asked to pay for.

It only runs once your map has a home address, since otherwise it would be searching a
city it guessed.

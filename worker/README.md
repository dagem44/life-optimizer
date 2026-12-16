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

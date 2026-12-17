# Life Optimizer

An AI plays your life like a game, and you're the character it's building. It gives you one next thing at a time, puts quests on a map of your real city, remembers your people, and talks the day through with you at night.

Your data is saved in your own browser. If you connect Claude, what it needs to answer you goes through your own small server.

## Use it

**On the web:** open the published site and make an account. Accounts live in that browser. To move to another device, use **You > Settings > Save my account file** and open the file there.

**On your Mac, with the real AI:** you need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## The AI

Talk can use **Claude**, through a small server you own. It works on the website and on your phone, and it sees your goals, plan, food, weight and people. Set it up with [worker/README.md](worker/README.md).

Or it can use a local model through [Ollama](https://ollama.com), so conversations never leave your Mac.

```bash
brew install ollama && brew services start ollama
ollama pull huihui_ai/gemma-4-abliterated:E2b-qat
```

| Brain | What it does |
|---|---|
| **Fast** | One draft, and another if the first is poor |
| **Smart** | Several drafts, and keeps the best. Uses a bigger model if you set one in `frontend/.env.local` |
| **Cloud** | Claude through your own server, or another cloud model if you add its key to `frontend/.env.local` |
| **Simple** | Used when no model is connected, which includes the website and the iPhone app until you connect Claude. Rules, not AI. It still remembers people, plans days and writes quests |

`frontend/.env.example` lists every setting.

## Apple Health on your iPhone

The iPhone app in `frontend/ios` reads steps, weight, sleep, workouts and heart rate when you open it, and asks iOS to wake it when something new is recorded. It never writes to Health.

You need a Mac with Xcode (free in the App Store, large download) and any Apple ID. No paid developer account.

1. `npm install`, then `npm run ios -w frontend`
2. Open `frontend/ios/App/App.xcodeproj`.
3. Click **App**, then **Signing & Capabilities**. Choose your own Apple ID under **Team**, and change the bundle identifier to something only you would use.
4. Plug in your iPhone, pick it at the top, and press Run.
5. On the phone, allow it under **Settings > General > VPN & Device Management**, open the app, then **You > Settings > Connect Apple Health**.

With a free Apple ID the app stops opening after 7 days. Press Run again to renew it; your data stays. If Xcode says your team can't use background delivery, remove that one line from `App.entitlements`. Health still updates every time you open the app.

## What leaves your device

| What | Where | When |
|---|---|---|
| What you say in Talk, with your goals, plan, food, weight, sleep, people and missions. Never photos | Claude, through your own server | Only after you connect Claude |
| Map tiles for the area you look at | OpenFreeMap | The map is open |
| The place you point at or open | OpenStreetMap | To get its hours and what kind of place it is |
| An address you type | OpenStreetMap | Address search |
| A barcode or food name | Open Food Facts | Food search |
| A short question with names removed | Wikipedia, or Tavily with your key | Talk looks something up, on your Mac only |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run it at http://localhost:5173 |
| `npm test` | Unit tests |
| `npm run typecheck` | Check types |
| `npm run build` | Build the site |
| `npm run e2e -w frontend` | Use the built site in Chrome like a person would |
| `LIVE_URL=https://… npm run e2e -w frontend` | The same, against the published site |

## What's where

```
frontend/src     the app: room, world map, talk, day, you
frontend/server  the Mac-only bridge to Ollama and search
frontend/ios     the iPhone app and its Apple Health reader
frontend/e2e     browser tests
shared/          the rules: memory, quests, plans, data model
worker/          your own server: Claude, your account, notifications, campus events
infra/           an older AWS backend. Not deployed, no longer wired to the app
```

`infra/` is an earlier answer to the same question `worker/` now answers. Nothing in the
app imports it any more, so it costs you nothing where it sits. Delete it whenever you're
happy with the Cloudflare one.

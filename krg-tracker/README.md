# KRG Meeting Tracker

A live news tracker and dashboard for the **Baghdad–Erbil national dialogue** (1 Dec 2026). It polls
49 sources every 10–120 seconds: 20 Telegram channels plus Kurdish, Iraqi, Arab and international
outlets. It shows each new headline on the dashboard the moment it is seen and pushes every relevant
item to your phone.

- **Accuracy rule**: "started", "ended" and "postponed" alert only after **two independent outlets** report them
  (language editions and Telegram channels of one outlet count once). A single report shows as "unconfirmed".
  Start-time and arrival alerts name their source ("per Kurdistan24"). Only explicit past-tense wording counts as a
  start ("began", "kicked off", "انطلقت أعمال", "دەستی پێکرد"); "ongoing", "is held" and "begins" do not.
- **Meeting status**: a card at the top of the feed. The moment any source reports the **start time**
  ("الساعة الحادية عشرة", "11 am", "کاتژمێر 11"), an arrival, that the meeting **started**, **ended** or
  was **postponed**, you get a top-priority push with the time and the headline. An underway meeting
  shows a running timer.

- **Feed**: English, Arabic and Kurdish (Sorani and Kurmanji) headlines as published, newest first, in Baghdad time.
  Filters: *Relevant* / *Breaking* / *Everything*, by language, by source type, and free text.
  Stories carried by several outlets are merged into one card ("also: Rudaw, Shafaq…").
- **Stakeholder scoreboard**: KRG, KDP, PUK, Federal Govt (PM al-Zaidi), Judiciary (Zaidan), Coordination
  Framework, President & Parliament, United States, Iran. Each card shows:
  - mentions in the last hour, with a sparkline in 5-minute steps
  - the latest three headlines
  - a stance (conciliatory / hardline / mixed), read from headline wording and attributed to whoever the
    headline names first. Tap a stance to override it.
- **Phone alerts** via the free [ntfy](https://ntfy.sh) app. Meeting-status alerts go out immediately at
  top priority. With "Everything relevant" (the default), breaking items and Kurdistan Watch posts arrive within
  seconds, and all other relevant items come in a digest every minute. Digests slow down only if the
  day's ntfy budget (~250 messages without an account) runs low. Duplicates from several outlets are pushed once.
- **Sources panel**: a live health check for every source (OK / Retrying / Stale), so you know if a feed stops.

## Deploy on Render (free, ~5 minutes)

1. Go to <https://dashboard.render.com> and sign in with GitHub.
2. Click **New → Blueprint**. Pick the `super-engine` repo and the branch this code is on.
3. Render reads `render.yaml` and asks for **DASHBOARD_PASSWORD**. Choose one; you'll type it on your phone.
4. Click **Apply**. The first build takes 1–2 minutes. Your link is shown at the top of the service page,
   e.g. `https://krg-tracker-xxxx.onrender.com`.
5. Open the link. The browser asks for a username and password: type anything as the username, plus your password.
   On iPhone: Share → *Add to Home Screen*.

Render's free plan sleeps a service after 15 minutes without visitors. The tracker pings itself every 9
minutes to stay awake, so polling and phone alerts keep running with the dashboard closed. If Render
ever does put it to sleep, opening the link wakes it in about 30–60 seconds.

## Phone alerts (ntfy)

1. Install **ntfy**: [iPhone](https://apps.apple.com/app/ntfy/id1625396347) · [Android](https://play.google.com/store/apps/details?id=io.heckel.ntfy).
2. In the dashboard open **Alerts & sources**. Copy the topic (`krg-…`; it is derived from your password,
   so it stays the same across restarts and can't be guessed).
3. In ntfy tap **+**, paste the topic, and keep the server as `ntfy.sh`.
4. Tap **Send a test alert** on the dashboard.

Breaking alerts use ntfy's highest priority. On Android you can let that priority override Do Not Disturb.
Anonymous use of ntfy.sh allows about 250 messages a day. The tracker budgets for that: meeting-status and
breaking alerts always go out, and digests stretch from 1 minute to 3, 8 and then 20 minutes as the budget is used.

## Telegram alerts (recommended, no daily limit)

ntfy.sh's free tier allows 250 messages a day **per IP address**, and Render's free servers share IP addresses
with other apps, so someone else can use up the quota. A Telegram bot has no such limit:

1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name and a username. Copy the token it gives you.
2. Render → your `krg-tracker` service → **Environment** → add `TELEGRAM_BOT_TOKEN` = the token → **Save**. It redeploys in about a minute.
3. Open your new bot in Telegram and **send your dashboard password** as a message. It replies "✅ Connected".

You then get:
- start time, arrivals, start, end and postponement, each as its own message
- breaking items and Kurdistan Watch posts individually
- every other relevant headline in bundles every 20 seconds

Alternatively, keep ntfy but give it its own quota: sign up at ntfy.sh, create an access token (Account →
Access tokens) and set `NTFY_TOKEN`.

## English translation of Arabic items

- **Always on, no key:** every Arabic or Kurdish item has a **Translate ↗** link, which opens its text in Google
  Translate. Web articles also get **Full article in English ↗**, which opens the whole page translated.
  Both run in your own browser.
- **Automatic, inline:** set `ANTHROPIC_API_KEY` (Render → Environment) and every relevant Arabic item is translated
  by Claude (model `claude-opus-5-5`, low effort). The English text appears on the dashboard above the Arabic original
  and in phone alerts. Live items are translated first, and an alert waits at most 10 s for its translation.
  Refusal fallbacks are enabled (`fallbacks: "default"`), so a declined request is retried on another model. Set
  `TRANSLATE_LANGS=ar,ku` to translate Kurdish too.
- Reported start times are always converted to English ("الساعة الحادية عشرة صباحاً" → "11 a.m."), with or without a key.

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `DASHBOARD_PASSWORD` | — | Password for the dashboard (any username). Strongly recommended. |
| `PUSH_MODE` | `relevant` | `relevant`, `breaking` or `off`. Also switchable live on the dashboard. |
| `PUSH_LANGS` | `en,ar,ku` | Languages that may alert (also switchable on the dashboard). Meeting-status alerts always go out. |
| `MEETING_START` | `19:00` | Scheduled start for the header countdown, Baghdad time (or an ISO time). Editable on the dashboard; it is your setting, never shown as a reported time. |
| `MEETING_DATE` | `2026-12-01` | Baghdad date of the dialogue. Meeting-status alerts only fire for items from this day. |
| `NTFY_DAILY_LIMIT` | `240` | Push budget per day. Digests slow down as it is used up. Raise it if you have an ntfy plan. |
| `NTFY_TOPIC` | derived from password | Use your own ntfy topic name. |
| `NTFY_SERVER` / `NTFY_TOKEN` | `https://ntfy.sh` / — | For a self-hosted ntfy or an ntfy account (own quota instead of the shared IP's). |
| `TELEGRAM_BOT_TOKEN` | — | Enables Telegram alerts (see above). |
| `TELEGRAM_CHAT_ID` | — | Optional: chat ids to send to without the password handshake. |
| `ANTHROPIC_API_KEY` | — | Enables automatic English translation (see above). |
| `TRANSLATE_LANGS` / `TRANSLATE_MODEL` | `ar` / `claude-opus-5-5` | Languages to translate; model used. |
| `SOURCES_JSON` | — | Path to a JSON file that replaces the built-in source list. |

## Customize

- **Keywords**: `src/lexicon.js` holds what counts as relevant, which words make an item breaking or trigger
  a push, the tone words, and each stakeholder's names in English, Arabic, Sorani and Kurmanji.
  Arabic and Kurdish spelling variants are unified automatically.
- **Sources**: `src/sources.js`. To add a public Telegram channel, copy a `telegram` line and change the
  handle (`https://t.me/s/<handle>` must show posts in a browser).

Push changes to the branch and Render redeploys automatically.

## Run on a laptop instead

```bash
cd krg-tracker
npm install
DASHBOARD_PASSWORD=choose-one npm start
```

Then open <http://localhost:8080>. Run the tests with `npm test`.

## What it can't do

- **X/Twitter**: X no longer allows free reading of posts. Its public timeline feed for @KurdistanWatch
  returns posts from 2025. The tracker reads Kurdistan Watch's **Telegram** channel every 10 s instead.
  For X-only posts, turn on post notifications for @KurdistanWatch in the X app.
- INA, Alsumaria, 964 and The New Region block automated readers or publish no feed. They come in via
  Google News, usually 5–20 minutes late. The card shows "pub. HH:MM" whenever a source reports a story late.
- Stance labels come from keywords, not understanding. Treat them as a quick signal and override them when
  you know better.
- Items are kept in memory. A restart re-reads the latest items from every source but forgets push history and
  your manual settings on the server. Stance overrides and filters are saved in your browser.

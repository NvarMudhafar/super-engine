# KRG Meeting Tracker

A live news tracker and dashboard for the **Baghdad–Erbil national dialogue** (1 Dec 2026). It polls
28 Kurdish, Iraqi, international and Telegram sources every 10–120 seconds. It shows each new
headline on the dashboard the moment it is seen and pushes breaking items to your phone.

- **Feed**: English, Arabic and Kurdish (Sorani and Kurmanji) headlines as published, newest first, in Baghdad time.
  Filters: *Relevant* / *Breaking* / *Everything*, by language, by source type, and free text.
  Stories carried by several outlets are merged into one card ("also: Rudaw, Shafaq…").
- **Stakeholder scoreboard**: KRG, KDP, PUK, Federal Govt (PM al-Zaidi), Judiciary (Zaidan), Coordination
  Framework, President & Parliament, United States, Iran. Each card shows:
  - mentions in the last hour, with a sparkline in 5-minute steps
  - the latest three headlines
  - a stance (conciliatory / hardline / mixed), read from headline wording and attributed to whoever the
    headline names first. Tap a stance to override it.
- **Phone alerts** via the free [ntfy](https://ntfy.sh) app. "Breaking only" (the default) pushes relevant
  headlines with outcome or escalation words (agreement, walkout, boycott, final statement, عاجل, بەپەلە…),
  plus every relevant Kurdistan Watch post. Duplicates from several outlets are pushed once.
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
Anonymous use of ntfy.sh allows about 250 messages a day, which is plenty in "Breaking only" mode. Switch to
"All relevant" only for short stretches.

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `DASHBOARD_PASSWORD` | — | Password for the dashboard (any username). Strongly recommended. |
| `PUSH_MODE` | `breaking` | `breaking`, `relevant` or `off`. Also switchable live on the dashboard. |
| `NTFY_TOPIC` | derived from password | Use your own ntfy topic name. |
| `NTFY_SERVER` / `NTFY_TOKEN` | `https://ntfy.sh` / — | For a self-hosted ntfy or an ntfy account. |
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

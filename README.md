# Hunch

Hackathon app · MNG304 Topic 10 · challenge **F3 · Investing because TikTok said so**

## Who it is for
Groups of friends and student investment clubs who pick stocks they saw on TikTok, Instagram or in group chats.

## The problem
Young investors act on social-media tips with too much confidence. 48% of US Gen Z investors learn mainly from social media and 50% have invested out of FOMO (FINRA and CFA Institute, 2023). Nobody keeps score of whether those tips, or their own certainty, were any good.

## What the app does
A stock-calling game you play with friends, on real market data:
- **Accounts and clubs:** username and password (no email). Create a club to get a 6-character code that friends use to join.
- **Two markets:** US (NYSE/Nasdaq) and Germany (Xetra/Frankfurt, `.DE` tickers). Popular stocks plus search across the whole market.
- **Live mode:** call up or down over **5, 10 or 15 minutes**, or **1, 3 or 5 days**. The server records the real entry price when you lock in. When the market is closed, the app says so and shows the next opening time in your time zone.
- **History mode:** a hidden moment from the last days or months of real prices. Play any time; the result appears instantly.
- Each call: where you saw the stock · up/down · why · how sure (Hunch suggests a probability) · paper stake. All taps.
- **Paper portfolio** of live calls, **two leagues** (live points; history skill rating), a **hype vs evidence league** and a feed.

## Two scoring systems
Both use the Brier score: 100 − 400 × (outcome − confidence)². Right at 100% → +100, 50% → 0, wrong at 100% → −300. It is a proper scoring rule: you score best on average by stating your true belief.
- **Live (total points):** Brier + reasoning (news or company numbers +20 / +10 if wrong, chart +10 / +5, gut 0, hype −10) + 15 for beating Hunch's estimate + 5 for own research. **Day calls count ×2.**
- **History (skill rating):** per round, Brier + half the reasoning points + 10 for beating Hunch. Ranked by the **average of the last 20 rounds** (at least 5 rounds needed), so endless play can't buy a top spot.

**Hunch's estimate:** how often the stock rose over the same timeframe in its recent history (1-minute bars from the last 5 days, daily bars from 6 months), shrunk toward 50% ((ups+5)/(n+10)) and nudged by warning flags on US stocks (5-day run-up over 20%, volume over 3× normal, an SEC offering filing, a move with no filing). Range 30–70%.

**Fair play:** live entries are priced on the server from live data, refused when the market is closed or too close to the close, and settled from real 1-minute or daily closes. Player names come from the login token, not from the browser.

## Course theory (Topic 08) inside the app
Decisions under risk (stating a probability) · overconfidence (Brier points, overconfidence column) · testable hypotheses (direction + time + reason) · say vs do evidence (reasoning points) · herding ("seen on" + the hype vs evidence league) · cheapest experiment (paper portfolio, history mode) · independent judgements (each call is locked privately).

## Live link
https://hackathon-f3-hunch-w393.vercel.app

## Demo for the lecturer
Log in as **lecturer** / **hunch-demo**. You are in **Demo club (MNG304 F3)** (code **HUNCH7**) with three demo players (ana_demo, tomas_demo, lina_demo) who already have live and history calls, built from real past prices, so the leaderboards, portfolio and hype vs evidence league are filled. Anyone can create their own account and join with code HUNCH7. (The demo is created once by opening `/api/seed`.)

## Built with
Plain HTML/JS · Vercel serverless functions · Finnhub API (key: company news + profile) · Yahoo Finance chart and search APIs (US and Xetra, no key) · SEC EDGAR API · ApeWisdom API · Upstash Redis (accounts, clubs, calls) · Node crypto (scrypt password hashing, HMAC-signed sessions)

## Deploy (about 10 minutes)
1. GitHub → New repository (public) → "uploading an existing file" → drag in **the contents** of the `hunch` folder (including the `api` and `test` folders) → Commit.
2. vercel.com → Add New → Project → import that repo → Deploy (no settings needed).
3. Project → **Storage** → Create → **Upstash for Redis** (free) → connect it to the project. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
4. Project → **Settings → Environment Variables**:
   - `AUTH_SECRET`: any long random text (it signs login sessions)
   - `SEC_USER_AGENT`: `Hunch ISM student project yourname@stud.ism.lt`
   - `FINNHUB_KEY`: free key from finnhub.io (company news on the stock card)
5. **Deployments → Redeploy**. Open the link logged out on a phone, create an account, create a club.

Keys and secrets live only in Vercel's settings, never in the repo.

## Tests
`npm test`: both scoring systems (including a check that honest confidence scores best on average), market hours (weekends, holidays, summer time), estimates, resolution of minute, day and history calls, leagues, and every API route (register/login, hashing, tampered tokens, clubs, membership checks, server-set live entry, closed-market refusal, Xetra search) with mocked data sources and database.

## Team
Builder · Product lead · Researcher · Tester and video lead (first names only)

Paper money only. Not investment advice.

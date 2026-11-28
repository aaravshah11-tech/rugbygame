# Try Line Online: setup guide

Online mode is free to run on Supabase's free plan. Without it, the game works exactly as before: the Online tile just says "Online isn't set up yet".

## 1. Create the Supabase project (about 5 minutes)

1. Go to **supabase.com**, sign in (GitHub login is fine) and click **New project**.
2. Name it `tryline`, set a database password (save it somewhere; the game doesn't need it), pick the region nearest you (e.g. *West EU (London)*) and click **Create new project**. Wait about a minute.
3. Left menu, **SQL Editor**, then **New query**. Open `supabase/migrations/20261128000000_online.sql` from this repo, copy all of it, paste it in and click **Run**. You should see "Success. No rows returned".
4. Make another **New query** with `supabase/migrations/20261128000100_live.sql` and **Run** it too (this one is for live matches).
5. Left menu, **Authentication**, then **Sign In / Providers**: turn on **Allow anonymous sign-ins** and click **Save**. (Players don't need an email; the game signs them in anonymously.)
6. Still in Authentication, open **URL Configuration** and set **Site URL** to your game's address (e.g. your Lovable URL). This is only used for the optional "link email / sign in on a new phone" emails.

## 2. Copy the two keys into the game

In Supabase: **Project Settings** (the cog), then **API** (or **Data API** + **API Keys**). Copy:
- **Project URL**, e.g. `https://abcdxyz.supabase.co`
- **anon / public key** (the long one starting `eyJ…`, or `sb_publishable_…`). Never use the `service_role` / secret key.

Then:
- **This repo (local / GitHub build):** create a file called `.env` in the project folder (next to `package.json`):
  ```
  VITE_SUPABASE_URL=https://abcdxyz.supabase.co
  VITE_SUPABASE_ANON_KEY=eyJ...your anon key...
  ```
  `.env` is git-ignored, so it won't be pushed. Restart `npm run dev` / rebuild.
- **Lovable:** open the project, then **Settings**, then **Environment variables** (or the Secrets panel), add the same two names and values, and republish.

The anon key is safe to ship in the app: every table has Row Level Security, so players can only read their own and their friends' data, and every two-player change goes through checked server functions.

## 3. Inviting friends

1. Each friend opens **Online** from the main menu and makes a username + badge colours (use a nickname, not a real name).
2. Your **friend code** (6 characters) is at the top of the Friends panel. Send it to your friends; they type it in **Add by code**. You're now friends with each other.
3. Challenges can also be sent as a **link** (share sheet / copied to clipboard). Opening the link opens that challenge, and accepting it makes you friends too.
4. Live matches: **Live Match** tab, then **Invite** on an online friend, or **Create a room** and tell them the 4-letter code.

## What each part does

| Tab | What it does |
|---|---|
| **Live Match (BETA)** | Real-time 1v1 with a friend on their own phone. Sevens by default (Fifteens optional), each picks a team, both tap Ready. Anyone with the 4-letter room code can join (one opponent per room). |
| **Challenges** | "Beat my score" on kicking, training drills, UT Moments or Sevens. Same seed for both, so the same wind and situation. Results side by side, rematch, record per friend. |
| **Leaderboards** | Friends-only boards: tries, wins, win streak, best kick score, UT rating and Rivals division. Weekly and all-time, with movement arrows. |
| **Friends League** | A weekly league between friends: play your fixtures, see the table, and get rewards at the end of the week (winner gets a trophy). |
| **Friend Squads** | Play against a friend's Ultimate Team squad (AI controlled). They get told the result. |
| **Trading** | Swap UT cards and coins with friends (max 10 offers a day, starter cards can't be traded). Accept, counter, decline or cancel. |
| **Events** | Daily challenge with a friends leaderboard, a weekend knockout tournament (Fri–Sun), and limited-time promo events. |
| **Profile** | Your card, stats, favourite team, 42 achievements (bronze/silver/gold) and your saved try clips. Tap a friend to see theirs. Link an email here to move to a new phone. |
| **Notifications** | The bell shows friend adds, emotes (👏 🔥 😂 😤), challenges, trades, league results and live invites. |
| **Try clips** | After you score, tap **Save clip** (or "Clip last try" in the pause menu) to save the last 10 s as a video you can share or save to Photos. |
| **Sevens** | Also in Quick Match: 7 v 7, 7-minute halves, 3-man scrums, drop-kick conversions with a 12-second clock. |

Privacy: friends only, except live rooms, which anyone with the code can join. No public lobbies, no text chat, no real names, no location. Only usernames, badge colours, stats and game data are stored.

## Known bugs and limits

- **Live 1v1 is a beta.**
  - **How it works.** The host's phone runs the match. The guest sees it about 0.1 s behind and their own player is predicted, so expect slight lag on a weak connection (more on 4G).
  - **Connection.** If a direct connection isn't possible (some school or mobile networks), it falls back to a slower relay. The ping turns amber.
  - **Disconnects.** If someone drops, the match pauses for up to 30 s, then ends without counting.
  - **The guest's controls are simpler than the host's.** The guest can:
    - run, sprint, pass left/right, kick, sidestep, fend, tackle/dive and switch;
    - push in scrums and mauls (PUSH button);
    - take goal kicks with a timing bar.
  - **What the guest can't do:** lineout calls, penalty choices, kick-off aiming, rucks (contest or fan out) and set plays. The AI handles these for the guest.
  - **Half time.** It restarts automatically after 12 s, or when the host taps.
- **Trades trust the phone.** Card ownership lives on each phone (Ultimate Team is offline-first). The server checks trades, limits them to 10 a day and blocks double-accepts, but someone who edits their phone's data could fake cards.
- **Clips.**
  - They need a browser that can record video. Recent iPhone Safari and Chrome are fine; very old iOS versions show no Save clip button.
  - Clips are saved on the phone only (last 12).
- **Leaderboards and league** only count matches played while signed in to Online with a connection. Offline matches still work but aren't uploaded.
- **Moving phones.** Moving to a new phone needs the email link set up under Profile first. Otherwise a new phone is a new account.
- **Lovable.** The online work is on the `online` branch of GitHub and hasn't been copied to Lovable yet. That needs to happen (plus the two keys above) before your friends can use it on the Lovable site.

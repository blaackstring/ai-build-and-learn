# Pulse

A no-login live activity dashboard. Create a public profile with a display name, save the private pairing key, and share the public link with viewers.

## How it works

- Create profile on the home page. The server generates an opaque public ID and a separate high-entropy private key. The key is displayed once and only its SHA-256 digest is stored.
- The public URL is /?u=<public ID>. Anyone with this URL can see that profile's live category and last 24 hours of recorded activity. No login is required for viewers.
- Enter the private key in the Windows tracker or the profile's Set status dialog. Open with pairing key on the home page can recover the public link and open the owner controls. The key is never added to a URL or persisted by the frontend. Save it privately; there is no account-based key recovery, rotation, or deletion UI yet.
- The tracker posts a category to /status using Authorization: Bearer <key>. The server resolves the key to its owner. Manual browser writes also include the public ID and are rejected if the key belongs to a different profile.
- Viewers connect to /live/<public ID>. WebSocket updates are scoped to that profile, with a periodic snapshot every three seconds.
- Automatic tracking samples the foreground app every five seconds. Five idle minutes become Away. Browsers are categorized as Browsing. Manual status overrides tracking for 30 minutes. Auto status expires after 20 seconds without a heartbeat.
- The site only receives categories, with no screenshots, titles, URLs, or keystrokes. The tracker runs in the foreground and Ctrl+C stops it. Anyone holding the private key can change that profile.

## Local development

Use Python 3.12. Run python -m pip install -r requirements.txt once. Double-click Start.cmd or run python server.py. Visit http://127.0.0.1:8765, create a profile and save the pairing key. Run .\tracker.ps1 in PowerShell and paste that key at its secure prompt. The tracker reports whichever profile the key belongs to.

Opening index.html directly displays an interactive local demo only. Mobile browsers can create profiles and manually set their activity; there is no native mobile tracker yet.

The SQLite database defaults to pulse.sqlite3 beside server.py and is ignored by Git. It keeps the profile IDs and key hashes, current activity and up to 2000 recent sessions per profile; sessions are filtered to 24h in snapshots and pruned on activity updates. Keep access to the database limited. Legacy deployments that already set PULSE_KEY can retain the old tracker key and use /?u=shahan. New profiles use individual keys.

## Deploy Vercel + Render

Use pulse as the root directory on both if the repository contains this folder. If publishing Pulse as its own repository, use that repository's root.

### Render

- Runtime: Python Web Service.
- Build: pip install -r requirements.txt
- Start: uvicorn server:app --host 0.0.0.0 --port $PORT --workers 1
- Health: /health
- FRONTEND_ORIGIN=https://your-pulse.vercel.app (exact Vercel origin)
- For persistent storage on Render, mount a persistent disk at /var/data and set PULSE_DB=/var/data/pulse.sqlite3. Without persistent storage, Render restarts/redeployments can erase profiles, keys and history. Render persistent disks require a paid service. For a free durable deployment, migrate the store to an external database such as PostgreSQL before sharing widely.
- PULSE_MAX_PROFILES defaults to 1000. Profile creation also has a best-effort five-per-minute limit per client IP. This is a small, single-worker prototype, not a hardened public signup service. Do not horizontally scale this SQLite instance without changing the persistence and event broadcast design.
- PULSE_KEY is optional and only used for backward compatibility. New users do not need an environment variable per profile.

### Vercel

- Framework: Other
- Build: node build.mjs
- Output directory: dist
- PULSE_API_URL=https://your-pulse.onrender.com
- The static build includes index.html and studio.png. The browser connects directly to Render using HTTPS and WSS.
- Never configure pairing keys or AI secrets in Vercel environment variables.

Each Windows user can then run:
    .\tracker.ps1 -Server https://your-pulse.onrender.com

Each user enters their own private pairing key at the prompt. Share only their Vercel status URL. The URL contains the public ID, not the key.

## API

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | /profiles | Public creation; name required |
| POST | /pair | Private pairing key; returns own ID |
| GET | /profiles/<id> | Public read-only activity |
| WS | /live/<id> | Public real-time activity |
| POST | /status | Private pairing key; category required |
| POST | /insight | Private pairing key; optional AI summary |

## Optional AI

Set AI_MODEL and AI_URL to a chat completions endpoint reachable from the backend; AI_KEY can be provided if needed. Only category totals belonging to the requesting owner are sent when they request a summary. No other profile's activity is read for that request. A one-minute per-profile cooldown limits requests. The default local AI_URL is http://127.0.0.1:11434/v1/chat/completions. No model is configured automatically.

## Tests

Install httpx and playwright, with Chrome available. Run python test_preview.py. It uses a temporary database and in-process FastAPI plus browser routing to test two-user isolation, rejection of cross-profile credentials, WebSocket delivery, expiry, manual overrides, profile creation and the mobile layout. The test doesn't activate Windows tracking or deploy to a cloud provider. The generated screenshots use disposable test profiles.

# Modern

A desktop-first web client for the Retro weekly photo journal: your friends, week to week.

It's a fully static single-page app. Everything runs in the browser and talks directly to the
existing backend (Firebase Auth, Firestore, Storage and Cloud Functions), so there is no server to
run. Anyone with an account can sign in with their phone number.

## Features

- **Sign in** by SMS code; onboarding (name + username) for brand-new accounts.
- **Home:** this week's photo strip, friends' weeks as hover-scrubbable cards, "Post to see"
  lock, "On this week" memories, and week-by-week history (`[` / `]`).
- **Viewer:** full-screen stories with swipe/drag, tap zones, double-click to like, comments, caption, replies,
  comment likes, private replies, tagging, location, share links, download, report and delete.
- **Composer:** drag-and-drop, paste or pick photos and videos. EXIF capture time and GPS are read, and images are
  resized and re-encoded in the browser. Videos post as they are, with a poster frame and their duration.
  Older photos post as Memories. Captions and locations are supported.
- **Friends:** search, requests (incoming, sent and hidden), suggestions, invites, mutuals.
- **Profile:** week history, Keys, block/mute/unfriend, QR share, recap generator (week / month /
  year → story, feed or square image).
- **Activity:** likes, comments, tags and requests with filters.
- **Albums** (shared journals): covers, notes, members, invites, permissions.
- **Messages:** DMs and groups, photos, shared posts, reactions, replies, typing and seen state.
- **Rewind:** an immersive slideshow of your past weeks.
- **Settings:** profile, privacy, notifications, blocked users, appearance (light / dark / system), account.
- **Keyboard:** `⌘K` command palette, `?` for the full list, `G` then a letter to jump between sections.

Videos are uploaded unchanged, so they play in the browser only if it can decode their format (MP4 and
WebM with common codecs work in most browsers; HEVC `.mov` files may not).

Not available on the web: in-app purchases, contacts sync and postcard payments.

## Develop

```sh
npm install
npm run dev
```

## Configure

The backend's keys aren't in this repo. Copy `.env.example` to `.env` and fill in:

- `VITE_FIREBASE_API_KEY`: the web API key of the backend's Firebase project.
- `VITE_ALGOLIA_APP_ID` and `VITE_ALGOLIA_KEY`: the app ID and search-only key for its Algolia user
  search.

These are client keys, and the official apps ship with them, so you'll need to find them yourself.
Without them the app shows a "Missing build settings" page instead of loading.

## Deploy

`npm run build` writes a static site to `dist/`, including a `404.html` copy of `index.html` so deep
links work on hosts without rewrites.

- **GitHub Pages:** enable Pages → "GitHub Actions" in the repo settings; `.github/workflows/pages.yml`
  builds with `VITE_BASE=/<repo>/` and deploys on every push to `main`. Add the three keys above as
  repository secrets (Settings → Secrets and variables → Actions) with the same names.
- **Anywhere else** (Netlify, Cloudflare Pages, S3, nginx…): upload `dist/`. Set `VITE_BASE` if it's
  not served from the domain root.

All build-time settings are listed in `.env.example`.

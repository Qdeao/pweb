# Personal Website

A self-hosted personal website with an Arabic-first admin dashboard — pages, blog,
themes, visitor analytics, an RSS news feed, a scholarships tracker, and an
English-learning audio player. One dependency (Express), one database file
(SQLite), no build step.

> The interface is Arabic-first with English and German available. The dashboard
> is fully in Arabic (RTL).

## Features

- **Pages & blog** — create pages and blog posts (with categories and tags) from
  the dashboard, with a rich-text editor and clean URLs.
- **Drag-and-drop blocks** — hero, about, skills, projects, certificates,
  learning journey, blog list, contact form and contact info. Place them on any
  page and resize them.
- **5 themes** — each with its own palette and per-theme customization (accent
  color, background, font, font size, corner radius).
- **3 languages** — Arabic, English and German, switchable from the site header.
- **My Page (صفحتي)** — a personal dashboard with:
  - an RSS/Atom news feed from sources you configure,
  - a scholarships & study-options tracker that matches each entry against your
    own profile (grade, age, field, budget, language requirements),
  - a BBC Learning English audio player (6 Minute English, The English We
    Speak) with transcripts, playback speed and a study log with progress.
- **Visitor analytics** — privacy-friendly: country only, no IP addresses
  stored. Human / AI-crawler / search-bot classification and referrer domains.
- **Contact form** — stored in the dashboard, with rate limiting.
- **SEO & AI access** — `sitemap.xml`, `robots.txt` and `llms.txt`.

## Requirements

- **Docker + Docker Compose** (recommended), or
- **Node.js ≥ 22.5** (the app uses the built-in `node:sqlite`, no native
  build tools needed).

## Quick start — Docker Compose

```bash
git clone https://github.com/Qdeao/pweb.git personal-website
cd personal-website
docker compose up -d --build
```

Then open **http://localhost:3000**.

To stop: `docker compose down`. Your content lives in the `website-data`
volume and survives restarts and rebuilds. To back it up, copy the volume's
`site.db` file (see [Data & backup](#data--backup)).

## Run with plain Node.js

```bash
npm install --omit=dev
PORT=3000 node server.js
```

The database is created automatically in `data/site.db` on first run.

## First admin account

On first run there is **no admin account yet**:

1. Open **http://localhost:3000/admin**.
2. You will see a setup form — **إنشاء حساب لوحة التحكم** ("Create a dashboard
   account").
3. Choose a username (at least 3 characters) and a password (at least 8
   characters) and submit. You are logged in immediately.

That creates the only admin account. You can change the username and password
later from the dashboard (Settings). If the setup form does not appear, an
admin already exists — use the login form instead.

## Forgot password (reset via email)

The login page has a "نسيت كلمة المرور؟" (Forgot password?) link. The admin
requests a reset, and the site emails **both** a reset link and a 6-digit code
to the owner email set in the dashboard settings. Either the link or the code
opens the set-new-password form. Tokens and codes are stored only as SHA-256
hashes, expire after 1 hour, and are single-use. Reset requests are rate-limited
(5 per hour per IP + username) and the response never reveals whether a
username exists.

It needs the site owner's own SMTP account. Easiest way: open the dashboard →
"إعدادات البريد" (SMTP setup wizard), pick your provider, paste your App
Password, and send a test email — no env vars needed. Or copy `.env.example`
to `.env` (env vars override the dashboard settings when set):

| Variable | Meaning |
|----------|---------|
| `SMTP_HOST` | SMTP server (e.g. `smtp.gmail.com`) |
| `SMTP_PORT` | `587` (STARTTLS) or `465` (implicit TLS) |
| `SMTP_USER` | SMTP username (e.g. your Gmail address) |
| `SMTP_PASS` | SMTP password — for Gmail, a 16-character **App Password** (Google Account → Security → 2-Step Verification → App passwords) |
| `SMTP_FROM` | Sender address shown on the email (defaults to `SMTP_USER`) |
| `SMTP_SECURE` | `true` only for port 465; leave empty for 587 |

If SMTP is not configured, the forgot-password page says so instead of
pretending to send anything.

## Configuration

Copy `.env.example` to `.env` to override defaults. Every variable is optional.

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT`   | `3000`  | Port the server listens on |

All other settings (site name, bio, links, theme, languages, feed sources,
scholarship profile) are edited from the dashboard — no config files needed.

## First-run sample data

On first boot the site seeds **clearly marked sample content** so you can see
every feature working: a sample about section, sample skills, projects and one
sample certificate, plus two sample blog posts and six public tech/AI RSS
sources. Replace or delete it all from the dashboard — nothing is hard-coded.
The database starts empty apart from this sample content.

## Data & backup

Everything lives in a single SQLite file: `data/site.db` (Docker: inside the
`website-data` volume). To back up your site, stop the container and copy
that file. To restore, put the file back in `data/` and start the container.

Audio episodes played from the BBC player are cached in
`data/audio-cache/` (created on demand).

## Security

- Admin passwords are stored as PBKDF2-SHA256 hashes (100,000 iterations) —
  never in plain text.
- Login is rate-limited (10 attempts / 10 min per IP) and the account locks
  for 15 minutes after 5 failed attempts.
- Admin sessions use random 32-byte bearer tokens (7-day expiry).
- Security headers on every response (CSP, HSTS, X-Frame-Options, nosniff).
- Rich text is sanitized with an allow-list (no scripts, event handlers or
  dangerous URLs).
- Known vulnerability-probe paths (`/wp-*`, `/.env`, `/.git`, `*.php`, …)
  return 404 and are never logged.

## Updating

```bash
git pull
docker compose up -d --build
```

Database migrations are additive — old databases keep working after an update.

## License

Free for personal, non-commercial use by individuals, with attribution to Mahmoud Rady as the owner and author. Commercial use requires his prior written permission — see [LICENSE](LICENSE).

الاستخدام الشخصي غير التجاري مجاني للأفراد مع ذكر اسم محمود راضي كمالك ومؤلف البرنامج، والاستخدام التجاري يحتاج إذنه الكتابي.

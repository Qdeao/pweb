// Personal Website — standalone server (Node 24 + Express + SQLite). Runs with Docker or plain Node.
// Stack: Node 24 + Express + built-in node:sqlite (no native build tools needed).
// All admin APIs require a valid session token. No password is ever stored in plain text.
'use strict';
const crypto = require('node:crypto');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// Email sending for "forgot password". The site owner configures it in the
// dashboard wizard (إعدادات البريد) — no env vars needed — or via env vars
// (SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM / SMTP_SECURE).
// Env vars always OVERRIDE the dashboard settings when they are set.
// Nothing is tied to the developer's email — every site uses its own SMTP.
// The SMTP password is stored in the local database as-is (it must be usable
// to log in to the SMTP server), same trust level as the server itself —
// exactly how WordPress SMTP plugins store it. It is never returned by any
// API endpoint (see stripSmtpSettings / the smtp endpoints below).
const ENV_SMTP = {
  host: process.env.SMTP_HOST || '',
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : parseInt(process.env.SMTP_PORT || '587', 10) === 465,
  user: process.env.SMTP_USER || '',
  pass: process.env.SMTP_PASS || '',
  from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
};
const envSmtpConfigured = () => !!(ENV_SMTP.host && ENV_SMTP.user && ENV_SMTP.pass);
// Provider presets for the dashboard wizard (also used server-side to validate).
const SMTP_PRESETS = {
  gmail: { host: 'smtp.gmail.com', port: 587, secure: false },
  outlook: { host: 'smtp.office365.com', port: 587, secure: false },
  yahoo: { host: 'smtp.mail.yahoo.com', port: 587, secure: false },
  custom: { host: '', port: 587, secure: false },
};
// Resolve the effective SMTP config: env vars first, then dashboard settings.
function resolveSmtp() {
  if (envSmtpConfigured()) return { ...ENV_SMTP, source: 'env' };
  const s = getSettings();
  if (s.smtp_host && s.smtp_user && s.smtp_pass) {
    return {
      host: String(s.smtp_host), port: parseInt(s.smtp_port || '587', 10) || 587,
      secure: !!s.smtp_secure, user: String(s.smtp_user), pass: String(s.smtp_pass),
      from: String(s.smtp_from || s.smtp_user || ''), source: 'dashboard',
    };
  }
  return null;
}
const smtpConfigured = () => !!resolveSmtp();
function makeMailer(cfg) {
  let nm;
  try { nm = require('nodemailer'); } catch { return null; }
  return nm.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: { user: cfg.user, pass: cfg.pass } });
}
function sha256hex(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'site.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  site_name TEXT DEFAULT '', description TEXT DEFAULT '', bio TEXT DEFAULT '',
  job_title TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '',
  location TEXT DEFAULT '', hero_text TEXT DEFAULT '',
  github TEXT DEFAULT '', linkedin TEXT DEFAULT '', twitter TEXT DEFAULT '', facebook TEXT DEFAULT '',
  theme TEXT DEFAULT 'bento-lab', theme_custom_json TEXT DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
  description TEXT DEFAULT '', content TEXT DEFAULT '', visible INTEGER DEFAULT 1,
  in_menu INTEGER DEFAULT 1, sort_order INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, page_slug TEXT NOT NULL DEFAULT 'home',
  type TEXT NOT NULL, title TEXT DEFAULT '', content_json TEXT DEFAULT '{}',
  visible INTEGER DEFAULT 1, sort_order INTEGER DEFAULT 0,
  width INTEGER DEFAULT 12, height INTEGER DEFAULT 1,
  position TEXT DEFAULT 'right', v_align TEXT DEFAULT 'top', text_align TEXT DEFAULT 'right'
);
CREATE TABLE IF NOT EXISTS blog_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, content TEXT DEFAULT '',
  status TEXT DEFAULT 'draft', created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS form_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL,
  message TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), is_read INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL,
  password_hash TEXT NOT NULL, salt TEXT NOT NULL,
  failed_count INTEGER DEFAULT 0, locked_until INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token TEXT PRIMARY KEY, username TEXT NOT NULL,
  expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS password_resets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets (expires_at);
CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  path TEXT NOT NULL DEFAULT '/', country TEXT NOT NULL DEFAULT 'XX',
  kind TEXT NOT NULL DEFAULT 'human', bot_name TEXT NOT NULL DEFAULT '',
  ua TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_visits_created ON visits (created_at);
CREATE INDEX IF NOT EXISTS idx_visits_kind ON visits (kind);
CREATE TABLE IF NOT EXISTS feed_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, url TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'tech',
  enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS scholarships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', deadline TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '', importance INTEGER NOT NULL DEFAULT 3,
  suitability INTEGER NOT NULL DEFAULT 3, suitability_note TEXT NOT NULL DEFAULT '',
  visible INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS feed_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER NOT NULL, source_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'tech',
  title TEXT NOT NULL, link TEXT NOT NULL UNIQUE,
  date INTEGER NOT NULL DEFAULT 0, fetched_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feed_items_date ON feed_items (date DESC);
CREATE TABLE IF NOT EXISTS audio_episodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programme TEXT NOT NULL, title TEXT NOT NULL,
  audio_url TEXT NOT NULL UNIQUE, page_url TEXT NOT NULL DEFAULT '',
  duration INTEGER NOT NULL DEFAULT 0, date INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_episodes_prog_date ON audio_episodes (programme, date DESC);
CREATE TABLE IF NOT EXISTS audio_tokens (
  token TEXT PRIMARY KEY, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS study_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, ref TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  programme TEXT NOT NULL DEFAULT '', day TEXT NOT NULL,
  completed_at INTEGER NOT NULL,
  UNIQUE(ref, day)
);
CREATE INDEX IF NOT EXISTS idx_study_log_day ON study_log (day DESC);
CREATE TABLE IF NOT EXISTS lesson_episodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programme TEXT NOT NULL, title TEXT NOT NULL,
  link TEXT NOT NULL UNIQUE, date INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lesson_episodes_prog_date ON lesson_episodes (programme, date DESC);
`);

// ---------- migrations (additive only; old databases keep working) ----------
function ensureColumn(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
ensureColumn('pages', 'parent_id', 'INTEGER DEFAULT NULL');
ensureColumn('pages', 'page_type', "TEXT DEFAULT 'text'");
ensureColumn('blog_posts', 'category', "TEXT DEFAULT ''");
ensureColumn('blog_posts', 'tags', "TEXT DEFAULT ''");
ensureColumn('pages', 'browser_title', "TEXT DEFAULT ''");
ensureColumn('pages', 'widget_type', "TEXT DEFAULT ''");
ensureColumn('settings', 'languages_json', "TEXT DEFAULT '{}'");
ensureColumn('visits', 'referer', 'TEXT'); // NULL = before referrer tracking (or internal navigation); '' = direct visit
ensureColumn('settings', 'feed_prefs_json', "TEXT DEFAULT '{}'"); // {hiddenCategories: ['ai'|'tech']}
ensureColumn('scholarships', 'link_status', "TEXT DEFAULT ''"); // ok|blocked|dead|unknown — daily link check
ensureColumn('scholarships', 'link_checked_at', 'INTEGER DEFAULT 0');
ensureColumn('scholarships', 'image_url', "TEXT DEFAULT ''"); // official image for the card
ensureColumn('scholarships', 'apply_requested', 'INTEGER DEFAULT 0');
ensureColumn('scholarships', 'apply_requested_at', 'INTEGER DEFAULT 0');
ensureColumn('scholarships', 'apply_notified', 'INTEGER DEFAULT 0'); // set when Muse has picked up the apply request
ensureColumn('scholarships', 'funding_type', "TEXT DEFAULT 'full'"); // full|partial|self
ensureColumn('scholarships', 'country', "TEXT DEFAULT ''");
ensureColumn('scholarships', 'status', "TEXT DEFAULT 'open'"); // open|upcoming|closed
ensureColumn('scholarships', 'min_grade', 'INTEGER DEFAULT 0'); // minimum average %, 0 = none
ensureColumn('scholarships', 'max_age', 'INTEGER DEFAULT 0'); // 0 = none
ensureColumn('scholarships', 'needs_stem', 'INTEGER DEFAULT 0'); // 1 = requires previous STEM degree
ensureColumn('scholarships', 'lang_req', "TEXT DEFAULT ''"); // '' = no certificate needed
ensureColumn('scholarships', 'fields', "TEXT DEFAULT ''"); // profile-vocabulary terms, or 'all'
ensureColumn('scholarships', 'cost_egp', 'INTEGER DEFAULT 0'); // estimated total cost (self-funded)
ensureColumn('scholarships', 'blocked_reason', "TEXT DEFAULT ''"); // hard block, shown as the reason
ensureColumn('scholarships', 'test_req', "TEXT DEFAULT ''"); // non-English test required (e.g. SAT/SCIO)
ensureColumn('settings', 'student_profile_json', "TEXT DEFAULT '{}'");
// SMTP wizard settings (dashboard) — see resolveSmtp(); env vars override these.
ensureColumn('settings', 'smtp_provider', "TEXT DEFAULT 'gmail'");
ensureColumn('settings', 'smtp_host', "TEXT DEFAULT ''");
ensureColumn('settings', 'smtp_port', 'INTEGER DEFAULT 587');
ensureColumn('settings', 'smtp_secure', 'INTEGER DEFAULT 0');
ensureColumn('settings', 'smtp_user', "TEXT DEFAULT ''");
ensureColumn('settings', 'smtp_pass', "TEXT DEFAULT ''");
ensureColumn('settings', 'smtp_from', "TEXT DEFAULT ''");
ensureColumn('settings', 'smtp_last_test_at', 'INTEGER DEFAULT 0');
ensureColumn('settings', 'smtp_last_test_ok', 'INTEGER DEFAULT 0');
ensureColumn('settings', 'smtp_last_test_error', "TEXT DEFAULT ''");
ensureColumn('settings', 'lesson_programmes_json', "TEXT DEFAULT ''"); // JSON array of selected lesson programme keys; '' = never set -> all programmes
ensureColumn('audio_episodes', 'transcript', 'TEXT');

// ---------- fixed lists (validated server-side) ----------
// The 5 themes (2026 research: ThemeForest + Figma best portfolio designs).
const THEMES = ['bento-lab', 'neon-glass', 'warm-paper', 'brutal-signal', 'dev-cv'];
// Migration map: old theme ids (pre-v2) map to the closest new theme, so a
// stored setting from the old 7-theme set never renders unstyled.
const THEME_ALIASES = {
  bento: 'bento-lab', tech: 'neon-glass', seasonal: 'warm-paper',
  calm: 'warm-paper', editorial: 'warm-paper', brutal: 'brutal-signal', paper: 'warm-paper',
};
function normalizeTheme(t) {
  if (THEMES.includes(t)) return t;
  if (THEME_ALIASES[t]) return THEME_ALIASES[t];
  return 'bento-lab';
}
// Full theme metadata (single source of truth; served at GET /api/themes and
// rendered in the admin Appearance tab). Palettes/fonts per the 2026 research.
const THEME_META = [
  { id: 'bento-lab', name: 'Dark Bento Lab', name_ar: 'بنتو داكن — مختبر', layout: 'bento',
    description: 'داكن أولاً، شبكة بنتو معيارية: بطاقة الملف، مشاريع، مهارات وإحصاءات في شاشة واحدة سريعة القراءة.',
    fonts: 'Inter + Space Grotesk + JetBrains Mono',
    colors: { bg: '#0E0E11', surface: '#1A1B1E', border: '#232529', text: '#F5F5F4', muted: '#9CA3AF', accent: '#A3E635', accent2: '#8B5CF6' } },
  { id: 'neon-glass', name: 'Neon Glass AI', name_ar: 'زجاج نيون — ذكاء اصطناعي', layout: 'glass',
    description: 'زجاج داكن مع نيون ساطع وتدرج أورورا متحرك — هوية مهندس ذكاء اصطناعي واضحة من أول نظرة.',
    fonts: 'Space Grotesk + Inter + DM Mono',
    colors: { bg: '#05070F', surface: '#0B1220', border: 'rgba(255,255,255,0.12)', text: '#E6EDF3', muted: '#8B9BB4', accent: '#00E5FF', accent2: '#7C3AED' } },
  { id: 'warm-paper', name: 'Warm Paper Editorial', name_ar: 'ورقي دافئ — تحريري', layout: 'editorial',
    description: 'أسلوب مجلات هادئ: ورق دافئ، عناوين سيريف كبيرة، فواصل رفيعة، وقصص مشاريع (المشكلة ← الحل ← النتيجة).',
    fonts: 'Playfair Display / Source Serif 4 + Inter',
    colors: { bg: '#F5F0EB', surface: '#FEFEFE', border: '#E3DCCB', text: '#090807', muted: '#756154', accent: '#8B6914', accent2: '#D69325' } },
  { id: 'brutal-signal', name: 'Neo-Brutalist Signal', name_ar: 'نيو بروتاليزم — إشارة', layout: 'brutalist',
    description: 'خام وجريء: حدود سوداء سميكة، ظلال صلبة، لون فولت واحد — يلفت النظر ولا يشبه أحداً.',
    fonts: 'Space Grotesk 700 + IBM Plex Mono',
    colors: { bg: '#FAFAFA', surface: '#FFFFFF', border: '#000000', text: '#000000', muted: '#555555', accent: '#DAFE1D', accent2: '#000000' } },
  { id: 'dev-cv', name: 'Dark Developer CV', name_ar: 'سيرة ذاتية داكنة — مطوّر', layout: 'cv',
    description: 'سيرة ذاتية بطباعة ضخمة: الاسم وجملة واحدة تملأ الشاشة الأولى، ثم خبرة ومهارات ومشاريع بتسلسل سريع.',
    fonts: 'Urbanist + DM Mono + Playfair Display',
    colors: { bg: '#0B0B0C', surface: '#141416', border: '#262628', text: '#EDEDE8', muted: '#A1A1AA', accent: '#FF5C28', accent2: '#34D399' } },
];
const FONTS = ['Cairo', 'Tajawal', 'Amiri', 'IBM Plex Sans Arabic', 'Noto Kufi Arabic'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const ALIGN = ['right', 'center', 'left'];
// Block placement: legacy 'right'/'left'/'center' all render in the center grid
// (they never had any effect before); only 'sidebar-right'/'sidebar-left'
// move a block into a home-page sidebar. text_align uses ALIGN only.
const POSITIONS = ['right', 'center', 'left', 'sidebar-right', 'sidebar-left'];
const VALIGN = ['top', 'middle', 'bottom'];
const PAGE_TYPES = ['text', 'widget', 'code'];
const WIDGET_TYPES = ['form', 'contact-info', 'skills', 'projects', 'certificates', 'about', 'journey', 'blog-list'];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, parseInt(n, 10) || lo));

// ---------- helpers ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Safe rich text: allowlist of tags only; strip scripts, event handlers, dangerous URLs.
function sanitizeRich(html) {
  let s = String(html || '');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|img|video|audio|svg|link|meta)[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/href\s*=\s*"(?!https?:|mailto:)[^"]*"/gi, 'href="#"')
    .replace(/href\s*=\s*'(?!https?:|mailto:)[^']*'/gi, "href='#'");
  const allowed = ['p', 'b', 'strong', 'i', 'em', 'h2', 'h3', 'ul', 'ol', 'li', 'a', 'code', 'pre', 'br', 'blockquote'];
  s = s.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (m, tag, attrs) => {
    const t = tag.toLowerCase();
    if (!allowed.includes(t)) return '';
    if (t === 'a') {
      const href = (attrs || '').match(/href\s*=\s*("[^"]*"|'[^']*')/i);
      return m.startsWith('</') ? '</a>' : `<a ${href ? href[0] : 'href="#"'} target="_blank" rel="noreferrer">`;
    }
    if (m.startsWith('</')) return `</${t}>`;
    if (t === 'br') return '<br>';
    const sm = (attrs || '').match(/style\s*=\s*("[^"]*"|'[^']*')/i);
    let styleAttr = '';
    if (sm) {
      const am = sm[1].match(/text-align\s*:\s*(left|right|center|justify)/i);
      if (am) styleAttr = ` style="text-align:${am[1].toLowerCase()}"`;
    }
    return `<${t}${styleAttr}>`;
  });
  return s;
}
function sanitizeThemeCustom(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  if (HEX.test(input.accent || '')) out.accent = input.accent;
  if (HEX.test(input.background || '')) out.background = input.background;
  if (FONTS.includes(input.font)) out.font = input.font;
  if (input.fontSize !== undefined) out.fontSize = clamp(input.fontSize, 88, 112);
  if (input.radius !== undefined) out.radius = clamp(input.radius, 0, 24);
  return out;
}
// Theme customizations are stored PER THEME: { <themeId>: {accent, background, font, fontSize, radius} }.
// A customization must never leak into another theme when the user switches themes.
function isKeyedCustomMap(input) {
  return !!input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).some((k) => THEMES.includes(k));
}
function sanitizeThemeCustomMap(input) {
  const map = {};
  if (!input || typeof input !== 'object') return map;
  for (const k of Object.keys(input)) {
    if (!THEMES.includes(k)) continue;
    const one = sanitizeThemeCustom(input[k]);
    if (Object.keys(one).length) map[k] = one;
  }
  return map;
}
// Normalize stored theme_custom: a legacy flat object (one custom for every
// theme) migrates under 'warm-paper' — the one legacy custom in the wild
// holds warm-paper's own palette, so it belongs there and vanishes from
// every other theme (brutal-signal goes back to its volt yellow).
function normalizeThemeCustomMap(stored) {
  if (isKeyedCustomMap(stored)) return sanitizeThemeCustomMap(stored);
  const flat = sanitizeThemeCustom(stored);
  if (!Object.keys(flat).length) return {};
  return { 'warm-paper': flat };
}
function hashPassword(pw, salt) {
  return crypto.pbkdf2Sync(pw, salt, 100000, 32, 'sha256').toString('hex');
}
function getSettings() {
  let row = db.prepare('SELECT * FROM settings WHERE id=1').get();
  if (!row) { db.prepare('INSERT INTO settings (id) VALUES (1)').run(); row = db.prepare('SELECT * FROM settings WHERE id=1').get(); }
  // Migration-safe: a stored legacy theme id is mapped once to the new set.
  if (row.theme && !THEMES.includes(row.theme)) {
    const mapped = normalizeTheme(row.theme);
    db.prepare('UPDATE settings SET theme=? WHERE id=1').run(mapped);
    row.theme = mapped;
  }
  // One-time migration: legacy flat theme_custom -> per-theme map (persisted once).
  const rawCustom = safeJson(row.theme_custom_json);
  const normCustom = normalizeThemeCustomMap(rawCustom);
  if (JSON.stringify(normCustom) !== JSON.stringify(rawCustom)) {
    db.prepare('UPDATE settings SET theme_custom_json=? WHERE id=1').run(JSON.stringify(normCustom));
    row.theme_custom_json = JSON.stringify(normCustom);
  }
  return row;
}
const SMTP_SETTING_KEYS = ['smtp_provider', 'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass', 'smtp_from', 'smtp_last_test_at', 'smtp_last_test_ok', 'smtp_last_test_error'];
// SMTP settings must never leak into the public site data (or any API
// response): the password especially, but also host/user. The wizard reads
// them from its own admin-only endpoint instead.
function stripSmtpSettings(s) { const o = { ...s }; for (const k of SMTP_SETTING_KEYS) delete o[k]; return o; }
function publicSite() {
  const settings = stripSmtpSettings(getSettings());
  const pages = db.prepare("SELECT * FROM pages WHERE visible=1 ORDER BY sort_order, id").all();
  const blocks = db.prepare("SELECT * FROM blocks WHERE visible=1 ORDER BY page_slug, sort_order, id").all()
    .map((b) => ({ ...b, content: safeJson(b.content_json) }));
  const posts = db.prepare("SELECT * FROM blog_posts WHERE status='published' ORDER BY created_at DESC, id DESC").all();
  return { settings: { ...settings, theme_custom: safeJson(settings.theme_custom_json), languages: safeJson(settings.languages_json) }, pages, blocks, posts };
}
function safeJson(s) { try { return JSON.parse(s || '{}'); } catch { return {}; } }

// ---------- seed (only fills empty fields / missing rows, never overwrites real data) ----------
function seedIfEmpty() {
  const s = getSettings();
  const fill = {};
  if (!s.site_name) fill.site_name = 'موقعي الشخصي';
  if (!s.description) fill.description = 'موقع شخصي — أتعلم الذكاء الاصطناعي والأتمتة وأنظمة ERP.';
  if (!s.job_title) fill.job_title = 'أتعلم الذكاء الاصطناعي والأتمتة';
  if (!s.bio) fill.bio = 'أهلاً، أنا أتعلم الذكاء الاصطناعي والأتمتة، وهذا موقعي الشخصي الذي أعرض فيه مهاراتي وشهاداتي ومشاريعي ورحلة تعلمي.';
  if (!s.hero_text) fill.hero_text = 'أتعلم الذكاء الاصطناعي|أبني أتمتة بـ n8n|أستكشف أنظمة ERP';
  if (!s.location) fill.location = 'مصر';
  if (Object.keys(fill).length) {
    const sets = Object.keys(fill).map((k) => `${k}=?`).join(',');
    db.prepare(`UPDATE settings SET ${sets} WHERE id=1`).run(...Object.values(fill));
  }
  const pageCount = db.prepare('SELECT COUNT(*) c FROM pages').get().c;
  if (pageCount === 0) {
    const ins = db.prepare('INSERT INTO pages (slug,title,description,content,visible,in_menu,sort_order) VALUES (?,?,?,?,1,1,?)');
    ins.run('home', 'الرئيسية', 'الصفحة الرئيسية', '', 0);
    ins.run('contact', 'تواصل معي', 'صفحة التواصل', '', 1);
    ins.run('blog', 'المدونة', 'مقالات وتدوينات', '', 2);
  }
  const blockCount = db.prepare('SELECT COUNT(*) c FROM blocks').get().c;
  if (blockCount === 0) {
    const ins = db.prepare('INSERT INTO blocks (page_slug,type,title,content_json,visible,sort_order,width,height,position,v_align,text_align) VALUES (?,?,?,?,1,?,?,?,?,?,?)');
    const demo = (o) => JSON.stringify({ ...o, demo: true });
    ins.run('home', 'hero', 'الواجهة', demo({}), 0, 12, 2, 'center', 'middle', 'center');
    ins.run('home', 'about', 'نبذة عني', demo({ text: 'أنا أتعلم الذكاء الاصطناعي والأتمتة، وأبني هذا الموقع لعرض رحلتي ومهاراتي. (بيانات تجريبية)' }), 1, 12, 1, 'center', 'top', 'right');
    ins.run('home', 'skills', 'المهارات والتقنيات', demo({ items: [{ name: 'Python', level: 60 }, { name: 'Prompt Engineering', level: 40 }, { name: 'n8n', level: 50 }, { name: 'Docker', level: 45 }] }), 2, 6, 2, 'center', 'top', 'right');
    ins.run('home', 'journey', 'رحلة التعلم', demo({ items: [{ name: 'أساسيات Python للذكاء الاصطناعي', level: 60 }, { name: 'Prompt Engineering', level: 40 }, { name: 'تعلم الآلة والشبكات العصبية', level: 0, coming: true }] }), 3, 6, 2, 'center', 'top', 'right');
    ins.run('home', 'certificates', 'الشهادات', demo({ items: [{ name: 'شهادة تجريبية في الذكاء الاصطناعي', issuer: 'منصة تعليمية' }] }), 4, 12, 1, 'center', 'top', 'right');
    ins.run('home', 'projects', 'المشاريع', demo({ items: [{ name: 'موقع شخصي بلوحة تحكم', desc: 'موقع عربي بلوحة تحكم وخمسة ثيمات.' }] }), 5, 12, 1, 'center', 'top', 'right');
    ins.run('contact', 'contact-info', 'بيانات التواصل', demo({}), 0, 12, 1, 'center', 'top', 'right');
    ins.run('contact', 'form', 'نموذج التواصل', demo({}), 1, 12, 1, 'center', 'top', 'right');
    ins.run('blog', 'blog-list', 'المقالات', demo({}), 0, 12, 1, 'center', 'top', 'right');
  }
  const postCount = db.prepare('SELECT COUNT(*) c FROM blog_posts').get().c;
  if (postCount === 0) {
    db.prepare("INSERT INTO blog_posts (title,content,status) VALUES (?,?, 'published')").run(
      'بداية رحلتي مع الذكاء الاصطناعي', '<p>هذه تدوينة تجريبية عن بداية تعلم الذكاء الاصطناعي والأتمتة.</p>');
    db.prepare("INSERT INTO blog_posts (title,content,status) VALUES (?,?, 'published')").run(
      'لماذا أتعلم n8n؟', '<p>تدوينة تجريبية عن الأتمتة وبناء سير عمل يشتغل لوحده.</p>');
  }
  // Default news sources for "صفحتي" (only seeded once; the user can edit them from the dashboard).
  // All URLs were verified live (HTTP 200, valid RSS/Atom) on 2026-12-01.
  const srcCount = db.prepare('SELECT COUNT(*) c FROM feed_sources').get().c;
  if (srcCount === 0) {
    const ins = db.prepare('INSERT INTO feed_sources (name,url,category,enabled,created_at) VALUES (?,?,?,1,?)');
    const now = Date.now();
    ins.run('MIT Technology Review', 'https://www.technologyreview.com/feed/', 'ai', now);
    ins.run('The Decoder', 'https://the-decoder.com/feed/', 'ai', now);
    ins.run('Hugging Face Blog', 'https://huggingface.co/blog/feed.xml', 'ai', now);
    ins.run('The Verge', 'https://www.theverge.com/rss/index.xml', 'tech', now);
    ins.run('BBC Technology', 'https://feeds.bbci.co.uk/news/technology/rss.xml', 'tech', now);
    ins.run('Ars Technica', 'http://feeds.arstechnica.com/arstechnica/index', 'tech', now);
  }
}
seedIfEmpty();

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // when behind a reverse proxy/tunnel: the real client IP arrives in X-Forwarded-For
// Security headers on every response (incl. static files).
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
  next();
});
app.use(express.json({ limit: '1mb' }));

// ---------- visit analytics (privacy-friendly: country only, no IPs stored) ----------
// A reverse proxy (e.g. Cloudflare Tunnel) can pass the visitor country in CF-IPCountry. User-agents are
// classified as human / AI crawler / search bot / other bot. Only HTML page views
// are logged (no API calls, no static assets, no admin pages).
// NOTE: this middleware must run BEFORE express.static — static serves the
// homepage (/) itself and never calls next(), so a logger placed after it
// would miss every homepage visit.
const AI_BOTS = [
  ['gptbot', 'GPTBot'], ['chatgpt-user', 'ChatGPT-User'], ['claudebot', 'ClaudeBot'],
  ['claude-web', 'Claude-Web'], ['claude-searchbot', 'Claude-SearchBot'], ['anthropic-ai', 'anthropic-ai'],
  ['perplexitybot', 'PerplexityBot'], ['perplexity-user', 'Perplexity-User'],
  ['ccbot', 'CCBot'], ['google-extended', 'Google-Extended'], ['bytespider', 'Bytespider'],
  ['amazonbot', 'Amazonbot'], ['applebot-extended', 'Applebot-Extended'], ['oai-searchbot', 'OAI-SearchBot'],
  ['duckassistbot', 'DuckAssistBot'], ['cohere-ai', 'Cohere-AI'], ['meta-externalagent', 'Meta-ExternalAgent'],
  ['meta-externalfetcher', 'Meta-ExternalFetcher'], ['mistralai-user', 'MistralAI-User'],
  ['petalbot', 'PetalBot'], ['timpibot', 'Timpibot'], ['diffbot', 'Diffbot'], ['omgili', 'omgili'],
];
const SEARCH_BOTS = [
  ['googlebot', 'Googlebot'], ['bingbot', 'BingBot'], ['duckduckbot', 'DuckDuckBot'],
  ['baiduspider', 'Baiduspider'], ['yandexbot', 'YandexBot'], ['applebot', 'Applebot'],
  ['slurp', 'Yahoo Slurp'], ['sogou', 'Sogou'], ['exabot', 'Exabot'], ['facebot', 'FacebookBot'],
];
function classifyVisit(uaRaw) {
  const ua = String(uaRaw || '').toLowerCase();
  for (const [key, name] of AI_BOTS) if (ua.includes(key)) return { kind: 'ai', bot: name };
  for (const [key, name] of SEARCH_BOTS) if (ua.includes(key)) return { kind: 'search', bot: name };
  if (/bot|crawl|spider|slurp|fetcher|monitor|headless|python-requests|curl|wget/i.test(uaRaw || '')) return { kind: 'bot', bot: 'Other bot' };
  return { kind: 'human', bot: '' };
}
function logVisit(req, res, next) {
  next();
  try {
    if (req.method !== 'GET') return;
    const p = req.path || '/';
    if (p.startsWith('/api/') || p.startsWith('/admin')) return;
    // Known vulnerability-probe paths (WordPress etc.): never log them.
    if (/^\/(wp-|wp\/|xmlrpc\.php|phpmyadmin|pma\/|\.env|\.git|cgi-bin|actuator|shell)/i.test(p) || /\.php$/i.test(p)) return;
    if (/\.(css|js|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|map|json|xml|txt)$/i.test(p)) return;
    const accept = String(req.headers.accept || '');
    if (!accept.includes('text/html')) return;
    const country = String(req.headers['cf-ipcountry'] || 'XX').toUpperCase().slice(0, 2);
    const { kind, bot } = classifyVisit(req.headers['user-agent']);
    // Referrer: store only the source domain (privacy-safe); '' = direct, null = internal navigation.
    let ref = '';
    try {
      const u = new URL(String(req.headers.referer || ''));
      ref = u.hostname.replace(/^www\./, '').slice(0, 100);
      if (ref === (req.headers.host || '').split(':')[0]) ref = null; // own-domain referer = internal navigation
    } catch { ref = ''; }
    db.prepare('INSERT INTO visits (created_at, path, country, kind, bot_name, ua, referer) VALUES (?,?,?,?,?,?,?)')
      .run(Date.now(), p.slice(0, 200), country, kind, bot, String(req.headers['user-agent'] || '').slice(0, 200), ref);
  } catch { /* analytics must never break the site */ }
}
app.use(logVisit);
app.use(express.static(path.join(__dirname, 'public')));

// contact-form rate limit: max 5 per 10 minutes per IP, min 20s between submissions
const contactHits = new Map();
function contactRateLimit(req, res, next) {
  const now = Date.now();
  const list = (contactHits.get(req.ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (list.length >= 5) return res.status(429).json({ error: 'too_many_requests' });
  if (list.length && now - list[list.length - 1] < 20000) return res.status(429).json({ error: 'too_fast' });
  list.push(now); contactHits.set(req.ip, list); next();
}

function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'login_required' });
  const row = db.prepare('SELECT * FROM admin_sessions WHERE token=?').get(token);
  if (!row || row.expires_at < Date.now()) {
    if (row) db.prepare('DELETE FROM admin_sessions WHERE token=?').run(token);
    return res.status(401).json({ error: 'login_required' });
  }
  req.admin = row.username; next();
}

// ---------- public API ----------
app.get('/api/site', (req, res) => res.json(publicSite()));

// Theme catalog: the 5 themes with palettes, fonts and layout descriptions.
app.get('/api/themes', (req, res) => res.json({ themes: THEME_META, active: normalizeTheme(getSettings().theme) }));

app.post('/api/contact', contactRateLimit, (req, res) => {
  const { name, email, message } = req.body || {};
  if (!name || String(name).length > 100 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email)) || !message || String(message).length > 2000) {
    return res.status(400).json({ error: 'invalid_input' });
  }
  db.prepare('INSERT INTO form_submissions (name,email,message) VALUES (?,?,?)')
    .run(String(name).slice(0, 100), String(email).slice(0, 200), String(message).slice(0, 2000));
  res.json({ ok: true });
});

// ---------- auth API ----------
app.get('/api/auth/status', (req, res) => {
  const row = db.prepare('SELECT * FROM admin_auth WHERE id=1').get();
  res.json({ has_password: !!row, locked_until: row ? row.locked_until : 0 });
});
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ ok: true, username: req.admin }));
app.post('/api/auth/setup', (req, res) => {
  if (db.prepare('SELECT * FROM admin_auth WHERE id=1').get()) return res.status(400).json({ error: 'already_setup' });
  const { username, password } = req.body || {};
  if (!username || String(username).length < 3 || !password || String(password).length < 8) {
    return res.status(400).json({ error: 'username_min_3_password_min_8' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO admin_auth (id,username,password_hash,salt) VALUES (1,?,?,?)')
    .run(String(username), hashPassword(String(password), salt), salt);
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO admin_sessions (token,username,expires_at,created_at) VALUES (?,?,?,?)')
    .run(token, String(username), Date.now() + 7 * 24 * 3600 * 1000, Date.now());
  res.json({ ok: true, token });
});
// Login rate limit: max 10 attempts per 10 minutes per IP (on top of the account lockout).
const loginHits = new Map();
function loginRateLimit(req, res, next) {
  const now = Date.now();
  const list = (loginHits.get(req.ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (list.length >= 10) return res.status(429).json({ error: 'too_many_requests' });
  list.push(now); loginHits.set(req.ip, list); next();
}
app.post('/api/auth/login', loginRateLimit, (req, res) => {
  const row = db.prepare('SELECT * FROM admin_auth WHERE id=1').get();
  if (!row) return res.status(400).json({ error: 'not_setup' });
  if (row.locked_until > Date.now()) return res.status(423).json({ error: 'locked', locked_until: row.locked_until });
  const { username, password } = req.body || {};
  // Always compute the hash (even for a wrong username) so response timing does
  // not reveal whether the username exists; compare hashes in constant time.
  const hash = hashPassword(String(password || ''), row.salt);
  const passOk = crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(row.password_hash));
  const ok = username === row.username && passOk;
  if (!ok) {
    const failed = (row.failed_count || 0) + 1;
    const locked = failed >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
    db.prepare('UPDATE admin_auth SET failed_count=?, locked_until=? WHERE id=1').run(locked ? 0 : failed, locked);
    return res.status(401).json({ error: 'wrong_credentials', attempts_left: locked ? 0 : 5 - failed, locked_until: locked });
  }
  db.prepare('UPDATE admin_auth SET failed_count=0, locked_until=0 WHERE id=1').run();
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO admin_sessions (token,username,expires_at,created_at) VALUES (?,?,?,?)')
    .run(token, row.username, Date.now() + 7 * 24 * 3600 * 1000, Date.now());
  res.json({ ok: true, token });
});
app.post('/api/auth/logout', requireAuth, (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  db.prepare('DELETE FROM admin_sessions WHERE token=?').run(token);
  res.json({ ok: true });
});
app.post('/api/auth/change', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM admin_auth WHERE id=1').get();
  const { currentPassword, newUsername, newPassword } = req.body || {};
  if (hashPassword(String(currentPassword || ''), row.salt) !== row.password_hash) {
    return res.status(401).json({ error: 'wrong_current_password' });
  }
  if (newPassword && String(newPassword).length < 8) return res.status(400).json({ error: 'new_password_min_8' });
  if (newUsername && String(newUsername).length < 3) return res.status(400).json({ error: 'new_username_min_3' });
  const username = newUsername ? String(newUsername) : row.username;
  if (newPassword) {
    const salt = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE admin_auth SET username=?, password_hash=?, salt=? WHERE id=1')
      .run(username, hashPassword(String(newPassword), salt), salt);
  } else {
    db.prepare('UPDATE admin_auth SET username=? WHERE id=1').run(username);
  }
  res.json({ ok: true });
});

// ---------- forgot password (reset via email: link OR 6-digit code) ----------
// The site owner configures their own SMTP (see .env.example / README).
// Tokens and codes are stored only as SHA-256 hashes, expire after 1 hour,
// and are single-use. Responses never reveal whether a username exists.
// Forgot-request rate limit: max 5 per hour per (IP + username).
const forgotHits = new Map();
function forgotAllowed(req, username) {
  const now = Date.now();
  const key = req.ip + ':' + String(username || '').toLowerCase();
  const list = (forgotHits.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (list.length >= 5) return false;
  list.push(now); forgotHits.set(key, list); return true;
}
app.get('/api/auth/forgot-status', (req, res) => {
  const s = getSettings();
  res.json({ smtp_configured: smtpConfigured(), email_configured: !!s.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email) });
});
app.post('/api/auth/forgot', async (req, res) => {
  const { username } = req.body || {};
  if (!username || typeof username !== 'string') return res.json({ ok: true });
  if (!forgotAllowed(req, username)) return res.status(429).json({ error: 'too_many_requests' });
  if (!smtpConfigured()) return res.status(503).json({ error: 'smtp_not_configured' });
  const row = db.prepare('SELECT * FROM admin_auth WHERE id=1').get();
  const settings = getSettings();
  const ownerEmail = String(settings.email || '');
  // Always answer the same way: never reveal whether the username exists.
  if (!row || username !== row.username || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return res.json({ ok: true });
  }
  try { db.prepare('DELETE FROM password_resets WHERE expires_at < ? OR used=1').run(Date.now()); } catch {}
  try { db.prepare('DELETE FROM password_resets WHERE username=? AND used=0').run(row.username); } catch {}
  const token = crypto.randomBytes(32).toString('hex');
  const code = String(crypto.randomInt(100000, 1000000));
  const expiresAt = Date.now() + 60 * 60 * 1000;
  db.prepare('INSERT INTO password_resets (username, token_hash, code_hash, expires_at, used, created_at) VALUES (?,?,?,?,0,?)')
    .run(row.username, sha256hex(token), sha256hex(code), expiresAt, Date.now());
  const base = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim() + '://' + (req.headers.host || ('localhost:' + PORT));
  const link = base + '/admin/reset?token=' + token;
  const siteName = settings.site_name || 'الموقع';
  const subject = `إعادة تعيين كلمة مرور لوحة التحكم — ${siteName}`;
  const text = `أهلاً،\n\nوصلنا طلب لإعادة تعيين كلمة مرور لوحة التحكم في موقعك (${siteName}).\n\nرابط إعادة التعيين (صالح لمدة ساعة، ويُستخدم مرة واحدة):\n${link}\n\nأو أدخل الكود التالي في صفحة استرجاع كلمة المرور:\n${code}\n\nإذا لم تطلب إعادة التعيين، تجاهل هذه الرسالة.`;
  const html = `<p>أهلاً،</p><p>وصلنا طلب لإعادة تعيين كلمة مرور لوحة التحكم في موقعك (${esc(siteName)}).</p><p><a href="${esc(link)}">اضغط هنا لإعادة تعيين كلمة المرور</a> (الرابط صالح لمدة ساعة، ويُستخدم مرة واحدة).</p><p>أو أدخل الكود التالي في صفحة استرجاع كلمة المرور:</p><p style="font-size:28px;letter-spacing:6px"><b>${code}</b></p><p>إذا لم تطلب إعادة التعيين، تجاهل هذه الرسالة.</p>`;
  const cfg = resolveSmtp();
  if (!cfg) return res.json({ ok: true });
  try {
    await makeMailer(cfg).sendMail({ from: cfg.from, to: ownerEmail, subject, text, html });
  } catch (e) {
    // Never reveal the failure to the requester (it would leak that the
    // username exists); the failure is in the server log for the owner.
    try { db.prepare('DELETE FROM password_resets WHERE token_hash=?').run(sha256hex(token)); } catch {}
    console.error('forgot-password email failed:', e && e.message ? String(e.message).slice(0, 200) : 'unknown');
    return res.json({ ok: true });
  }
  res.json({ ok: true });
});
app.get('/api/auth/reset/verify', (req, res) => {
  const token = String(req.query.token || '');
  if (!token) return res.status(400).json({ error: 'invalid_or_expired' });
  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash=?').get(sha256hex(token));
  if (!row || row.used || row.expires_at < Date.now()) return res.status(400).json({ error: 'invalid_or_expired' });
  res.json({ ok: true });
});
app.post('/api/auth/reset/code', (req, res) => {
  const { username, code } = req.body || {};
  if (!username || !code) return res.status(400).json({ error: 'invalid_or_expired' });
  const row = db.prepare('SELECT * FROM password_resets WHERE username=? AND used=0 ORDER BY created_at DESC LIMIT 1').get(String(username));
  if (!row || row.expires_at < Date.now()) return res.status(400).json({ error: 'invalid_or_expired' });
  const ok = crypto.timingSafeEqual(Buffer.from(sha256hex(String(code))), Buffer.from(row.code_hash));
  if (!ok) return res.status(400).json({ error: 'invalid_or_expired' });
  res.json({ ok: true });
});
app.post('/api/auth/reset', (req, res) => {
  const { token, username, code, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 8) return res.status(400).json({ error: 'new_password_min_8' });
  let row = null;
  if (token) {
    row = db.prepare('SELECT * FROM password_resets WHERE token_hash=?').get(sha256hex(String(token)));
  } else if (username && code) {
    row = db.prepare('SELECT * FROM password_resets WHERE username=? AND used=0 ORDER BY created_at DESC LIMIT 1').get(String(username));
    if (row) {
      const ok = crypto.timingSafeEqual(Buffer.from(sha256hex(String(code))), Buffer.from(row.code_hash));
      if (!ok) row = null;
    }
  }
  if (!row || row.used || row.expires_at < Date.now()) return res.status(400).json({ error: 'invalid_or_expired' });
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE admin_auth SET password_hash=?, salt=?, failed_count=0, locked_until=0 WHERE id=1')
    .run(hashPassword(String(newPassword), salt), salt);
  db.prepare('UPDATE password_resets SET used=1 WHERE id=?').run(row.id);
  db.prepare('DELETE FROM admin_sessions').run();
  res.json({ ok: true });
});


// ---------- SMTP setup wizard (dashboard) ----------
// Lets a non-technical owner configure email sending from the dashboard
// instead of env vars. Env vars (SMTP_*) still work and override the
// dashboard settings when present. The stored password is never returned.
app.get('/api/admin/smtp', requireAuth, (req, res) => {
  const s = getSettings();
  const cfg = resolveSmtp();
  res.json({
    provider: s.smtp_provider || 'gmail',
    host: cfg ? cfg.host : String(s.smtp_host || ''),
    port: cfg ? cfg.port : (parseInt(s.smtp_port || '587', 10) || 587),
    secure: cfg ? !!cfg.secure : !!s.smtp_secure,
    user: cfg ? cfg.user : String(s.smtp_user || ''),
    from: cfg ? cfg.from : String(s.smtp_from || ''),
    password_set: !!(cfg ? cfg.pass : s.smtp_pass),
    source: cfg ? cfg.source : null, // 'env' | 'dashboard' | null
    configured: !!cfg,
    last_test: s.smtp_last_test_at ? { at: s.smtp_last_test_at, ok: !!s.smtp_last_test_ok, error: s.smtp_last_test_error || '' } : null,
  });
});
function normalizeSmtpForm(b, storedPass) {
  const provider = ['gmail', 'outlook', 'yahoo', 'custom'].includes(b.provider) ? b.provider : 'custom';
  const preset = SMTP_PRESETS[provider];
  let host = String(b.host || '').trim().slice(0, 200);
  let port = parseInt(b.port, 10);
  let secure = b.secure === true || b.secure === 1 || b.secure === '1' || b.secure === 'true';
  if (provider !== 'custom') { host = preset.host; port = preset.port; secure = preset.secure; }
  if (!port || port < 1 || port > 65535) port = preset.port;
  const user = String(b.user || '').trim().slice(0, 200);
  const from = String(b.from || '').trim().slice(0, 200);
  // Empty password = keep the stored one (if any); a new value replaces it.
  const pass = (b.pass === undefined || String(b.pass) === '') ? (storedPass || '') : String(b.pass).slice(0, 500);
  return { provider, host, port, secure, user, pass, from };
}
app.post('/api/admin/smtp', requireAuth, (req, res) => {
  const b = req.body || {};
  const s = getSettings();
  if (b.clear === true) {
    db.prepare('UPDATE settings SET smtp_provider=?, smtp_host=?, smtp_port=?, smtp_secure=?, smtp_user=?, smtp_pass=?, smtp_from=?, smtp_last_test_at=?, smtp_last_test_ok=?, smtp_last_test_error=? WHERE id=1')
      .run('gmail', '', 587, 0, '', '', '', 0, 0, '');
    return res.json({ ok: true, configured: envSmtpConfigured(), source: envSmtpConfigured() ? 'env' : null });
  }
  const f = normalizeSmtpForm(b, s.smtp_pass);
  if (!f.host || !f.user || !f.pass) return res.status(400).json({ error: 'smtp_fields_required' });
  if (f.from && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.from)) return res.status(400).json({ error: 'invalid_from' });
  db.prepare('UPDATE settings SET smtp_provider=?, smtp_host=?, smtp_port=?, smtp_secure=?, smtp_user=?, smtp_pass=?, smtp_from=? WHERE id=1')
    .run(f.provider, f.host, f.port, f.secure ? 1 : 0, f.user, f.pass, f.from);
  const cfg = resolveSmtp();
  res.json({ ok: true, configured: !!cfg, source: cfg ? cfg.source : null });
});
// Test email: max 5 per hour per admin. Tests the form values when given
// (without saving them), otherwise the effective (saved/env) config.
const smtpTestHits = new Map();
function smtpTestAllowed(req) {
  const now = Date.now();
  const key = req.ip + ':' + (req.admin || '');
  const list = (smtpTestHits.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (list.length >= 5) return false;
  list.push(now); smtpTestHits.set(key, list); return true;
}
function translateSmtpError(e) {
  const msg = String((e && e.message) || '');
  const code = String((e && e.code) || '');
  const hay = code + ' ' + msg;
  if (code === 'EAUTH' || /Invalid login|authentication failed|535/i.test(msg)) return { code: 'auth_failed', message: 'تعذر تسجيل الدخول لخادم البريد — تحقق من اسم المستخدم وكلمة سر التطبيق. كلمة سر Gmail العادية لا تعمل؛ لازم كلمة سر تطبيق (App Password) من 16 حرف.' };
  if (/ETIMEDOUT|ESOCKETTIMEDOUT|timed out/i.test(hay)) return { code: 'timeout', message: 'انتهت المهلة أثناء الاتصال بخادم البريد — تحقق من اسم المضيف والمنفذ والاتصال بالإنترنت.' };
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNECTION|EHOSTUNREACH|ENETUNREACH/i.test(hay)) return { code: 'connection_failed', message: 'تعذر الاتصال بخادم البريد — تحقق من اسم المضيف والمنفذ.' };
  return { code: 'send_failed', message: 'تعذر إرسال الإيميل — ' + msg.slice(0, 160) };
}
app.post('/api/auth/smtp-test', requireAuth, async (req, res) => {
  const b = req.body || {};
  if (!smtpTestAllowed(req)) return res.status(429).json({ error: 'too_many_requests' });
  const settings = getSettings();
  const ownerEmail = String(settings.email || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return res.status(400).json({ error: 'no_owner_email' });
  let cfg = null; let testingForm = false;
  if (b.host !== undefined || b.user !== undefined || b.pass !== undefined) {
    testingForm = true;
    const f = normalizeSmtpForm(b, settings.smtp_pass);
    if (!f.host || !f.user || !f.pass) return res.status(400).json({ error: 'smtp_fields_required' });
    cfg = { ...f, source: 'form' };
  } else {
    cfg = resolveSmtp();
    if (!cfg) return res.status(503).json({ error: 'smtp_not_configured' });
  }
  const mailer = makeMailer(cfg);
  if (!mailer) return res.status(503).json({ error: 'smtp_not_configured' });
  const started = Date.now();
  try {
    await mailer.sendMail({
      from: cfg.from, to: ownerEmail,
      subject: 'رسالة اختبار — إعدادات البريد',
      text: 'دي رسالة اختبار من موقعك — إعدادات البريد شغالة، وإيميلات استرجاع كلمة المرور هتوصل على العنوان ده.',
      html: '<p>دي رسالة اختبار من موقعك — إعدادات البريد شغالة، وإيميلات استرجاع كلمة المرور هتوصل على العنوان ده.</p>',
    });
  } catch (e) {
    const err = translateSmtpError(e);
    if (!testingForm) {
      try { db.prepare('UPDATE settings SET smtp_last_test_at=?, smtp_last_test_ok=?, smtp_last_test_error=? WHERE id=1').run(Date.now(), 0, err.code); } catch {}
    }
    return res.status(400).json({ error: err.code, message: err.message });
  }
  if (!testingForm) {
    try { db.prepare('UPDATE settings SET smtp_last_test_at=?, smtp_last_test_ok=?, smtp_last_test_error=? WHERE id=1').run(Date.now(), 1, ''); } catch {}
  }
  res.json({ ok: true, to: ownerEmail, ms: Date.now() - started });
});

// ---------- admin API (all require auth) ----------
app.get('/api/admin', requireAuth, (req, res) => {
  const settings = stripSmtpSettings(getSettings());
  res.json({
    settings: { ...settings, theme_custom: safeJson(settings.theme_custom_json), languages: safeJson(settings.languages_json) },
    pages: db.prepare('SELECT * FROM pages ORDER BY sort_order, id').all(),
    blocks: db.prepare('SELECT * FROM blocks ORDER BY page_slug, sort_order, id').all()
      .map((b) => ({ ...b, content: safeJson(b.content_json) })),
    posts: db.prepare('SELECT * FROM blog_posts ORDER BY created_at DESC, id DESC').all(),
    submissions: db.prepare('SELECT * FROM form_submissions ORDER BY created_at DESC, id DESC').all(),
  });
});

app.get('/api/admin/stats', requireAuth, (req, res) => {
  const days = [7, 30, 90].includes(parseInt(req.query.days, 10)) ? parseInt(req.query.days, 10) : 30;
  const since = Date.now() - days * 24 * 3600 * 1000;
  const byKind = { human: 0, ai: 0, search: 0, bot: 0 };
  for (const r of db.prepare('SELECT kind, COUNT(*) c FROM visits WHERE created_at >= ? GROUP BY kind').all(since)) {
    if (byKind[r.kind] !== undefined) byKind[r.kind] = r.c;
  }
  const total = Object.values(byKind).reduce((a, b) => a + b, 0);
  const perDay = db.prepare(`
    SELECT strftime('%Y-%m-%d', created_at/1000, 'unixepoch') d,
      SUM(CASE WHEN kind='human' THEN 1 ELSE 0 END) human,
      SUM(CASE WHEN kind='ai' THEN 1 ELSE 0 END) ai,
      COUNT(*) total FROM visits WHERE created_at >= ? GROUP BY d ORDER BY d`).all(since);
  const countries = db.prepare(`
    SELECT country, COUNT(*) total,
      SUM(CASE WHEN kind='human' THEN 1 ELSE 0 END) human,
      SUM(CASE WHEN kind='ai' THEN 1 ELSE 0 END) ai
    FROM visits WHERE created_at >= ? GROUP BY country ORDER BY total DESC LIMIT 10`).all(since);
  const pages = db.prepare(`
    SELECT path, COUNT(*) total FROM visits WHERE created_at >= ? AND kind='human'
    GROUP BY path ORDER BY total DESC LIMIT 10`).all(since);
  const aiBots = db.prepare(`
    SELECT bot_name, COUNT(*) total FROM visits WHERE created_at >= ? AND kind='ai'
    GROUP BY bot_name ORDER BY total DESC LIMIT 10`).all(since);
  // Traffic sources: only rows recorded after referrer tracking started (referer NOT NULL).
  // '' = direct visit (typed the URL / bookmark); internal navigation is stored as NULL and excluded.
  function refererLabel(host) {
    if (host.startsWith('google.')) return 'جوجل';
    if (host.startsWith('facebook.') || host === 'fb.com') return 'فيسبوك';
    if (host.startsWith('linkedin.')) return 'لينكدإن';
    if (host.startsWith('bing.')) return 'بينج';
    if (host.startsWith('duckduckgo.')) return 'دك دك جو';
    if (host.startsWith('youtube.')) return 'يوتيوب';
    if (host === 'x.com' || host.startsWith('twitter.')) return 'إكس (تويتر)';
    if (host.startsWith('instagram.')) return 'إنستجرام';
    if (host.startsWith('tiktok.')) return 'تيك توك';
    if (host.startsWith('yandex.')) return 'ياندكس';
    if (host.startsWith('baidu.')) return 'بايدو';
    return host;
  }
  const refRows = db.prepare(`
    SELECT referer, COUNT(*) total FROM visits
    WHERE created_at >= ? AND referer IS NOT NULL AND referer != ''
    GROUP BY referer ORDER BY total DESC LIMIT 10`).all(since);
  const directRow = db.prepare(`SELECT COUNT(*) c FROM visits WHERE created_at >= ? AND referer = ''`).get(since);
  const referers = (directRow && directRow.c > 0 ? [{ label: 'مباشر', total: directRow.c }] : [])
    .concat(refRows.map((r) => ({ label: refererLabel(r.referer), total: r.total })));
  res.json({ days, total, byKind, perDay, countries, pages, aiBots, referers });
});

// ---------- personal page ("صفحتي"): news feed (RSS/Atom), sources, prefs, scholarships ----------
const FEED_CATEGORIES = { ai: 'الذكاء الاصطناعي', tech: 'التكنولوجيا' };
const FEED_KEEP = 15; // keep only the newest 15 topics in history
async function refreshFeed() {
  const sources = db.prepare('SELECT * FROM feed_sources WHERE enabled=1 ORDER BY id').all();
  const errors = {};
  const results = await Promise.allSettled(sources.map(async (s) => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
    try {
      const r = await fetch(s.url, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return parseFeedXml(await r.text(), s);
    } catch (e) { errors[s.name] = String((e && e.message) || e).slice(0, 80); return []; }
    finally { clearTimeout(t); }
  }));
  const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .sort((a, b) => b.date - a.date).slice(0, 50);
  // store in DB (dedupe by link) and keep only the newest 15 topics
  const now = Date.now();
  const srcByName = new Map(sources.map((s) => [s.name, s]));
  const insItem = db.prepare('INSERT OR IGNORE INTO feed_items (source_id, source_name, category, title, link, date, fetched_at) VALUES (?,?,?,?,?,?,?)');
  for (const it of items) {
    const s = srcByName.get(it.source);
    insItem.run(s ? s.id : 0, it.source, it.category, it.title, it.link, it.date || 0, now);
  }
  db.prepare(`DELETE FROM feed_items WHERE id NOT IN (SELECT id FROM feed_items ORDER BY date DESC, fetched_at DESC, id DESC LIMIT ${FEED_KEEP})`).run();
  feedCache = { at: now, items, errors };
  return feedCache;
}
function readFeedFromDb() {
  const prefs = getFeedPrefs();
  const rows = db.prepare(`
    SELECT fi.source_name AS source, fi.category, fi.title, fi.link, fi.date, fs.enabled
    FROM feed_items fi LEFT JOIN feed_sources fs ON fs.id = fi.source_id
    ORDER BY fi.date DESC, fi.fetched_at DESC, fi.id DESC`).all();
  const items = rows.filter((it) => it.enabled !== 0 && !prefs.hiddenCategories.includes(it.category))
    .map(({ source, category, title, link, date }) => ({ source, category, title, link, date }));
  const fetchedAt = db.prepare('SELECT MAX(fetched_at) m FROM feed_items').get().m || 0;
  return { items, fetchedAt, errors: feedCache.errors };
}
async function loadFeed(force) {
  if (force) await refreshFeed();
  else if (!db.prepare('SELECT COUNT(*) c FROM feed_items').get().c) await refreshFeed();
  return readFeedFromDb();
}

// ---------- BBC audio player: 6 Minute English + The English We Speak (podcast RSS) ----------
const AUDIO_PROGRAMMES = {
  '6me': { name: '6 Minute English', level: 'B1–B2', feed: 'https://podcasts.files.bbci.co.uk/p02pc9tn.rss' },
  'tews': { name: 'The English We Speak', level: 'B1–B2', feed: 'https://podcasts.files.bbci.co.uk/p02pc9zn.rss' },
};
const AUDIO_KEEP = 40; // newest 40 episodes per programme
function parsePodcastXml(xml, prog) {
  const eps = [];
  const blocks = String(xml || '').match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  for (const b of blocks.slice(0, 40)) {
    const tag = (name) => { const m = b.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i')); return m ? stripTags(m[1]) : ''; };
    const title = tag('title');
    const enc = b.match(/<enclosure[^>]*url=["']([^"']+)["']/i);
    let audio = enc ? enc[1].trim() : '';
    if (audio.startsWith('http://')) audio = 'https://' + audio.slice(7); // https page: avoid mixed content
    audio = audio.replace('/proto/http/', '/proto/https/'); // keep the whole redirect chain on https, or the player shows 0:00
    const page = tag('link');
    const durRaw = tag('itunes:duration');
    let dur = 0;
    if (/^\d+$/.test(durRaw)) dur = parseInt(durRaw, 10);
    else if (/^\d+:\d{2}(:\d{2})?$/.test(durRaw)) { const p = durRaw.split(':').map(Number); dur = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; }
    const date = Date.parse(tag('pubDate') || '') || 0;
    if (title && audio) eps.push({ programme: prog, title: title.slice(0, 200), audio_url: audio.slice(0, 500), page_url: page.slice(0, 500), duration: dur, date });
  }
  return eps;
}
async function refreshAudio() {
  const now = Date.now();
  const selectedAudio = new Set(loadLessonProgrammes());
  const results = await Promise.allSettled(Object.entries(AUDIO_PROGRAMMES).filter(([prog]) => selectedAudio.has(prog)).map(async ([prog, meta]) => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
    try {
      const r = await fetch(meta.feed, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)', accept: 'application/rss+xml, application/xml, text/xml' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return parsePodcastXml(await r.text(), prog);
    } catch (e) { return []; }
    finally { clearTimeout(t); }
  }));
  const eps = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const ins = db.prepare('INSERT OR IGNORE INTO audio_episodes (programme, title, audio_url, page_url, duration, date, fetched_at) VALUES (?,?,?,?,?,?,?)');
  for (const e of eps) ins.run(e.programme, e.title, e.audio_url, e.page_url, e.duration, e.date, now);
  for (const prog of Object.keys(AUDIO_PROGRAMMES)) {
    db.prepare(`DELETE FROM audio_episodes WHERE programme=? AND id NOT IN (SELECT id FROM audio_episodes WHERE programme=? ORDER BY date DESC, fetched_at DESC, id DESC LIMIT ${AUDIO_KEEP})`).run(prog, prog);
  }
  try {
    fs.mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
    const keep = new Set(db.prepare('SELECT audio_url FROM audio_episodes').all().map((r) => { const mm = /\/vpid\/([a-z0-9]+)\.mp3/i.exec(r.audio_url || ''); return mm ? mm[1] : ''; }).filter(Boolean));
    for (const f of fs.readdirSync(AUDIO_CACHE_DIR)) {
      const mm = /^([a-z0-9]+)-([a-z0-9]+)\.mp3$/i.exec(f);
      if (mm && !keep.has(mm[2])) { try { fs.unlinkSync(path.join(AUDIO_CACHE_DIR, f)); } catch {} }
    }
  } catch {}
  return eps.length;
}

// ---------- audio proxy: serve BBC MP3s from this server so the browser plays them ----------
// The BBC file comes back with Content-Disposition: attachment, so Chrome treats the direct
// link as a download (player stays 0:00, no sound). The proxy re-serves it as plain
// audio/mpeg with Range support. Access uses a short-lived token in the query string because
// an <audio> element cannot send the Bearer header (logVisit skips /api/ paths, so the
// token is never written to the visits log).
const AUDIO_CACHE_DIR = path.join(DATA_DIR, 'audio-cache');
const audioInflight = new Map();
function audioProxyUrl(ep) {
  const m = /\/vpid\/([a-z0-9]+)\.mp3/i.exec(ep.audio_url || '');
  return m ? `/api/audio/${ep.programme}/${m[1]}.mp3` : ep.audio_url;
}
app.get('/api/audio/:prog/:file', async (req, res) => {
  const t = String(req.query.t || '');
  const tok = t ? db.prepare('SELECT * FROM audio_tokens WHERE token=?').get(t) : null;
  if (!tok || tok.expires_at < Date.now()) return res.status(401).json({ error: 'login_required' });
  const prog = req.params.prog;
  const m = /^([a-z0-9]+)\.mp3$/i.exec(req.params.file || '');
  if (!AUDIO_PROGRAMMES[prog] || !m) return res.status(404).end();
  if (!loadLessonProgrammes().includes(prog)) return res.status(404).end();
  const vpid = m[1];
  const row = db.prepare('SELECT audio_url FROM audio_episodes WHERE programme=? AND audio_url LIKE ?').get(prog, '%/vpid/' + vpid + '.mp3');
  if (!row) return res.status(404).end();
  fs.mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
  const file = path.join(AUDIO_CACHE_DIR, prog + '-' + vpid + '.mp3');
  if (!fs.existsSync(file)) {
    let p = audioInflight.get(file);
    if (!p) {
      p = (async () => {
        const c = new AbortController(); const t2 = setTimeout(() => c.abort(), 30000);
        try {
          const r = await fetch(row.audio_url, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)' } });
          if (!r.ok || !(r.headers.get('content-type') || '').includes('audio')) throw new Error('HTTP ' + r.status);
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length < 10000) throw new Error('audio too small');
          const tmp = file + '.tmp-' + process.pid;
          fs.writeFileSync(tmp, buf);
          fs.renameSync(tmp, file);
        } finally { clearTimeout(t2); audioInflight.delete(file); }
      })();
      audioInflight.set(file, p);
    }
    try { await p; } catch (e) { return res.status(502).json({ error: 'audio_fetch_failed' }); }
  }
  const total = fs.statSync(file).size;
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const range = req.headers.range;
  if (range) {
    const rm = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (rm) {
      let start = rm[1] ? parseInt(rm[1], 10) : 0;
      let end = rm[2] ? parseInt(rm[2], 10) : total - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) { res.status(416).setHeader('Content-Range', 'bytes */' + total).end(); return; }
      end = Math.min(end, total - 1);
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${total}`).setHeader('Content-Length', end - start + 1);
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
  }
  res.setHeader('Content-Length', total);
  fs.createReadStream(file).pipe(res);
});
app.get('/api/admin/audio', requireAuth, async (req, res) => {
  if (!db.prepare('SELECT COUNT(*) c FROM audio_episodes').get().c) await refreshAudio().catch(() => {});
  const episodes = db.prepare('SELECT * FROM audio_episodes ORDER BY programme, date DESC, fetched_at DESC, id DESC').all();
  const audioProgs = Object.keys(AUDIO_PROGRAMMES).filter((p) => loadLessonProgrammes().includes(p));
  const byProg = {};
  for (const prog of audioProgs) byProg[prog] = episodes.filter((e) => e.programme === prog).slice(0, 30).map((e) => ({ ...e, audio_url: audioProxyUrl(e) }));
  const fetchedAt = db.prepare('SELECT MAX(fetched_at) m FROM audio_episodes').get().m || 0;
  const token = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO audio_tokens (token, expires_at) VALUES (?,?)').run(token, Date.now() + 60 * 60 * 1000);
  db.prepare('DELETE FROM audio_tokens WHERE expires_at < ?').run(Date.now());
  res.json({ programmes: Object.fromEntries(audioProgs.map((p) => [p, AUDIO_PROGRAMMES[p]])), episodes: byProg, fetchedAt, audioToken: token });
});
// ---------- episode transcripts: spoken sentences as text under the player ----------
// BBC Learning English episode pages carry the full transcript in the HTML (after a
// <strong>TRANSCRIPT</strong> marker). The episode's programmes page links to its
// Learning English page, so fetching is two requests, cached in audio_episodes.
function cleanTranscriptPara(raw) {
  let t = String(raw || '');
  t = t.replace(/<strong>([^<]*?)<br\s*\/?>([^<]*?)<\/strong>/gi, '<strong>$1$2</strong><br/>');
  t = t.replace(/<strong>([^<]+)<\/strong>(?:\s|&nbsp;)*<br\s*\/?>/gi, '$1: ');
  t = t.replace(/^<strong>([^<]+)<\/strong>\s*/i, '$1: ');
  t = t.replace(/<br\s*\/?>/gi, '\n');
  t = t.replace(/<[^>]+>/g, '');
  t = decodeEnt(t).replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
    .replace(/&rsquo;/g, "'").replace(/&lsquo;/g, "'").replace(/&rdquo;/g, '"').replace(/&ldquo;/g, '"').replace(/&hellip;/g, '…');
  return t.split('\n').map((ln) => ln.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n').trim();
}
function parseTranscript(html) {
  const mk = String(html || '').search(/<strong[^>]*>TRANSCRIPT<\/strong>/i);
  if (mk < 0) return null;
  const after = html.slice(mk);
  const endP = after.indexOf('</p>');
  if (endP < 0) return null;
  let body = after.slice(endP + 4);
  const h3 = body.search(/<h3[\s>]/i);
  if (h3 >= 0) body = body.slice(0, h3); // transcript section ends at the next heading
  const paras = [];
  const re = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(body)) && paras.length < 60) {
    const raw = m[1];
    const hasLink = /<a[\s>]/.test(raw);
    const t = cleanTranscriptPara(raw);
    if (!t) continue; // image/link-only paragraph (worksheet, next-episode art): skip
    if (hasLink && t.length < 300) break; // short linked text = promo/nav, transcript ends here
    if (/^next$/i.test(t)) continue; // nav label
    paras.push(t);
  }
  const out = paras.join('\n\n');
  if (out.length < 200) return null;
  return out.slice(0, 15000);
}
const LE_SLUGS = { '6me': '6-minute-english', 'tews': 'the-english-we-speak' };
function leUrlFromDate(prog, dateMs) {
  const d = new Date(Number(dateMs));
  const yy = String(d.getUTCFullYear()).slice(2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return 'https://www.bbc.co.uk/learningenglish/english/features/' + LE_SLUGS[prog] + '_' + d.getUTCFullYear() + '/ep-' + yy + mm + dd;
}
function normTitle(s) {
  return String(s || '').toLowerCase().replace(/&amp;/g, '&').replace(/[^a-z0-9]+/g, ' ').trim();
}
function lePageMatches(html, epTitle) {
  const m = String(html || '').match(/<title>([^<]*)<\/title>/i);
  if (!m) return false;
  const pageEp = (m[1].split('/').pop() || '').trim();
  const a = normTitle(pageEp);
  const b = normTitle(epTitle).replace(/^(the english we speak|6 minute english|beating speaking anxiety)\s+/, '');
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}
async function fetchTranscript(ep) {
  if (ep.transcript) return ep.transcript;
  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)' };
  async function tryLe(url, skipTitleCheck) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const html = await r.text();
    if (!skipTitleCheck && !lePageMatches(html, ep.title)) return null;
    const t = parseTranscript(html);
    if (t) db.prepare('UPDATE audio_episodes SET transcript=? WHERE id=?').run(t, ep.id);
    return t;
  }
  // 1) the lesson page URL is the air date: ep-YYMMDD — try it first
  const dateUrl = (LE_SLUGS[ep.programme] && ep.date) ? leUrlFromDate(ep.programme, ep.date) : null;
  if (dateUrl) {
    try { const t0 = await tryLe(dateUrl, false); if (t0) return t0; } catch { /* fall through */ }
  }
  // 2) programmes page -> try every lesson link there until one matches this episode
  try {
    const r1 = await fetch(ep.page_url, { headers, signal: AbortSignal.timeout(10000) });
    if (!r1.ok) return null;
    const html1 = await r1.text();
    const all = [...html1.matchAll(/https:\/\/www\.bbc\.co\.uk\/learningenglish\/english\/features\/[A-Za-z0-9\-_\/]+/gi)].map(x => x[0]);
    const near = html1.match(/transcript[^<]{0,200}?(https:\/\/www\.bbc\.co\.uk\/learningenglish\/english\/features\/[A-Za-z0-9\-_\/]+)/i);
    const urls = [...new Set([near && near[1], ...all].filter(Boolean))].slice(0, 4);
    for (const u of urls) {
      // programmes page linking the same URL as the date-built one = BBC itself
      // says this is the episode's lesson page (even if renamed) — trust it
      try { const t = await tryLe(u, u === dateUrl); if (t) return t; } catch { /* try next link */ }
    }
    return null;
  } catch { return null; }
}
app.get('/api/admin/audio-transcript', requireAuth, async (req, res) => {
  const prog = req.query.prog;
  const vpid = String(req.query.vpid || '');
  if (!AUDIO_PROGRAMMES[prog] || !/^[a-z0-9]+$/i.test(vpid)) return res.status(400).json({ error: 'bad_request' });
  if (!loadLessonProgrammes().includes(prog)) return res.status(400).json({ error: 'bad_request' });
  const ep = db.prepare('SELECT * FROM audio_episodes WHERE programme=? AND audio_url LIKE ?').get(prog, '%/vpid/' + vpid + '.mp3');
  if (!ep) return res.status(404).json({ error: 'not_found' });
  const t = await fetchTranscript(ep);
  res.json({ transcript: t || null });
});



// ---------- study log: durable history of finished lessons + listened episodes ----------
function normDay(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : new Date().toISOString().slice(0, 10);
}
app.post('/api/admin/study-log', requireAuth, (req, res) => {
  const b = req.body || {};
  const kind = b.kind === 'episode' ? 'episode' : 'lesson';
  const ref = String(b.ref || '').trim().slice(0, 500);
  const title = String(b.title || '').trim().slice(0, 200);
  const programme = String(b.programme || '').trim().slice(0, 60);
  const day = normDay(b.day);
  if (!ref) return res.status(400).json({ error: 'missing_ref' });
  db.prepare('INSERT OR IGNORE INTO study_log (kind, ref, title, programme, day, completed_at) VALUES (?,?,?,?,?,?)').run(kind, ref, title, programme, day, Date.now());
  res.json({ ok: true });
});
app.post('/api/admin/study-log/delete', requireAuth, (req, res) => {
  const b = req.body || {};
  const ref = String(b.ref || '').trim().slice(0, 500);
  const day = normDay(b.day);
  if (!ref) return res.status(400).json({ error: 'missing' });
  db.prepare('DELETE FROM study_log WHERE ref=? AND day=?').run(ref, day);
  res.json({ ok: true });
});
app.get('/api/admin/study-log', requireAuth, (req, res) => {
  const days = Math.min(90, Math.max(1, parseInt(req.query.days || '30', 10) || 30));
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const rows = db.prepare('SELECT * FROM study_log WHERE day>=? ORDER BY day DESC, completed_at DESC LIMIT 200').all(since);
  const perDayMap = {};
  for (const r of rows) { const d = perDayMap[r.day] || (perDayMap[r.day] = { day: r.day, lessons: 0, episodes: 0 }); if (r.kind === 'episode') d.episodes++; else d.lessons++; }
  const perDay = [];
  for (let i = days - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); perDay.push(perDayMap[d] || { day: d, lessons: 0, episodes: 0 }); }
  const byProg = {};
  for (const r of rows) { const k = r.programme || 'عام'; byProg[k] = (byProg[k] || 0) + 1; }
  const daySet = new Set(Object.keys(perDayMap));
  let streak = 0;
  let cur = new Date();
  if (!daySet.has(cur.toISOString().slice(0, 10))) cur = new Date(Date.now() - 864e5);
  while (daySet.has(cur.toISOString().slice(0, 10))) { streak++; cur = new Date(cur.getTime() - 864e5); }
  const totals = db.prepare('SELECT kind, COUNT(*) c FROM study_log GROUP BY kind').all();
  const total = { lessons: 0, episodes: 0 };
  for (const t of totals) total[t.kind === 'episode' ? 'episodes' : 'lessons'] = t.c;
  const weekSince = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const week = rows.filter((r) => r.day >= weekSince).length;
  res.json({ rows: rows.slice(0, 50), perDay, byProg, streak, total, week, days });
});

// ---------- lesson episodes: one single episode per series programme (not the series index) ----------
const LESSON_PROGRAMMES = {
  'pronunciation': 'https://feeds.bbci.co.uk/learningenglish/english/features/pronunciation/rss',
  'lingohack': 'https://feeds.bbci.co.uk/learningenglish/english/features/lingohack/rss',
  'english-at-work': 'https://feeds.bbci.co.uk/learningenglish/english/features/english-at-work/rss',
  'english-at-university': 'https://feeds.bbci.co.uk/learningenglish/english/features/english-at-university/rss',
  'learning-english-from-the-news_2026': 'https://feeds.bbci.co.uk/learningenglish/english/features/learning-english-from-the-news_2026/rss',
};
// All pickable English-lesson programmes: the 5 lesson RSS feeds above + the 2
// audio podcast programmes. The dashboard picker stores the selection in
// settings.lesson_programmes_json; '' (never set) = everything (fresh installs
// and the current setup). 'general' is a client-side pseudo-programme for
// lesson links that belong to no feed (courses, skills hub) — the server
// ignores it when fetching.
const LESSON_PROGRAMME_META = [
  { id: '6me', name: '6 Minute English', kind: 'audio' },
  { id: 'tews', name: 'The English We Speak', kind: 'audio' },
  { id: 'pronunciation', name: 'Pronunciation Workshop', kind: 'lesson' },
  { id: 'lingohack', name: 'LingoHack', kind: 'lesson' },
  { id: 'english-at-work', name: 'English at Work', kind: 'lesson' },
  { id: 'english-at-university', name: 'English at University', kind: 'lesson' },
  { id: 'learning-english-from-the-news_2026', name: 'Learning English from the News', kind: 'lesson' },
];
const LESSON_PROGRAMME_IDS = LESSON_PROGRAMME_META.map((p) => p.id);
function loadLessonProgrammes() {
  const row = getSettings();
  const raw = String(row.lesson_programmes_json || '').trim();
  if (!raw) return [...LESSON_PROGRAMME_IDS];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [...LESSON_PROGRAMME_IDS];
    return arr.filter((x) => LESSON_PROGRAMME_IDS.includes(x) || x === 'general');
  } catch { return [...LESSON_PROGRAMME_IDS]; }
}
async function refreshLessonEpisodes() {
  const now = Date.now();
  const selectedLessons = new Set(loadLessonProgrammes());
  const results = await Promise.allSettled(Object.entries(LESSON_PROGRAMMES).filter(([prog]) => selectedLessons.has(prog)).map(async ([prog, url]) => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
    try {
      const r = await fetch(url, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)', accept: 'application/rss+xml, application/xml, text/xml' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return parseFeedXml(await r.text(), { name: prog, category: 'tech' });
    } catch (e) { return []; }
    finally { clearTimeout(t); }
  }));
  const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const ins = db.prepare('INSERT OR IGNORE INTO lesson_episodes (programme, title, link, date, fetched_at) VALUES (?,?,?,?,?)');
  for (const it of items) ins.run(it.source, it.title, it.link, it.date || 0, now);
  for (const prog of Object.keys(LESSON_PROGRAMMES)) {
    db.prepare(`DELETE FROM lesson_episodes WHERE programme=? AND id NOT IN (SELECT id FROM lesson_episodes WHERE programme=? ORDER BY fetched_at DESC, id ASC LIMIT 10)`).run(prog, prog); // feeds carry no dates: newest batch first, feed order within a batch
  }
  return items.length;
}
app.get('/api/admin/lesson-episodes', requireAuth, async (req, res) => {
  if (!db.prepare('SELECT COUNT(*) c FROM lesson_episodes').get().c) await refreshLessonEpisodes().catch(() => {});
  const rows = db.prepare('SELECT * FROM lesson_episodes ORDER BY programme, fetched_at DESC, id ASC').all();
  const selected = loadLessonProgrammes();
  const out = {};
  for (const prog of Object.keys(LESSON_PROGRAMMES)) {
    if (!selected.includes(prog)) continue;
    out[prog] = rows.filter((r) => r.programme === prog).slice(0, 10);
  }
  res.json({ programmes: out });
});
// Lesson programme picker (dashboard): which BBC programmes show up in
// "صفحتي" lessons + audio. Stored per install in settings.
app.get('/api/admin/lesson-programmes', requireAuth, (req, res) => {
  const row = getSettings();
  const customized = String(row.lesson_programmes_json || '').trim() !== '';
  res.json({ programmes: LESSON_PROGRAMME_META, selected: loadLessonProgrammes(), customized });
});
app.post('/api/admin/lesson-programmes', requireAuth, (req, res) => {
  const b = req.body || {};
  const list = Array.isArray(b.programmes) ? b.programmes : [];
  const selected = [...new Set(list.map((x) => String(x || '').trim()).filter((x) => LESSON_PROGRAMME_IDS.includes(x) || x === 'general'))];
  db.prepare('UPDATE settings SET lesson_programmes_json=? WHERE id=1').run(JSON.stringify(selected));
  res.json({ ok: true, selected });
});

// ---------- daily jobs: refresh news + check scholarship links ----------
async function checkScholarshipLinks() {
  const rows = db.prepare('SELECT id, link FROM scholarships WHERE link != ?').all('');
  const now = Date.now();
  const upd = db.prepare('UPDATE scholarships SET link_status=?, link_checked_at=? WHERE id=?');
  for (const r of rows) {
    let status = 'unknown';
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
      const resp = await fetch(r.link, { signal: c.signal, method: 'GET', redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)' } });
      if (resp.status < 400) status = 'ok';
      else if (resp.status === 403 || resp.status === 429) status = 'blocked';
      else if (resp.status === 404 || resp.status === 410) status = 'dead';
      else status = 'unknown';
      clearTimeout(t);
    } catch { status = 'unknown'; }
    upd.run(status, now, r.id);
  }
}
let feedCache = { at: 0, items: [], errors: {} }; // last refresh errors only; items now live in feed_items
function decodeEnt(s) {
  return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCharCode(+n); } catch { return ''; } });
}
function stripTags(s) { return decodeEnt(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
function parseFeedXml(xml, source) {
  const items = [];
  const blocks = String(xml || '').match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) || [];
  for (const b of blocks.slice(0, 15)) {
    const tag = (name) => { const m = b.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i')); return m ? stripTags(m[1]) : ''; };
    const title = tag('title');
    let link = tag('link');
    if (!link) { const m = b.match(/<link[^>]*href=["']([^"']+)["']/i); if (m) link = m[1].trim(); }
    const date = Date.parse(tag('pubDate') || tag('updated') || tag('published') || '') || 0;
    if (title && link) items.push({ source: source.name, category: source.category, title: title.slice(0, 200), link: link.slice(0, 500), date });
  }
  return items;
}
function getFeedPrefs() {
  const row = getSettings();
  const p = safeJson(row.feed_prefs_json);
  return { hiddenCategories: Array.isArray(p.hiddenCategories) ? p.hiddenCategories.filter((c) => FEED_CATEGORIES[c]) : [] };
}
app.get('/api/admin/feed', requireAuth, async (req, res) => {
  const cache = await loadFeed(req.query.refresh === '1');
  const prefs = getFeedPrefs();
  const sources = db.prepare('SELECT * FROM feed_sources ORDER BY category, id').all();
  const items = cache.items.filter((it) => !prefs.hiddenCategories.includes(it.category));
  res.json({ items, fetchedAt: cache.fetchedAt, errors: cache.errors, sources, hiddenCategories: prefs.hiddenCategories, categories: FEED_CATEGORIES });
});
app.post('/api/admin/feed-sources', requireAuth, async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 100);
  const url = String(b.url || '').trim().slice(0, 500);
  const category = FEED_CATEGORIES[b.category] ? b.category : 'tech';
  if (!name || !/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'invalid_source' });
  if (db.prepare('SELECT id FROM feed_sources WHERE url=?').get(url)) return res.status(400).json({ error: 'duplicate_source' });
  // Validate: the URL must answer with a parseable RSS/Atom feed (at least one item).
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
    let text = '';
    try {
      const r = await fetch(url, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-website-feed/1.0)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      text = await r.text();
    } finally { clearTimeout(t); }
    if (!parseFeedXml(text, { name, category }).length) return res.status(400).json({ error: 'feed_no_items' });
  } catch { return res.status(400).json({ error: 'feed_unreachable' }); }
  const r = db.prepare('INSERT INTO feed_sources (name,url,category,enabled,created_at) VALUES (?,?,?,1,?)').run(name, url, category, Date.now());
  feedCache.at = 0; // force refetch so the new source appears
  res.json({ ok: true, id: r.lastInsertRowid });
});
app.post('/api/admin/feed-sources/:id/toggle', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM feed_sources WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.prepare('UPDATE feed_sources SET enabled=? WHERE id=?').run(row.enabled ? 0 : 1, row.id);
  feedCache.at = 0;
  res.json({ ok: true, enabled: row.enabled ? 0 : 1 });
});
app.delete('/api/admin/feed-sources/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM feed_sources WHERE id=?').run(req.params.id);
  feedCache.at = 0;
  res.json({ ok: true });
});
app.post('/api/admin/feed-prefs', requireAuth, (req, res) => {
  const b = req.body || {};
  const hidden = (Array.isArray(b.hiddenCategories) ? b.hiddenCategories : []).filter((c) => FEED_CATEGORIES[c]);
  db.prepare('UPDATE settings SET feed_prefs_json=? WHERE id=1').run(JSON.stringify({ hiddenCategories: hidden }));
  res.json({ ok: true, hiddenCategories: hidden });
});
const clamp15 = (v, dflt) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : dflt; };
// ---------- student profile + scholarship matching ----------
const STUDENT_PROFILE_DEFAULT = { grade_pct: 0, stem: false, age: 0, nationality: '', ielts: false, ielts_ready: false, budget_egp: 0, fields: [] }; // fill in your own profile from the dashboard data
function loadStudentProfile() {
  try {
    const row = db.prepare('SELECT student_profile_json FROM settings WHERE id=1').get();
    const p = JSON.parse((row && row.student_profile_json) || '{}');
    return { ...STUDENT_PROFILE_DEFAULT, ...p };
  } catch { return STUDENT_PROFILE_DEFAULT; }
}
function fmtEgp(n) { return Number(n || 0).toLocaleString('en-US') + ' جنيه'; }
function matchScholarship(s, profile) {
  const hard = [], soft = [];
  if ((s.min_grade || 0) > 0 && profile.grade_pct < s.min_grade) hard.push(`التقدير المطلوب ${s.min_grade}% على الأقل — تقديرك ${profile.grade_pct}%`);
  if ((s.max_age || 0) > 0 && profile.age > s.max_age) hard.push(`السن الأقصى ${s.max_age} سنة — عمرك ${profile.age}`);
  if (s.needs_stem && !profile.stem) hard.push('تتطلب مؤهلاً هندسياً أو علمياً سابقاً');
  if (String(s.blocked_reason || '').trim()) hard.push(s.blocked_reason);
  const sf = String(s.fields || '').toLowerCase();
  if (sf && sf !== 'all' && !profile.fields.some((f) => sf.includes(f))) hard.push('المجالات المتاحة لا تشمل تخصصك (ذكاء اصطناعي / علوم حاسب / أتمتة / نظم أعمال)');
  const lr = String(s.lang_req || '').trim();
  if (lr) {
    // The owner's English certificate decides whether the language requirement
    // is still an open issue (IELTS satisfies it; Duolingo/other may not).
    const cert = String(profile.cert || (profile.ielts ? 'ielts' : 'none')).toLowerCase();
    const reqNum = (lr.match(/(\d+(?:\.\d+)?)/) || [])[1];
    const scoreNum = parseFloat(profile.cert_score);
    const wants = (w) => lr.toLowerCase().includes(w);
    if (cert === 'ielts') {
      if (wants('ielts') && reqNum && Number.isFinite(scoreNum) && scoreNum < parseFloat(reqNum)) soft.push(`تحتاج إثبات إنجليزية (${s.lang_req}) — درجتك الحالية ${profile.cert_score} أقل من المطلوب`);
    } else if (cert === 'duolingo') {
      if (wants('duolingo') && reqNum && Number.isFinite(scoreNum) && scoreNum < parseFloat(reqNum)) soft.push(`تحتاج إثبات إنجليزية (${s.lang_req}) — درجتك الحالية ${profile.cert_score} أقل من المطلوب`);
      else if (!wants('duolingo')) soft.push(`تحتاج إثبات إنجليزية (${s.lang_req}) — شهادتك Duolingo وقد لا تُقبل؛ تأكد من الجهة`);
    } else if (cert === 'other') {
      soft.push(`تحتاج إثبات إنجليزية (${s.lang_req}) — لديك شهادة أخرى؛ تأكد من قبولها`);
    } else {
      soft.push('تحتاج إثبات إنجليزية (' + s.lang_req + ') — لا تملك شهادة حالياً');
    }
  }
  if (s.funding_type === 'self' && (s.cost_egp || 0) > profile.budget_egp) soft.push(`التكلفة التقديرية ${fmtEgp(s.cost_egp)} — فوق ميزانيتك (${fmtEgp(profile.budget_egp)})، والفرق يغطيه العمل الجزئي`);
  if (String(s.test_req || '').trim()) soft.push('يتطلب اختباراً لم تجتزْه بعد (' + s.test_req + ')');
  return { status: hard.length ? 'no' : soft.length ? 'partial' : 'match', reasons: [...hard, ...soft] };
}
// ---------- student profile (dashboard-editable; drives scholarship matching) ----------
const PROFILE_FIELDS = ['ai', 'cs', 'automation', 'business'];
const PROFILE_CERTS = ['none', 'duolingo', 'ielts', 'other'];
function numIn(v, cur, min, max) { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : cur; }
app.get('/api/admin/student-profile', requireAuth, (req, res) => { res.json(loadStudentProfile()); });
app.post('/api/admin/student-profile', requireAuth, (req, res) => {
  const b = req.body || {};
  const cur = loadStudentProfile();
  const fieldsRaw = Array.isArray(b.fields) ? b.fields : [];
  const fields = [...new Set(fieldsRaw.map((f) => {
    const v = String(f || '').trim().toLowerCase();
    if (v === 'business-systems' || v === 'business-dev' || v === 'business_development' || v === 'businessdevelopment') return 'business';
    return v;
  }).filter((f) => PROFILE_FIELDS.includes(f)))];
  const cert = PROFILE_CERTS.includes(String(b.cert || '').trim().toLowerCase()) ? String(b.cert).trim().toLowerCase() : (cur.cert || 'none');
  const profile = {
    ...cur, // preserves extra stored keys (nationality, savings, countries, ...)
    grade_pct: numIn(b.grade_pct, cur.grade_pct, 0, 100),
    age: numIn(b.age, cur.age, 0, 120),
    budget_egp: Math.max(0, parseInt(b.budget_egp, 10) || cur.budget_egp || 0),
    fields,
    stem: b.stem === true || b.stem === 1 || b.stem === '1' || b.stem === 'on',
    cert,
    cert_score: String(b.cert_score || '').trim().slice(0, 50),
    ielts: cert === 'ielts',
    ielts_ready: cert !== 'none',
  };
  db.prepare('UPDATE settings SET student_profile_json=? WHERE id=1').run(JSON.stringify(profile));
  res.json(profile);
});
app.get('/api/admin/scholarships', requireAuth, (req, res) => {
  const profile = loadStudentProfile();
  const rows = db.prepare('SELECT * FROM scholarships ORDER BY sort_order, id').all();
  res.json(rows.map((r) => ({ ...r, match: matchScholarship(r, profile) })));
});
app.post('/api/admin/scholarships', requireAuth, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 200);
  if (!title) return res.status(400).json({ error: 'title_required' });
  const r = db.prepare(`INSERT INTO scholarships (title,provider,description,deadline,link,importance,suitability,suitability_note,funding_type,country,status,min_grade,max_age,needs_stem,lang_req,fields,cost_egp,blocked_reason,test_req,visible,sort_order,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`).run(
    title, String(b.provider || '').trim().slice(0, 100), String(b.description || '').trim().slice(0, 1000),
    String(b.deadline || '').trim().slice(0, 100), String(b.link || '').trim().slice(0, 500),
    clamp15(b.importance, 3), clamp15(b.suitability, 3), String(b.suitability_note || '').trim().slice(0, 500),
    ['full', 'partial', 'self'].includes(b.funding_type) ? b.funding_type : 'full',
    String(b.country || '').trim().slice(0, 100), ['open', 'upcoming', 'closed'].includes(b.status) ? b.status : 'open',
    parseInt(b.min_grade, 10) || 0, parseInt(b.max_age, 10) || 0, b.needs_stem ? 1 : 0,
    String(b.lang_req || '').trim().slice(0, 200), String(b.fields || '').trim().slice(0, 200),
    parseInt(b.cost_egp, 10) || 0,
    String(b.blocked_reason || '').trim().slice(0, 300), String(b.test_req || '').trim().slice(0, 200),
    parseInt(b.sort_order, 10) || 0, Date.now());
  res.json({ ok: true, id: r.lastInsertRowid });
});
app.put('/api/admin/scholarships/:id', requireAuth, (req, res) => {
  const b = req.body || {};
  const row = db.prepare('SELECT * FROM scholarships WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.prepare(`UPDATE scholarships SET title=?,provider=?,description=?,deadline=?,link=?,importance=?,suitability=?,suitability_note=?,funding_type=?,country=?,status=?,min_grade=?,max_age=?,needs_stem=?,lang_req=?,fields=?,cost_egp=?,blocked_reason=?,test_req=?,visible=?,sort_order=? WHERE id=?`).run(
    String(b.title ?? row.title).trim().slice(0, 200), String(b.provider ?? row.provider).trim().slice(0, 100),
    String(b.description ?? row.description).trim().slice(0, 1000), String(b.deadline ?? row.deadline).trim().slice(0, 100),
    String(b.link ?? row.link).trim().slice(0, 500), clamp15(b.importance ?? row.importance, 3), clamp15(b.suitability ?? row.suitability, 3),
    String(b.suitability_note ?? row.suitability_note).trim().slice(0, 500),
    ['full', 'partial', 'self'].includes(b.funding_type) ? b.funding_type : (row.funding_type || 'full'),
    String(b.country ?? row.country ?? '').trim().slice(0, 100),
    ['open', 'upcoming', 'closed'].includes(b.status) ? b.status : (row.status || 'open'),
    parseInt(b.min_grade ?? row.min_grade, 10) || 0, parseInt(b.max_age ?? row.max_age, 10) || 0,
    b.needs_stem === undefined ? (row.needs_stem || 0) : (b.needs_stem ? 1 : 0),
    String(b.lang_req ?? row.lang_req ?? '').trim().slice(0, 200),
    String(b.fields ?? row.fields ?? '').trim().slice(0, 200),
    parseInt(b.cost_egp ?? row.cost_egp, 10) || 0,
    String(b.blocked_reason ?? row.blocked_reason ?? '').trim().slice(0, 300),
    String(b.test_req ?? row.test_req ?? '').trim().slice(0, 200),
    b.visible === undefined ? row.visible : (b.visible ? 1 : 0), parseInt(b.sort_order ?? row.sort_order, 10) || 0, row.id);
  res.json({ ok: true });
});
app.delete('/api/admin/scholarships/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM scholarships WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.post('/api/admin/scholarships/:id/apply', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM scholarships WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.prepare('UPDATE scholarships SET apply_requested=1, apply_requested_at=? WHERE id=?').run(Date.now(), row.id);
  res.json({ ok: true });
});

app.post('/api/admin/settings', requireAuth, (req, res) => {
  const b = req.body || {};
  const s = getSettings();
  // Accept a new theme id or a legacy id (mapped); anything else keeps current.
  let theme = normalizeTheme(s.theme);
  if (b.theme !== undefined) {
    if (THEMES.includes(b.theme)) theme = b.theme;
    else if (THEME_ALIASES[b.theme]) theme = THEME_ALIASES[b.theme];
  }
  // theme_custom is a per-theme map: { <themeId>: {accent, background, font, fontSize, radius} }.
  // A payload may carry one theme's custom plus theme_custom_theme, a whole map,
  // or null (reset). A reset with theme_custom_theme clears only that theme;
  // null without it clears every theme.
  let map = normalizeThemeCustomMap(safeJson(s.theme_custom_json));
  if (b.theme_custom === null && b.theme_custom_theme && THEMES.includes(b.theme_custom_theme)) {
    delete map[b.theme_custom_theme];
  } else if (b.theme_custom === null) {
    map = {};
  } else if (b.theme_custom && typeof b.theme_custom === 'object') {
    if (b.theme_custom_theme && THEMES.includes(b.theme_custom_theme)) {
      const target = b.theme_custom_theme;
      const one = { ...(map[target] || {}), ...sanitizeThemeCustom(b.theme_custom) };
      // Empty font means "use the theme's own font": clear any stored custom font.
      if (b.theme_custom.font === '') delete one.font;
      if (Object.keys(one).length) map[target] = one; else delete map[target];
    } else if (isKeyedCustomMap(b.theme_custom)) {
      map = sanitizeThemeCustomMap(b.theme_custom);
    } else {
      // Legacy flat payload: apply to the active theme only.
      const one = { ...(map[theme] || {}), ...sanitizeThemeCustom(b.theme_custom) };
      if (b.theme_custom.font === '') delete one.font;
      if (Object.keys(one).length) map[theme] = one; else delete map[theme];
    }
  }
  const merged = map;
  const fields = ['site_name', 'description', 'bio', 'job_title', 'email', 'phone', 'location', 'hero_text', 'github', 'linkedin', 'twitter', 'facebook'];
  const sets = ['theme=?', 'theme_custom_json=?'];
  const vals = [theme, JSON.stringify(merged)];
  for (const f of fields) {
    if (b[f] === undefined) continue;
    // Never save an empty site name — keep the current value instead.
    if (f === 'site_name' && String(b[f]).trim() === '') continue;
    sets.push(`${f}=?`); vals.push(String(b[f]).slice(0, 2000));
  }
  // Site languages: { enabled: bool, active: ['ar','en','de'] }.
  if (b.languages && typeof b.languages === 'object') {
    const active = Array.isArray(b.languages.active) ? b.languages.active.filter((x) => ['ar', 'en', 'de'].includes(x)) : [];
    const langs = { enabled: b.languages.enabled !== false, active: active.length ? active : ['ar'] };
    sets.push('languages_json=?'); vals.push(JSON.stringify(langs));
  }
  db.prepare(`UPDATE settings SET ${sets.join(',')} WHERE id=1`).run(...vals);
  res.json({ ok: true });
});

app.post('/api/admin/seed', requireAuth, (req, res) => { seedIfEmpty(); res.json({ ok: true }); });

function slugify(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\u0600-\u06FF-]/g, '').slice(0, 60) || ('page-' + Date.now());
}
// Validate a parent page id: returns { pid } (null = top-level) or { err }.
// Rejects missing parents, self-parenting and parent cycles.
function checkParent(parentId, selfId) {
  if (parentId === null || parentId === undefined || parentId === '') return { pid: null };
  const pid = parseInt(parentId, 10);
  if (isNaN(pid)) return { err: 'invalid_parent' };
  if (selfId && pid === selfId) return { err: 'parent_is_self' };
  if (!db.prepare('SELECT id FROM pages WHERE id=?').get(pid)) return { err: 'parent_not_found' };
  let cur = pid, depth = 0;
  while (cur !== null && depth < 50) {
    if (selfId && cur === selfId) return { err: 'parent_cycle' };
    const r = db.prepare('SELECT parent_id FROM pages WHERE id=?').get(cur);
    cur = r ? r.parent_id : null; depth++;
  }
  return { pid };
}
function resolvePageFields(b, cur) {
  // Resolve a page payload against the current row (cur may be null on create).
  const pageType = PAGE_TYPES.includes(b.page_type) ? b.page_type : (cur ? (cur.page_type || 'text') : 'text');
  const widgetType = pageType === 'widget'
    ? (WIDGET_TYPES.includes(b.widget_type) ? b.widget_type : (cur ? (cur.widget_type || '') : ''))
    : '';
  const parent = checkParent(b.parent_id === undefined && cur ? cur.parent_id : b.parent_id, cur ? cur.id : null);
  return { pageType, widgetType, parent };
}
app.post('/api/admin/pages', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.title) return res.status(400).json({ error: 'title_required' });
  const { pageType, widgetType, parent } = resolvePageFields(b, null);
  if (parent.err) return res.status(400).json({ error: parent.err });
  const slug = slugify(b.slug || b.title);
  // Code pages store content raw (it contains < > characters); it is escaped on render.
  const content = pageType === 'code' ? String(b.content || '') : sanitizeRich(b.content || '');
  try {
    const r = db.prepare('INSERT INTO pages (slug,title,description,content,visible,in_menu,sort_order,parent_id,page_type,browser_title,widget_type) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(slug, String(b.title).slice(0, 200), String(b.description || '').slice(0, 1000),
        content, b.visible === false ? 0 : 1, b.in_menu === false ? 0 : 1, parseInt(b.sort_order || 0, 10),
        parent.pid, pageType, String(b.browser_title || '').slice(0, 200), widgetType);
    res.json({ ok: true, id: Number(r.lastInsertRowid) });
  } catch { res.status(400).json({ error: 'slug_exists' }); }
});
app.put('/api/admin/pages/:id', requireAuth, (req, res) => {
  const b = req.body || {};
  const id = parseInt(req.params.id, 10);
  const cur = db.prepare('SELECT * FROM pages WHERE id=?').get(id);
  if (!cur) return res.status(404).json({ error: 'not_found' });
  const { pageType, widgetType, parent } = resolvePageFields(b, cur);
  if (parent.err) return res.status(400).json({ error: parent.err });
  const slug = slugify(b.slug || cur.slug);
  if (db.prepare('SELECT id FROM pages WHERE slug=? AND id<>?').get(slug, id)) {
    return res.status(400).json({ error: 'slug_exists' });
  }
  const content = pageType === 'code'
    ? String(b.content ?? cur.content ?? '')
    : sanitizeRich(b.content ?? cur.content ?? '');
  db.prepare('UPDATE pages SET slug=?, title=?, description=?, content=?, visible=?, in_menu=?, sort_order=?, parent_id=?, page_type=?, browser_title=?, widget_type=? WHERE id=?')
    .run(slug, String(b.title || cur.title).slice(0, 200), String(b.description ?? cur.description ?? '').slice(0, 1000), content,
      b.visible === false ? 0 : 1, b.in_menu === false ? 0 : 1, parseInt(b.sort_order ?? cur.sort_order ?? 0, 10),
      parent.pid, pageType, String(b.browser_title ?? cur.browser_title ?? '').slice(0, 200), widgetType, id);
  res.json({ ok: true });
});
// Make a page the new home page: its slug becomes 'home', the old home page
// gets a fresh unique slug from its title. Blocks stay attached to slug 'home'.
app.post('/api/admin/pages/:id/set-home', requireAuth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const page = db.prepare('SELECT * FROM pages WHERE id=?').get(id);
  if (!page) return res.status(404).json({ error: 'not_found' });
  if (page.slug === 'home') return res.json({ ok: true });
  const oldHome = db.prepare("SELECT * FROM pages WHERE slug='home'").get();
  try {
    db.exec('BEGIN IMMEDIATE TRANSACTION');
    if (oldHome) {
      const base = slugify(oldHome.title) + '-old';
      let ns = base, i = 2;
      while (db.prepare('SELECT id FROM pages WHERE slug=?').get(ns)) { ns = base + '-' + i; i++; }
      db.prepare('UPDATE pages SET slug=? WHERE id=?').run(ns, oldHome.id);
    }
    db.prepare("UPDATE pages SET slug='home', parent_id=NULL WHERE id=?").run(id);
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (e) { try { db.exec('ROLLBACK'); } catch {} res.status(500).json({ error: 'set_home_failed' }); }
});
app.delete('/api/admin/pages/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT slug FROM pages WHERE id=?').get(req.params.id);
  if (row && row.slug === 'home') return res.status(400).json({ error: 'cannot_delete_home' });
  db.prepare('DELETE FROM pages WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/admin/blocks', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.type) return res.status(400).json({ error: 'type_required' });
  const r = db.prepare(`INSERT INTO blocks (page_slug,type,title,content_json,visible,sort_order,width,height,position,v_align,text_align)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    String(b.page_slug || 'home'), String(b.type), String(b.title || '').slice(0, 200),
    JSON.stringify(b.content || {}), b.visible === false ? 0 : 1, parseInt(b.sort_order || 0, 10),
    clamp(b.width, 1, 12), clamp(b.height, 1, 4),
    POSITIONS.includes(b.position) ? b.position : 'center',
    VALIGN.includes(b.v_align) ? b.v_align : 'top',
    ALIGN.includes(b.text_align) ? b.text_align : 'right');
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/blocks/:id', requireAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(`UPDATE blocks SET page_slug=?, type=?, title=?, content_json=?, visible=?, sort_order=?,
    width=?, height=?, position=?, v_align=?, text_align=? WHERE id=?`).run(
    String(b.page_slug || 'home'), String(b.type || 'text'), String(b.title || '').slice(0, 200),
    JSON.stringify(b.content || {}), b.visible === false ? 0 : 1, parseInt(b.sort_order || 0, 10),
    clamp(b.width, 1, 12), clamp(b.height, 1, 4),
    POSITIONS.includes(b.position) ? b.position : 'center',
    VALIGN.includes(b.v_align) ? b.v_align : 'top',
    ALIGN.includes(b.text_align) ? b.text_align : 'right', req.params.id);
  res.json({ ok: true });
});
app.post('/api/admin/blocks/reorder', requireAuth, (req, res) => {
  // Bulk reorder: one round trip instead of one PUT per block (fixes the ~3s lag on drag).
  const ids = ((req.body || {}).ids || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  const upd = db.prepare('UPDATE blocks SET sort_order=? WHERE id=?');
  ids.forEach((id, i) => upd.run(i, id));
  res.json({ ok: true });
});
app.post('/api/admin/blocks/:id/copy', requireAuth, (req, res) => {
  const b = db.prepare('SELECT * FROM blocks WHERE id=?').get(req.params.id);
  if (!b) return res.status(404).json({ error: 'not_found' });
  const target = String((req.body || {}).page_slug || b.page_slug);
  const r = db.prepare(`INSERT INTO blocks (page_slug,type,title,content_json,visible,sort_order,width,height,position,v_align,text_align)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(target, b.type, b.title, b.content_json, b.visible, b.sort_order, b.width, b.height, b.position, b.v_align, b.text_align);
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
});
app.delete('/api/admin/blocks/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM blocks WHERE id=?').run(req.params.id); res.json({ ok: true });
});

app.post('/api/admin/blog', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.title) return res.status(400).json({ error: 'title_required' });
  const r = db.prepare('INSERT INTO blog_posts (title,content,status,category,tags) VALUES (?,?,?,?,?)')
    .run(String(b.title).slice(0, 300), sanitizeRich(b.content || ''), b.status === 'published' ? 'published' : 'draft', String(b.category || '').slice(0, 60), String(b.tags || '').slice(0, 300));
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/blog/:id', requireAuth, (req, res) => {
  const b = req.body || {};
  db.prepare('UPDATE blog_posts SET title=?, content=?, status=?, category=?, tags=? WHERE id=?')
    .run(String(b.title || '').slice(0, 300), sanitizeRich(b.content || ''), b.status === 'published' ? 'published' : 'draft', String(b.category || '').slice(0, 60), String(b.tags || '').slice(0, 300), req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/blog/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM blog_posts WHERE id=?').run(req.params.id); res.json({ ok: true });
});

app.post('/api/admin/submissions/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE form_submissions SET is_read=1 WHERE id=?').run(req.params.id); res.json({ ok: true });
});
app.delete('/api/admin/submissions/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM form_submissions WHERE id=?').run(req.params.id); res.json({ ok: true });
});

// ---------- SEO + AI-agent access ----------
// The public base URL is derived from each request, so the site works on any domain.
function siteUrl(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = req.headers.host || ('localhost:' + PORT);
  return proto + '://' + host;
}
app.get('/robots.txt', (req, res) => {
  const base = siteUrl(req);
  res.type('text/plain').send([
    'User-agent: *', 'Allow: /', '',
    'User-agent: GPTBot', 'Allow: /', '',
    'User-agent: ChatGPT-User', 'Allow: /', '',
    'User-agent: ClaudeBot', 'Allow: /', '',
    'User-agent: anthropic-ai', 'Allow: /', '',
    'User-agent: Google-Extended', 'Allow: /', '',
    'User-agent: CCBot', 'Allow: /', '',
    'User-agent: PerplexityBot', 'Allow: /', '',
    `Sitemap: ${base}/sitemap.xml`, '',
  ].join('\n'));
});
app.get('/sitemap.xml', (req, res) => {
  const base = siteUrl(req);
  const pages = db.prepare('SELECT slug FROM pages WHERE visible=1').all();
  const posts = db.prepare("SELECT id, created_at FROM blog_posts WHERE status='published' ORDER BY created_at DESC").all();
  const urls = [
    { loc: base + '/', changefreq: 'weekly', priority: '1.0' },
    { loc: base + '/blog', changefreq: 'weekly', priority: '0.8' },
  ];
  for (const p of pages) {
    if (p.slug === 'home') continue;
    urls.push({ loc: `${base}/page/${encodeURIComponent(p.slug)}`, changefreq: 'monthly', priority: '0.7' });
  }
  for (const p of posts) {
    urls.push({ loc: `${base}/post/${p.id}`, changefreq: 'monthly', priority: '0.6', lastmod: (p.created_at || '').slice(0, 10) });
  }
  const body = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`),
    '</urlset>'].join('\n');
  res.type('application/xml').send(body);
});
app.get('/llms.txt', (req, res) => {
  const base = siteUrl(req);
  const s = getSettings();
  const pages = db.prepare('SELECT slug, title, description FROM pages WHERE visible=1').all();
  const posts = db.prepare("SELECT id, title FROM blog_posts WHERE status='published' ORDER BY created_at DESC").all();
  const lines = [
    `# ${s.site_name || 'My Personal Website'}`,
    '',
    `> ${s.description || ''}`,
    '',
    `${s.site_name || 'My Personal Website'} — ${s.job_title || ''}. ${s.bio || ''}`,
    `Location: ${s.location || ''}. Contact: ${s.email || ''}.`,
    '',
    '## Pages',
    `- [Home](${base}/)`,
    `- [Blog](${base}/blog)`,
    ...pages.filter((p) => p.slug !== 'home').map((p) => `- [${p.title}](${base}/page/${p.slug})${p.description ? `: ${p.description}` : ''}`),
    '',
    '## Articles',
    ...(posts.length ? posts.map((p) => `- [${p.title}](${base}/post/${p.id})`) : ['(none yet)']),
    '',
    '## Links',
    ...(s.linkedin ? [`- [LinkedIn](${s.linkedin})`] : []),
    ...(s.facebook ? [`- [Facebook](${s.facebook})`] : []),
    '',
  ];
  res.type('text/plain').send(lines.join('\n'));
});

// ---------- pages ----------
app.get(['/admin', '/admin/*'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
// Clean URLs (History API): serve the app for any non-API, non-file path.
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' });
  // Known vulnerability-probe paths (WordPress etc.): answer 404, never the app shell.
  if (/^\/(wp-|wp\/|xmlrpc\.php|phpmyadmin|pma\/|\.env|\.git|cgi-bin|actuator|shell)/i.test(req.path) || /\.php$/i.test(req.path)) return res.status(404).send('Not found');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Keep analytics bounded: drop visits older than 180 days on startup.
try { db.prepare('DELETE FROM visits WHERE created_at < ?').run(Date.now() - 180 * 24 * 3600 * 1000); } catch {}

app.listen(PORT, '0.0.0.0', () => console.log(`Personal website listening on 0.0.0.0:${PORT}`));

// Daily auto-update: news feed + scholarship link check (runs at startup, then every 24h)
refreshFeed().catch(() => {});
refreshAudio().catch(() => {});
refreshLessonEpisodes().catch(() => {});
checkScholarshipLinks().catch(() => {});
setInterval(() => { refreshFeed().catch(() => {}); refreshAudio().catch(() => {}); refreshLessonEpisodes().catch(() => {}); checkScholarshipLinks().catch(() => {}); }, 24 * 60 * 60 * 1000);

// Public site + admin dashboard (Arabic, RTL). Single-page app on hash routes.
let SITE = null, ADMIN = null, token = localStorage.getItem('pw_token') || '';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Theme catalog (fallback copy; the live copy comes from GET /api/themes).
const FALLBACK_THEMES = [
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
let THEME_META = null;
async function loadThemes() {
  if (THEME_META) return THEME_META;
  try { const d = await api('/api/themes'); THEME_META = d.themes && d.themes.length ? d.themes : FALLBACK_THEMES; }
  catch { THEME_META = FALLBACK_THEMES; }
  return THEME_META;
}
function activeThemeMeta() {
  const list = THEME_META || FALLBACK_THEMES;
  return list.find((t) => t.id === (SITE && SITE.settings.theme)) || list[0];
}
const FONTS = ['Cairo', 'Tajawal', 'Amiri', 'IBM Plex Sans Arabic', 'Noto Kufi Arabic'];

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
  return d;
}
function hexLum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
function contrastOk(fg, bg, min) {
  const l1 = hexLum(fg), l2 = hexLum(bg);
  if (l1 === null || l2 === null) return false;
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) >= min;
}
function applyTheme() {
  if (!SITE) return;
  const s = SITE.settings;
  // Customizations are stored per theme: only the active theme's entry applies,
  // so switching themes never carries another theme's colours over.
  // (A legacy flat object, if one ever arrives, applies to no theme.)
  const customMap = (s.theme_custom && typeof s.theme_custom === 'object' && !Array.isArray(s.theme_custom)) ? s.theme_custom : {};
  const c = customMap[s.theme] || {};
  document.documentElement.dataset.theme = s.theme || 'bento-lab';
  // Remember the theme so the loading screen matches it before JS fetches settings.
  try { localStorage.setItem('site-theme', s.theme || 'bento-lab'); } catch (e) {}
  // Custom overrides only: the theme's own fonts apply when no custom font is set.
  if (c.font) document.documentElement.style.setProperty('--font', `'${c.font}', sans-serif`);
  else document.documentElement.style.removeProperty('--font');
  // Clear old overrides first, then read the theme's own colours.
  document.documentElement.style.removeProperty('--accent');
  document.documentElement.style.removeProperty('--bg');
  const cs = getComputedStyle(document.documentElement);
  const themeText = (cs.getPropertyValue('--text') || '#000000').trim();
  const themeBg = (cs.getPropertyValue('--bg') || '#ffffff').trim();
  // Apply a custom background only when the theme's text stays readable on it.
  // (A leftover light background on a dark theme made every heading invisible.)
  let effBg = themeBg;
  if (c.background && contrastOk(themeText, c.background, 4.5)) {
    document.documentElement.style.setProperty('--bg', c.background);
    effBg = c.background;
  }
  // Apply a custom accent only when it stays readable on the background.
  if (c.accent && contrastOk(c.accent, effBg, 3)) document.documentElement.style.setProperty('--accent', c.accent);
  if (c.radius !== undefined) document.documentElement.style.setProperty('--radius', c.radius + 'px');
  else document.documentElement.style.removeProperty('--radius');
  document.body.style.fontSize = (c.fontSize || 100) + '%';
  document.title = s.site_name || 'My Personal Website';
  const br = $('#brand'); if (br) br.textContent = s.site_name || 'My Personal Website';
  renderFooter();
}
// Certificate logo badge by issuer (shared by the grid block and the footer marquee).
// The badge colour comes from the theme (see .cert-logo in style.css), so it
// always matches the active theme and changes with it automatically.
function certLogo(issuer) {
  const s = String(issuer || '').toLowerCase();
  if (s.includes('sap')) return 'SAP';
  if (s.includes('n8n')) return 'n8n';
  return (issuer || '?').slice(0, 3).toUpperCase();
}
// Site footer: blocks with page_slug 'footer', each on a single line.
function renderFooter() {
  const f = $('#footer');
  if (!f || !SITE) return;
  const list = (SITE.blocks || []).filter((b) => b.page_slug === 'footer').sort((a, b2) => (a.sort_order - b2.sort_order) || (a.id - b2.id));
  f.innerHTML = list.map(footerBlockHtml).join('') || `<div class="foot-line muted">${esc(SITE.settings.site_name || '')} — ${esc(SITE.settings.description || '')}</div>`;
}
function footerBlockHtml(b) {
  const c = b.content || {};
  if (b.type === 'certificates') {
    const items = c.items || [];
    if (!items.length) return '';
    const one = items.map((i) => `<span class="foot-cert"><span class="cert-logo">${esc(certLogo(i.issuer))}</span><b>${esc(i.name)}</b><span class="muted">${esc(i.issuer || '')}</span></span>`).join('');
    return `<div class="foot-marquee"><div class="foot-track">${one}${one}</div></div>`;
  }
  if (b.type === 'contact-info') {
    const s = SITE.settings;
    return `<div class="foot-line"><span>${t('email')}: ${esc(s.email || '—')}</span><span>${t('phone')}: ${esc(s.phone || '—')}</span><span>${esc(s.location || '')}</span></div>`;
  }
  return '';
}
function demoTag(content) { return content && content.demo ? ' <span class="demo">تجريبي</span>' : ''; }
function blockHtml(b) {
  const c = b.content || {};
  const w = b.width >= 9 ? '' : (b.width >= 5 ? 'w6' : 'w4');
  let inner = `<h2>${esc(b.title)}${demoTag(c)}</h2>`;
  if (b.type === 'hero') {
    const s = SITE.settings;
    const phrases = (s.hero_text || '').split('|').filter(Boolean);
    inner = `<h1>${esc(s.site_name || '')}</h1><div class="job">${esc(s.job_title || '')}</div>
      <div class="typing" id="typing">${esc(phrases[0] || '')}</div><p>${esc(s.bio || '')}</p>`;
  } else if (b.type === 'skills' || b.type === 'journey') {
    const items = c.items || [];
    inner += items.map((i) => `<div class="skill-row">${esc(i.name)}${i.coming ? ' <span class="tag">قريباً</span>' : ''} — ${i.level || 0}%<div class="bar"><i style="width:${i.level || 0}%"></i></div></div>`).join('');
    if (!items.length) inner += '<p class="muted">لا توجد عناصر بعد — أضفها من لوحة التحكم.</p>';
  } else if (b.type === 'certificates') {
    const items = c.items || [];
    inner += items.map((i) => `<div class="card cert-card"><span class="cert-logo">${esc(certLogo(i.issuer))}</span><span><b>${esc(i.name)}</b><div class="muted">${esc(i.issuer || '')}</div></span></div>`).join('');
    if (!items.length) inner += '<p class="muted">لا توجد عناصر بعد — أضفها من لوحة التحكم.</p>';
  } else if (b.type === 'projects') {
    const items = c.items || [];
    inner += items.map((i) => {
      const tech = String(i.tech || '').split(',').map((t) => t.trim()).filter(Boolean);
      return `<div class="card project-card"><b>${esc(i.name)}</b>
        ${i.desc ? `<div class="muted">${esc(i.desc)}</div>` : ''}
        ${tech.length ? `<div>${tech.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
        ${i.level ? `<div class="bar"><i style="width:${i.level}%"></i></div><div class="muted">${i.level}% مكتمل</div>` : ''}
        ${i.demo ? `<a class="demo-link" href="${esc(i.demo)}" target="_blank" rel="noreferrer">عرض الديمو ←</a>` : ''}</div>`;
    }).join('');
    if (!items.length) inner += '<p class="muted">لا توجد عناصر بعد — أضفها من لوحة التحكم.</p>';
  } else if (b.type === 'about') {
    inner += `<p>${esc(c.text || '')}</p>`;
  } else if (b.type === 'form') {
    inner += `<form onsubmit="sendContact(event)"><label>الاسم</label><input name="name" required maxlength="100">
      <label>البريد الإلكتروني</label><input name="email" type="email" required>
      <label>رسالتك</label><textarea name="message" required maxlength="2000"></textarea>
      <div style="margin-top:12px"><button>إرسال</button></div><p class="muted" id="contact-msg"></p></form>`;
  } else if (b.type === 'contact-info') {
    const s = SITE.settings;
    inner += `<p>${t('email')}: ${esc(s.email || '—')} — ${t('phone')}: ${esc(s.phone || '—')} — ${t('location')}: ${esc(s.location || '—')}</p>
      <p>${s.github ? `<a href="${esc(s.github)}" target="_blank" rel="noreferrer">GitHub</a> ` : ''}${s.linkedin ? `<a href="${esc(s.linkedin)}" target="_blank" rel="noreferrer">LinkedIn</a> ` : ''}${s.facebook ? `<a href="${esc(s.facebook)}" target="_blank" rel="noreferrer">Facebook</a>` : ''}</p>`;
  } else if (b.type === 'blog-list') {
    const excerpt = (p) => { const t = String(p.content || '').replace(/<[^>]*>/g, ''); return t.length > 180 ? t.slice(0, 180) + '…' : t; };
    const cat = (c.category || '').trim();
    const posts = (SITE.posts || []).filter((p) => !cat || (p.category || '') === cat);
    inner += posts.map((p) => `<div class="card post-card"><b><a class="post-link" href="/post/${p.id}">${esc(p.title)}</a></b>${p.category ? `<div class="muted">${t('category')}: ${esc(p.category)}</div>` : ''}<div>${esc(excerpt(p))} <a class="read-more" href="/post/${p.id}">${t('readMore')}</a></div>${tagsHtml(p)}</div>`).join('') || `<p class="muted">${t('noPosts')}</p>`;
  } else {
    inner += `<div>${c.html || c.text || ''}</div>`;
  }
  return `<section class="block ${w}" style="text-align:${b.text_align || 'right'}">${inner}</section>`;
}
function setMetaDesc(text) {
  const m = document.querySelector('meta[name="description"]');
  if (m) m.setAttribute('content', text || '');
}
function copyCode(btn) {
  const code = btn.closest('.card').querySelector('code').textContent;
  const done = () => { btn.textContent = 'تم النسخ ✓'; setTimeout(() => { btn.textContent = 'نسخ الكود'; }, 2000); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done).catch(() => fallbackCopy(code, done));
  else fallbackCopy(code, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch {}
  document.body.removeChild(ta); done();
}
// ---------- site languages (Arabic / English / German) ----------
// UI chrome only — page, post and block content stays as written.
// The admin area always stays Arabic RTL; the language setting is for the public site.
const LANG_CODES = ['ar', 'en', 'de'];
let LANG = 'ar';
function t(k) {
  const d = (window.I18N && (window.I18N[LANG] || window.I18N.ar)) || {};
  const base = (window.I18N && window.I18N.ar) || {};
  return d[k] !== undefined ? d[k] : (base[k] !== undefined ? base[k] : k);
}
function langSettings() {
  const raw = SITE && SITE.settings && SITE.settings.languages;
  const d = { enabled: true, active: ['ar', 'en', 'de'] };
  if (!raw || typeof raw !== 'object') return d;
  const active = Array.isArray(raw.active) ? raw.active.filter((x) => LANG_CODES.includes(x)) : [];
  return { enabled: raw.enabled !== false, active: active.length ? active : ['ar'] };
}
function applyDocLang() {
  const p = location.pathname;
  const isAdmin = p === '/admin' || p.startsWith('/admin/');
  const code = isAdmin ? 'ar' : LANG;
  const dir = (window.LANGS && window.LANGS[code] && window.LANGS[code].dir) || (code === 'ar' ? 'rtl' : 'ltr');
  document.documentElement.lang = code;
  document.documentElement.dir = dir;
}
function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
}
function initLang() {
  const ls = langSettings();
  const stored = localStorage.getItem('site-lang');
  LANG = ls.active.includes(stored) ? stored : 'ar';
  if (!ls.enabled) LANG = 'ar';
  applyDocLang();
  applyI18n();
  renderLangSwitch();
}
function setLang(code) {
  const ls = langSettings();
  if (!ls.enabled || !ls.active.includes(code)) return;
  LANG = code;
  try { localStorage.setItem('site-lang', code); } catch {}
  applyDocLang();
  renderLangSwitch();
  route();
}
function renderLangSwitch() {
  const el = $('#lang-switch'); if (!el) return;
  const ls = langSettings();
  const p = location.pathname;
  if (!ls.enabled || ls.active.length < 2 || p === '/admin' || p.startsWith('/admin/')) { el.innerHTML = ''; return; }
  el.innerHTML = ls.active.map((c) => `<button type="button" class="lang-btn ${LANG === c ? 'active' : ''}" onclick="setLang('${c}')">${(window.LANGS && window.LANGS[c].name) || c}</button>`).join('');
}
async function shareCV() {
  const url = location.origin + '/cv';
  if (navigator.share) {
    try { await navigator.share({ title: document.title, text: 'CV — ' + (SITE.settings.site_name || 'My Personal Website'), url }); return; } catch {}
  }
  try { await navigator.clipboard.writeText(url); alert(t('linkCopied')); }
  catch { prompt(t('copyLink'), url); }
}
async function loadSite() {
  SITE = await api('/api/site');
  applyTheme();
  initLang();
  const pages = SITE.pages.filter((p) => p.in_menu);
  const MENU_TITLES = { about: 'about', 'sap-lessons': 'sapLessons', cv: 'cv' };
  $('#menu').innerHTML = `<a href="/">${t('home')}</a>` + pages.filter((p) => p.slug !== 'home').map((p) => `<a href="${p.slug === 'cv' ? '/cv' : '/page/' + esc(p.slug)}">${esc(MENU_TITLES[p.slug] ? t(MENU_TITLES[p.slug]) : p.title)}</a>`).join('') + `<a href="/blog">${t('blog')}</a>`;
}
// Where a block lives on the home page: legacy 'right'/'left' never had any
// effect, so they render in the center grid; only the explicit sidebar
// positions move a block into a sidebar.
function blockZone(b) {
  if (b.position === 'sidebar-right') return 'right';
  if (b.position === 'sidebar-left') return 'left';
  return 'center';
}
function renderHome() {
  const blocks = SITE.blocks.filter((b) => b.page_slug === 'home');
  document.title = SITE.settings.site_name || 'My Personal Website';
  setMetaDesc(SITE.settings.description || '');
  const rest = blocks.filter((b) => b.type !== 'hero');
  const rightBlocks = rest.filter((b) => blockZone(b) === 'right');
  const leftBlocks = rest.filter((b) => blockZone(b) === 'left');
  const centerBlocks = rest.filter((b) => blockZone(b) === 'center');
  const sideHtml = (list) => list.map((b) => blockHtml({ ...b, width: 12 })).join('');
  const centerGrid = `<div class="grid">${centerBlocks.map(blockHtml).join('')}</div>`;
  let layout;
  if (rightBlocks.length && leftBlocks.length) {
    layout = `<div class="home-layout both"><aside class="sidebar sidebar-right">${sideHtml(rightBlocks)}</aside>
      <div class="center-col">${centerGrid}</div>
      <aside class="sidebar sidebar-left">${sideHtml(leftBlocks)}</aside></div>`;
  } else if (rightBlocks.length) {
    layout = `<div class="home-layout right-only"><aside class="sidebar sidebar-right">${sideHtml(rightBlocks)}</aside>
      <div class="center-col">${centerGrid}</div></div>`;
  } else if (leftBlocks.length) {
    layout = `<div class="home-layout left-only"><div class="center-col">${centerGrid}</div>
      <aside class="sidebar sidebar-left">${sideHtml(leftBlocks)}</aside></div>`;
  } else {
    layout = centerGrid;
  }
  $('#app').innerHTML = `<div class="page-anim">${headerHtml('home')}${layout}</div>`;
  startTyping();
}
function renderPage(slug) {
  const page = SITE.pages.find((p) => p.slug === slug);
  if (!page) { $('#app').innerHTML = `<p>${t('pageNotFound')}</p>`; return; }
  const s = SITE.settings;
  document.title = `${page.browser_title || page.title} — ${s.site_name || ''}`;
  setMetaDesc(page.description || s.description || '');
  const parent = page.parent_id ? SITE.pages.find((p) => p.id === page.parent_id) : null;
  const crumb = parent ? `<nav class="breadcrumb"><a href="/page/${esc(parent.slug)}">${esc(parent.title)}</a> / <span>${esc(page.title)}</span></nav>` : '';
  const blocks = SITE.blocks.filter((b) => b.page_slug === slug);
  const type = page.page_type || 'text';
  let body = '';
  let bodyBlockId = null;
  if (type === 'code') {
    body = `<div class="card"><div class="code-head"><span>كود</span><button class="small ghost" onclick="copyCode(this)">نسخ الكود</button></div><pre class="code-view"><code>${esc(page.content || '')}</code></pre></div>`;
  } else if (type === 'widget') {
    const wt = page.widget_type || 'form';
    const wb = SITE.blocks.find((x) => x.page_slug === slug && x.type === wt);
    if (wb) {
      body = blockHtml({ ...wb, width: 12 });
      bodyBlockId = wb.id;
    } else if (LIST_WIDGETS.includes(wt)) {
      body = `<div class="card"><p class="muted">لا توجد عناصر بعد — أضفها من تبويب البلوكات أو من تحرير الصفحة.</p></div>`;
    } else {
      body = blockHtml({ type: wt, title: page.title, content: {}, width: 12, text_align: 'right' });
    }
  } else {
    body = slug === 'cv' ? `<div class="card cv" dir="ltr" lang="en">${page.content || ''}</div>` : `<div class="card">${page.content || ''}</div>`;
  }
  const gridBlocks = bodyBlockId ? blocks.filter((b) => b.id !== bodyBlockId) : blocks;
  $('#app').innerHTML = `<div class="page-anim${slug === 'cv' ? ' cv-page' : ''}">${headerHtml(slug)}${crumb}<h1>${esc(page.title)}</h1><p class="muted">${esc(page.description || '')}</p>
    ${body}${slug === 'cv' ? `<div class="cv-actions no-print"><button onclick="shareCV()">${t('share')}</button><button class="ghost" onclick="window.print()">${t('printPdf')}</button></div>` : ''}<div class="grid">${gridBlocks.map(blockHtml).join('')}</div></div>`;
  startTyping();
}
function tagsHtml(p) {
  const tags = String(p.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
  return tags.length ? `<div class="post-tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '';
}
// Auto-generate tags from a post's title + content: frequent distinctive words,
// title words count triple, Arabic + English stopwords removed, acronyms kept.
const TAG_STOP = new Set('في من إلى على أن إن ما لا لم لن هو هي كان يكون هذا هذه ذلك مع عن بعد قبل عند بين كل أي أو ثم لكن كما إذا قد هل لماذا كيف متى أين الذي التي الذين والتي والذين ان او ثانية دقيقة ساعة يوم مقال شرح درس جزء حلقة اول أول كامل the a an and or of to in on for with is are was were be been it this that by as at from not no you your we our they their he she his her its but if then than so such into over under out up down'.split(' '));
function suggestTags(title, content) {
  const clean = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/ـ/g, '');
  const raw = clean(title) + ' ' + clean(content);
  const words = raw.match(/[\u0621-\u064Aa-zA-Z0-9]{2,}/g) || [];
  const score = {};
  const seen = {};
  words.forEach((w) => {
    const k = w.toLowerCase();
    if (TAG_STOP.has(k)) return;
    if (/^\d+$/.test(w)) return;
    if (w.length < 3 && !/^[a-zA-Z]{2}$/.test(w)) return;
    if (!seen[k]) seen[k] = w;
    score[k] = (score[k] || 0) + 1;
  });
  clean(title).match(/[\u0621-\u064Aa-zA-Z0-9]{2,}/g)?.forEach((w) => {
    const k = w.toLowerCase();
    if (TAG_STOP.has(k)) return;
    if (/^\d+$/.test(w)) return;
    if (!seen[k]) seen[k] = w;
    score[k] = (score[k] || 0) + 3;
  });
  return Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => seen[k]);
}
function autoTags(btn) {
  const form = btn.closest('form');
  if (!form) return;
  const title = new FormData(form).get('title') || '';
  const ed = form.querySelector('.rich');
  const tags = suggestTags(title, ed ? ed.innerHTML : '');
  const input = form.querySelector('input[name="tags"]');
  if (input) input.value = tags.join(', ');
}
function setBlogCat(i) {
  const cats = [...new Set((SITE.posts || []).map((p) => (p.category || '').trim()).filter(Boolean))];
  window._blogCat = i < 0 ? '' : (cats[i] || '');
  renderBlog();
}
function renderBlog() {
  document.title = `${t('blog')} — ${SITE.settings.site_name || ''}`;
  setMetaDesc(SITE.settings.description || '');
  const excerpt = (p) => { const t = String(p.content || '').replace(/<[^>]*>/g, ''); return t.length > 180 ? t.slice(0, 180) + '…' : t; };
  const cats = [...new Set((SITE.posts || []).map((p) => (p.category || '').trim()).filter(Boolean))];
  const sel = window._blogCat || '';
  const list = (SITE.posts || []).filter((p) => !sel || (p.category || '') === sel);
  const chips = [`<button class="chip ${!sel ? 'active' : ''}" onclick="setBlogCat(-1)">${t('all')}</button>`, ...cats.map((c, i) => `<button class="chip ${sel === c ? 'active' : ''}" onclick="setBlogCat(${i})">${esc(c)}</button>`)].join('');
  $('#app').innerHTML = `<div class="page-anim">${headerHtml('blog')}<h1>${t('blog')}</h1><div class="chips">${chips}</div>` + (list.map((p) => `<article class="card post-card"><h2><a class="post-link" href="/post/${p.id}">${esc(p.title)}</a></h2>${p.category ? `<div class="muted">${t('category')}: ${esc(p.category)}</div>` : ''}<div>${esc(excerpt(p))} <a class="read-more" href="/post/${p.id}">${t('readMore')}</a></div>${tagsHtml(p)}</article>`).join('') || `<p class="muted">${t('noPosts')}</p>`) + `</div>`;
  startTyping();
}
function renderPost(id) {
  const p = (SITE.posts || []).find((x) => String(x.id) === String(id));
  if (!p) { $('#app').innerHTML = `<div class="page-anim"><p>${t('postNotFound')}</p><p><a href="/blog">${t('allPosts')}</a></p></div>`; return; }
  document.title = `${p.title} — ${SITE.settings.site_name || ''}`;
  setMetaDesc(String(p.content || '').replace(/<[^>]*>/g, '').slice(0, 160));
  $('#app').innerHTML = `<div class="page-anim">${headerHtml('blog')}<p><a href="/blog">${t('allPosts')}</a></p><article class="card"><h1>${esc(p.title)}</h1>${p.category ? `<div class="muted">${t('category')}: ${esc(p.category)}</div>` : ''}${tagsHtml(p)}<div>${p.content || ''}</div></article></div>`;
  startTyping();
}
let typingTimer = null;
function startTyping() {
  const el = $('#typing'); if (!el || !SITE) return;
  const phrases = (SITE.settings.hero_text || '').split('|').filter(Boolean); if (!phrases.length) return;
  if (typingTimer) clearInterval(typingTimer);
  let i = 0; typingTimer = setInterval(() => { i = (i + 1) % phrases.length; el.textContent = phrases[i]; }, 2500);
}
// Site header: the hero block (page_slug 'header'), shown only on its chosen pages.
// pageKey: 'home' | 'blog' | a page slug. Content (name/job/description/contact/social)
// comes from site settings, so it stays the same everywhere it appears.
function headerHtml(pageKey) {
  const list = (SITE.blocks || []).filter((b) => b.page_slug === 'header' && b.type === 'hero');
  if (!list.length) return '';
  const b = list[0];
  const pages = (b.content && b.content.pages) || ['home'];
  if (!pages.includes(pageKey)) return '';
  const s = SITE.settings;
  const phrases = (s.hero_text || '').split('|').filter(Boolean);
  const socialRow = `<div class="social-row">${s.linkedin ? `<a href="${esc(s.linkedin)}" target="_blank" rel="noreferrer">LinkedIn</a>` : ''}${s.facebook ? `<a href="${esc(s.facebook)}" target="_blank" rel="noreferrer">Facebook</a>` : ''}${s.github ? `<a href="${esc(s.github)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}</div>`;
  return `<div class="hero"><h1>${esc(s.site_name || '')}</h1><div class="job">${esc(s.job_title || '')}</div><div class="typing" id="typing">${esc(phrases[0] || '')}</div><p>${esc(s.description || '')}</p><div class="contact-line"><span>${t('email')}: ${esc(s.email || '—')}</span><span>${t('phone')}: ${esc(s.phone || '—')}</span><span>${esc(s.location || '')}</span></div>${socialRow}</div>`;
}
async function sendContact(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  try { await api('/api/contact', { method: 'POST', body: JSON.stringify(Object.fromEntries(f)) }); $('#contact-msg').textContent = 'تم إرسال رسالتك بنجاح.'; e.target.reset(); }
  catch (err) { $('#contact-msg').textContent = 'تعذر الإرسال: ' + err.message; }
}

// ---------- admin (WordPress-style sidebar) ----------
let adminTab = 'dashboard';
const ADMIN_MENU = [
  { section: null, items: [['dashboard', 'لوحة المعلومات']] },
  { section: 'صفحتي', items: [['mypage', 'الأخبار والمنح والدروس']] },
  { section: 'المحتوى', items: [['pages', 'الصفحات'], ['blocks', 'البلوكات'], ['blog', 'المقالات']] },
  { section: 'المظهر', items: [['appearance', 'الثيمات'], ['header', 'الهيدر'], ['footer', 'الفوتر']] },
  { section: 'التواصل', items: [['messages', 'الرسائل']] },
  { section: 'الإعدادات', items: [['settings', 'إعدادات الموقع'], ['smtp', 'إعدادات البريد'], ['security', 'الأمان']] },
];
let navAuthed = null; // null = unknown, true/false = known
function navLoginHtml() {
  return `<form class="nav-login" onsubmit="return doNavLogin(event)"><input name="username" placeholder="${esc(t('username'))}" autocomplete="username" required><input name="password" type="password" placeholder="${esc(t('password'))}" autocomplete="current-password" required><button type="submit" class="ghost small">${t('login')}</button><span class="nav-login-err" id="nav-login-err"></span></form>`;
}
function navAuthedHtml() {
  return `<button class="ghost small nav-auth-btn" onclick="go('/admin')">${t('dashboard')}</button><button class="ghost small nav-auth-btn" onclick="doLogout()">${t('logout')}</button>`;
}
async function renderNavAuth() {
  const el = $('#nav-auth');
  if (!el) return;
  if (!token) { navAuthed = false; el.innerHTML = navLoginHtml(); return; }
  if (navAuthed === true) { el.innerHTML = navAuthedHtml(); return; }
  try { await api('/api/auth/me'); navAuthed = true; el.innerHTML = navAuthedHtml(); }
  catch { token = ''; localStorage.removeItem('pw_token'); navAuthed = false; el.innerHTML = navLoginHtml(); }
}
async function doNavLogin(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const err = $('#nav-login-err');
  try {
    const d = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(f) });
    token = d.token; localStorage.setItem('pw_token', token); navAuthed = true;
    renderNavAuth();
    if (location.pathname.startsWith('/admin')) renderAdmin();
  } catch (er) {
    if (err) err.textContent = er.message === 'locked' ? 'الحساب مقفل 15 دقيقة.' : er.message === 'too_many_requests' ? 'محاولات كتيرة — جرّب بعد شوية.' : 'بيانات غلط.';
  }
  return false;
}
async function renderAdmin() {
  const app = $('#app');
  let status;
  try { status = await api('/api/auth/status'); } catch { status = { has_password: false }; }
  if (!status.has_password) {
    app.innerHTML = `<h1>إنشاء حساب لوحة التحكم</h1><p class="muted">أول مرة تفتح اللوحة: أنشئ اسم مستخدم وكلمة مرور (8 أحرف على الأقل). تُحفظ كلمة المرور مشفرة على السيرفر.</p>
      <form onsubmit="doSetup(event)"><label>اسم المستخدم</label><input name="username" required minlength="3">
      <label>كلمة المرور</label><input name="password" type="password" required minlength="8">
      <div style="margin-top:12px"><button>إنشاء الحساب</button></div><p id="auth-msg"></p></form>`;
    return;
  }
  const _p = location.pathname;
  if (_p === '/admin/forgot') { await renderForgot(); return; }
  if (_p === '/admin/reset') { await renderReset(); return; }
  if (!token) {
    app.innerHTML = `<h1>تسجيل الدخول للوحة التحكم</h1>
      <form onsubmit="doLogin(event)"><label>اسم المستخدم</label><input name="username" required>
      <label>كلمة المرور</label><input name="password" type="password" required>
      <div style="margin-top:12px"><button>دخول</button></div><p id="auth-msg"></p></form>
      <p class="muted"><a href="/admin/forgot">نسيت كلمة المرور؟</a></p>`;
    return;
  }
  try { ADMIN = await api('/api/admin'); } catch (e) { token = ''; localStorage.removeItem('pw_token'); renderAdmin(); return; }
  await loadThemes();
  const unread = ADMIN.submissions.filter((s) => !s.is_read).length;
  const menuHtml = ADMIN_MENU.map((g) => `${g.section ? `<h3>${g.section}</h3>` : ''}${g.items.map(([k, l]) => `<button class="${adminTab === k ? 'active' : ''}" onclick="setTab('${k}')">${l}${k === 'messages' && unread ? `<span class="badge">${unread}</span>` : ''}</button>`).join('')}`).join('');
  app.innerHTML = `<h1>لوحة التحكم</h1>
    <p class="muted">أهلاً <span id="admin-greet-name">${esc(ADMIN.settings.site_name || '')}</span></p>
    <div class="admin-layout">
      <aside class="admin-sidebar">${menuHtml}
        <div class="side-foot"><a href="/">عرض الموقع ←</a><br><br><button class="ghost small" onclick="doLogout()">تسجيل الخروج</button></div>
      </aside>
      <div id="tab-body"></div>
    </div>`;
  renderTab();
}
function setTab(t) { adminTab = t; renderAdmin(); }
function richToolbar(id, dir) {
  const btn = (label, cmd, val) => `<button type="button" onmousedown="event.preventDefault()" onclick="fmt('${id}','${cmd}'${val !== undefined ? `,'${val}'` : ''})">${label}</button>`;
  return `<div class="editor-wrap">
    <div class="toolbar editor-toolbar" role="toolbar">
      ${btn('عريض', 'bold')}${btn('مائل', 'italic')}${btn('تحته خط', 'underline')}${btn('يتشطب', 'strikeThrough')}
      <span class="tb-sep"></span>
      ${btn('عنوان 2', 'formatBlock', 'H2')}${btn('عنوان 3', 'formatBlock', 'H3')}${btn('فقرة', 'formatBlock', 'P')}
      <span class="tb-sep"></span>
      ${btn('• قائمة', 'insertUnorderedList')}${btn('1. قائمة', 'insertOrderedList')}${btn('اقتباس', 'formatBlock', 'BLOCKQUOTE')}
      <span class="tb-sep"></span>
      ${btn('رابط', 'createLink')}${btn('كود', 'inlineCode')}${btn('مربع كود', 'formatBlock', 'PRE')}
      <span class="tb-sep"></span>
      ${btn('يمين', 'justifyRight')}${btn('وسط', 'justifyCenter')}${btn('يسار', 'justifyLeft')}
      <span class="tb-sep"></span>
      ${btn('⇄ اتجاه', 'toggleDir')}${btn('مسح التنسيق', 'clearFormat')}
    </div>
    <div class="rich rich-editor" id="${id}" contenteditable="true" dir="${dir || 'rtl'}" data-placeholder="اكتب هنا…"></div></div>`;
}
function fmt(id, cmd, val) {
  const el = document.getElementById(id);
  if (cmd === 'createLink') { const u = prompt('رابط:'); if (u) document.execCommand('createLink', false, u); if (el) el.focus(); return; }
  if (cmd === 'inlineCode') {
    const sel = window.getSelection();
    if (sel && sel.toString()) document.execCommand('insertHTML', false, '<code>' + esc(sel.toString()) + '</code>');
    else document.execCommand('insertHTML', false, '<code>كود</code>');
    if (el) el.focus(); return;
  }
  if (cmd === 'toggleDir') { if (el) { el.dir = el.dir === 'ltr' ? 'rtl' : 'ltr'; el.focus(); } return; }
  if (cmd === 'clearFormat') { document.execCommand('removeFormat', false, null); document.execCommand('formatBlock', false, 'P'); if (el) el.focus(); return; }
  document.execCommand(cmd, false, val || null);
  if (el) el.focus();
}
function themeCardHtml(t) {
  const c = t.colors;
  const active = ADMIN.settings.theme === t.id;
  const hasCustom = !!((ADMIN.settings.theme_custom || {})[t.id]);
  return `<div class="theme-card ${active ? 'active' : ''}" onclick="pickTheme('${t.id}')">
    <div class="theme-preview" style="background:${c.bg};color:${c.text};border-bottom:2px solid ${c.border}">
      <div class="tp-title" style="font-family:${t.id === 'warm-paper' ? "'Playfair Display','Amiri',serif" : t.id === 'brutal-signal' ? "'Space Grotesk','Cairo',sans-serif" : "'Space Grotesk','Cairo',sans-serif"}">${esc(t.name_ar)}</div>
      <div class="tp-sub" style="color:${c.muted}">${esc(t.name)} — ${t.layout === 'bento' ? 'شبكة بنتو' : t.layout === 'glass' ? 'بطاقات زجاجية' : t.layout === 'editorial' ? 'تحريري' : t.layout === 'brutalist' ? 'شبكة مكسورة' : 'سيرة ذاتية'}</div>
      <div class="tp-bar" style="background:${c.accent}"></div>
      <div class="tp-chips"><i style="background:${c.bg};border:1px solid ${c.border}"></i><i style="background:${c.surface};border:1px solid ${c.border}"></i><i style="background:${c.accent}"></i><i style="background:${c.accent2}"></i></div>
    </div>
    <div class="theme-body"><p>${esc(t.description)}</p>
      <div class="theme-meta">الخطوط: ${esc(t.fonts)}</div>
      <div class="theme-actions">${active ? '<span class="active-badge">مفعّل حالياً ✓</span>' : '<button class="small">تفعيل الثيم</button>'}${active ? `<button class="small ghost" onclick="event.stopPropagation();resetTheme()" title="إرجاع ألوان وخط الثيم الحالي لألوانه الأصلية">إعادة الافتراضي</button>` : ''}${hasCustom ? '<span class="muted" style="font-size:12px">• مخصّص</span>' : ''}<span class="muted" style="font-size:12px">اضغط على البطاقة للتبديل فوراً</span></div>
    </div></div>`;
}
function renderTab() {
  const el = $('#tab-body'); if (!el) return;
  const s = ADMIN.settings;
  if (adminTab === 'dashboard') {
    const published = ADMIN.posts.filter((p) => p.status === 'published').length;
    const drafts = ADMIN.posts.filter((p) => p.status !== 'published').length;
    el.innerHTML = `<h2>لوحة المعلومات</h2>
      <div class="stat-grid">
        <div class="stat" onclick="setTab('pages')"><b>${ADMIN.pages.length}</b><span>صفحة</span></div>
        <div class="stat" onclick="setTab('blog')"><b>${published}</b><span>مقال منشور</span></div>
        <div class="stat" onclick="setTab('blog')"><b>${drafts}</b><span>مسودة</span></div>
      </div>
      <div id="stats-box"><p class="muted">جارٍ تحميل إحصائيات الزوار…</p></div>`;
    loadStats(statsDays);
  } else if (adminTab === 'mypage') {
    el.innerHTML = `<h2>صفحتي</h2>
      <div class="card"><h3>اسمع كل يوم</h3>
      <div id="audio-box"><p class="muted">جارٍ تحميل المقاطع…</p></div></div>
      <div class="card"><h3>تقدّمي</h3>
      <p class="muted">سجل كل الدروس والحلقات اللي خلصتها — عشان تعرف درست قد إيه.</p>
      <div id="progress-box"><p class="muted">جارٍ تحميل تقدّمك…</p></div></div>
      <div class="card"><h3>برامج دروس الإنجليزية</h3>
      <p class="muted">اختر برامج BBC اللي تظهر في الدروس والمقاطع الصوتية — البرامج غير المختارة تختفي من صفحتي.</p>
      <div id="lesson-progs-box"><p class="muted">جارٍ تحميل البرامج…</p></div></div>
      <div class="card"><h3>Learn English</h3>
      <div id="lessons-box"><p class="muted">جارٍ تحميل الدروس…</p></div></div>
      <div class="card"><h3>بياناتي الدراسية</h3>
      <p class="muted">بياناتك دي هي اللي بتحدد توافق المنح معك — عدّلها وهتتغير شارات التوافق فوراً.</p>
      <form id="profile-form" onsubmit="return saveStudentProfile(event)">
      <div class="be-row"><div><label>التقدير (%)</label><input name="grade_pct" type="number" min="0" max="100" step="1"></div>
      <div><label>العمر (سنة)</label><input name="age" type="number" min="0" max="120" step="1"></div>
      <div><label>الميزانية الكلية (جنيه)</label><input name="budget_egp" type="number" min="0" step="1000"></div></div>
      <label style="display:flex;gap:8px;align-items:center;width:auto;margin-top:10px"><input type="checkbox" name="stem" style="width:auto"> مؤهل هندسي أو علمي سابق (بكالوريوس علوم/هندسة)</label>
      <div style="margin-top:10px"><label>مجالات الاهتمام</label><div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:6px">
      <label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" name="fields" value="ai" style="width:auto"> ذكاء اصطناعي</label>
      <label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" name="fields" value="cs" style="width:auto"> علوم حاسب</label>
      <label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" name="fields" value="automation" style="width:auto"> أتمتة</label>
      <label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" name="fields" value="business-systems" style="width:auto"> نظم أعمال</label>
      <label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" name="fields" value="business-dev" style="width:auto"> تطوير أعمال</label></div></div>
      <div class="be-row" style="margin-top:10px"><div><label>شهادة الإنجليزية</label><select name="cert"><option value="none">لا يوجد</option><option value="duolingo">Duolingo English Test</option><option value="ielts">IELTS</option><option value="other">أخرى</option></select></div>
      <div><label>درجة الشهادة (إن وجدت)</label><input name="cert_score" placeholder="مثال: 6.5 أو 105"></div></div>
      <div style="margin-top:12px"><button>حفظ بياناتي</button></div><p id="profile-msg"></p></form></div>
      <div class="card"><h3>المنح والدراسة في الخارج</h3>
      <div id="scholarships-box"><p class="muted">جارٍ تحميل المنح…</p></div>
      </div>
      <div class="card"><h3>إضافة / تعديل منحة</h3>
      <p class="muted">للتعديل اضغط "تعديل" من داخل أي منحة — البيانات تملأ النموذج هنا.</p>
      <form id="sch-form" onsubmit="return saveScholarship(event)">
      <input type="hidden" name="id">
      <div class="be-row"><div><label>اسم المنحة *</label><input name="title" required></div>
      <div><label>الجهة المانحة</label><input name="provider"></div>
      <div><label>الدولة</label><input name="country"></div></div>
      <div class="be-row"><div><label>الموعد النهائي</label><input name="deadline" placeholder="مثال: 15 يناير 2027"></div>
      <div><label>نوع التمويل</label><select name="funding_type"><option value="full">ممولة بالكامل</option><option value="partial">تمويل جزئي</option><option value="self">على حسابي</option></select></div>
      <div><label>الحالة</label><select name="status"><option value="open">مفتوحة الآن</option><option value="upcoming">تفتح قريباً</option><option value="closed">مغلقة</option></select></div></div>
      <div class="be-row"><div><label>رابط المنحة</label><input name="link" placeholder="https://…"></div>
      <div><label>مجالات المنحة</label><input name="fields" placeholder="مثال: ai, cs — أو all"></div>
      <div><label>التكلفة التقديرية (جنيه)</label><input name="cost_egp" type="number" min="0" step="1000"></div></div>
      <div class="be-row"><div><label>الحد الأدنى للتقدير (%)</label><input name="min_grade" type="number" min="0" max="100" step="1"></div>
      <div><label>الحد الأقصى للسن</label><input name="max_age" type="number" min="0" max="120" step="1"></div>
      <div><label>متطلب الإنجليزية</label><input name="lang_req" placeholder="مثال: IELTS 6.5"></div></div>
      <label>الوصف</label><input name="description">
      <div class="be-row"><div><label>سبب الحظر (إن وجد)</label><input name="blocked_reason"></div>
      <div><label>اختبار آخر مطلوب</label><input name="test_req" placeholder="مثال: SAT"></div>
      <div><label style="display:flex;gap:8px;align-items:center;width:auto;margin-top:22px"><input type="checkbox" name="needs_stem" style="width:auto"> تتطلب مؤهلاً هندسياً/علمياً سابقاً</label></div></div>
      <div style="margin-top:12px"><button>حفظ المنحة</button> <button type="button" class="ghost" onclick="resetSchForm()">مسح النموذج</button></div><p id="sch-msg"></p></form></div>
      <div class="card"><h3>احدث الاخبار</h3>
      <div id="feed-filter" style="margin-bottom:8px"></div>
      <div id="feed-box"><p class="muted">جارٍ تحميل الأخبار…</p></div>
      <div style="margin-top:10px"><button class="ghost small" onclick="loadFeed(true)">تحديث الأخبار الآن</button> <span id="feed-meta" class="muted"></span></div>
      <p class="muted" style="margin-top:6px">الأخبار بتتحدث تلقائياً كل يوم، والسجل بيحتفظ بآخر 15 موضوع بس — 5 في كل صفحة.</p></div>
      <div class="card"><h3>ادارة المصادر</h3>
      <p class="muted">أوقف متابعة أي مصدر، أو علّم نوع أخبار كامل كـ"غير مهم" لإخفائه من الأخبار.</p>
      <div id="sources-box"><p class="muted">جارٍ التحميل…</p></div>
      <form onsubmit="return addFeedSource(event)" style="margin-top:12px">
      <div class="be-row"><div><label>اسم المصدر</label><input name="name" required></div>
      <div><label>رابط RSS</label><input name="url" required placeholder="https://…/feed"></div>
      <div><label>النوع</label><select name="category"><option value="ai">الذكاء الاصطناعي</option><option value="tech">التكنولوجيا</option></select></div></div>
      <div style="margin-top:10px"><button>إضافة المصدر</button></div><p id="src-msg"></p></form></div>`;
    renderLessons();
    loadAudio();
    loadLessonEpisodes();
    loadLessonProgrammes();
    loadProfileForm();
    loadProgress();
    loadScholarships();
    loadFeed(false);
  } else if (adminTab === 'settings') {
    el.innerHTML = `<h2>إعدادات الموقع</h2>
      <p class="muted">اضغط على أي قيمة لتعديلها في نفس المكان — تُحفظ تلقائياً عند الضغط على Enter أو خارج الخانة.</p>
      <p id="settings-msg" class="saved-flash"></p>
      ${settingGroupHtml('الموقع', ['site_name', 'description', 'bio', 'job_title', 'hero_text'])}
      ${settingGroupHtml('التواصل', ['email', 'phone', 'location'])}
      ${settingGroupHtml('السوشيال', ['github', 'linkedin', 'twitter', 'facebook'])}
      ${(() => { const ls = (ADMIN.settings.languages && typeof ADMIN.settings.languages === 'object') ? ADMIN.settings.languages : { enabled: true, active: ['ar', 'en', 'de'] }; const act = Array.isArray(ls.active) ? ls.active : ['ar', 'en', 'de']; return `<div class="card settings-group"><h3>لغات الموقع</h3>
      <p class="muted">تفعيل تغيير اللغة يظهر أزرار اللغات في أعلى الموقع للزوار. اللغات المفعّلة هي اللي تظهر في الأزرار — واجهة الموقع بس هي اللي بتتترجم، أما المحتوى (الصفحات والمقالات) فيبقى باللغة اللي اتكتب بيها.</p>
      <label style="display:flex;gap:8px;align-items:center;width:auto"><input type="checkbox" id="lang-enabled" style="width:auto" ${ls.enabled !== false ? 'checked' : ''}> تفعيل تغيير اللغة</label>
      <div style="margin-top:10px;display:flex;gap:16px;flex-wrap:wrap">${['ar', 'en', 'de'].map((c) => `<label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" class="lang-check" value="${c}" style="width:auto" ${act.includes(c) ? 'checked' : ''}> ${(window.LANGS && window.LANGS[c].name) || c}</label>`).join('')}</div>
      <div style="margin-top:12px"><button type="button" onclick="saveLanguages()">حفظ اللغات</button></div><p id="lang-msg"></p></div>`; })()}`;
  } else if (adminTab === 'appearance') {
    // Customization is per theme: this form edits only the active theme's entry.
    const c = (s.theme_custom || {})[s.theme] || {};
    const at = activeThemeMeta();
    el.innerHTML = `<h2>الثيمات (${(THEME_META || FALLBACK_THEMES).length})</h2>
      <p class="muted">اضغط على أي ثيم لتفعيله فوراً — يتغير شكل الموقع مباشرة بدون إعادة نشر. الثيم الحالي: <b>${esc(at.name_ar)}</b></p>
      <div class="theme-grid">${(THEME_META || FALLBACK_THEMES).map(themeCardHtml).join('')}</div>
      <h2>تخصيص الثيم الحالي (${esc(at.name_ar)})</h2>
      <p class="muted">التخصيص يُحفظ لهذا الثيم فقط — عند تبديل الثيم يرجع كل ثيم لألوانه الأصلية، وتخصيصه يبقى محفوظاً له وحده.</p><form onsubmit="saveThemeCustom(event)">
      <div class="num-row"><div class="num-field"><label>لون التمييز</label><div class="color-row"><input name="accent" type="color" value="${c.accent || at.colors.accent}" oninput="this.nextElementSibling.textContent=this.value"><span class="color-hex">${c.accent || at.colors.accent}</span></div></div><div class="num-field"><label>لون الخلفية</label><div class="color-row"><input name="background" type="color" value="${c.background || at.colors.bg}" oninput="this.nextElementSibling.textContent=this.value"><span class="color-hex">${c.background || at.colors.bg}</span></div></div></div>
      <label>الخط (يستبدل خط الثيم)</label><select name="font"><option value="">— خط الثيم الافتراضي —</option>${FONTS.map((f) => `<option ${c.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
      <div class="num-row"><div class="num-field"><label>حجم الخط (%)</label><input name="fontSize" type="number" min="88" max="112" step="1" value="${c.fontSize || 100}"></div><div class="num-field"><label>استدارة البطاقات (px)</label><input name="radius" type="number" min="0" max="24" step="1" value="${c.radius ?? 16}"></div></div>
      <div style="margin-top:12px"><button>حفظ التخصيص</button> <button type="button" class="ghost" onclick="resetTheme()">إعادة الافتراضي</button></div><p id="save-msg"></p></form>`;
  } else if (adminTab === 'pages') {
    const tree = pageTree(ADMIN.pages);
    el.innerHTML = `<h2>الصفحات</h2><p class="muted">اضغط على اسم أي صفحة أو رابطها لتعديله في نفس المكان — اضغط Enter أو اضغط خارج الخانة للحفظ.</p>
      <p id="page-msg" class="saved-flash"></p>
      <div class="table-scroll"><table class="pages-table"><tr><th>العنوان</th><th>الرابط</th><th>النوع</th><th>ظاهرة</th></tr>
      ${tree.map((row) => pageRowHtml(row.p, row.depth)).join('')}</table></div>
      <div id="page-editor"></div>
      <h3>صفحة جديدة</h3>
      <form onsubmit="addPage(event)" class="page-form">
        <input name="title" required placeholder="عنوان الصفحة" oninput="suggestSlug(this)">
        <input name="slug" placeholder="الرابط — مثال: about-us" oninput="this.dataset.touched=1">
        <select name="page_type" onchange="toggleNewPageFields(this.value)">
          <option value="text">نص عادي</option><option value="widget">ودجت جاهز</option><option value="code">عرض أكواد</option>
        </select>
        <select name="parent_id"><option value="">— بلا صفحة أم (مستوى أعلى) —</option>${ADMIN.pages.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</select>
        <input name="browser_title" placeholder="عنوان المتصفح (اختياري — افتراضياً نفس العنوان)">
        <input name="description" placeholder="وصف الصفحة في المتصفح (اختياري)">
        <div id="new-page-extra" style="grid-column:1 / -1"></div>
        <div style="grid-column:1 / -1;margin-top:4px"><button>إضافة الصفحة</button></div>
      </form>`;
  } else if (adminTab === 'blocks') {
    // Visual layout manager: blocks shown as they appear on the site (12-col grid),
    // drag with the mouse to reorder, click a block to edit it in a panel below it.
    // Sizes are numbers (1-12 columns), not sliders. Root cause of the old bug:
    // the old ↑ ↓ buttons only swapped sort_order, and blocks created with the
    // same sort_order never moved. Dragging here assigns distinct 0..n orders.
    const pageSlugs = [...new Set(ADMIN.pages.map((p) => p.slug))];
    const sel = window._blocksPage && pageSlugs.includes(window._blocksPage) ? window._blocksPage : 'home';
    window._blocksPage = sel;
    const list = ADMIN.blocks.filter((b) => b.page_slug === sel).sort((a, b2) => (a.sort_order - b2.sort_order) || (a.id - b2.id));
    el.innerHTML = `<h2>البلوكات والتخطيط</h2>
      <p class="muted">دي معاينة حية لشكل البلوكات على الموقع — اسحب أي بلوك بالماوس عشان تغير مكانه، واضغط عليه عشان تعدله. العرض بيتكتب بالأرقام: 12 = الصفحة كلها (100%)، 6 = النص (50%)، 4 = التلت (33%).</p>
      <label>الصفحة</label><select onchange="window._blocksPage=this.value;window._selBlock=null;refreshAdmin();">${pageSlugs.map((s2) => `<option ${sel === s2 ? 'selected' : ''}>${s2}</option>`).join('')}</select>
      <div class="layout-canvas" id="layout-canvas" ondragover="layoutDragOver(event)" ondrop="layoutDrop(event)">${list.map((b) => layoutTileHtml(b)).join('') || '<p class="muted">لا توجد بلوكات في هذه الصفحة بعد.</p>'}</div>
      <div id="block-editor"></div>
      <h3>بلوك جديد</h3><form onsubmit="addBlock(event)"><label>النوع</label><select name="type"><option value="text">نص منسق</option><option value="skills">مهارات</option><option value="certificates">شهادات</option><option value="projects">مشاريع</option><option value="journey">رحلة تعلم</option><option value="about">نبذة عني</option><option value="form">نموذج اتصل بنا</option><option value="contact-info">بيانات التواصل</option><option value="blog-list">قائمة المقالات</option></select>
      <label>العنوان</label><input name="title" required><label>الصفحة</label><input name="page_slug" value="home"><div style="margin-top:10px"><button>إضافة</button></div></form>`;
    if (window._selBlock) { const sb = ADMIN.blocks.find((x) => x.id === window._selBlock); if (sb && sb.page_slug === sel) openBlockEditor(sb.id); }
  } else if (adminTab === 'header') {
    // Header blocks only: the hero card (name, job, description, contact, social),
    // shown on the pages chosen below. Managed here, separate from page blocks.
    window._blocksPage = 'header';
    const list = ADMIN.blocks.filter((b) => b.page_slug === 'header').sort((a, b2) => (a.sort_order - b2.sort_order) || (a.id - b2.id));
    const hero = list.find((b) => b.type === 'hero');
    const pages = (hero && hero.content && hero.content.pages) || [];
    const pageOpts = [{ slug: 'home', title: 'الرئيسية' }, { slug: 'blog', title: 'المدونة' }, ...ADMIN.pages.map((p) => ({ slug: p.slug, title: p.title }))];
    el.innerHTML = `<h2>الهيدر</h2>
      <p class="muted">الجزء العلوي من الموقع — الاسم والمسمى والنبذة وبيانات التواصل وروابط التواصل الاجتماعي — بلوك واحد يظهر في الصفحات اللي تختارها تحت. محتواه (الاسم والمسمى والنبذة) بيتعدل من إعدادات الموقع.</p>
      <div class="layout-canvas" id="layout-canvas" ondragover="layoutDragOver(event)" ondrop="layoutDrop(event)">${list.map((b) => layoutTileHtml(b)).join('') || '<p class="muted">لا توجد بلوكات في الهيدر بعد.</p>'}</div>
      <div id="block-editor"></div>
      ${hero ? `<h3>الصفحات التي يظهر فيها الهيدر</h3><p class="muted">اضغط على أي صفحة لنقلها بين القائمتين — يُحفظ التغيير فوراً.</p><div class="header-pages"><div class="hp-box hp-on"><h4>مفعّل — يظهر فيها الهيدر</h4><div class="hp-list">${pageOpts.filter((o) => pages.includes(o.slug)).map((o) => `<button type="button" class="hp-chip" onclick="toggleHeaderPage(${hero.id},'${esc(o.slug)}')">${esc(o.title)} <span class="muted">(${esc(o.slug)})</span></button>`).join('') || '<p class="muted">لا توجد صفحات مفعّلة — اضغط على صفحة من القائمة التانية لتفعيلها.</p>'}</div></div><div class="hp-box hp-off"><h4>غير مفعّل — لا يظهر فيها الهيدر</h4><div class="hp-list">${pageOpts.filter((o) => !pages.includes(o.slug)).map((o) => `<button type="button" class="hp-chip" onclick="toggleHeaderPage(${hero.id},'${esc(o.slug)}')">${esc(o.title)} <span class="muted">(${esc(o.slug)})</span></button>`).join('') || '<p class="muted">كل الصفحات مفعّلة.</p>'}</div></div></div>` : '<p class="muted">أضف بلوك هيدر من النموذج تحت عشان تظهر إعدادات الصفحات.</p>'}
      <h3>بلوك جديد في الهيدر</h3><form onsubmit="addHeaderBlock(event)"><label>النوع</label><select name="type"><option value="hero">هيدر (الاسم والمسمى والنبذة)</option><option value="text">نص منسق</option></select>
      <label>العنوان</label><input name="title" required><div style="margin-top:10px"><button>إضافة</button></div></form>`;
    if (window._selBlock) { const sb = ADMIN.blocks.find((x) => x.id === window._selBlock); if (sb && sb.page_slug === 'header') openBlockEditor(sb.id); }
  } else if (adminTab === 'footer') {
    // Footer blocks only: contact + certificates, each on a single line at the
    // bottom of every page. Managed here, separate from the page blocks.
    window._blocksPage = 'footer';
    const list = ADMIN.blocks.filter((b) => b.page_slug === 'footer').sort((a, b2) => (a.sort_order - b2.sort_order) || (a.id - b2.id));
    el.innerHTML = `<h2>الفوتر</h2>
      <p class="muted">البلوكات دي بتظهر في تذييل الموقع (آخر كل صفحة) على سطر واحد — الشهادات بتتحرك بشكل تلقائي، وبيانات التواصل في سطر واحد. دي منفصلة عن بلوكات الصفحات، وإعداداتها هنا بس.</p>
      <div class="layout-canvas" id="layout-canvas" ondragover="layoutDragOver(event)" ondrop="layoutDrop(event)">${list.map((b) => layoutTileHtml(b)).join('') || '<p class="muted">لا توجد بلوكات في الفوتر بعد.</p>'}</div>
      <div id="block-editor"></div>
      <h3>بلوك جديد في الفوتر</h3><form onsubmit="addFooterBlock(event)"><label>النوع</label><select name="type"><option value="contact-info">بيانات التواصل</option><option value="certificates">شهادات</option><option value="text">نص منسق</option></select>
      <label>العنوان</label><input name="title" required><div style="margin-top:10px"><button>إضافة</button></div></form>`;
    if (window._selBlock) { const sb = ADMIN.blocks.find((x) => x.id === window._selBlock); if (sb && sb.page_slug === 'footer') openBlockEditor(sb.id); }
  } else if (adminTab === 'blog') {
    const cats = [...new Set(ADMIN.posts.map((p) => (p.category || '').trim()).filter(Boolean))];
    el.innerHTML = `<h2>المقالات</h2>${ADMIN.posts.map((p) => `<div class="card post-row"><div class="post-row-info"><b>${esc(p.title)}</b> — ${p.status === 'published' ? 'منشورة' : 'مسودة'}${p.category ? ` — القسم: ${esc(p.category)}` : ''}${p.tags ? ` — ${esc(p.tags)}` : ''}</div><div class="post-row-actions"><button class="small" onclick="editPost(${p.id})">تحرير</button><button class="small btn-danger" onclick="delPost(${p.id})">حذف</button></div></div>`).join('')}
      <div id="post-editor"></div><h3>مقال جديد</h3><form onsubmit="addPost(event)"><label>العنوان</label><input name="title" required>
      <label>القسم</label><input name="category" list="cat-list" placeholder="مثال: برمجة"><datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <label>تاجات (افصل بينها بفاصلة)</label><input name="tags" placeholder="مثال: SAP HCM, HR"> <button type="button" class="ghost small" onclick="autoTags(this)">توليد التاجات تلقائياً</button>
      ${richToolbar('new-post')}<label>الحالة</label><select name="status"><option value="draft">مسودة</option><option value="published">منشورة</option></select><div style="margin-top:10px"><button>إضافة</button></div></form>`;
  } else if (adminTab === 'messages') {
    el.innerHTML = `<h2>الرسائل (${ADMIN.submissions.filter((s2) => !s2.is_read).length} غير مقروءة)</h2>
      ${ADMIN.submissions.map((m) => `<div class="card"><b>${esc(m.name)}</b> — ${esc(m.email)} <span class="muted">${esc(m.created_at)}</span><p>${esc(m.message)}</p>
      ${!m.is_read ? `<button class="small" onclick="markRead(${m.id})">تعليم كمقروءة</button> ` : ''}<button class="small ghost" onclick="delMsg(${m.id})">حذف</button></div>`).join('') || '<p class="muted">لا توجد رسائل.</p>'}`;
  } else if (adminTab === 'smtp') {
    el.innerHTML = `<h2>إعدادات البريد</h2>
      <p class="muted">من هنا تضبط إرسال الإيميلات (مثل رسائل استرجاع كلمة المرور) من غير أي متغيرات بيئة — اختار مزود البريد، وحط بيانات حسابك، وجرّب قبل ما تحفظ.</p>
      <div id="smtp-box"><p class="muted">جارٍ تحميل إعدادات البريد…</p></div>`;
    loadSmtpWizard();
  } else if (adminTab === 'security') {
    el.innerHTML = `<h2>الأمان</h2><p class="muted">بعد 5 محاولات دخول خاطئة يُقفل الدخول 15 دقيقة. الجلسة تنتهي بعد 7 أيام.</p>
      <form onsubmit="changeCreds(event)"><label>كلمة المرور الحالية</label><input name="currentPassword" type="password" required>
      <label>اسم المستخدم الجديد (اختياري)</label><input name="newUsername">
      <label>كلمة المرور الجديدة (اختياري، 8 أحرف على الأقل)</label><input name="newPassword" type="password" minlength="8">
      <div style="margin-top:12px"><button>حفظ بيانات الدخول</button></div><p id="save-msg"></p></form>`;
  }
}
// Visual layout manager: one tile per block, sized like the real homepage grid.
function layoutTileHtml(b) {
  const w = b.width >= 9 ? 'w12' : (b.width >= 5 ? 'w6' : 'w4');
  const pct = Math.round((b.width / 12) * 100);
  const items = (b.content && b.content.items) ? b.content.items.length : 0;
  const preview = items ? `${items} عناصر` : (WIDGET_AR[b.type] || b.type);
  return `<div class="layout-tile ${w} ${window._selBlock === b.id ? 'selected' : ''}" draggable="true" data-id="${b.id}"
    onclick="openBlockEditor(${b.id})"
    ondragstart="layoutDragStart(event,${b.id})" ondragend="layoutDragEnd(event)">
    <b>${esc(b.title)} — ${esc(WIDGET_AR[b.type] || b.type)}</b>
    <div class="muted">${esc(preview)}</div>
    <div class="muted">العرض ${b.width} / 12 (${pct}%) — الارتفاع ${b.height}</div>
    <div class="tile-hint">اسحب للتغيير • اضغط للتعديل</div></div>`;
}
let _dragId = null;
let _dropPlaceholder = null;
function layoutDragStart(e, id) {
  _dragId = id;
  const tile = e.currentTarget;
  tile.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', String(id)); } catch (_) {}
  // Close any open editor while dragging (it lives inside the canvas grid).
  const ed = document.getElementById('block-editor');
  if (ed) ed.innerHTML = '';
  window._selBlock = null;
  // Placeholder that shows exactly where the block will land.
  _dropPlaceholder = document.createElement('div');
  _dropPlaceholder.className = 'layout-placeholder ' + (tile.classList.contains('w6') ? 'w6' : tile.classList.contains('w4') ? 'w4' : 'w12');
  _dropPlaceholder.textContent = '⬇ أفلت هنا';
}
function layoutDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const canvas = document.getElementById('layout-canvas');
  if (!canvas || !_dropPlaceholder) return;
  if (_dropPlaceholder.contains(e.target)) return;
  const tile = e.target.closest ? e.target.closest('.layout-tile') : null;
  if (tile && +tile.dataset.id === _dragId) return;
  if (tile) {
    // Live shift: move the placeholder before/after the hovered tile (RTL-aware).
    const r = tile.getBoundingClientRect();
    const rtl = getComputedStyle(canvas).direction === 'rtl';
    const midX = r.left + r.width / 2;
    const before = rtl ? (e.clientX > midX) : (e.clientX < midX);
    canvas.insertBefore(_dropPlaceholder, before ? tile : tile.nextSibling);
  } else if (e.target === canvas || canvas.contains(e.target)) {
    canvas.appendChild(_dropPlaceholder);
  }
  document.querySelectorAll('.layout-tile.drop-target').forEach((t) => t.classList.remove('drop-target'));
  if (tile) tile.classList.add('drop-target');
}
function layoutDragEnd(e) {
  _dragId = null;
  if (e.currentTarget) e.currentTarget.classList.remove('dragging');
  if (_dropPlaceholder) { _dropPlaceholder.remove(); _dropPlaceholder = null; }
  document.querySelectorAll('.layout-tile.drop-target').forEach((t) => t.classList.remove('drop-target'));
}
async function layoutDrop(e) {
  e.preventDefault();
  const id = _dragId || parseInt((e.dataTransfer.getData('text/plain') || ''), 10);
  const canvas = document.getElementById('layout-canvas');
  if (!id || !canvas) return;
  // New order = tiles as they stand in the canvas, with the placeholder marking the drop spot.
  const order = [];
  canvas.querySelectorAll('.layout-tile, .layout-placeholder').forEach((el) => {
    if (el.classList.contains('layout-placeholder')) order.push(id);
    else if (+el.dataset.id !== id) order.push(+el.dataset.id);
  });
  if (!order.includes(id)) order.push(id);
  if (_dropPlaceholder) { _dropPlaceholder.remove(); _dropPlaceholder = null; }
  document.querySelectorAll('.layout-tile.drop-target').forEach((t) => t.classList.remove('drop-target'));
  // Optimistic: reorder the tiles in the DOM right away, no waiting for the server.
  const tiles = {};
  canvas.querySelectorAll('.layout-tile').forEach((t) => { tiles[+t.dataset.id] = t; });
  order.forEach((bid) => { if (tiles[bid]) canvas.appendChild(tiles[bid]); });
  _dragId = null;
  try {
    await api('/api/admin/blocks/reorder', { method: 'POST', body: JSON.stringify({ ids: order }) });
    ADMIN.blocks.forEach((b) => { const i = order.indexOf(b.id); if (i >= 0) b.sort_order = i; });
  } catch (err) {
    await refreshAdmin(); // restore the true order if the save failed
  }
}
// Editor panel that appears directly under the clicked block.
function openBlockEditor(id) {
  window._selBlock = id;
  const b = ADMIN.blocks.find((x) => x.id === id);
  const box = document.getElementById('block-editor');
  if (!b || !box) return;
  const tile = document.querySelector('.layout-tile[data-id="' + id + '"]');
  if (tile) tile.after(box);
  const posVal = b.position === 'sidebar-right' ? 'sidebar-right' : b.position === 'sidebar-left' ? 'sidebar-left' : 'center';
  box.innerHTML = `<div class="card block-editor"><h3>تعديل: ${esc(b.title)}</h3>
    <label>العنوان</label><input id="be-title" value="${esc(b.title)}">
    <label>الصفحة</label><select id="be-page">${[...new Set([...ADMIN.pages.map((p) => p.slug), b.page_slug])].map((s2) => `<option ${b.page_slug === s2 ? 'selected' : ''}>${s2}</option>`).join('')}</select>
    <div class="be-row">
      <div><label>العرض (أعمدة من 12)</label><input id="be-width" type="number" min="1" max="12" value="${b.width}" oninput="document.getElementById('be-width-pct').textContent=Math.round(this.value/12*100)+'%'"> <span id="be-width-pct">${Math.round(b.width / 12 * 100)}%</span></div>
      <div><label>الارتفاع (صفوف 1–4)</label><input id="be-height" type="number" min="1" max="4" value="${b.height}"></div>
      <div><label>الموضع في الصفحة</label><select id="be-pos">
      <option value="center" ${posVal === 'center' ? 'selected' : ''}>في المنتصف</option>
      <option value="sidebar-right" ${posVal === 'sidebar-right' ? 'selected' : ''}>يمين — شريط جانبي</option>
      <option value="sidebar-left" ${posVal === 'sidebar-left' ? 'selected' : ''}>شمال — شريط جانبي</option>
    </select></div>
    </div>
    ${b.type === 'blog-list' ? `<label>قسم المقالات المعروضة (اتركه فارغاً لعرض كل الأقسام)</label><input id="be-category" list="cat-list" value="${esc((b.content || {}).category || '')}" placeholder="مثال: برمجة"><datalist id="cat-list">${[...new Set((SITE.posts || []).map((p) => (p.category || '').trim()).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>` : ''}
    ${itemEditorHtml(b)}
    <div class="block-actions" style="margin-top:10px">
      <button class="small" onclick="saveBlockEditor(${b.id})">حفظ التعديلات</button>
      <button class="small ghost" onclick="copyBlock(${b.id})">نسخ لصفحة أخرى</button>
      <button class="small ghost" onclick="delBlock(${b.id})">حذف</button>
      <button class="small ghost" onclick="window._selBlock=null;refreshAdmin();">إغلاق</button>
      <span class="muted" id="be-msg"></span>
    </div></div>`;
  document.querySelectorAll('.layout-tile').forEach((t) => t.classList.toggle('selected', +t.dataset.id === id));
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
async function saveBlockEditor(id) {
  const b = ADMIN.blocks.find((x) => x.id === id);
  if (!b) return;
  const w = Math.max(1, Math.min(12, parseInt(document.getElementById('be-width').value, 10) || b.width));
  const h = Math.max(1, Math.min(4, parseInt(document.getElementById('be-height').value, 10) || b.height));
  const title = document.getElementById('be-title').value.trim() || b.title;
  const page = document.getElementById('be-page').value;
  const pos = document.getElementById('be-pos').value;
  // Items/text in the same single save (before: a second PUT + full refresh = the ~3s lag).
  const c = { ...(b.content || {}) };
  if (ITEM_WIDGETS.includes(b.type)) c.items = collectBlockItems(id, b.type) || [];
  else { const ta = document.getElementById('block-text-' + id); if (ta) c.text = ta.value; }
  if (b.type === 'blog-list') { const ci = document.getElementById('be-category'); if (ci) c.category = ci.value.trim(); }
  const msg = document.getElementById('be-msg');
  if (msg) msg.textContent = 'جارٍ الحفظ…';
  // Optimistic: update the tile in place so the change feels instant.
  const tile = document.querySelector('.layout-tile[data-id="' + id + '"]');
  if (tile) tile.outerHTML = layoutTileHtml({ ...b, title, width: w, height: h, page_slug: page, position: pos, content: c });
  try {
    await api('/api/admin/blocks/' + id, { method: 'PUT', body: JSON.stringify({ ...b, title, page_slug: page, width: w, height: h, position: pos, content: c }) });
    Object.assign(b, { title, page_slug: page, width: w, height: h, position: pos, content: c });
    const m2 = document.getElementById('be-msg');
    if (m2) m2.textContent = 'تم الحفظ ✓';
    if (page !== (window._blocksPage || 'home')) await refreshAdmin(); // moved to another page — re-filter
  } catch (err) {
    const m2 = document.getElementById('be-msg');
    if (m2) m2.textContent = 'تعذر الحفظ: ' + err.message;
    renderTab(); // restore the true state
  }
}
const PAGE_TYPE_AR = { text: 'نص', widget: 'ودجت', code: 'أكواد' };
const WIDGET_AR = { form: 'نموذج اتصل بنا', 'contact-info': 'بيانات التواصل', skills: 'المهارات', projects: 'المشاريع', certificates: 'الشهادات', about: 'نبذة عني', journey: 'رحلة التعلم', 'blog-list': 'قائمة المقالات' };
// Widget types that show their own items (empty state when a page has none yet).
const LIST_WIDGETS = ['skills', 'projects', 'certificates', 'journey', 'about'];
// Widgets whose content is a list of items edited per widget.
const ITEM_WIDGETS = ['skills', 'projects', 'certificates', 'journey'];
const ITEM_WIDGET_NOTE = {
  hero: 'يعرض من إعدادات الموقع (الاسم والمسمى والنبذة).',
  form: 'نموذج اتصل بنا — يعرض تلقائياً.',
  'contact-info': 'يعرض من إعدادات الموقع (البريد والهاتف وروابط التواصل).',
  'blog-list': 'يعرض المقالات المنشورة تلقائياً.',
};

// ---------- widget item editors (one editor per widget, fields match its content) ----------
function itemRowHtml(type, item) {
  const it = item || {};
  const lvl = Math.max(0, Math.min(100, parseInt(it.level, 10) || 0));
  if (type === 'skills' || type === 'journey') {
    return `<div class="item-row skill">
      <input class="it-name" value="${esc(it.name || '')}" placeholder="${type === 'skills' ? 'اسم المهارة' : 'اسم المرحلة'}">
      <label class="it-level"><input class="it-level-range" type="range" min="0" max="100" value="${lvl}" oninput="this.nextElementSibling.textContent=this.value+'%'"><span>${lvl}%</span></label>
      <label class="it-coming"><input class="it-coming-box" type="checkbox" ${it.coming ? 'checked' : ''}> قريباً</label>
      <button type="button" class="small ghost" onclick="this.closest('.item-row').remove()">حذف</button></div>`;
  }
  if (type === 'projects') {
    return `<div class="item-row project">
      <input class="it-name" value="${esc(it.name || '')}" placeholder="اسم المشروع">
      <input class="it-desc" value="${esc(it.desc || '')}" placeholder="وصف مختصر">
      <input class="it-tech" value="${esc(it.tech || '')}" placeholder="التقنيات — افصل بفاصلة">
      <label class="it-level"><span>اكتمال</span><input class="it-level-range" type="range" min="0" max="100" value="${lvl}" oninput="this.nextElementSibling.textContent=this.value+'%'"><span>${lvl}%</span></label>
      <input class="it-demo" dir="ltr" value="${esc(it.demo || '')}" placeholder="رابط الديمو https://…">
      <button type="button" class="small ghost" onclick="this.closest('.item-row').remove()">حذف</button></div>`;
  }
  if (type === 'certificates') {
    return `<div class="item-row cert">
      <input class="it-name" value="${esc(it.name || '')}" placeholder="اسم الشهادة">
      <input class="it-issuer" value="${esc(it.issuer || '')}" placeholder="الجهة المانحة">
      <button type="button" class="small ghost" onclick="this.closest('.item-row').remove()">حذف</button></div>`;
  }
  return '';
}
function itemEditorHtml(b) {
  const c = b.content || {};
  if (ITEM_WIDGETS.includes(b.type)) {
    const rows = (c.items || []).map((it) => itemRowHtml(b.type, it)).join('');
    return `<div class="items-editor" id="items-editor-${b.id}">
      <div class="items-list">${rows}</div>
      <div class="items-actions">
        <button type="button" class="small" onclick="addItemRow(${b.id},'${b.type}')">+ إضافة عنصر</button>
        <button type="button" class="small" onclick="saveBlockItems(${b.id})">حفظ العناصر</button>
        <span class="muted items-msg" id="items-msg-${b.id}"></span>
      </div></div>`;
  }
  if (b.type === 'about' || b.type === 'text') {
    return `<div class="items-editor" id="items-editor-${b.id}">
      <textarea id="block-text-${b.id}" rows="4" placeholder="اكتب النص هنا…">${esc(c.text || '')}</textarea>
      <div class="items-actions">
        <button type="button" class="small" onclick="saveBlockItems(${b.id})">حفظ النص</button>
        <span class="muted items-msg" id="items-msg-${b.id}"></span>
      </div></div>`;
  }
  return `<p class="muted">${ITEM_WIDGET_NOTE[b.type] || 'يعرض تلقائياً.'}</p>`;
}
function addItemRow(blockId, type) {
  const list = document.querySelector(`#items-editor-${blockId} .items-list`);
  if (!list) return;
  list.insertAdjacentHTML('beforeend', itemRowHtml(type, {}));
}
function collectBlockItems(blockId, type) {
  const ed = document.getElementById('items-editor-' + blockId);
  if (!ed) return null;
  const items = [];
  ed.querySelectorAll('.item-row').forEach((row) => {
    const q = (sel) => { const n = row.querySelector(sel); return n ? n.value.trim() : ''; };
    const range = row.querySelector('.it-level-range');
    const lvl = Math.max(0, Math.min(100, parseInt((range && range.value) || '0', 10) || 0));
    const comingBox = row.querySelector('.it-coming-box');
    if (type === 'skills' || type === 'journey') {
      const name = q('.it-name');
      if (name) items.push({ name, level: lvl, coming: !!(comingBox && comingBox.checked) });
    } else if (type === 'projects') {
      const name = q('.it-name');
      if (name) items.push({ name, desc: q('.it-desc'), tech: q('.it-tech'), level: lvl, demo: q('.it-demo') });
    } else if (type === 'certificates') {
      const name = q('.it-name');
      if (name) items.push({ name, issuer: q('.it-issuer') });
    }
  });
  return items;
}
async function saveBlockItems(id) {
  const b = ADMIN.blocks.find((x) => x.id === id);
  if (!b) return;
  const c = { ...(b.content || {}) };
  if (ITEM_WIDGETS.includes(b.type)) {
    c.items = collectBlockItems(id, b.type) || [];
  } else {
    const ta = document.getElementById('block-text-' + id);
    c.text = ta ? ta.value : (c.text || '');
  }
  const msg = document.getElementById('items-msg-' + id);
  try {
    await api('/api/admin/blocks/' + id, { method: 'PUT', body: JSON.stringify({ ...b, content: c }) });
    if (msg) msg.textContent = 'تم الحفظ ✓';
    ADMIN = await api('/api/admin');
  } catch (err) {
    if (msg) msg.textContent = 'تعذر الحفظ: ' + err.message;
  }
}
// Widget-page editor: find the page's widget block, or create it, then show
// the same type-specific item editor for it.
async function loadWidgetItemsEditor(page) {
  const box = document.getElementById('widget-items-editor');
  if (!box) return;
  const wt = page.widget_type || 'form';
  if (!ITEM_WIDGETS.includes(wt) && wt !== 'about') {
    box.innerHTML = `<p class="muted">${ITEM_WIDGET_NOTE[wt] || 'هذا الودجت يعرض تلقائياً ولا يحتاج عناصر.'}</p>`;
    return;
  }
  box.innerHTML = '<p class="muted">جارٍ تجهيز محرر الودجت…</p>';
  try {
    let blk = ADMIN.blocks.find((x) => x.page_slug === page.slug && x.type === wt);
    if (!blk) {
      const r = await api('/api/admin/blocks', { method: 'POST', body: JSON.stringify({ page_slug: page.slug, type: wt, title: page.title, content: wt === 'about' ? { text: '' } : { items: [] } }) });
      ADMIN = await api('/api/admin');
      blk = ADMIN.blocks.find((x) => x.id === r.id);
    }
    if (!blk) { box.innerHTML = '<p class="muted">تعذر تجهيز الودجت.</p>'; return; }
    box.innerHTML = itemEditorHtml(blk);
  } catch (err) {
    box.innerHTML = '<p class="muted">تعذر تجهيز الودجت: ' + esc(err.message) + '</p>';
  }
}
function editPageWidgetChanged(id, wt) {
  const p = ADMIN.pages.find((x) => x.id === id);
  if (!p) return;
  loadWidgetItemsEditor({ ...p, widget_type: wt });
}
// Order pages as a tree: top-level first, each followed by its children.
function pageTree(pages) {
  const byParent = {};
  pages.forEach((p) => { const k = p.parent_id || 0; (byParent[k] = byParent[k] || []).push(p); });
  const out = [];
  const walk = (pid, depth) => {
    (byParent[pid] || []).sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id)).forEach((p) => {
      out.push({ p, depth });
      walk(p.id, depth + 1);
    });
  };
  walk(0, 0);
  const seen = new Set(out.map((r) => r.p.id));
  pages.filter((p) => !seen.has(p.id)).forEach((p) => out.push({ p, depth: 0 }));
  return out;
}
function pageRowHtml(p, depth) {
  const parent = p.parent_id ? ADMIN.pages.find((x) => x.id === p.parent_id) : null;
  const indent = depth ? `style="padding-inline-start:${depth * 22 + 8}px"` : '';
  const svg = (inner) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const editSvg = svg('<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>');
  const homeSvg = svg('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>');
  const trashSvg = svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>');
  return `<tr>
    <td ${indent}><span class="inline-cell" onclick="inlineEdit(${p.id},'title',this)" title="اضغط للتعديل">${esc(p.title)}</span>
      ${p.slug === 'home' ? '<span class="home-badge">رئيسية</span>' : ''}
      ${parent ? `<span class="muted" style="font-size:12px"> — ضمن: ${esc(parent.title)}</span>` : ''}</td>
    <td dir="ltr" style="text-align:left"><span class="inline-cell" onclick="inlineEdit(${p.id},'slug',this)" title="اضغط للتعديل">/${esc(p.slug)}</span></td>
    <td>${PAGE_TYPE_AR[p.page_type] || 'نص'}</td>
    <td>${p.visible ? 'نعم' : 'لا'}</td></tr>
  <tr class="page-actions-row"><td colspan="4"><div class="page-actions">
    <button class="small ghost icon-btn" onclick="editPage(${p.id})" title="تحرير المحتوى" aria-label="تحرير المحتوى">${editSvg}</button>
    ${p.slug !== 'home' ? `<button class="small ghost icon-btn" onclick="setHome(${p.id})" title="تعيين كرئيسية" aria-label="تعيين كرئيسية">${homeSvg}</button> <button class="small ghost icon-btn danger-text" onclick="delPage(${p.id})" title="حذف" aria-label="حذف">${trashSvg}</button>` : ''}
  </div></td></tr>`;
}
function flashPageMsg(text, isErr) {
  const m = $('#page-msg'); if (!m) return;
  m.textContent = text; m.style.color = isErr ? '#e5484d' : 'var(--accent2)';
  setTimeout(() => { if (m) m.textContent = ''; }, 3000);
}
function inlineEdit(id, field, el) {
  if (el.querySelector('input')) return;
  const p = ADMIN.pages.find((x) => x.id === id);
  const val = field === 'slug' ? p.slug : p.title;
  const input = document.createElement('input');
  input.value = val; input.className = 'inline-input'; input.dir = field === 'slug' ? 'ltr' : 'rtl';
  el.textContent = ''; el.appendChild(input); input.focus(); input.select();
  let done = false;
  const commit = async (save) => {
    if (done) return; done = true;
    const nv = input.value.trim();
    if (!save || nv === val || !nv) { renderTab(); return; }
    try {
      const body = { ...p, [field]: field === 'slug' ? nv.replace(/^\//, '') : nv };
      await api('/api/admin/pages/' + id, { method: 'PUT', body: JSON.stringify(body) });
      await refreshAdmin();
      flashPageMsg('تم الحفظ ✓');
    } catch (err) {
      renderTab();
      flashPageMsg(err.message === 'slug_exists' ? 'الرابط مستخدم من قبل — اختر رابطاً آخر' : 'تعذر الحفظ: ' + err.message, true);
    }
  };
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') commit(true); else if (ev.key === 'Escape') commit(false); ev.stopPropagation(); });
  input.addEventListener('blur', () => commit(true));
}

// ---------- SMTP setup wizard (dashboard) ----------
const SMTP_PRESETS_UI = {
  gmail: { host: 'smtp.gmail.com', port: 587, secure: false },
  outlook: { host: 'smtp.office365.com', port: 587, secure: false },
  yahoo: { host: 'smtp.mail.yahoo.com', port: 587, secure: false },
  custom: { host: '', port: 587, secure: false },
};
async function loadSmtpWizard() {
  const box = $('#smtp-box'); if (!box) return;
  let st;
  try { st = await api('/api/admin/smtp'); } catch { box.innerHTML = '<p>تعذر تحميل إعدادات البريد — جرّب تاني.</p>'; return; }
  window._smtpEnvLocked = st.source === 'env';
  const envNote = st.source === 'env' ? `<div class="card"><h3>تنبيه: إعدادات متغيرات البيئة مفعّلة</h3><p>السيرفر مضبوط عليه إعدادات SMTP من متغيرات البيئة (SMTP_HOST...) وهي اللي شغالة دلوقتي وبتتغلب على أي إعدادات تحفظها هنا. عشان تستخدم إعدادات اللوحة، امسح متغيرات البيئة الأول وأعد تشغيل السيرفر.</p></div>` : '';
  const status = st.configured
    ? `<p><b>البريد مضبوط وشغال</b> — المصدر: ${st.source === 'env' ? 'متغيرات البيئة' : 'إعدادات اللوحة'} (${esc(st.host)}:${st.port} — ${esc(st.user)})</p>`
    : `<p><b>البريد غير مضبوط بعد</b> — إيميلات استرجاع كلمة المرور مش هتتبعت لحد ما تضبط الإعدادات تحت وتجربها.</p>`;
  const last = st.last_test ? `<p class="muted">آخر اختبار: ${new Date(st.last_test.at).toLocaleString('ar-EG')} — ${st.last_test.ok ? 'نجح' : 'فشل (' + esc(st.last_test.error || '') + ')'}</p>` : '';
  const ro = st.source === 'env' ? 'disabled' : '';
  box.innerHTML = `${envNote}
    <div class="card"><h3>الحالة</h3>${status}${last}
    <p class="muted">إيميلات الاسترجاع بتتبعت على بريد مالك الموقع المضبوط في إعدادات الموقع: <b>${esc(ADMIN.settings.email || '— غير مضبوط —')}</b>${ADMIN.settings.email ? '' : ' — اضبطه من تبويب «إعدادات الموقع» الأول.'}</p></div>
    <form onsubmit="return saveSmtp(event)"><div class="card"><h3>بيانات حساب البريد</h3>
      <label>مزود البريد</label><select id="smtp-provider" onchange="smtpApplyPreset()" ${ro}>
        <option value="gmail" ${st.provider === 'gmail' ? 'selected' : ''}>Gmail</option>
        <option value="outlook" ${st.provider === 'outlook' ? 'selected' : ''}>Outlook / Office 365</option>
        <option value="yahoo" ${st.provider === 'yahoo' ? 'selected' : ''}>Yahoo</option>
        <option value="custom" ${st.provider === 'custom' ? 'selected' : ''}>مخصص (Custom)</option>
      </select>
      <label>خادم SMTP</label><input id="smtp-host" value="${esc(st.host)}" placeholder="smtp.gmail.com" ${ro}>
      <div class="num-row"><div class="num-field"><label>المنفذ (Port)</label><input id="smtp-port" type="number" min="1" max="65535" value="${st.port}" ${ro}></div>
      <div class="num-field"><label>نوع الاتصال</label><select id="smtp-secure" ${ro}><option value="starttls" ${!st.secure ? 'selected' : ''}>STARTTLS (المنفذ 587)</option><option value="ssl" ${st.secure ? 'selected' : ''}>SSL/TLS (المنفذ 465)</option></select></div></div>
      <label>اسم المستخدم (إيميلك عادةً)</label><input id="smtp-user" value="${esc(st.user)}" placeholder="you@gmail.com" ${ro}>
      <label>كلمة السر ${st.password_set ? '(محفوظة — اتركها فاضية عشان تفضل زي ما هي)' : ''}</label><input id="smtp-pass" type="password" placeholder="${st.password_set ? '••••••••••••••••' : 'كلمة سر التطبيق (16 حرف)'}" autocomplete="new-password" ${ro}>
      <label>عنوان المُرسل (From — اختياري، افتراضياً نفس اسم المستخدم)</label><input id="smtp-from" value="${esc(st.from)}" placeholder="you@gmail.com" ${ro}>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="submit" ${ro}>حفظ إعدادات البريد</button><button type="button" class="ghost" onclick="testSmtp()">إرسال إيميل تجريبي</button>${st.configured && st.source === 'dashboard' ? '<button type="button" class="ghost" onclick="clearSmtp()">مسح الإعدادات المحفوظة</button>' : ''}</div>
      <p id="smtp-msg"></p></div></form>
    <div class="card" id="smtp-gmail-help" style="${st.provider === 'gmail' ? '' : 'display:none'}"><h3>إزاي تجيب كلمة سر تطبيق Gmail؟</h3>
      <p>كلمة سر Gmail العادية <b>مش هتشتغل</b> — لازم كلمة سر تطبيق (App Password):</p>
      <ol><li>افتح <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a> (لازم تكون مسجل دخول بحساب Gmail بتاعك).</li>
      <li>لو طلب منك، فعّل <b>التحقق بخطوتين (2-Step Verification)</b> الأول من صفحة الأمان.</li>
      <li>اختار التطبيق «Mail» والجهاز «Other» واكتب اسم (مثلاً: موقعي)، واضغط إنشاء.</li>
      <li>هيطلع لك كود من <b>16 حرف</b> — انسخه والصقه في خانة «كلمة السر» فوق (من غير مسافات).</li></ol>
      <p class="muted">نفس الفكرة لـ Outlook وYahoo: كلمة سر التطبيق بتتعمل من إعدادات الأمان في حسابك، مش كلمة السر العادية.</p></div>`;
  smtpApplyPreset(true);
}
function smtpApplyPreset(keep) {
  const p = $('#smtp-provider'); if (!p) return;
  const help = $('#smtp-gmail-help');
  if (help) help.style.display = p.value === 'gmail' ? '' : 'none';
  if (window._smtpEnvLocked) return;
  const pr = SMTP_PRESETS_UI[p.value] || SMTP_PRESETS_UI.custom;
  const host = $('#smtp-host'), port = $('#smtp-port'), sec = $('#smtp-secure');
  if (p.value === 'custom') { if (host) host.disabled = false; if (port) port.disabled = false; if (sec) sec.disabled = false; return; }
  if (!keep) { if (host) host.value = pr.host; if (port) port.value = pr.port; if (sec) sec.value = pr.secure ? 'ssl' : 'starttls'; }
  if (host) host.disabled = true; if (port) port.disabled = true; if (sec) sec.disabled = true;
}
async function saveSmtp(e) {
  e.preventDefault();
  const msg = $('#smtp-msg'); if (msg) msg.textContent = 'جارٍ الحفظ…';
  const body = {
    provider: $('#smtp-provider').value,
    host: $('#smtp-host').value.trim(),
    port: parseInt($('#smtp-port').value, 10) || 587,
    secure: $('#smtp-secure').value === 'ssl',
    user: $('#smtp-user').value.trim(),
    pass: $('#smtp-pass').value,
    from: $('#smtp-from').value.trim(),
  };
  try {
    const d = await api('/api/admin/smtp', { method: 'POST', body: JSON.stringify(body) });
    await loadSmtpWizard();
    const m2 = $('#smtp-msg');
    if (m2) m2.textContent = d.source === 'env' ? 'تم الحفظ — بس خد بالك: متغيرات البيئة مفعّلة وبتتغلب على الإعدادات دي.' : 'تم حفظ إعدادات البريد — جرّب إرسال إيميل تجريبي للتأكد.';
  } catch (err) {
    if (msg) msg.textContent = err.message === 'smtp_fields_required' ? 'كمّل كل الحقول المطلوبة (الخادم واسم المستخدم وكلمة السر).' : err.message === 'invalid_from' ? 'عنوان المُرسل مش إيميل صحيح.' : 'تعذر الحفظ: ' + err.message;
  }
  return false;
}
async function testSmtp() {
  const msg = $('#smtp-msg'); if (msg) msg.textContent = 'جارٍ إرسال الإيميل التجريبي…';
  const body = {
    provider: $('#smtp-provider').value,
    host: $('#smtp-host').value.trim(),
    port: parseInt($('#smtp-port').value, 10) || 587,
    secure: $('#smtp-secure').value === 'ssl',
    user: $('#smtp-user').value.trim(),
    pass: $('#smtp-pass').value,
    from: $('#smtp-from').value.trim(),
  };
  try {
    const d = await api('/api/auth/smtp-test', { method: 'POST', body: JSON.stringify(body) });
    await loadSmtpWizard();
    const m2 = $('#smtp-msg');
    if (m2) m2.textContent = 'وصل الإيميل التجريبي إلى ' + d.to + ' — إعدادات البريد شغالة.';
  } catch (err) {
    const m = err.message || '';
    if (msg) msg.textContent = m === 'too_many_requests' ? 'محاولات كتيرة — جرّب بعد ساعة.'
      : m === 'no_owner_email' ? 'اضبط بريد مالك الموقع الأول من تبويب «إعدادات الموقع».'
      : m === 'smtp_not_configured' ? 'البريد غير مضبوط بعد.'
      : m === 'smtp_fields_required' ? 'كمّل كل الحقول المطلوبة الأول.'
      : m === 'auth_failed' ? 'تعذر تسجيل الدخول لخادم البريد — تحقق من اسم المستخدم وكلمة سر التطبيق. كلمة سر Gmail العادية لا تعمل؛ لازم App Password من 16 حرف.'
      : m === 'connection_failed' ? 'تعذر الاتصال بخادم البريد — تحقق من اسم المضيف والمنفذ.'
      : m === 'timeout' ? 'انتهت المهلة أثناء الاتصال بخادم البريد — تحقق من اسم المضيف والمنفذ والاتصال بالإنترنت.'
      : 'تعذر إرسال الإيميل التجريبي: ' + m;
  }
}
async function clearSmtp() {
  if (!confirm('هتمسح إعدادات البريد المحفوظة في اللوحة؟')) return;
  try { await api('/api/admin/smtp', { method: 'POST', body: JSON.stringify({ clear: true }) }); await loadSmtpWizard(); }
  catch (err) { const m = $('#smtp-msg'); if (m) m.textContent = 'تعذر المسح: ' + err.message; }
}

// ---------- inline-editable site settings (dashboard quick settings + settings tab) ----------
// Same click-to-edit interaction as the pages table: click the value, edit in
// place, Enter/blur saves that single field, Escape cancels.
const SETTING_FIELDS = {
  site_name: { cap: 'اسم الموقع', kind: 'input', dir: 'rtl', required: true },
  description: { cap: 'الوصف', kind: 'textarea', dir: 'rtl', wide: true },
  job_title: { cap: 'المسمى الوظيفي', kind: 'input', dir: 'rtl' },
  bio: { cap: 'نبذة', kind: 'textarea', dir: 'rtl' },
  hero_text: { cap: 'جملة متحركة (افصل بـ |)', kind: 'input', dir: 'rtl' },
  email: { cap: 'البريد', kind: 'input', dir: 'ltr' },
  phone: { cap: 'الهاتف', kind: 'input', dir: 'ltr' },
  location: { cap: 'المكان', kind: 'input', dir: 'rtl' },
  github: { cap: 'GitHub', kind: 'input', dir: 'ltr' },
  linkedin: { cap: 'LinkedIn', kind: 'input', dir: 'ltr' },
  twitter: { cap: 'Twitter / X', kind: 'input', dir: 'ltr' },
  facebook: { cap: 'Facebook', kind: 'input', dir: 'ltr' },
};
function settingRowHtml(field) {
  const cfg = SETTING_FIELDS[field];
  const v = ADMIN.settings[field] || '';
  const shown = v ? esc(v) : '<span class="muted">— اضغط للإضافة</span>';
  return `<div class="set-row${cfg.wide ? ' wide' : ''}">
    <div class="set-cap">${cfg.cap}</div>
    <div class="set-val inline-cell" dir="${cfg.dir}" onclick="inlineSetting('${field}',this)" title="اضغط للتعديل">${shown}</div>
  </div>`;
}
function settingGroupHtml(title, fields) {
  return `<div class="card settings-group"><h3>${title}</h3>${fields.map(settingRowHtml).join('')}</div>`;
}
function flashSettingMsg(text, isErr) {
  const m = $('#settings-msg') || $('#dash-msg');
  if (!m) return;
  m.textContent = text; m.style.color = isErr ? '#e5484d' : 'var(--accent2)';
  setTimeout(() => { if (m) m.textContent = ''; }, 3000);
}
async function saveSettingField(field, value) {
  await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ [field]: value }) });
  ADMIN.settings[field] = value;
  await loadSite();
  if (field === 'site_name') { const g = document.getElementById('admin-greet-name'); if (g) g.textContent = value; }
}
function inlineSetting(field, el) {
  if (el.querySelector('input,textarea')) return;
  const cfg = SETTING_FIELDS[field];
  const oldVal = ADMIN.settings[field] || '';
  const isArea = cfg.kind === 'textarea';
  const input = document.createElement(isArea ? 'textarea' : 'input');
  input.value = oldVal; input.className = 'inline-input'; input.dir = cfg.dir;
  if (isArea) input.rows = 3;
  el.textContent = ''; el.appendChild(input); input.focus(); input.select();
  let done = false;
  const commit = async (save) => {
    if (done) return; done = true;
    const nv = input.value.trim();
    if (!save || nv === oldVal) { renderTab(); return; }
    if (cfg.required && !nv) {
      renderTab();
      flashSettingMsg('اسم الموقع لا يمكن أن يكون فارغاً — تم الاحتفاظ بالقيمة القديمة', true);
      return;
    }
    try {
      await saveSettingField(field, nv);
      renderTab();
      flashSettingMsg('تم الحفظ ✓');
    } catch (err) {
      renderTab();
      flashSettingMsg('تعذر الحفظ: ' + err.message, true);
    }
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') commit(false);
    else if (ev.key === 'Enter' && (!isArea || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); commit(true); }
    ev.stopPropagation();
  });
  input.addEventListener('blur', () => commit(true));
}
function slugifyClient(s) {  return String(s || '').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\u0600-\u06FF-]/g, '').slice(0, 60);
}
function suggestSlug(titleInput) {
  const slugInput = titleInput.form.querySelector('input[name="slug"]');
  if (!slugInput || slugInput.dataset.touched) return;
  slugInput.value = slugifyClient(titleInput.value);
}
function toggleNewPageFields(type) {
  const ex = $('#new-page-extra'); if (!ex) return;
  if (type === 'widget') ex.innerHTML = `<label>الودجت الجاهز</label><select name="widget_type">${Object.entries(WIDGET_AR).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
  else if (type === 'code') ex.innerHTML = `<p class="muted">ستكتب الكود بعد إنشاء الصفحة من زر «تحرير المحتوى».</p>`;
  else ex.innerHTML = '';
}
async function refreshAdmin() { ADMIN = await api('/api/admin'); await loadSite(); renderTab(); }

// ---------- visitor stats (dashboard) ----------
let statsDays = 30;
const COUNTRY_AR = { EG: 'مصر', SA: 'السعودية', AE: 'الإمارات', KW: 'الكويت', QA: 'قطر', BH: 'البحرين', OM: 'عُمان', JO: 'الأردن', LB: 'لبنان', IQ: 'العراق', YE: 'اليمن', SD: 'السودان', LY: 'ليبيا', TN: 'تونس', DZ: 'الجزائر', MA: 'المغرب', PS: 'فلسطين', SY: 'سوريا', US: 'أمريكا', GB: 'بريطانيا', DE: 'ألمانيا', FR: 'فرنسا', NL: 'هولندا', CA: 'كندا', TR: 'تركيا', IN: 'الهند', PK: 'باكستان', RO: 'رومانيا', PL: 'بولندا', RU: 'روسيا', CN: 'الصين', BR: 'البرازيل', XX: 'غير معروف' };
async function loadStats(days) {
  statsDays = days;
  const box = $('#stats-box'); if (!box) return;
  try {
    const d = await api('/api/admin/stats?days=' + days);
    box.innerHTML = statsHtml(d);
  } catch { box.innerHTML = '<p class="muted">تعذّر تحميل الإحصائيات.</p>'; }
}
function statBarRow(label, count, max) {
  const w = max > 0 ? Math.round((count / max) * 100) : 0;
  return `<div class="stat-row"><span class="stat-label">${esc(label)}</span><span class="stat-bar"><i style="width:${w}%"></i></span><b>${count}</b></div>`;
}
function statsHtml(d) {
  const human = d.byKind.human || 0, ai = d.byKind.ai || 0, search = d.byKind.search || 0, other = d.byKind.bot || 0;
  const total = d.total || 0;
  const rangeBtns = [7, 30, 90].map((n) => `<button class="${d.days === n ? '' : 'ghost'} small" onclick="loadStats(${n})">${n === 7 ? 'آخر 7 أيام' : n === 30 ? 'آخر 30 يوم' : 'آخر 90 يوم'}</button>`).join(' ');
  if (!total) return `<div class="card"><h3>إحصائيات الزوار</h3><div class="stats-range">${rangeBtns}</div>
    <p class="muted">لا توجد زيارات مسجلة بعد في هذه الفترة. يبدأ التسجيل من اليوم — كل زيارة لصفحات الموقع (بشر أو ذكاء اصطناعي) ستظهر هنا.</p></div>`;
  const humanPct = Math.round((human / total) * 100), aiPct = Math.round((ai / total) * 100), searchPct = Math.round((search / total) * 100);
  const otherPct = Math.max(0, 100 - humanPct - aiPct - searchPct);
  const maxDay = Math.max(0, ...d.perDay.map((x) => x.total));
  const maxCountry = d.countries.length ? d.countries[0].total : 0;
  const maxPage = d.pages.length ? d.pages[0].total : 0;
  const maxBot = d.aiBots.length ? d.aiBots[0].total : 0;
  const maxRef = (d.referers && d.referers.length) ? d.referers[0].total : 0;
  return `<div class="card"><h3>إحصائيات الزوار</h3><div class="stats-range">${rangeBtns}</div>
    <div class="stat-grid">
      <div class="stat"><b>${total}</b><span>إجمالي الزيارات</span></div>
      <div class="stat"><b>${human}</b><span>بشر (${humanPct}٪)</span></div>
      <div class="stat"><b>${ai}</b><span>ذكاء اصطناعي (${aiPct}٪)</span></div>
      <div class="stat"><b>${search}</b><span>بوتات بحث (${searchPct}٪)</span></div>
    </div>
    <p class="muted">بشر مقابل ذكاء اصطناعي وبوتات بحث:</p>
    <div class="split-bar"><i style="width:${humanPct}%;background:#22c55e"></i><i style="width:${aiPct}%;background:#8B5CF6"></i><i style="width:${searchPct}%;background:#0A6ED1"></i><i style="width:${otherPct}%;background:#9CA3AF"></i></div>
    <div class="split-legend"><span><i style="background:#22c55e"></i>بشر ${humanPct}٪</span><span><i style="background:#8B5CF6"></i>ذكاء اصطناعي ${aiPct}٪</span><span><i style="background:#0A6ED1"></i>بوتات بحث ${searchPct}٪</span>${other ? `<span><i style="background:#9CA3AF"></i>بوتات أخرى ${other}</span>` : ''}</div>
    </div>
    <div class="card"><h3>الزيارات في اليوم</h3>
    ${d.perDay.map((x) => statBarRow(x.d, x.total, maxDay)).join('') || '<p class="muted">لا توجد بيانات.</p>'}
    </div>
    <div class="card"><h3>الزوار حسب البلد</h3>
    ${d.countries.map((x) => statBarRow(`${COUNTRY_AR[x.country] || x.country} (${x.country})`, x.total, maxCountry)).join('') || '<p class="muted">لا توجد بيانات.</p>'}
    <p class="muted">البلد يُحدد تلقائياً حسب مكان الزائر (عند التشغيل خلف بروكسي يمرر CF-IPCountry).</p></div>
    <div class="card"><h3>الزوار جايين منين</h3>
    ${(d.referers || []).map((x) => statBarRow(x.label, x.total, maxRef)).join('') || '<p class="muted">لا توجد بيانات بعد.</p>'}
    <p class="muted">تتبع المصدر بدأ من 1 ديسمبر 2026 — الزيارات الأقدم لا تظهر هنا. "مباشر" يعني الزائر كتب الرابط بنفسه أو دخله من إشارة مرجعية.</p></div>
    <div class="card"><h3>أكثر الصفحات زيارة (بشر)</h3>
    ${d.pages.map((x) => statBarRow(x.path, x.total, maxPage)).join('') || '<p class="muted">لا توجد بيانات.</p>'}
    </div>
    <div class="card"><h3>أكثر زاحفات الذكاء الاصطناعي</h3>
    ${d.aiBots.map((x) => statBarRow(x.bot_name, x.total, maxBot)).join('') || '<p class="muted">لم يزر أي زاحف ذكاء اصطناعي بعد في هذه الفترة.</p>'}
    </div>`;
}

// ---------- "صفحتي": BBC lessons + news feed + scholarships ----------
// All BBC URLs were verified live (HTTP 200) on 2026-12-01.
const BBC_LESSONS = {
  listening: [
    { t: '6 Minute English', u: 'https://www.bbc.co.uk/learningenglish/english/features/6-minute-english', d: 'حلقة قصيرة كل أسبوع — اسمع أولاً، ثم اقرأ النص وتأكد من فهمك.' },
    { t: 'LingoHack', u: 'https://www.bbc.co.uk/learningenglish/english/features/lingohack', d: 'اسمع خبراً حقيقياً وتعلّم الكلمات الجديدة فيه.' },
    { t: 'Learning English from the News', u: 'https://www.bbc.co.uk/learningenglish/english/features/learning-english-from-the-news_2026/', d: 'خبر الأسبوع باللغة الإنجليزية — اسمع القصة وتعلّم كلمات العناوين (بديل News Review).' },
  ],
  reading: [
    { t: 'Intermediate English — المستوى المتوسط', u: 'https://www.bbc.co.uk/learningenglish/english/course/intermediate', d: 'وحدات متدرجة لمستوى B1-B2 — قراءة وقواعد وتدريبات.' },
    { t: 'English at Work', u: 'https://www.bbc.co.uk/learningenglish/english/features/english-at-work', d: 'اقرأ مواقف شغل حقيقية — إيميلات واجتماعات ومكالمات.' },
    { t: 'Learning English from the News', u: 'https://www.bbc.co.uk/learningenglish/english/features/learning-english-from-the-news_2026/', d: 'اقرأ قصة الخبر والعناوين وحل ورقة التدريب المرفقة.' },
  ],
  writing: [
    { t: 'English at University — الكتابة الأكاديمية', u: 'https://www.bbc.co.uk/learningenglish/english/features/english-at-university', d: 'كتابة أكاديمية استعداداً للماجستير — مقالات وتقارير.' },
    { t: 'English at Work — كتابة إيميلات الشغل', u: 'https://www.bbc.co.uk/learningenglish/english/features/english-at-work', d: 'تعلّم تكتب إيميل شغل واضح وصح.' },
    { t: 'English You Need — كورس متكامل', u: 'https://www.bbc.co.uk/learningenglish/english/course/english-you-need', d: 'كورس وحدات متدرجة فيه تمارين كتابة وقواعد ومفردات.' },
    { t: 'Go The Distance — كتابة أكاديمية', u: 'https://www.bbc.co.uk/learningenglish/english/course/go-the-distance/unit-1/session-4', d: 'كتابة أكاديمية خطوة بخطوة استعداداً للماجستير.' },
  ],
  speaking: [
    { t: 'The English We Speak', u: 'https://www.bbc.co.uk/learningenglish/english/features/the-english-we-speak', d: 'تعبيرات إنجليزية قصيرة تستخدمها في كلامك كل يوم.' },
    { t: 'Pronunciation Workshop', u: 'https://www.bbc.co.uk/learningenglish/english/features/pronunciation', d: 'درّب نطق الأصوات الصعبة مع تيم — خطوة بخطوة.' },
    { t: 'Beating Speaking Anxiety — التغلب على خوف التحدث', u: 'https://www.bbc.co.uk/learningenglish/features/beating_speaking_anxiety/making_mistakes-podcast', d: 'سلسلة عن الخوف من الغلط أثناء الكلام — مناسبة لمستوى B1.' },
  ],
  varied: [
    { t: 'Pronunciation Workshop — النطق', u: 'https://www.bbc.co.uk/learningenglish/english/features/pronunciation', d: 'النطق والتنغيم والوقفات في الكلام.' },
    { t: 'English at University — إنجليزي الجامعة', u: 'https://www.bbc.co.uk/learningenglish/english/features/english-at-university', d: 'إنجليزي الدراسة الأكاديمية — استماع ومحاضرات.' },
    { t: 'LingoHack — كلمات الأخبار', u: 'https://www.bbc.co.uk/learningenglish/english/features/lingohack', d: 'مفردات جديدة من أخبار حقيقية.' },
    { t: 'The English We Speak — تعبيرات', u: 'https://www.bbc.co.uk/learningenglish/english/features/the-english-we-speak', d: 'تعبير واحد جديد كل مرة — احفظه واستخدمه.' },
    { t: '6 Minute English — موضوع عام', u: 'https://www.bbc.co.uk/learningenglish/english/features/6-minute-english', d: 'موضوع عام جديد كل أسبوع — مفردات واستماع.' },
    { t: 'English at Work — إنجليزي الشغل', u: 'https://www.bbc.co.uk/learningenglish/english/features/english-at-work', d: 'عبارات جاهزة لمواقف الشغل.' },
    { t: 'Learning English from the News — مفردات الأخبار', u: 'https://www.bbc.co.uk/learningenglish/english/features/learning-english-from-the-news_2026/', d: 'كلمات الأخبار والعناوين — استماع وقراءة معاً.' },
    { t: 'Improve your English skills — كل المهارات', u: 'https://www.bbc.co.uk/learningenglish/english/skills', d: 'صفحة مهارات BBC — اختر المهارة اللي عايز تدرّبها اليوم.' },
    { t: 'English in a Minute — نصيحة في دقيقة', u: 'https://www.bbc.co.uk/learningenglish/english/course/eiam', d: 'قاعدة أو كلمة في دقيقة واحدة — سريع وخفيف.' },
    { t: 'Beating Speaking Anxiety — خوف التحدث', u: 'https://www.bbc.co.uk/learningenglish/features/beating_speaking_anxiety/making_mistakes-podcast', d: 'ازاي تتغلب على الخوف من الغلط وأنت بتتكلم إنجليزي.' },
  ],
};
const SKILL_AR = { listening: 'استماع', reading: 'قراءة', writing: 'كتابة', speaking: 'تحدث', varied: 'متنوع' };
function lessonDayKey() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function lessonDoneSet() { try { return new Set(JSON.parse(localStorage.getItem('lessons-done-' + lessonDayKey()) || '[]')); } catch { return new Set(); } }
function toggleLessonDoneBtn(key, el) {
  const k = 'lessons-done-' + lessonDayKey(); const s = lessonDoneSet();
  const info = lessonInfoForKey(key);
  if (s.has(key)) {
    s.delete(key); el.classList.remove('is-done'); el.textContent = 'تم';
    studyLog({ kind: info.kind, ref: key, title: info.title, programme: info.programme }, false);
    if (info.audioEp) { audioMarkListened(info.audioEp, false); renderAudioList(); const hb = $('#audio-heard'); if (hb && AUDIO_EP && audioEpKey(AUDIO_EP) === key) { hb.textContent = '✓'; hb.classList.add('ghost'); } }
  } else {
    s.add(key); el.classList.add('is-done'); el.textContent = '✓ تم';
    studyLog({ kind: info.kind, ref: key, title: info.title, programme: info.programme }, true);
    if (info.audioEp) { audioMarkListened(info.audioEp, true); renderAudioList(); const hb = $('#audio-heard'); if (hb && AUDIO_EP && audioEpKey(AUDIO_EP) === key) { hb.textContent = '✓'; hb.classList.remove('ghost'); } }
    if (info.slug && info.ep) {
      try { localStorage.setItem('lesson-ep-idx-' + info.slug, String(lessonEpIdx(info.slug) + 1)); } catch {}
      setTimeout(renderLessons, 50);
    }
    loadProgress();
  }
  try { localStorage.setItem(k, JSON.stringify([...s])); } catch {}
}

// ---------- one lesson at a time + study log ----------
let LESSON_EPS = null; // { slug: [{title, link, date}] }
const LESSON_AUDIO = { '6-minute-english': '6me', 'the-english-we-speak': 'tews' };
const PROG_AR = { '6me': '6 Minute English', 'tews': 'The English We Speak', 'pronunciation': 'النطق', 'lingohack': 'LingoHack', 'english-at-work': 'إنجليزي الشغل', 'english-at-university': 'إنجليزي الجامعة', 'learning-english-from-the-news_2026': 'أخبار', 'course': 'كورس' };
function lessonSlug(u) { const m = String(u || '').match(/\/features\/([a-z0-9\-_]+)/i); return m ? m[1] : ''; }
function lessonEpIdx(slug) { try { return parseInt(localStorage.getItem('lesson-ep-idx-' + slug) || '0', 10) || 0; } catch { return 0; } }
function lessonEpList(slug) { return (LESSON_EPS && LESSON_EPS[slug]) || []; }
function lessonCurrentEp(slug) { const list = lessonEpList(slug); if (!list.length) return null; return list[lessonEpIdx(slug) % list.length]; }
async function loadLessonEpisodes() {
  try { const d = await api('/api/admin/lesson-episodes'); LESSON_EPS = d.programmes || {}; renderLessons(); } catch {}
}

// ---------- "تخصيص صفحتي": lesson programme picker + study profile ----------
let LESSON_PROGS = null; // {programmes:[{id,name,kind}], selected:[...], customized}
let STUDENT_PROFILE = null;
async function loadLessonProgrammes() {
  const box = $('#lesson-progs-box'); if (!box) return;
  try {
    const d = await api('/api/admin/lesson-programmes');
    LESSON_PROGS = d;
    const sel = new Set(d.selected || []);
    const row = (id, name, tag) => `<label style="display:flex;gap:6px;align-items:center;width:auto"><input type="checkbox" class="lp-check" value="${esc(id)}" style="width:auto" ${sel.has(id) ? 'checked' : ''}> ${esc(name)} <span class="muted">(${tag})</span></label>`;
    box.innerHTML = `<div style="display:flex;gap:16px;flex-wrap:wrap">${(d.programmes || []).map((p) => row(p.id, p.name, p.kind === 'audio' ? 'صوتي' : 'دروس')).join('')}${row('general', 'روابط وكورسات عامة', 'بدون برنامج')}</div>
      <div style="margin-top:12px"><button type="button" onclick="saveLessonProgrammes()">حفظ البرامج</button></div><p id="lp-msg"></p>`;
    renderLessons();
  } catch { box.innerHTML = '<p class="muted">تعذّر تحميل البرامج.</p>'; }
}
async function saveLessonProgrammes() {
  const sel = [...document.querySelectorAll('.lp-check:checked')].map((c) => c.value);
  const msg = $('#lp-msg');
  try {
    const d = await api('/api/admin/lesson-programmes', { method: 'POST', body: JSON.stringify({ programmes: sel }) });
    LESSON_PROGS = { ...(LESSON_PROGS || {}), selected: d.selected };
    if (msg) msg.textContent = 'تم الحفظ.';
    renderLessons(); loadAudio(); loadLessonEpisodes();
  } catch { if (msg) msg.textContent = 'تعذّر الحفظ — حاول مرة أخرى.'; }
}
async function loadProfileForm() {
  try {
    const p = await api('/api/admin/student-profile');
    STUDENT_PROFILE = p;
    const f = $('#profile-form'); if (!f) return;
    const set = (n, v) => { const el = f.querySelector('[name="' + n + '"]'); if (el) el.value = v ?? ''; };
    set('grade_pct', p.grade_pct); set('age', p.age); set('budget_egp', p.budget_egp);
    const stem = f.querySelector('[name="stem"]'); if (stem) stem.checked = !!p.stem;
    set('cert', p.cert || (p.ielts ? 'ielts' : 'none')); set('cert_score', p.cert_score || '');
    const fields = new Set(p.fields || []);
    f.querySelectorAll('input[name="fields"]').forEach((c) => {
      c.checked = fields.has(c.value) || ((c.value === 'business-systems' || c.value === 'business-dev') && fields.has('business'));
    });
  } catch {}
}
async function saveStudentProfile(e) {
  e.preventDefault();
  const f = e.target;
  const fields = [...f.querySelectorAll('input[name="fields"]:checked')].map((c) => c.value);
  const body = {
    grade_pct: f.grade_pct.value, age: f.age.value, budget_egp: f.budget_egp.value,
    stem: f.stem.checked, cert: f.cert.value, cert_score: f.cert_score.value, fields,
  };
  const msg = $('#profile-msg');
  try {
    const p = await api('/api/admin/student-profile', { method: 'POST', body: JSON.stringify(body) });
    STUDENT_PROFILE = p;
    if (msg) msg.textContent = 'تم الحفظ — شارات التوافق اتحدثت.';
    loadScholarships();
  } catch { if (msg) msg.textContent = 'تعذّر الحفظ — حاول مرة أخرى.'; }
  return false;
}
async function openAudioLesson(prog) {
  if (!AUDIO_DATA) await loadAudio();
  setAudioProg(prog);
  const card = document.querySelector('#audio-box');
  if (card && card.closest('.card')) card.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  const a = $('#bbc-audio'); if (a) a.play().catch(() => {});
}
function findLessonByUrl(u) {
  for (const arr of Object.values(BBC_LESSONS)) { const f = arr.find((x) => x.u === u); if (f) return f; }
  return null;
}
function lessonDoneKey(l) {
  const slug = lessonSlug(l.u);
  const audioProg = LESSON_AUDIO[slug];
  if (audioProg) {
    const list = (AUDIO_DATA && AUDIO_DATA.episodes[audioProg]) || [];
    const ep = audioToday(list);
    return ep ? audioEpKey(ep) : l.u;
  }
  const ep = lessonCurrentEp(slug);
  return ep ? ep.link : l.u;
}
function lessonInfoForKey(key) {
  if (key.includes('|')) {
    const prog = key.split('|')[0];
    const list = (AUDIO_DATA && AUDIO_DATA.episodes[prog]) || [];
    const ep = list.find((e) => audioEpKey(e) === key) || audioToday(list);
    return { kind: 'episode', title: ep ? ep.title : key, programme: prog, audioEp: ep || null };
  }
  if (LESSON_EPS) {
    for (const [slug, list] of Object.entries(LESSON_EPS)) {
      const ep = list.find((e) => e.link === key);
      if (ep) return { kind: 'lesson', title: ep.title, programme: slug, slug, ep };
    }
  }
  const l = findLessonByUrl(key);
  if (l) return { kind: 'lesson', title: l.t, programme: lessonSlug(key) || 'course' };
  return { kind: 'lesson', title: key, programme: 'عام' };
}
function studyLog(ep, on) {
  const day = lessonDayKey();
  if (on) api('/api/admin/study-log', { method: 'POST', body: JSON.stringify({ kind: ep.kind, ref: ep.ref, title: ep.title, programme: ep.programme, day }) }).catch(() => {});
  else api('/api/admin/study-log/delete', { method: 'POST', body: JSON.stringify({ ref: ep.ref, day }) }).catch(() => {});
}
function audioMarkListened(ep, on) {
  const key = audioEpKey(ep);
  let l = audioListened();
  l = on ? (l.includes(key) ? l : [...l, key]) : l.filter((x) => x !== key);
  try { localStorage.setItem('bbc-listened', JSON.stringify(l)); } catch {}
}
async function migrateLocalProgress() {
  try {
    const day = lessonDayKey();
    if (localStorage.getItem('progress-migrated') === day) return;
    localStorage.setItem('progress-migrated', day);
    for (const key of [...lessonDoneSet()]) {
      const info = lessonInfoForKey(key);
      studyLog({ kind: info.kind, ref: key, title: info.title, programme: info.programme }, true);
    }
    for (const key of audioListened()) {
      const prog = key.split('|')[0];
      const ep = ((AUDIO_DATA && AUDIO_DATA.episodes[prog]) || []).find((e) => audioEpKey(e) === key);
      studyLog({ kind: 'episode', ref: key, title: ep ? ep.title : key, programme: prog }, true);
    }
    setTimeout(() => loadProgress(), 1200);
  } catch {}
}
async function loadProgress() {
  const box = $('#progress-box'); if (!box) return;
  try {
    const d = await api('/api/admin/study-log?days=30');
    const maxDay = Math.max(1, ...d.perDay.map((x) => x.lessons + x.episodes));
    const bars = d.perDay.slice(-14).map((x) => { const c = x.lessons + x.episodes; const h = c ? Math.max(8, Math.round((c / maxDay) * 44)) : 4; return `<div class="prog-bar" title="${x.day}: ${c}"><i style="height:${h}px"></i><span>${x.day.slice(5)}</span></div>`; }).join('');
    const progEntries = Object.entries(d.byProg).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const progRows = progEntries.map(([k, v]) => statBarRow(PROG_AR[k] || k, v, Math.max(...progEntries.map(([, v2]) => v2), 1))).join('');
    box.innerHTML = `<div class="stat-grid">
      <div class="stat"><b>${d.total.lessons + d.total.episodes}</b><span>درس وحلقة</span></div>
      <div class="stat"><b>${d.streak}</b><span>يوم متتالي</span></div>
      <div class="stat"><b>${d.week}</b><span>هذا الأسبوع</span></div>
    </div>
    <h4 style="margin-top:12px">آخر 14 يوم</h4><div class="prog-bars">${bars}</div>
    ${progRows ? `<h4 style="margin-top:12px">حسب النوع</h4>${progRows}` : ''}
    ${d.rows.length ? `<h4 style="margin-top:12px">آخر ما خلصته</h4>${d.rows.slice(0, 8).map((r) => `<div class="audio-row"><span class="audio-row-title">${esc(r.title || r.ref)}</span><span class="muted">${r.day}</span></div>`).join('')}` : '<p class="muted">لسه مفيش حاجة مسجلة — خلّص أول درس وهتظهر هنا.</p>'}`;
  } catch { box.innerHTML = '<p class="muted">تعذّر تحميل التقدّم.</p>'; }
}

function lessonRow(skill, l) {
  const slug = lessonSlug(l.u);
  const audioProg = LESSON_AUDIO[slug];
  const ep = !audioProg ? lessonCurrentEp(slug) : null;
  const key = lessonDoneKey(l);
  const done = lessonDoneSet().has(key);
  let linkHtml;
  if (audioProg) {
    linkHtml = `<button type="button" class="lesson-link" onclick="openAudioLesson('${audioProg}')">${esc(l.t)} ▶</button>`;
  } else if (ep) {
    linkHtml = `<a href="${esc(ep.link)}" target="_blank" rel="noopener">${esc(l.t)}</a><br><span class="muted" style="font-size:13px">الحلقة: ${esc(ep.title)}</span>`;
  } else {
    linkHtml = `<a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t)}</a>`;
  }
  return `<div class="lesson-row"><span class="lesson-btns">
    <button type="button" class="lesson-done${done ? ' is-done' : ''}" onclick="toggleLessonDoneBtn('${esc(key)}',this)">${done ? '✓ تم' : 'تم'}</button>
    <button type="button" class="lesson-type">${SKILL_AR[skill] || skill}</button></span>
    <span>${linkHtml}<br><span class="muted" style="font-size:13px">${esc(l.d)}</span></span></div>`;
}
// Which programme a lesson link belongs to: audio lessons map to their podcast
// programme ('6me'/'tews'); feed lessons map to their own slug; anything else
// (courses, skills hub) belongs to the 'general' pseudo-programme.
function lessonProgKey(l) {
  const slug = lessonSlug(l.u);
  if (slug && LESSON_AUDIO[slug]) return LESSON_AUDIO[slug];
  if (slug && LESSON_PROGS && (LESSON_PROGS.programmes || []).some((p) => p.id === slug)) return slug;
  return 'general';
}
function lessonVisible(l) {
  if (!LESSON_PROGS) return true; // picker not loaded yet -> show everything (as before)
  return (LESSON_PROGS.selected || []).includes(lessonProgKey(l));
}
function renderLessons() {
  const box = $('#lessons-box'); if (!box) return;
  const day = Math.floor(Date.now() / 86400000);
  const pick = (arr) => { const a = arr.filter(lessonVisible); return a.length ? a[day % a.length] : null; };
  const core = [
    ['listening', pick(BBC_LESSONS.listening)],
    ['reading', pick(BBC_LESSONS.reading)],
    ['writing', pick(BBC_LESSONS.writing)],
    ['speaking', pick(BBC_LESSONS.speaking)],
  ].filter(([, l]) => l).map(([skill, l]) => lessonRow(skill, l));
  const varied = [];
  const variedPool = BBC_LESSONS.varied.filter(lessonVisible);
  for (let i = 0; i < 4 && variedPool.length; i++) varied.push(lessonRow('varied', variedPool[(day * 4 + i) % variedPool.length]));
  if (!core.length && !varied.length) {
    box.innerHTML = '<p class="muted">لم تختر أي برامج دروس بعد — اختر برنامجاً أو أكثر من بطاقة "برامج دروس الإنجليزية" فوق.</p>';
    return;
  }
  box.innerHTML = (core.length ? `<h4>الدروس الأساسية (${core.length})</h4>${core.join('')}` : '')
    + (varied.length ? `<h4 style="margin-top:14px">English Skills (${varied.length})</h4>${varied.join('')}` : '');
}

// ---------- BBC audio player (6 Minute English + The English We Speak) ----------
let AUDIO_DATA = null, AUDIO_PROG = '6me', AUDIO_EP = null, AUDIO_RATE = 1, AUDIO_TOKEN = '', AUDIO_TRANSCRIPTS = {}, AUDIO_TRANSCRIPT_LOADING = {}, AUDIO_SHOW_TRANSCRIPT = true;
const AUDIO_RATES = [0.75, 1, 1.25, 1.5];
function audioEpKey(ep) { return ep.programme + '|' + ep.page_url; }
function audioVpid(ep) { const u = ep.audio_url || ''; let m = /\/vpid\/([a-z0-9]+)\.mp3/i.exec(u); if (m) return m[1]; m = /\/api\/audio\/[a-z0-9]+\/([a-z0-9]+)\.mp3/i.exec(u); return m ? m[1] : ''; }
function transcriptHtml(t) {
  if (t === undefined) return '<p class="muted">جاري تحميل النص…</p>';
  if (!t) return '<p class="muted">النص غير متوفر لهذه الحلقة.</p>';
  return t.split('\n\n').map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
function loadTranscriptForCurrent() {
  if (!AUDIO_EP) return;
  const v = audioVpid(AUDIO_EP);
  if (!v || AUDIO_TRANSCRIPTS[v] !== undefined || AUDIO_TRANSCRIPT_LOADING[v]) return;
  AUDIO_TRANSCRIPT_LOADING[v] = true;
  api('/api/admin/audio-transcript?prog=' + AUDIO_EP.programme + '&vpid=' + v).then((d) => {
    delete AUDIO_TRANSCRIPT_LOADING[v];
    if (d && d.transcript) {
      AUDIO_TRANSCRIPTS[v] = d.transcript;
      const box2 = $('#audio-transcript');
      if (box2 && AUDIO_EP && audioVpid(AUDIO_EP) === v) box2.innerHTML = transcriptHtml(AUDIO_TRANSCRIPTS[v]);
    } else {
      // no transcript (yet) — do NOT cache null, a later render retries
      const box2 = $('#audio-transcript');
      if (box2 && AUDIO_EP && audioVpid(AUDIO_EP) === v) box2.innerHTML = transcriptHtml(null);
    }
  }).catch(() => {
    delete AUDIO_TRANSCRIPT_LOADING[v];
    const box2 = $('#audio-transcript');
    if (box2 && AUDIO_EP && audioVpid(AUDIO_EP) === v) box2.innerHTML = transcriptHtml(null);
  });
}
function toggleTranscript() {
  AUDIO_SHOW_TRANSCRIPT = !AUDIO_SHOW_TRANSCRIPT;
  const t = $('#audio-transcript'); if (t) t.style.display = AUDIO_SHOW_TRANSCRIPT ? 'block' : 'none';
  const b = $('#transcript-toggle'); if (b) b.textContent = AUDIO_SHOW_TRANSCRIPT ? 'إخفاء النص' : 'إظهار النص';
  if (AUDIO_SHOW_TRANSCRIPT) loadTranscriptForCurrent();
}
function audioListened() { try { return JSON.parse(localStorage.getItem('bbc-listened') || '[]'); } catch { return []; } }
function audioIsListened(key) { return audioListened().includes(key); }
function audioDur(s) { s = +s || 0; return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function audioToday(list) {
  if (!list || !list.length) return null;
  const day = Math.floor(Date.now() / 86400000);
  return list[day % list.length];
}
async function loadAudio() {
  const box = $('#audio-box'); if (!box) return;
  try {
    const d = await api('/api/admin/audio');
    AUDIO_DATA = d;
    AUDIO_TOKEN = d.audioToken || '';
    if (!d.episodes[AUDIO_PROG] || !d.episodes[AUDIO_PROG].length) AUDIO_PROG = Object.keys(d.episodes).find((k) => (d.episodes[k] || []).length) || '6me';
    AUDIO_EP = audioToday(d.episodes[AUDIO_PROG] || []);
    renderAudio();
    renderLessons();
    migrateLocalProgress();
  } catch { box.innerHTML = '<p class="muted">تعذّر تحميل المقاطع — جرّب تحديث الصفحة.</p>'; }
}
function setAudioProg(p) {
  if (!AUDIO_DATA) return;
  AUDIO_PROG = p; AUDIO_EP = audioToday(AUDIO_DATA.episodes[p] || []); AUDIO_RATE = 1;
  renderAudio();
}
function playAudioEpIdx(i) {
  const list = (AUDIO_DATA.episodes[AUDIO_PROG] || []).slice(0, 8);
  const ep = list[i]; if (!ep) return;
  AUDIO_EP = ep; renderAudio();
  const a = $('#bbc-audio'); if (a) a.play().catch(() => {});
}
function audioRewind() { const a = $('#bbc-audio'); if (a) a.currentTime = Math.max(0, (a.currentTime || 0) - 15); }
function audioCycleRate() {
  const a = $('#bbc-audio');
  const i = AUDIO_RATES.indexOf(AUDIO_RATE);
  AUDIO_RATE = AUDIO_RATES[(i + 1) % AUDIO_RATES.length];
  if (a) a.playbackRate = AUDIO_RATE;
  const lbl = $('#audio-rate'); if (lbl) lbl.textContent = AUDIO_RATE + '×';
}
function audioToggleListened() {
  if (!AUDIO_EP) return;
  const key = audioEpKey(AUDIO_EP);
  const was = audioIsListened(key);
  audioMarkListened(AUDIO_EP, !was);
  studyLog({ kind: 'episode', ref: key, title: AUDIO_EP.title, programme: AUDIO_EP.programme }, !was);
  const btn = $('#audio-heard');
  if (btn) { btn.textContent = '✓'; btn.classList.toggle('ghost', was); }
  renderAudioList();
  loadProgress();
}
function renderAudioList() {
  const wrap = $('#audio-list'); if (!wrap || !AUDIO_DATA) return;
  const list = (AUDIO_DATA.episodes[AUDIO_PROG] || []).slice(0, 8);
  wrap.innerHTML = list.map((e, i) => `<div class="audio-row${AUDIO_EP && e.page_url === AUDIO_EP.page_url ? ' active' : ''}" onclick="playAudioEpIdx(${i})">
    <span class="audio-row-title">${audioIsListened(audioEpKey(e)) ? '✓ ' : ''}${esc(e.title)}</span>
    <span class="muted">${audioDur(e.duration)} · ${feedDate(e.date)}</span></div>`).join('');
}
function renderAudio() {
  const box = $('#audio-box'); if (!box || !AUDIO_DATA) return;
  const d = AUDIO_DATA;
  const list = d.episodes[AUDIO_PROG] || [];
  const ep = AUDIO_EP || list[0];
  if (!ep) {
    box.innerHTML = (d.programmes && Object.keys(d.programmes).length === 0)
      ? '<p class="muted">لم تختر أي برامج صوتية بعد — فعّل برنامجاً من بطاقة "برامج دروس الإنجليزية".</p>'
      : '<p class="muted">لا توجد حلقات بعد.</p>';
    return;
  }
  AUDIO_EP = ep;
  const todayEp = audioToday(list);
  const badge = todayEp && ep.page_url === todayEp.page_url ? '<span class="audio-badge">مقطع اليوم</span> ' : '';
  const listened = audioIsListened(audioEpKey(ep));
  const meta = d.programmes[AUDIO_PROG] || { name: AUDIO_PROG, level: '' };
  const audioSrc = ep.audio_url.startsWith('/api/audio/') && AUDIO_TOKEN ? ep.audio_url + '?t=' + AUDIO_TOKEN : ep.audio_url;
  const vpid = audioVpid(ep);
  const tr = vpid ? AUDIO_TRANSCRIPTS[vpid] : null;
  const progs = Object.keys(d.programmes).map((k) => `<button class="ghost small${AUDIO_PROG === k ? ' active' : ''}" onclick="setAudioProg('${k}')">${esc(d.programmes[k].name)} · ${esc(d.programmes[k].level)}</button>`).join(' ');
  box.innerHTML = `<div class="audio-progs">${progs}</div>
    <div class="audio-now">
      <div class="audio-title">${badge}<b>${esc(ep.title)}</b></div>
      <div class="muted">${esc(meta.name)} · ${audioDur(ep.duration)} دقيقة · ${feedDate(ep.date)} · مستوى ${esc(meta.level)}</div>
      <audio id="bbc-audio" src="${esc(audioSrc)}" preload="metadata" controls style="width:100%;margin-top:8px"></audio>
      <div id="audio-err" class="muted" style="margin-top:6px"></div>
      <div class="audio-btns">
        <button class="ghost small abtn" onclick="audioRewind()" title="رجوع 15 ثانية" aria-label="رجوع 15 ثانية">⏪</button>
        <button class="ghost small abtn" onclick="audioCycleRate()" title="السرعة" aria-label="السرعة"><span id="audio-rate">${AUDIO_RATE}×</span></button>
        <a class="ghost small abtn" href="${esc(ep.page_url)}" target="_blank" rel="noopener" title="النص الكامل" aria-label="النص الكامل">↗</a>
        <button id="audio-heard" class="small${listened ? '' : ' ghost'} abtn" onclick="audioToggleListened()" title="سمعتها" aria-label="سمعتها">✓</button>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
        <b>النص الإنجليزي</b>
        <button id="transcript-toggle" class="ghost small" onclick="toggleTranscript()">${AUDIO_SHOW_TRANSCRIPT ? 'إخفاء النص' : 'إظهار النص'}</button>
      </div>
      <div id="audio-transcript" class="audio-transcript" dir="ltr" lang="en" style="display:${AUDIO_SHOW_TRANSCRIPT ? 'block' : 'none'}">${transcriptHtml(tr)}</div>
    </div>
    <div class="audio-list" id="audio-list"></div>`;
  renderAudioList();
  if (AUDIO_SHOW_TRANSCRIPT) loadTranscriptForCurrent();
  const a = $('#bbc-audio');
  if (a) {
    a.playbackRate = AUDIO_RATE;
    a.onerror = () => { const e = $('#audio-err'); if (e) e.textContent = 'تعذّر تحميل الصوت — جرّب تحديث الصفحة.'; };
    a.onended = () => {
      const key = audioEpKey(ep);
      if (!audioIsListened(key)) { audioMarkListened(ep, true); studyLog({ kind: 'episode', ref: key, title: ep.title, programme: ep.programme }, true); loadProgress(); }
      const idx = list.findIndex((e) => e.page_url === ep.page_url);
      const next = list[idx + 1] || list[0];
      if (next && next.page_url !== ep.page_url) { AUDIO_EP = next; renderAudio(); const na = $('#bbc-audio'); if (na) na.play().catch(() => {}); }
      else renderAudio();
    };
  }
}

let FEED_DATA = null, FEED_FILTER = 'all';
const PAGE_SIZE = 5; // 5 items per page, in news and scholarships
let FEED_PAGE = 0, SCH_PAGE = 0, SCH_FILTER = 'all'; // all|open|full|self|no
function pagerHtml(page, totalPages, fn) {
  if (totalPages <= 1) return '';
  return `<div style="display:flex;gap:8px;align-items:center;margin-top:10px">
    <button class="ghost small" ${page === 0 ? 'disabled' : ''} onclick="${fn}(${page - 1})" aria-label="السابق" title="السابق">→</button>
    <span class="muted">صفحة ${page + 1} من ${totalPages}</span>
    <button class="ghost small" ${page >= totalPages - 1 ? 'disabled' : ''} onclick="${fn}(${page + 1})" aria-label="التالي" title="التالي">←</button></div>`;
}
function setFeedPage(p) { FEED_PAGE = p; renderFeedItems(); }
function setSchPage(p) { SCH_PAGE = p; renderScholarships(); }
function linkStatusLine(s) {
  if (!s.link_status) return '';
  const d = s.link_checked_at ? feedDate(s.link_checked_at) : '';
  if (s.link_status === 'ok') return `<span class="muted">الرابط تم التحقق منه ✓${d ? ' — ' + d : ''}</span><br>`;
  if (s.link_status === 'blocked') return `<span class="muted">الموقع يحجب الفحص الآلي — افتح الرابط للتأكد${d ? ' (' + d + ')' : ''}</span><br>`;
  if (s.link_status === 'dead') return `<span class="danger-text">⚠ الرابط لا يعمل — يحتاج مراجعة${d ? ' (' + d + ')' : ''}</span><br>`;
  return `<span class="muted">تعذّر التحقق من الرابط${d ? ' — ' + d : ''}</span><br>`;
}
function feedDate(d) { if (!d) return ''; try { return new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }); } catch { return ''; } }
async function loadFeed(force) {
  const box = $('#feed-box'); if (!box) return;
  if (force) box.innerHTML = '<p class="muted">جارٍ تحديث الأخبار…</p>';
  try {
    const d = await api('/api/admin/feed' + (force ? '?refresh=1' : ''));
    FEED_DATA = d;
    const meta = $('#feed-meta');
    if (meta) meta.textContent = d.fetchedAt ? 'آخر تحديث: ' + new Date(d.fetchedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';
    const cats = Object.keys(d.categories || {});
    const fbox = $('#feed-filter');
    if (fbox) fbox.innerHTML = `<button class="${FEED_FILTER === 'all' ? '' : 'ghost'} small" onclick="setFeedFilter('all')">الكل</button> ` + cats.map((c) => `<button class="${FEED_FILTER === c ? '' : 'ghost'} small" onclick="setFeedFilter('${c}')">${esc(d.categories[c])}</button>`).join(' ');
    renderFeedItems();
    renderSources(d);
  } catch { box.innerHTML = '<p class="muted">تعذّر تحميل الأخبار — جرّب التحديث بعد قليل.</p>'; }
}
function setFeedFilter(c) { FEED_FILTER = c; FEED_PAGE = 0; loadFeed(false); }
function renderFeedItems() {
  const box = $('#feed-box'); if (!box || !FEED_DATA) return;
  const items = (FEED_DATA.items || []).filter((it) => FEED_FILTER === 'all' || it.category === FEED_FILTER);
  if (!items.length) { box.innerHTML = '<p class="muted">لا توجد أخبار في هذا النوع — أو كل مصادره متوقفة.</p>'; return; }
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  if (FEED_PAGE >= totalPages) FEED_PAGE = totalPages - 1;
  const page = items.slice(FEED_PAGE * PAGE_SIZE, FEED_PAGE * PAGE_SIZE + PAGE_SIZE);
  box.innerHTML = page.map((it) => `<a class="feed-item" href="${esc(it.link)}" target="_blank" rel="noopener">
    <span class="feed-title">${esc(it.title)}</span><br>
    <span class="feed-meta">${esc(it.source)} — ${(FEED_DATA.categories || {})[it.category] || it.category}${it.date ? ' — ' + feedDate(it.date) : ''}</span></a>`).join('')
    + pagerHtml(FEED_PAGE, totalPages, 'setFeedPage')
    + (Object.keys(FEED_DATA.errors || {}).length ? `<p class="muted" style="margin-top:8px">مصادر لم تستجب الآن: ${esc(Object.keys(FEED_DATA.errors).join('، '))}</p>` : '');
}
function newsImgFor(it) {
  const src = (FEED_DATA.sources || []).find((s) => s.name === it.source);
  let domain = '';
  try { domain = src ? new URL(src.url).hostname.replace(/^www\./, '') : ''; } catch { domain = ''; }
  if (!domain) return '';
  return `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128" alt="" loading="lazy" onerror="this.style.display='none'">`;
}
function newsCardHtml(it, i) {
  return `<div class="news-card" onclick="openNewsModal(${i})">
    <div class="news-thumb">${newsImgFor(it)}</div>
    <div class="news-card-body"><b>${esc(it.title)}</b><br>
    <span class="muted">${esc(it.source)} — ${(FEED_DATA.categories || {})[it.category] || it.category}${it.date ? ' — ' + feedDate(it.date) : ''}</span></div></div>`;
}
function openNewsModal(i) {
  const it = (FEED_DATA && FEED_DATA._page || [])[i]; if (!it) return;
  closeNewsModal();
  const el = document.createElement('div');
  el.id = 'news-modal';
  el.className = 'sch-modal-overlay';
  el.onclick = (e) => { if (e.target === el) closeNewsModal(); };
  el.innerHTML = `<div class="sch-modal" role="dialog" aria-modal="true">
    ${newsImgFor(it) ? `<div class="news-thumb" style="height:120px">${newsImgFor(it)}</div>` : ''}
    <div class="sch-modal-body">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">${esc(it.title)}</h3>
      <button class="small" onclick="closeNewsModal()">✕ إغلاق</button></div>
      <p class="muted">${esc(it.source)} — ${(FEED_DATA.categories || {})[it.category] || it.category}${it.date ? ' — ' + feedDate(it.date) : ''}</p>
      <p><a href="${esc(it.link)}" target="_blank" rel="noopener">اقرأ الخبر كامل ←</a></p>
    </div></div>`;
  document.body.appendChild(el);
  el._esc = (e) => { if (e.key === 'Escape') closeNewsModal(); };
  document.addEventListener('keydown', el._esc);
}
function closeNewsModal() {
  const m = document.getElementById('news-modal');
  if (m) { if (m._esc) document.removeEventListener('keydown', m._esc); m.remove(); }
}
function renderSources(d) {
  const box = $('#sources-box'); if (!box) return;
  const hidden = new Set(d.hiddenCategories || []);
  const catRows = Object.keys(d.categories || {}).map((c) => `<div class="src-row">${hidden.has(c) ? '' : '<span class="src-star">★</span>'}<b class="src-name">${esc(d.categories[c])}</b>
    <button type="button" class="switch${hidden.has(c) ? '' : ' on'}" aria-label="${hidden.has(c) ? 'غير مهم' : 'مهم'}" onclick="toggleFeedCategory('${c}')"></button></div>`).join('');
  const srcRows = (d.sources || []).map((s) => `<div class="src-row">${hidden.has(s.category) ? '' : '<span class="src-star">★</span>'}<span class="src-name"><b>${esc(s.name)}</b></span>
    <button class="ghost small danger-text icon-btn" aria-label="حذف ${esc(s.name)}" title="حذف" onclick="deleteFeedSource(${s.id})"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
    <button type="button" class="switch${s.enabled ? ' on' : ''}" aria-label="${s.enabled ? 'مفعّل' : 'متوقف'}" onclick="toggleFeedSource(${s.id})"></button></div>`).join('');
  box.innerHTML = catRows + (srcRows || '<p class="muted">لا توجد مصادر.</p>');
}
async function toggleFeedSource(id) { await api('/api/admin/feed-sources/' + id + '/toggle', { method: 'POST' }); loadFeed(true); }
async function deleteFeedSource(id) { if (!confirm('حذف هذا المصدر نهائياً؟')) return; await api('/api/admin/feed-sources/' + id, { method: 'DELETE' }); loadFeed(true); }
async function toggleFeedCategory(c) {
  const hidden = new Set((FEED_DATA && FEED_DATA.hiddenCategories) || []);
  if (hidden.has(c)) hidden.delete(c); else hidden.add(c);
  await api('/api/admin/feed-prefs', { method: 'POST', body: JSON.stringify({ hiddenCategories: [...hidden] }) });
  loadFeed(true);
}
async function addFeedSource(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#src-msg');
  try { await api('/api/admin/feed-sources', { method: 'POST', body: JSON.stringify(f) }); if (msg) msg.textContent = 'تمت إضافة المصدر.'; e.target.reset(); loadFeed(true); }
  catch (err) {
    if (!msg) return;
    const m = String((err && err.message) || '');
    if (m === 'feed_unreachable') msg.textContent = 'تعذّر الوصول للرابط — تأكد إن الرابط شغال.';
    else if (m === 'feed_no_items') msg.textContent = 'الرابط وصل بس مفيهوش أخبار (مش خلاصة RSS/Atom) — تأكد من رابط الخلاصة.';
    else if (m === 'duplicate_source') msg.textContent = 'المصدر ده مضاف قبل كده.';
    else msg.textContent = 'تعذّرت الإضافة — تأكد من الاسم ورابط RSS.';
  }
  return false;
}
function stars(n) { const v = Math.min(5, Math.max(0, +n || 0)); return '★'.repeat(v) + '☆'.repeat(5 - v); }
async function loadScholarships(keepPage) {
  const box = $('#scholarships-box'); if (!box) return;
  try {
    const list = await api('/api/admin/scholarships');
    box._all = list;
    if (!keepPage) SCH_PAGE = 0;
    renderScholarships();
  } catch { box.innerHTML = '<p class="muted">تعذّر تحميل المنح.</p>'; }
}
function fmtEgpClient(n) { return Number(n || 0).toLocaleString('en-US') + ' جنيه'; }
function matchBadge(m) {
  if (!m) return '';
  if (m.status === 'match') return '<span class="match-badge match">✓ متوافقة معك</span>';
  if (m.status === 'partial') return '<span class="match-badge partial">⚠ بشروط</span>';
  return '<span class="match-badge no">✕ غير متوافقة</span>';
}
function fundBadge(s) {
  if (s.funding_type === 'self') return '<span class="fund-badge self">على حسابي</span>';
  if (s.funding_type === 'partial') return '<span class="fund-badge partial">تمويل جزئي</span>';
  return '<span class="fund-badge full">ممولة بالكامل</span>';
}
function statusBadge(s) {
  if (s.status === 'upcoming') return ' <span class="muted">— تفتح قريباً</span>';
  if (s.status === 'closed') return ' <span class="danger-text">— مغلقة حالياً</span>';
  return '';
}
function setSchFilter(f) { SCH_FILTER = f; SCH_PAGE = 0; renderScholarships(); }
function schCardHtml(s) {
  const img = s.image_url
    ? `<img src="${esc(s.image_url)}" alt="" loading="lazy" onerror="this.style.display='none'">`
    : `<div style="height:150px;background:linear-gradient(135deg,var(--accent),var(--accent2))"></div>`;
  return `<div class="sch-card" onclick="openSchModal(${s.id})">${img}
    <div class="sch-card-body"><b>${esc(s.title)}</b><br>
    <span class="muted">${esc(s.provider || '')}${s.country ? ' — ' + esc(s.country) : ''}</span><br>
    ${fundBadge(s)} ${matchBadge(s.match)}${statusBadge(s)}<br>
    ${s.deadline ? `<span class="muted">الموعد النهائي: ${esc(s.deadline)}</span><br>` : ''}
    ${s.funding_type === 'self' && s.cost_egp ? `<span class="muted">التكلفة التقديرية: ${esc(fmtEgpClient(s.cost_egp))}</span><br>` : ''}
    ${s.apply_requested ? '<span class="muted">✓ تم تسجيل طلب التقديم</span>' : ''}</div></div>`;
}
function renderScholarships() {
  const box = $('#scholarships-box'); if (!box) return;
  const visible = (box._all || []).filter((s) => s.visible !== 0);
  if (!visible.length) { box.innerHTML = '<p class="muted">لا توجد منح مضافة بعد.</p>'; return; }
  const rec = visible.filter((s) => s.match && s.match.status !== 'no')
    .sort((a, b) => (a.match.status === 'match' ? 0 : 1) - (b.match.status === 'match' ? 0 : 1) || (a.sort_order - b.sort_order));
  let filtered = visible;
  if (SCH_FILTER === 'open') filtered = visible.filter((s) => s.status !== 'closed');
  else if (SCH_FILTER === 'full') filtered = visible.filter((s) => s.funding_type !== 'self');
  else if (SCH_FILTER === 'self') filtered = visible.filter((s) => s.funding_type === 'self');
  else if (SCH_FILTER === 'no') filtered = visible.filter((s) => s.match && s.match.status === 'no');
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (SCH_PAGE >= totalPages) SCH_PAGE = totalPages - 1;
  const page = filtered.slice(SCH_PAGE * PAGE_SIZE, SCH_PAGE * PAGE_SIZE + PAGE_SIZE);
  const chips = [['all', 'الكل'], ['open', 'المفتوحة الآن'], ['full', 'ممولة بالكامل'], ['self', 'على حسابي'], ['no', 'غير متوافقة']].map(([v, l]) => `<button class="${SCH_FILTER === v ? '' : 'ghost'} small" onclick="setSchFilter('${v}')">${l}</button>`).join(' ');
  box.innerHTML = (rec.length ? `<h4 style="margin:12px 0 4px">المرشحة لك (${rec.length})</h4><div class="sch-grid">${rec.map(schCardHtml).join('')}</div>` : '')
    + `<h4 style="margin:16px 0 4px">كل المنح والخيارات (${visible.length})</h4>`
    + `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">${chips}</div>`
    + `<div class="sch-grid">${page.map(schCardHtml).join('')}</div>` + pagerHtml(SCH_PAGE, totalPages, 'setSchPage');
}
function openSchModal(id) {
  const s = ($('#scholarships-box')._all || []).find((x) => x.id === id); if (!s) return;
  closeSchModal();
  const img = s.image_url ? `<img src="${esc(s.image_url)}" alt="" onerror="this.style.display='none'">` : '';
  const el = document.createElement('div');
  el.id = 'sch-modal';
  el.className = 'sch-modal-overlay';
  el.onclick = (e) => { if (e.target === el) closeSchModal(); };
  el.innerHTML = `<div class="sch-modal" role="dialog" aria-modal="true">${img}
    <div class="sch-modal-body">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">${esc(s.title)}</h3>
      <button class="small" onclick="closeSchModal()">✕ إغلاق</button></div>
      <p class="muted">${esc(s.provider || '')}</p>
      ${s.description ? `<p style="font-size:15px;line-height:1.7">${esc(s.description)}</p>` : ''}
      ${s.deadline ? `<p class="muted">الموعد النهائي: ${esc(s.deadline)}</p>` : ''}
      ${s.match ? `<div style="margin:10px 0;padding:10px;border:1px solid var(--border);border-radius:10px">${matchBadge(s.match)}${s.match.reasons && s.match.reasons.length ? `<ul style="margin:8px 0 0;padding-right:18px;font-size:14px;line-height:1.8">${s.match.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:6px 0 0;font-size:14px">متوافقة مع مؤهلك وتقديرك.</p>'}</div>` : ''}
      ${s.funding_type === 'self' && s.cost_egp ? `<p class="muted">التكلفة التقديرية (ماجستير سنتان، دراسة + معيشة): ${esc(fmtEgpClient(s.cost_egp))}${STUDENT_PROFILE && STUDENT_PROFILE.budget_egp ? ` — ميزانيتك ${esc(fmtEgpClient(STUDENT_PROFILE.budget_egp))}، والفرق يغطيه العمل الجزئي.` : ''}</p>` : ''}
      ${(s.min_grade || s.max_age || s.needs_stem || s.lang_req) ? `<p class="muted" style="font-size:14px">الشروط: ${[s.min_grade ? 'تقدير ≥ ' + s.min_grade + '%' : '', s.max_age ? 'سن ≤ ' + s.max_age : '', s.needs_stem ? 'مؤهل علمي/هندسي سابق' : '', s.lang_req ? 'إنجليزي: ' + s.lang_req : ''].filter(Boolean).join(' • ')}</p>` : ''}
      <p><span class="stars">الأهمية: ${stars(s.importance)}</span> &nbsp; <span class="stars">الملاءمة لي: ${stars(s.suitability)}</span></p>
      ${s.suitability_note ? `<p style="font-size:14px">ليه مناسبة لي؟ ${esc(s.suitability_note)}</p>` : ''}
      ${linkStatusLine(s)}
      <p>${s.link ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">الموقع الرسمي للمنحة ←</a>` : ''}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        ${s.apply_requested
          ? `<button disabled>✓ تم تسجيل طلب التقديم</button>`
          : `<button onclick="requestApply(${s.id})">قدّم لي</button>`}
        <button class="ghost" onclick="editScholarship(${s.id})">تعديل</button>
        <button class="ghost danger-text" onclick="closeSchModal();deleteScholarship(${s.id})">حذف المنحة</button>
      </div>
      ${s.apply_requested
        ? '<p class="muted" style="margin-top:8px">طلبك متسجل — قولي في الشات وأنا أبدأ أجهز ملف التقديم.</p>'
        : '<p class="muted" style="margin-top:8px">بعد ما تدوس "قدّم لي" قولي في الشات عشان أبدأ أجهز ملف التقديم.</p>'}
    </div></div>`;
  document.body.appendChild(el);
  el._esc = (e) => { if (e.key === 'Escape') closeSchModal(); };
  document.addEventListener('keydown', el._esc);
}
function closeSchModal() {
  const m = document.getElementById('sch-modal');
  if (m) { if (m._esc) document.removeEventListener('keydown', m._esc); m.remove(); }
}
async function requestApply(id) {
  try {
    await api('/api/admin/scholarships/' + id + '/apply', { method: 'POST' });
    const box = $('#scholarships-box');
    const s = (box._all || []).find((x) => x.id === id);
    if (s) s.apply_requested = 1;
    renderScholarships();
    openSchModal(id);
  } catch { alert('تعذّر تسجيل الطلب — حاول مرة أخرى.'); }
}
function resetSchForm() { const f = $('#sch-form'); if (f) { f.reset(); const hid = f.querySelector('input[name="id"]'); if (hid) hid.value = ''; } const m = $('#sch-msg'); if (m) m.textContent = ''; }
function editScholarship(id) {
  const s = ($('#scholarships-box')._all || []).find((x) => x.id === id); if (!s) return;
  const f = $('#sch-form'); if (!f) return;
  const set = (n, v) => { const el = f.querySelector('[name="' + n + '"]'); if (!el) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? ''; };
  set('id', s.id); set('title', s.title); set('provider', s.provider); set('country', s.country);
  set('deadline', s.deadline); set('funding_type', s.funding_type); set('status', s.status);
  set('link', s.link); set('fields', s.fields); set('min_grade', s.min_grade); set('max_age', s.max_age);
  set('needs_stem', s.needs_stem); set('lang_req', s.lang_req); set('cost_egp', s.cost_egp);
  set('description', s.description); set('blocked_reason', s.blocked_reason); set('test_req', s.test_req);
  closeSchModal();
  const card = f.closest('.card'); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const m = $('#sch-msg'); if (m) m.textContent = 'تعديل: ' + s.title;
}
async function saveScholarship(e) {
  e.preventDefault();
  const form = e.target;
  const f = Object.fromEntries(new FormData(form));
  f.needs_stem = form.needs_stem ? !!form.needs_stem.checked : false; // unchecked checkboxes are absent from FormData
  const msg = $('#sch-msg');
  try {
    if (f.id) await api('/api/admin/scholarships/' + f.id, { method: 'PUT', body: JSON.stringify(f) });
    else await api('/api/admin/scholarships', { method: 'POST', body: JSON.stringify(f) });
    if (msg) msg.textContent = 'تم الحفظ.';
    resetSchForm(); loadScholarships();
  } catch { if (msg) msg.textContent = 'تعذّر الحفظ — تأكد من اسم المنحة.'; }
  return false;
}
async function deleteScholarship(id) { if (!confirm('حذف هذه المنحة نهائياً؟')) return; await api('/api/admin/scholarships/' + id, { method: 'DELETE' }); loadScholarships(); }
async function doSetup(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { const d = await api('/api/auth/setup', { method: 'POST', body: JSON.stringify(f) }); token = d.token; localStorage.setItem('pw_token', token); navAuthed = true; renderNavAuth(); renderAdmin(); } catch (err) { $('#auth-msg').textContent = err.message; } }
async function doLogin(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { const d = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(f) }); token = d.token; localStorage.setItem('pw_token', token); navAuthed = true; renderNavAuth(); renderAdmin(); } catch (err) { $('#auth-msg').textContent = 'خطأ في الدخول: ' + err.message + (err.message === 'locked' ? ' — الحساب مقفل 15 دقيقة.' : ''); } }
function doLogout() { api('/api/auth/logout', { method: 'POST' }).catch(() => {}); token = ''; localStorage.removeItem('pw_token'); navAuthed = false; renderNavAuth(); go('/'); }
async function renderForgot() {
  const app = $('#app');
  let st = { smtp_configured: false, email_configured: false };
  try { st = await api('/api/auth/forgot-status'); } catch {}
  if (!st.smtp_configured) {
    app.innerHTML = `<h1>نسيت كلمة المرور؟</h1><p>إرسال البريد غير مضبوط على هذا الموقع بعد — لازم مالك الموقع يضبطه أولاً من لوحة التحكم ← إعدادات البريد (أو من متغيرات البيئة، راجع README قسم إعداد البريد).</p><p><a href="/admin">رجوع لتسجيل الدخول ←</a></p>`;
    return;
  }
  if (!st.email_configured) {
    app.innerHTML = `<h1>نسيت كلمة المرور؟</h1><p>البريد الإلكتروني لمالك الموقع غير مضبوط بعد — اضبطه من إعدادات الموقع أولاً، وبعدها تقدر تطلب إعادة تعيين.</p><p><a href="/admin">رجوع لتسجيل الدخول ←</a></p>`;
    return;
  }
  app.innerHTML = `<h1>نسيت كلمة المرور؟</h1><p class="muted">هنبعت رابط وكود إعادة تعيين على بريد مالك الموقع. الرابط والكود صالحين لمدة ساعة، وبيستخدموا مرة واحدة.</p>
    <form onsubmit="doForgot(event)"><label>اسم المستخدم</label><input name="username" required>
    <div style="margin-top:12px"><button>أرسل رابط وكود إعادة التعيين</button></div><p id="auth-msg"></p></form>
    <p class="muted">وصلك الكود؟ <a href="/admin/reset">أدخل الكود هنا ←</a></p>`;
}
async function doForgot(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#auth-msg');
  try {
    await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify(f) });
    if (msg) msg.textContent = 'لو اسم المستخدم صحيح، هتوصلك رسالة على البريد فيها رابط وكود إعادة التعيين (صالحين لمدة ساعة).';
  } catch (err) {
    if (msg) msg.textContent = err.message === 'too_many_requests' ? 'محاولات كتيرة — جرّب بعد ساعة.' : err.message === 'smtp_not_configured' ? 'إرسال البريد غير مضبوط على هذا الموقع.' : 'حصل خطأ — جرّب تاني.';
  }
}
async function renderReset() {
  const app = $('#app');
  const token = new URLSearchParams(location.search).get('token') || '';
  if (token) {
    let valid = false;
    try { await api('/api/auth/reset/verify?token=' + encodeURIComponent(token)); valid = true; } catch {}
    if (!valid) {
      app.innerHTML = `<h1>إعادة تعيين كلمة المرور</h1><p>الرابط غير صالح أو منتهي — اطلب رابط جديد من صفحة <a href="/admin/forgot">نسيت كلمة المرور</a>.</p>`;
      return;
    }
    app.innerHTML = `<h1>إعادة تعيين كلمة المرور</h1>
      <form onsubmit="doReset(event)"><input type="hidden" name="token" value="${esc(token)}">
      <label>كلمة المرور الجديدة</label><input name="newPassword" type="password" required minlength="8">
      <label>تأكيد كلمة المرور</label><input name="confirm" type="password" required minlength="8">
      <div style="margin-top:12px"><button>تعيين كلمة المرور الجديدة</button></div><p id="auth-msg"></p></form>`;
    return;
  }
  app.innerHTML = `<h1>إعادة تعيين كلمة المرور</h1><p class="muted">أدخل اسم المستخدم والكود المكوّن من 6 أرقام اللي وصلك على البريد.</p>
    <form onsubmit="doResetCode(event)"><label>اسم المستخدم</label><input name="username" required>
    <label>الكود (6 أرقام)</label><input name="code" required minlength="6" maxlength="6" inputmode="numeric" pattern="[0-9]{6}">
    <div style="margin-top:12px"><button>تحقق من الكود</button></div><p id="auth-msg"></p></form>
    <div id="reset-form-slot"></div>`;
}
async function doResetCode(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#auth-msg');
  try {
    await api('/api/auth/reset/code', { method: 'POST', body: JSON.stringify(f) });
    $('#reset-form-slot').innerHTML = `<form onsubmit="doReset(event)" style="margin-top:16px"><input type="hidden" name="username" value="${esc(f.username)}"><input type="hidden" name="code" value="${esc(f.code)}">
      <label>كلمة المرور الجديدة</label><input name="newPassword" type="password" required minlength="8">
      <label>تأكيد كلمة المرور</label><input name="confirm" type="password" required minlength="8">
      <div style="margin-top:12px"><button>تعيين كلمة المرور الجديدة</button></div><p id="auth-msg2"></p></form>`;
    if (msg) msg.textContent = 'الكود صحيح — اختر كلمة المرور الجديدة.';
  } catch (err) { if (msg) msg.textContent = 'الكود غير صحيح أو منتهي.'; }
}
async function doReset(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#auth-msg2') || $('#auth-msg');
  if (f.newPassword !== f.confirm) { if (msg) msg.textContent = 'كلمتا المرور غير متطابقتين.'; return; }
  try {
    await api('/api/auth/reset', { method: 'POST', body: JSON.stringify(f) });
    $('#app').innerHTML = `<h1>تم تغيير كلمة المرور</h1><p>تم تعيين كلمة المرور الجديدة بنجاح. <a href="/admin">سجّل الدخول بالكلمة الجديدة ←</a></p>`;
  } catch (err) { if (msg) msg.textContent = err.message === 'new_password_min_8' ? 'كلمة المرور لازم تكون 8 أحرف على الأقل.' : 'الرابط أو الكود غير صالح أو منتهي.'; }
}
async function pickTheme(v) { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ theme: v }) }); await loadSite(); await refreshAdmin(); }
async function saveThemeCustom(e) {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
  const fontSize = f.fontSize === '' || f.fontSize === undefined ? 100 : Math.min(112, Math.max(88, +f.fontSize));
  const radius = f.radius === '' || f.radius === undefined ? 16 : Math.min(24, Math.max(0, +f.radius));
  const custom = { accent: f.accent, background: f.background, font: f.font || '', fontSize, radius };
  // Save under the active theme only — other themes keep their own customization.
  await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ theme_custom: custom, theme_custom_theme: ADMIN.settings.theme }) });
  $('#save-msg').textContent = 'تم الحفظ.'; await loadSite();
}
async function resetTheme() { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ theme_custom: null, theme_custom_theme: ADMIN.settings.theme }) }); await loadSite(); await refreshAdmin(); }
async function saveLanguages() {
  const enabled = document.getElementById('lang-enabled') ? document.getElementById('lang-enabled').checked : true;
  const active = [...document.querySelectorAll('.lang-check:checked')].map((x) => x.value);
  await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ languages: { enabled, active } }) });
  const m = $('#lang-msg'); if (m) m.textContent = 'تم الحفظ.';
  await loadSite(); await refreshAdmin();
}
function editPageTypeChanged(id, type) {
  const p = ADMIN.pages.find((x) => x.id === id);
  const box = $('#page-type-editor'); if (!box) return;
  if (type === 'code') {
    box.innerHTML = `<label>الكود</label><textarea id="page-code" class="code-textarea" dir="ltr" rows="14" placeholder="// اكتب الكود هنا…">${esc(p.content || '')}</textarea>`;
  } else if (type === 'widget') {
    box.innerHTML = `<label>الودجت الجاهز</label><select name="widget_type" onchange="editPageWidgetChanged(${id},this.value)">${Object.entries(WIDGET_AR).map(([v, l]) => `<option value="${v}" ${p.widget_type === v ? 'selected' : ''}>${l}</option>`).join('')}</select><div id="widget-items-editor"></div>`;
    const sel = box.querySelector('select[name="widget_type"]');
    loadWidgetItemsEditor({ ...p, widget_type: sel ? sel.value : (p.widget_type || 'form') });
  } else {
    box.innerHTML = richToolbar('page-rich', p.slug === 'cv' ? 'ltr' : 'rtl');
    const r = $('#page-rich'); if (r) r.innerHTML = p.content || '';
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {}
  }
}
function editPage(id) {
  const p = ADMIN.pages.find((x) => x.id === id);
  const type = p.page_type || 'text';
  let editor = '';
  if (type === 'code') editor = `<label>الكود</label><textarea id="page-code" class="code-textarea" dir="ltr" rows="14" placeholder="// اكتب الكود هنا…">${esc(p.content || '')}</textarea>`;
  else if (type === 'widget') editor = `<label>الودجت الجاهز</label><select name="widget_type" onchange="editPageWidgetChanged(${id},this.value)">${Object.entries(WIDGET_AR).map(([v, l]) => `<option value="${v}" ${p.widget_type === v ? 'selected' : ''}>${l}</option>`).join('')}</select><div id="widget-items-editor"></div>`;
  else editor = richToolbar('page-rich', p.slug === 'cv' ? 'ltr' : 'rtl');
  $('#page-editor').innerHTML = `<div class="card"><h3>تحرير: ${esc(p.title)}</h3>
    <form onsubmit="savePage(event,${id})">
      <div class="page-form-grid">
        <input name="title" value="${esc(p.title)}" placeholder="عنوان الصفحة">
        <input name="slug" value="${esc(p.slug)}" dir="ltr" placeholder="الرابط — مثال: about-us">
        <select name="page_type" onchange="editPageTypeChanged(${id},this.value)">
          <option value="text" ${type === 'text' ? 'selected' : ''}>نص عادي</option>
          <option value="widget" ${type === 'widget' ? 'selected' : ''}>ودجت جاهز</option>
          <option value="code" ${type === 'code' ? 'selected' : ''}>عرض أكواد</option>
        </select>
        <select name="parent_id"><option value="">— بلا صفحة أم —</option>${ADMIN.pages.filter((x) => x.id !== id).map((x) => `<option value="${x.id}" ${p.parent_id === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>
        <input name="browser_title" value="${esc(p.browser_title || '')}" placeholder="عنوان المتصفح (اختياري)">
        <input name="description" value="${esc(p.description || '')}" placeholder="وصف الصفحة في المتصفح">
      </div>
      <div id="page-type-editor">${editor}</div>
      <div style="margin-top:12px"><button>حفظ المحتوى</button></div>
    </form></div>`;
  if (type === 'text') { const r = $('#page-rich'); if (r) r.innerHTML = p.content || ''; try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {} }
  if (type === 'widget') loadWidgetItemsEditor(p);
}
async function savePage(e, id) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const p = ADMIN.pages.find((x) => x.id === id);
  const type = f.page_type || p.page_type || 'text';
  let content;
  if (type === 'code') content = $('#page-code') ? $('#page-code').value : p.content;
  else if (type === 'widget') content = p.content || '';
  else content = $('#page-rich') ? $('#page-rich').innerHTML : p.content;
  const parentId = f.parent_id === '' || f.parent_id === undefined ? null : parseInt(f.parent_id, 10);
  try {
    await api('/api/admin/pages/' + id, { method: 'PUT', body: JSON.stringify({ ...p, ...f, parent_id: parentId, content }) });
    await refreshAdmin(); await loadSite();
    flashPageMsg('تم الحفظ ✓');
  } catch (err) {
    alert(err.message === 'slug_exists' ? 'الرابط مستخدم من قبل — اختر رابطاً آخر' : 'تعذر الحفظ: ' + err.message);
  }
}
async function addPage(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const parentId = f.parent_id === '' || f.parent_id === undefined ? null : parseInt(f.parent_id, 10);
  try {
    await api('/api/admin/pages', { method: 'POST', body: JSON.stringify({ ...f, parent_id: parentId }) });
    await refreshAdmin();
    flashPageMsg('تم إنشاء الصفحة ✓');
  } catch (err) {
    alert(err.message === 'slug_exists' ? 'الرابط مستخدم من قبل — اختر رابطاً آخر' : 'تعذر الإنشاء: ' + err.message);
  }
}
async function setHome(id) {
  if (!confirm('تعيين هذه الصفحة كصفحة رئيسية؟')) return;
  try {
    await api('/api/admin/pages/' + id + '/set-home', { method: 'POST', body: '{}' });
    await refreshAdmin(); await loadSite();
    flashPageMsg('تم تعيين الصفحة الرئيسية ✓');
  } catch (err) { alert('تعذر التعيين: ' + err.message); }
}
async function delPage(id) { if (confirm('حذف الصفحة؟')) { await api('/api/admin/pages/' + id, { method: 'DELETE' }); await refreshAdmin(); } }
async function updateBlock(id, key, val) { const b = ADMIN.blocks.find((x) => x.id === id); await api('/api/admin/blocks/' + id, { method: 'PUT', body: JSON.stringify({ ...b, [key]: val }) }); await refreshAdmin(); }
async function moveBlock(id, dir) { const list = ADMIN.blocks.filter((b) => b.page_slug === ADMIN.blocks.find((x) => x.id === id).page_slug); const i = list.findIndex((b) => b.id === id); const j = i + dir; if (j < 0 || j >= list.length) return; const a = list[i], b2 = list[j]; await api('/api/admin/blocks/' + a.id, { method: 'PUT', body: JSON.stringify({ ...a, sort_order: b2.sort_order }) }); await api('/api/admin/blocks/' + b2.id, { method: 'PUT', body: JSON.stringify({ ...b2, sort_order: a.sort_order }) }); await refreshAdmin(); }
async function copyBlock(id) { const slug = prompt('انسخ البلوك إلى أي صفحة؟ (مثال: contact)'); if (!slug) return; await api('/api/admin/blocks/' + id + '/copy', { method: 'POST', body: JSON.stringify({ page_slug: slug }) }); await refreshAdmin(); }
async function delBlock(id) { if (confirm('حذف البلوك؟')) { await api('/api/admin/blocks/' + id, { method: 'DELETE' }); await refreshAdmin(); } }
async function addBlock(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); await api('/api/admin/blocks', { method: 'POST', body: JSON.stringify({ ...f, content: {} }) }); await refreshAdmin(); }
async function addFooterBlock(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); await api('/api/admin/blocks', { method: 'POST', body: JSON.stringify({ ...f, page_slug: 'footer', content: {} }) }); await refreshAdmin(); }
async function addHeaderBlock(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); await api('/api/admin/blocks', { method: 'POST', body: JSON.stringify({ ...f, page_slug: 'header', content: { pages: ['home'] } }) }); await refreshAdmin(); }
async function toggleHeaderPage(id, slug) {
  const b = ADMIN.blocks.find((x) => x.id === id); if (!b) return;
  const cur = (((b.content || {}).pages) || []).slice();
  const i = cur.indexOf(slug);
  if (i >= 0) cur.splice(i, 1); else cur.push(slug);
  await api('/api/admin/blocks/' + id, { method: 'PUT', body: JSON.stringify({ ...b, content: { ...(b.content || {}), pages: cur } }) });
  await refreshAdmin();
}
async function addPost(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const content = $('#new-post').innerHTML; if (!String(f.tags || '').trim()) f.tags = suggestTags(f.title, content).join(', '); await api('/api/admin/blog', { method: 'POST', body: JSON.stringify({ ...f, content }) }); await refreshAdmin(); }
function editPost(id) { const p = ADMIN.posts.find((x) => x.id === id); const cats = [...new Set(ADMIN.posts.map((x) => (x.category || '').trim()).filter(Boolean))]; $('#post-editor').innerHTML = `<div class="card"><h3>تحرير: ${esc(p.title)}</h3><form onsubmit="savePost(event,${id})"><label>العنوان</label><input name="title" value="${esc(p.title)}">
<label>القسم</label><input name="category" list="cat-list" value="${esc(p.category || '')}" placeholder="مثال: برمجة"><datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
<label>تاجات (افصل بينها بفاصلة)</label><input name="tags" value="${esc(p.tags || '')}" placeholder="مثال: SAP HCM, HR"> <button type="button" class="ghost small" onclick="autoTags(this)">توليد التاجات تلقائياً</button>
${richToolbar('post-rich')}<label>الحالة</label><select name="status"><option value="draft" ${p.status === 'draft' ? 'selected' : ''}>مسودة</option><option value="published" ${p.status === 'published' ? 'selected' : ''}>منشورة</option></select><div style="margin-top:10px"><button>حفظ</button></div></form></div>`; $('#post-rich').innerHTML = p.content || ''; }
async function savePost(e, id) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const content = $('#post-rich').innerHTML; if (!String(f.tags || '').trim()) f.tags = suggestTags(f.title, content).join(', '); await api('/api/admin/blog/' + id, { method: 'PUT', body: JSON.stringify({ ...f, content }) }); await refreshAdmin(); }
async function delPost(id) { if (confirm('حذف المقال؟')) { await api('/api/admin/blog/' + id, { method: 'DELETE' }); await refreshAdmin(); } }
async function markRead(id) { await api('/api/admin/submissions/' + id + '/read', { method: 'POST', body: '{}' }); await refreshAdmin(); }
async function delMsg(id) { if (confirm('حذف الرسالة؟')) { await api('/api/admin/submissions/' + id, { method: 'DELETE' }); await refreshAdmin(); } }
async function changeCreds(e) { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await api('/api/auth/change', { method: 'POST', body: JSON.stringify(f) }); $('#save-msg').textContent = 'تم تغيير بيانات الدخول.'; } catch (err) { $('#save-msg').textContent = 'خطأ: ' + err.message; } }

window.addEventListener('scroll', () => { const h = document.documentElement; const p = h.scrollTop / (h.scrollHeight - h.clientHeight || 1) * 100; const bar = $('#progress'); if (bar) bar.style.width = p + '%'; });
// Visible navigation feedback: a thin accent bar sweeps across the top on every
// route change (cheap: one div, no network, no layout work).
function flashRouteBar() {
  const bar = document.getElementById('route-bar');
  if (!bar) return;
  bar.style.transition = 'none';
  bar.style.width = '0';
  bar.style.opacity = '1';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bar.style.transition = 'width .35s ease';
      bar.style.width = '100%';
      setTimeout(() => {
        bar.style.opacity = '0';
        setTimeout(() => { bar.style.transition = 'none'; bar.style.width = '0'; }, 300);
      }, 350);
    });
  });
}
function toggleNav() {
  const h = document.querySelector('header');
  const open = h.classList.toggle('nav-open');
  const b = document.getElementById('nav-toggle');
  if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
}
async function route() {
  const _h = document.querySelector('header');
  if (_h) _h.classList.remove('nav-open');
  const _t = document.getElementById('nav-toggle');
  if (_t) _t.setAttribute('aria-expanded', 'false');
  flashRouteBar();
  // Backward compat: old #/ links become clean URLs.
  if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1) || '/');
  await loadSite();
  renderNavAuth();
  const p = location.pathname;
  if (p === '/admin' || p.startsWith('/admin/')) renderAdmin();
  else if (p === '/cv') renderPage('cv');
  else if (p.startsWith('/page/')) renderPage(decodeURIComponent(p.replace('/page/', '')));
  else if (p.startsWith('/post/')) renderPost(decodeURIComponent(p.replace('/post/', '')));
  else if (p === '/blog' || p.startsWith('/blog/')) renderBlog();
  else renderHome();
}
function go(path) { history.pushState(null, '', path); route(); }
// Clean URLs: internal links navigate without reload (no more # in the address bar).
document.addEventListener('click', (e) => {
  const a = e.target.closest ? e.target.closest('a[href^="/"]') : null;
  if (!a) return;
  const href = a.getAttribute('href');
  if (a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (href.startsWith('/api/')) return;
  e.preventDefault();
  go(href);
});
window.addEventListener('popstate', route);
route();

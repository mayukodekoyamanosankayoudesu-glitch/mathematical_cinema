'use strict';
/* すぐ見る入口（トップページ）。じっくり見る美術館は museum/
   - 入口は「さわれる」：なぞった位置でかける数 m が変わり、形がその場で変わる
   - 作品は最初の画面から見える。押せばすぐ再生（音つきの自動再生はしない）
   - 「⚡見どころ」から始められる。場面チップで、いまどこか・次に何が来るかが見える */
const ROOT = document.documentElement.dataset.root || '';
const WORKS = (window.WORKS || []).filter(w => w.available);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// 作品ごとの「ひとこと」(tease) と「見どころ」(hook, 秒) は works.json で管理する

/* ---------- さわれる入口 ---------- */
(() => {
  const cv = $('#pad'), g = cv.getContext('2d'), N = 240;
  const mOut = $('#m'), badge = $('#badge'), hint = $('#hint');
  let w = 0, dpr = 1, m = 2, target = 2, dir = 1, lastTouch = -1e9, visible = true, raf = 0, last = performance.now();
  let held = false;
  function size() { dpr = Math.min(devicePixelRatio || 1, 2); w = cv.clientWidth; cv.width = cv.height = w * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); }
  function draw() {
    g.clearRect(0, 0, w, w);
    const c = w / 2, r = w * 0.45;
    g.lineWidth = .7; g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < N; k++) {
      const a = 2 * Math.PI * k / N - Math.PI / 2, b = a * m + (m - 1) * Math.PI / 2;
      g.strokeStyle = k % 3 ? 'rgba(128,187,212,.34)' : 'rgba(226,193,139,.5)';
      g.beginPath(); g.moveTo(c + r * Math.cos(a), c + r * Math.sin(a)); g.lineTo(c + r * Math.cos(b), c + r * Math.sin(b)); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    mOut.textContent = m.toFixed(2);
    const n = Math.round(m), near = Math.abs(m - n) < 0.035;
    badge.textContent = near ? `× ${n} のとき、とがった所は ${n - 1} 個` : '';
    badge.classList.toggle('on', near);
  }
  function step(now) {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    if (now - lastTouch > 2500 && !reduce) {           // さわっていない間は、自分でゆっくり動く（1秒に0.25）
      target += dir * 0.25 * dt;
      if (target > 10) { target = 10; dir = -1; } if (target < 2) { target = 2; dir = 1; }
    }
    m += (target - m) * Math.min(1, dt * 10);
    draw();
    raf = requestAnimationFrame(step);
  }
  function run() { cancelAnimationFrame(raf); if (visible && !held) { last = performance.now(); raf = requestAnimationFrame(step); } else draw(); }
  function aim(e) {
    const rc = cv.getBoundingClientRect();
    target = 2 + 8 * Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width));
    dir = 1; lastTouch = performance.now(); hint.classList.add('gone');
    if (!visible || held || reduce) { m = target; draw(); }
  }
  cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) aim(e); });
  cv.addEventListener('pointerdown', aim);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(cv);
  addEventListener('resize', () => { size(); draw(); });
  size(); run();
  window.quickPad = { hold(v) { held = v; run(); } };
})();

/* ---------- 作品カード ---------- */
const films = $('#films');
WORKS.forEach((w, i) => {
  const x = { tease: w.tease, hook: w.hook };
  const card = el('article', 'card');
  const thumb = el('button', 'thumb'); thumb.type = 'button';
  thumb.setAttribute('aria-label', `${w.title} を最初から再生`);
  if (w.hasPoster) { const img = el('img'); img.src = ROOT + w.poster; img.alt = ''; img.loading = i < 2 ? 'eager' : 'lazy'; thumb.append(img); }
  thumb.append(el('span', 'playmark'), el('span', 'len', fmt(w.duration || 0)));
  const body = el('div', 'card-body');
  body.append(el('h2', null, w.title), el('p', 'tease', x.tease || w.question));
  const acts = el('div', 'card-acts');
  const play = el('button', 'btn', '▶ 最初から'); play.type = 'button';
  acts.append(play);
  if (x.hook != null) {
    const hot = el('button', 'btn hot', ` 見どころから ${fmt(x.hook)}`); hot.type = 'button';
    hot.setAttribute('aria-label', `${w.title} を見どころ（${fmt(x.hook)}）から再生`);
    hot.addEventListener('click', () => openPlayer(i, x.hook));
    acts.append(hot);
  }
  body.append(acts);
  thumb.addEventListener('click', () => openPlayer(i, 0));
  play.addEventListener('click', () => openPlayer(i, 0));
  card.append(thumb, body);
  films.append(card);
});

/* ---------- プレーヤー ---------- */
const pl = $('#player'), v = $('#p-video'), chips = $('#p-chips'), q = $('#p-q'), end = $('#p-end'), notes = $('#p-notes'), notesBtn = $('.p-notes-btn');
let cur = -1, opener = null, qTimer = 0;

function renderNotes(w) {
  const c = w.commentary || {};
  const add = (...n) => notes.append(...n);
  notes.replaceChildren();
  const bar = el('div', 'n-bar'), x = el('button', 'n-x', '解説を閉じる ✕'); x.type = 'button';
  x.addEventListener('click', () => { toggleNotes(false); notesBtn.focus(); });  // 解説だけを閉じる（映像は続く）
  bar.append(el('span', null, 'NOTES — 解説'), x); add(bar);
  add(el('h4', null, '問い'), el('p', null, w.question));
  if (c.lead) add(el('p', null, c.lead));
  if (c.sections) {
    add(el('h4', null, '数学の背景'));
    c.sections.forEach(s => { add(el('h5', null, s.heading)); s.paragraphs.forEach(p => add(el('p', null, p))); if (s.formula) add(el('p', 'formula', s.formula)); });
  }
  if (c.try) { add(el('h4', null, 'やってみよう')); const ul = el('ul'); c.try.forEach(t => ul.append(el('li', null, t))); add(ul); }
}
function toggleNotes(show = notes.hidden) {
  notes.hidden = !show; notesBtn.setAttribute('aria-expanded', String(show));
  notesBtn.textContent = show ? '解説を閉じる' : '解説';
  if (show) { notes.scrollTop = 0; notes.querySelector('.n-x')?.focus({ preventScroll: true }); }
}
notesBtn.addEventListener('click', () => toggleNotes());

// 全画面：ビデオ単体ではなくプレーヤー全体を全画面にする（場面チップ・解説が残る）
const fsBtn = $('.p-fs');
function toggleFullscreen() {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  const wrap = $('#p-wrap');   // <dialog> 自体は全画面にできないので、中の入れ物を全画面にする
  if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
  else if (wrap.webkitRequestFullscreen) wrap.webkitRequestFullscreen();
  else v.webkitEnterFullscreen?.();   // iPhone はビデオ単体の全画面しかできない
}
fsBtn.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  fsBtn.setAttribute('aria-pressed', String(on));
  fsBtn.querySelector('.t').textContent = on ? '全画面を終了' : '全画面';
});

function openPlayer(i, at) {
  const w = WORKS[i]; if (!w) return;
  cur = i;
  if (!pl.open) { opener = document.activeElement; pl.showModal(); history.pushState({ quick: w.id }, '', '#' + w.id); }
  else history.replaceState({ quick: w.id }, '', '#' + w.id);
  window.quickPad?.hold(true);
  $('#p-title').textContent = w.title;
  end.hidden = true; toggleNotes(false); renderNotes(w);

  // 場面チップ
  const hook = w.hook;
  chips.replaceChildren();
  (w.commentary?.scenes || []).forEach(s => {
    const b = el('button', 'chip' + (s.at === hook ? ' hook' : '')); b.type = 'button'; b.dataset.at = s.at;
    const t = el('time', null, fmt(s.at)); b.append(t, document.createTextNode(s.title));
    b.addEventListener('click', () => { end.hidden = true; v.currentTime = s.at; v.play(); });
    chips.append(b);
  });

  // 押したらすぐ再生（クリック操作の中で play するので、音も出せる）
  v.src = ROOT + w.video + (at ? `#t=${at}` : '');
  v.play().catch(() => {});
  v.focus({ preventScroll: true });

  // 問いは映像に3秒だけ重ねる
  clearTimeout(qTimer); q.textContent = w.question; q.classList.add('on');
  qTimer = setTimeout(() => q.classList.remove('on'), 3200);
}
v.addEventListener('dblclick', e => { e.preventDefault(); toggleFullscreen(); });
v.addEventListener('timeupdate', () => {
  let now = null;
  chips.querySelectorAll('.chip').forEach(c => { if (+c.dataset.at <= v.currentTime + 0.2) now = c; c.classList.remove('now'); });
  if (now) { now.classList.add('now'); if (!now.dataset.seen) { now.dataset.seen = 1; now.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' }); } }
});
v.addEventListener('ended', () => {
  const w = WORKS[cur], nx = WORKS[(cur + 1) % WORKS.length];
  end.replaceChildren();
  const box = el('div'); box.append(el('h3', null, w.question));
  const acts = el('div', 'acts');
  const again = el('button', 'btn', '↺ もう一度'), next = el('button', 'btn next', `次の作品 ▶ ${nx.title}`), read = el('button', 'btn', '解説を読む');
  [again, next, read].forEach(b => { b.type = 'button'; acts.append(b); });
  again.addEventListener('click', () => { end.hidden = true; v.currentTime = 0; v.play(); });
  next.addEventListener('click', () => openPlayer((cur + 1) % WORKS.length, 0));
  read.addEventListener('click', () => toggleNotes(true));
  box.append(acts); end.append(box); end.hidden = false; next.focus();
});

function requestClose() { if (history.state?.quick) history.back(); else pl.close(); }
$('.p-close').addEventListener('click', requestClose);
pl.addEventListener('cancel', e => { e.preventDefault(); if (!notes.hidden) toggleNotes(false); else requestClose(); });
addEventListener('popstate', () => { if (pl.open) pl.close(); });
pl.addEventListener('close', () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  v.pause(); v.removeAttribute('src'); v.load();
  clearTimeout(qTimer); q.classList.remove('on');
  window.quickPad?.hold(false);
  opener?.focus({ preventScroll: true });
});
if (WORKS.some(w => '#' + w.id === location.hash)) history.replaceState(null, '', location.pathname);

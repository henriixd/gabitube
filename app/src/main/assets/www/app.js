'use strict';
/* GabiTube — só vídeos dos canais que os pais escolheram. */

const $ = (s) => document.querySelector(s);
const IN_APP = location.hostname === 'appassets.androidplatform.net';
const NATIVE = window.TubeKidsNative || null;
// Versão Play Store: mostra os controles normais do YouTube (regras do YouTube).
// Versão Casa: player blindado, só com os botões do GabiTube.
const PLAY = (NATIVE && typeof NATIVE.isPlay === 'function' && NATIVE.isPlay()) || /[?&]play=1/.test(location.search);
if (PLAY) document.documentElement.classList.add('play-mode');
const YT_NS = 'http://www.youtube.com/xml/schemas/2015';
const STALE_MS = 30 * 60 * 1000;   // atualiza cada canal a cada 30 min
const PAGE_SIZE = 40;              // quantos vídeos desenhar por vez
const CONCURRENCY = 6;             // quantos canais buscar ao mesmo tempo

/* ---------- armazenamento ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('tk.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('tk.' + k, JSON.stringify(v)); } catch (e) { console.warn('storage', e); } },
};
let channels = store.get('channels', []);               // [{id, name, avatar, addedAt}]
let cache = store.get('cache', {});                     // id -> {at, videos:[{id, t, p, s}]}
let settings = Object.assign({ shorts: true }, store.get('settings', {}));
const saveChannels = () => store.set('channels', channels);
const saveCache = () => store.set('cache', cache);
const saveSettings = () => store.set('settings', settings);
let emb = store.get('emb', {});                         // videoId -> 1 (pode tocar) | 0 (bloqueado pelo canal)
const saveEmb = () => store.set('emb', emb);

/* ---------- utilidades ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const chById = (id) => channels.find((c) => c.id === id);
const AVATAR_FALLBACK = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#FFC845"/><path d="M16 13v14l11-7z" fill="#fff"/></svg>');

function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  const m = s / 60, h = m / 60, d = h / 24;
  if (m < 1) return 'agora';
  if (h < 1) return `há ${Math.floor(m)} min`;
  if (d < 1) return `há ${Math.floor(h)} h`;
  if (d < 2) return 'ontem';
  if (d < 7) return `há ${Math.floor(d)} dias`;
  if (d < 30) { const w = Math.floor(d / 7); return w === 1 ? 'há 1 semana' : `há ${w} semanas`; }
  if (d < 365) { const mo = Math.floor(d / 30); return mo === 1 ? 'há 1 mês' : `há ${mo} meses`; }
  const y = Math.floor(d / 365); return y === 1 ? 'há 1 ano' : `há ${y} anos`;
}
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- acesso ao YouTube (só leitura) ---------- */
async function ytGet(url) {
  if (window.TK_MOCK) return window.TK_MOCK(url);          // usado só em testes
  const r = await fetch(IN_APP ? '/proxy?u=' + encodeURIComponent(url) : url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

function metaFromPage(html) {
  const pick = (re) => { const m = html.match(re); return m ? m[1] : ''; };
  const id =
    pick(/feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/) ||
    pick(/"externalId":"(UC[\w-]{22})"/) ||
    pick(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) ||
    pick(/"channelId":"(UC[\w-]{22})"/);
  const decode = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
  return { id, name: decode(pick(/<meta property="og:title" content="([^"]*)"/)), avatar: pick(/<meta property="og:image" content="([^"]*)"/) };
}

/** Recebe qualquer link (canal, @nome, vídeo) e descobre o ID do canal. */
async function resolveChannel(input) {
  let s = input.trim();
  if (/^UC[\w-]{22}$/.test(s)) return { id: s };
  if (/^(PL|OLAK5uy_|UU|FL)[\w-]{10,}$/.test(s)) return { id: s, playlist: true };
  if (s.startsWith('@')) s = 'https://www.youtube.com/' + s;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch (e) { throw new Error('link inválido'); }
  const host = u.hostname.replace(/^(www\.|m\.)/, '');
  if (host !== 'youtube.com' && host !== 'youtu.be') throw new Error('não é um link do YouTube');

  const list = u.searchParams.get('list');
  if (list && /^[\w-]{12,}$/.test(list) && !/^(RD|WL|LL)/.test(list)) return { id: list, playlist: true };

  const direct = u.pathname.match(/^\/channel\/(UC[\w-]{22})/);
  if (direct) return { id: direct[1] };

  let pageUrl, isVideo = false;
  const seg = u.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' && seg[0]) { pageUrl = 'https://www.youtube.com/watch?v=' + seg[0]; isVideo = true; }
  else if (seg[0] === 'watch' && u.searchParams.get('v')) { pageUrl = 'https://www.youtube.com/watch?v=' + u.searchParams.get('v'); isVideo = true; }
  else if ((seg[0] === 'shorts' || seg[0] === 'live') && seg[1]) { pageUrl = 'https://www.youtube.com/watch?v=' + seg[1]; isVideo = true; }
  else if (seg[0] && seg[0].startsWith('@')) pageUrl = 'https://www.youtube.com/' + seg[0];
  else if ((seg[0] === 'c' || seg[0] === 'user') && seg[1]) pageUrl = 'https://www.youtube.com/' + seg[0] + '/' + seg[1];
  else if (seg[0]) pageUrl = 'https://www.youtube.com/' + seg[0];
  else throw new Error('link sem canal');

  const html = await ytGet(pageUrl);
  const meta = metaFromPage(html);
  if (!meta.id) throw new Error('canal não encontrado');
  return isVideo ? { id: meta.id } : meta;
}

/** Lista de vídeos recentes pelo feed RSS oficial do canal (até 15). */
function parseFeed(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('feed inválido');
  const author = (doc.querySelector('feed > author > name') || {}).textContent || '';
  const ftitle = (doc.querySelector('feed > title') || {}).textContent || '';
  const name = doc.getElementsByTagNameNS(YT_NS, 'playlistId').length ? ftitle : (author || ftitle);
  const videos = [];
  for (const e of doc.getElementsByTagName('entry')) {
    const idEl = e.getElementsByTagNameNS(YT_NS, 'videoId')[0];
    if (!idEl) continue;
    const link = e.querySelector('link');
    const href = link ? link.getAttribute('href') || '' : '';
    videos.push({
      id: idEl.textContent.trim(),
      t: (e.querySelector('title') || {}).textContent || '',
      p: Date.parse((e.querySelector('published') || {}).textContent || '') || 0,
      s: /\/shorts\//.test(href),
    });
  }
  return { name, videos };
}

/** Plano B: se o feed falhar, lê a aba "Vídeos" do canal. */
function parseAgoEn(txt) {
  const m = /(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i.exec(txt || '');
  if (!m) return 0;
  const mult = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000, year: 31536000 }[m[2].toLowerCase()];
  return Date.now() - Number(m[1]) * mult * 1000;
}
function parseVideosPage(html) {
  const start = html.indexOf('ytInitialData = ');
  if (start < 0) throw new Error('página sem dados');
  const end = html.indexOf(';</script>', start);
  const data = JSON.parse(html.slice(start + 16, end));
  const videos = [], seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const vr = o.videoRenderer || o.gridVideoRenderer;
    if (vr && vr.videoId && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const t = vr.title ? (vr.title.simpleText || (vr.title.runs || []).map((r) => r.text).join('')) : '';
      videos.push({ id: vr.videoId, t, p: parseAgoEn(vr.publishedTimeText && vr.publishedTimeText.simpleText) || Date.now() - videos.length * 86400000, s: false });
    }
    const lv = o.lockupViewModel;
    if (lv && lv.contentId && lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && !seen.has(lv.contentId)) {
      seen.add(lv.contentId);
      const md = lv.metadata && lv.metadata.lockupMetadataViewModel;
      const t = md && md.title ? md.title.content : '';
      videos.push({ id: lv.contentId, t, p: parseAgoEn(JSON.stringify(md || {})) || Date.now() - videos.length * 86400000, s: false });
    }
    for (const k in o) walk(o[k]);
  };
  walk(data);
  const cm = (data.metadata && data.metadata.channelMetadataRenderer) || {};
  const avatar = cm.avatar && cm.avatar.thumbnails && cm.avatar.thumbnails[0] ? cm.avatar.thumbnails[0].url : '';
  return { name: cm.title || '', avatar, videos: videos.slice(0, 30) };
}

const isPlaylist = (id) => !/^UC/.test(id);

async function loadChannelVideos(id) {
  if (isPlaylist(id)) {
    const r = parseFeed(await ytGet('https://www.youtube.com/feeds/videos.xml?playlist_id=' + id));
    const title = (r.name || '').trim();
    return { name: title, avatar: r.videos[0] ? thumb(r.videos[0].id) : '', videos: r.videos };
  }
  try {
    const r = parseFeed(await ytGet('https://www.youtube.com/feeds/videos.xml?channel_id=' + id));
    if (r.videos.length) return r;
  } catch (e) { console.warn('feed falhou', id, e); }
  return parseVideosPage(await ytGet('https://www.youtube.com/channel/' + id + '/videos'));
}

/* ---------- lista de vídeos (tela das crianças) ---------- */
let filter = 'all';
let list = [];
let shown = 0;

function buildList() {
  const out = [], seen = new Set();
  for (const c of channels) {
    if (filter !== 'all' && filter !== c.id) continue;
    const e = cache[c.id];
    if (!e) continue;
    for (const v of e.videos) {
      if (!settings.shorts && v.s) continue;
      if (emb[v.id] === 0) continue;               // canal não deixa tocar fora do YouTube
      if (seen.has(v.id)) continue;
      seen.add(v.id);
      out.push(Object.assign({ c: c.id }, v));
    }
  }
  out.sort((a, b) => b.p - a.p);
  return out;
}

function renderChips() {
  const el = $('#chips');
  if (!channels.length) { el.innerHTML = ''; el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  let h = `<button class="chip ${filter === 'all' ? 'on' : ''}" data-f="all" aria-label="Todos"><span class="chip-all">⭐</span></button>`;
  for (const c of channels) {
    h += `<button class="chip ${filter === c.id ? 'on' : ''}" data-f="${esc(c.id)}" aria-label="${esc(c.name || 'Canal')}"><img src="${esc(c.avatar || AVATAR_FALLBACK)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.src=AVATAR_FALLBACK"></button>`;
  }
  el.innerHTML = h;
}

function cardHtml(v, i) {
  return `<button class="vcard" data-i="${i}">
    <div class="vthumb"><img src="${thumb(v.id)}" alt="" loading="lazy" onerror="this.classList.add('broken')"><span class="playmark"><svg><use href="#i-play"/></svg></span></div>
    <div class="vinfo"><div class="vtitle">${esc(v.t)}</div></div>
  </button>`;
}

function renderFeed() {
  list = buildList();
  shown = 0;
  $('#feed').innerHTML = '';
  const empty = $('#emptyState');
  if (!channels.length) {
    empty.innerHTML = seeding
      ? '<img class="tv" src="tv.webp" alt=""><b>Preparando os vídeos…</b><br>Só um instantinho ⏳'
      : '<img class="tv" src="tv.webp" alt=""><b>Ainda não tem nenhum canal.</b><br>Peça para um adulto adicionar os canais 🔒';
    empty.classList.remove('hidden');
  } else if (!list.length) {
    empty.innerHTML = refreshing ? '<span class="big">⏳</span>Carregando os vídeos…' : '<span class="big">🙈</span>Nenhum vídeo por aqui ainda.<br>Toque em atualizar ⟳.';
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
  }
  appendMore();
}

function appendMore() {
  if (shown >= list.length) return;
  const next = list.slice(shown, shown + PAGE_SIZE);
  $('#feed').insertAdjacentHTML('beforeend', next.map((v, k) => cardHtml(v, shown + k)).join(''));
  shown += next.length;
}

function renderAll() { renderChips(); renderFeed(); }

let renderT;
function softRender() {
  // durante a atualização, só redesenha se a criança estiver no topo (para não "pular" a tela)
  clearTimeout(renderT);
  renderT = setTimeout(() => {
    if (!$('#player').classList.contains('hidden')) return;
    if (window.scrollY < 60) renderAll(); else renderChips();
  }, 400);
}

/* ---------- vídeos que o canal não deixa tocar fora do YouTube ---------- */
async function checkEmbed(id) {
  try {
    await ytGet('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    emb[id] = 1;
  } catch (e) {
    const m = /HTTP (\d+)/.exec(e.message || '');
    if (m && ['401', '403', '404'].includes(m[1])) emb[id] = 0;   // 401 = incorporação desativada pelo dono
  }
}
async function checkEmbeds(ids) {
  ids = [...new Set(ids)].filter((id) => !(id in emb));
  if (!ids.length) return 0;
  let i = 0;
  const w = async () => { while (i < ids.length) await checkEmbed(ids[i++]); };
  await Promise.all(Array.from({ length: Math.min(4, ids.length) }, w));
  saveEmb();
  return ids.length;
}
const allVideoIds = () => channels.flatMap((c) => (cache[c.id] ? cache[c.id].videos.map((v) => v.id) : []));
function embStats(id) {
  const vids = cache[id] ? cache[id].videos : [];
  let checked = 0, blocked = 0;
  for (const v of vids) { if (v.id in emb) { checked++; if (emb[v.id] === 0) blocked++; } }
  return { total: vids.length, checked, blocked, allBlocked: checked > 0 && blocked === checked };
}

/* ---------- canais que já vêm com o app ---------- */
// Na primeira vez que o app abre (sem nenhum canal), estes canais são adicionados sozinhos.
// Os pais podem remover qualquer um deles na área dos pais.
const DEFAULT_CHANNELS = [
  'https://www.youtube.com/@peppapigportuguesoficial',        // Peppa Pig em Português Brasil - Canal Oficial
  'https://www.youtube.com/@gatogalactico',                   // Gato Galáctico
  'https://www.youtube.com/@3palavrinhas',                    // 3 Palavrinhas (historinhas bíblicas)
  'https://www.youtube.com/channel/UCjZexdIGWiSDWdIBnsMVjRQ',  // Superbook Brasil (histórias bíblicas)
];
let seeding = false;
async function seedDefaults() {
  let pending = store.get('seedPending', null);
  if (pending === null) {
    if (channels.length) { store.set('seedPending', []); return; }   // quem já tem canais não recebe os padrões
    pending = DEFAULT_CHANNELS.slice();
  }
  if (!pending.length || seeding) return;
  seeding = true;
  if (!list.length) renderFeed();
  const left = [];
  for (const link of pending) {
    try {
      const r = await resolveChannel(link);
      if (!chById(r.id)) {
        const d = await loadChannelVideos(r.id);
        let name = r.name || d.name, avatar = r.avatar || d.avatar || '';
        if (!avatar) {
          try { const m = metaFromPage(await ytGet('https://www.youtube.com/channel/' + r.id)); avatar = m.avatar; name = name || m.name; } catch (e) {}
        }
        channels.push({ id: r.id, name: name || 'Canal', avatar, addedAt: Date.now() });
        cache[r.id] = { at: Date.now(), videos: d.videos };
        saveChannels(); saveCache();
        renderAll();
      }
    } catch (e) {
      console.warn('canal padrão falhou', link, e);
      left.push(link);                                   // tenta de novo na próxima vez (ex.: sem internet)
    }
  }
  store.set('seedPending', left);
  seeding = false;
  renderAll();
  if (await checkEmbeds(allVideoIds())) renderAll();
}

/* ---------- atualização ---------- */
let refreshing = false;
async function refresh(force) {
  if (refreshing) return;
  const now = Date.now();
  const todo = channels.filter((c) => force || !cache[c.id] || now - cache[c.id].at > STALE_MS);
  if (!todo.length) {
    if (force) toast('Tudo em dia!');
    if (await checkEmbeds(allVideoIds())) softRender();
    return;
  }
  refreshing = true;
  $('#btnRefresh').classList.add('spin');
  if (!list.length) renderFeed();
  let i = 0, fails = 0;
  const worker = async () => {
    while (i < todo.length) {
      const c = todo[i++];
      try {
        const d = await loadChannelVideos(c.id);
        cache[c.id] = { at: Date.now(), videos: d.videos };
        if (!c.name && d.name) c.name = d.name;
        if (!c.avatar && d.avatar) c.avatar = d.avatar;
        softRender();
      } catch (e) { fails++; console.warn('canal falhou', c.id, e); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
  saveCache(); saveChannels();
  await checkEmbeds(allVideoIds());
  refreshing = false;
  $('#btnRefresh').classList.remove('spin');
  softRender();
  if (force) toast(fails ? `Atualizado (${fails} canal(is) sem resposta)` : 'Vídeos atualizados!');
}

/* ---------- player (sem sugestões do YouTube) ---------- */
let apiPromise = null, player = null, playerReady = false, pendingId = null;
let current = null, curIndex = -1, tickT = null, hideT = null, seeking = false;

function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise((res, rej) => {
      window.onYouTubeIframeAPIReady = res;
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { apiPromise = null; rej(new Error('sem internet')); };
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

async function openPlayer(i) {
  curIndex = i; current = list[i];
  if (!current) return;
  $('#player').classList.remove('hidden');
  $('#endScreen').classList.add('hidden');
  $('#ytwrap').classList.remove('gone');
  $('#pausedCover').classList.add('hidden');
  if (!PLAY) $('#pBusy').classList.remove('hidden');
  $('#pTitle').textContent = current.t;
  $('#pSeek').value = 0; $('#pCur').textContent = '0:00'; $('#pDur').textContent = '0:00';
  showControls();
  if (NATIVE) { NATIVE.keepAwake(true); if (!current.s) NATIVE.landscape(true); }
  try { await loadApi(); } catch (e) { showEndMsg('Sem internet agora 😕'); return; }
  if (!player) {
    pendingId = current.id;
    player = new YT.Player('yt', {
      host: 'https://www.youtube-nocookie.com',
      videoId: current.id,
      playerVars: {
        autoplay: 1, rel: 0, playsinline: 1, iv_load_policy: 3, origin: location.origin,
        controls: PLAY ? 1 : 0, fs: PLAY ? 1 : 0, disablekb: PLAY ? 0 : 1,
      },
      events: {
        onReady: () => { playerReady = true; if (pendingId && pendingId !== current.id) player.loadVideoById(current.id); else player.playVideo(); },
        onStateChange: onState,
        onError: onPlayerError,
      },
    });
  } else if (!playerReady) {
    pendingId = current.id;
  } else {
    player.loadVideoById(current.id);
  }
}

let listDirty = false;
function onPlayerError(e) {
  const code = e && e.data;
  if (current && [100, 101, 150].includes(code)) {
    emb[current.id] = 0; saveEmb(); listDirty = true;
    showEndMsg('Esse vídeo não pode passar aqui. Já tirei ele da lista 👍');
  } else {
    showEndMsg('Ops! Esse vídeo não pode passar agora.');
  }
}

/** Só deixa tocar vídeos da lista dos pais (ou do mesmo canal do vídeo atual). */
function guardVideo() {
  const d = player.getVideoData ? player.getVideoData() : null;
  if (!d || !d.video_id || !current || d.video_id === current.id) return true;
  const j = list.findIndex((v) => v.id === d.video_id);
  const ch = chById(current.c);
  if (j >= 0) { curIndex = j; current = list[j]; }
  else if (ch && d.author && d.author === ch.name) { current = Object.assign({}, current, { id: d.video_id, t: d.title || current.t }); }
  else { player.loadVideoById(current.id); return false; }
  $('#pTitle').textContent = current.t;
  return true;
}

function onState(e) {
  const S = YT.PlayerState;
  if (e.data === S.PLAYING) {
    if (!guardVideo()) return;
    $('#pBusy').classList.add('hidden');
    $('#pausedCover').classList.add('hidden');
    $('#pToggleIcon').setAttribute('href', '#i-pause');
    startTick(); scheduleHide();
  } else if (e.data === S.PAUSED) {
    if (!PLAY) $('#pausedCover').classList.remove('hidden');
    $('#pToggleIcon').setAttribute('href', '#i-play');
    showControls(true);
  } else if (e.data === S.BUFFERING) {
    if (!PLAY) $('#pBusy').classList.remove('hidden');
  } else if (e.data === S.ENDED) {
    stopTick();
    showEnd();
  }
}

function startTick() {
  stopTick();
  tickT = setInterval(() => {
    if (!playerReady || seeking) return;
    const cur = player.getCurrentTime() || 0, dur = player.getDuration() || 0;
    $('#pCur').textContent = fmtTime(cur);
    $('#pDur').textContent = fmtTime(dur);
    $('#pSeek').max = Math.max(1, Math.floor(dur));
    $('#pSeek').value = Math.floor(cur);
  }, 500);
}
function stopTick() { clearInterval(tickT); }

function showControls(stay) {
  const c = $('#controls');
  c.classList.remove('off');
  clearTimeout(hideT);
  if (!stay) scheduleHide();
}
function scheduleHide() {
  clearTimeout(hideT);
  if (PLAY) return;
  hideT = setTimeout(() => {
    if (playerReady && player.getPlayerState() === YT.PlayerState.PLAYING) $('#controls').classList.add('off');
  }, 3000);
}

/** Até 3 outros vídeos do MESMO canal (nada aleatório). */
function fillMore() {
  const el = $('#endMore');
  if (!current) { el.innerHTML = ''; return; }
  const same = [];
  for (let k = 1; k < list.length && same.length < 3; k++) {
    const j = (curIndex + k) % list.length;
    if (list[j].c === current.c && list[j].id !== current.id) same.push(j);
  }
  el.innerHTML = same.map((j) => `<button data-i="${j}" aria-label="${esc(list[j].t)}"><img src="${thumb(list[j].id)}" alt=""><span><svg><use href="#i-play"/></svg></span></button>`).join('');
}

function showEnd() {
  $('#endMsg').textContent = 'Acabou! 🎉';
  $('#endReplay').classList.remove('hidden');
  fillMore();
  $('#ytwrap').classList.add('gone');
  $('#endScreen').classList.remove('hidden');
  $('#pBusy').classList.add('hidden');
  if (NATIVE) NATIVE.keepAwake(false);
}

function showEndMsg(msg) {
  stopTick();
  $('#endMsg').textContent = msg;
  $('#endReplay').classList.add('hidden');
  fillMore();
  $('#ytwrap').classList.add('gone');
  $('#endScreen').classList.remove('hidden');
  $('#pBusy').classList.add('hidden');
}

function closePlayer() {
  stopTick(); clearTimeout(hideT);
  if (playerReady) { try { player.stopVideo(); } catch (e) {} }
  $('#player').classList.add('hidden');
  if (NATIVE) { NATIVE.keepAwake(false); NATIVE.landscape(false); }
  current = null;
  if (listDirty) { listDirty = false; renderAll(); }
}

function togglePlay() {
  if (!playerReady) return;
  if (player.getPlayerState() === YT.PlayerState.PLAYING) player.pauseVideo(); else player.playVideo();
}

/* ---------- senha dos pais ---------- */
let pinMode = 'check', pinBuf = '', pinFirst = '', pinOk = null, pinFails = 0, pinLockUntil = 0;

async function hashPin(p) {
  const txt = 'tubekids:' + p;
  if (window.crypto && crypto.subtle) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  let h = 0; for (const ch of txt) h = (h * 31 + ch.charCodeAt(0)) | 0; return 'x' + h;
}

let pinLabel = '';
function askPin(onOk, forceCreate, label) {
  pinOk = onOk; pinBuf = ''; pinLabel = label || '';
  pinMode = forceCreate || !store.get('pin', null) ? 'create' : 'check';
  setPinText();
  $('#pin').classList.remove('hidden');
}
function setPinText(err) {
  const t = { check: ['Área dos pais', 'Digite a senha'], create: ['Crie uma senha', '4 números que só os adultos sabem'], confirm: ['Confirme a senha', 'Digite de novo'] }[pinMode];
  $('#pinTitle').textContent = t[0];
  const sub = $('#pinSub'); sub.textContent = err || (pinMode === 'check' && pinLabel) || t[1]; sub.classList.toggle('err', !!err);
  [...$('#pinDots').children].forEach((d, k) => d.classList.toggle('on', k < pinBuf.length));
}
function pinShake(msg) {
  pinBuf = ''; setPinText(msg);
  const d = $('#pinDots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
}
async function pinKey(k) {
  if (k === 'x') { $('#pin').classList.add('hidden'); return; }
  if (k === 'del') { pinBuf = pinBuf.slice(0, -1); setPinText(); return; }
  if (Date.now() < pinLockUntil) { setPinText(`Espere ${Math.ceil((pinLockUntil - Date.now()) / 1000)} segundos`); return; }
  if (pinBuf.length >= 4) return;
  pinBuf += k; setPinText();
  if (pinBuf.length < 4) return;
  const entered = pinBuf;
  if (pinMode === 'create') { pinFirst = entered; pinMode = 'confirm'; pinBuf = ''; setTimeout(setPinText, 150); return; }
  if (pinMode === 'confirm') {
    if (entered !== pinFirst) { pinMode = 'create'; pinShake('Não bateu. Vamos de novo'); return; }
    store.set('pin', await hashPin(entered));
    $('#pin').classList.add('hidden'); toast('Senha salva!'); pinOk && pinOk(); return;
  }
  if ((await hashPin(entered)) === store.get('pin', null)) {
    pinFails = 0; $('#pin').classList.add('hidden'); pinOk && pinOk();
  } else {
    pinFails++;
    if (pinFails >= 5) { pinFails = 0; pinLockUntil = Date.now() + 30000; pinShake('Senha errada. Espere 30 segundos'); }
    else pinShake('Senha errada');
  }
}

/* ---------- área dos pais ---------- */
function openParent() {
  $('#parent').classList.remove('hidden');
  $('#optShorts').checked = !!settings.shorts;
  $('#exportBox').classList.add('hidden');
  renderChannelList();
}
function closeParent() {
  $('#parent').classList.add('hidden');
  $('#addStatus').textContent = '';
  renderAll();
  window.scrollTo(0, 0);
  refresh(false);
}

function renderChannelList() {
  $('#chCount').textContent = channels.length;
  const el = $('#chList');
  if (!channels.length) { el.innerHTML = '<div class="ch-empty">Nenhum canal ainda. Adicione o primeiro acima 👆</div>'; return; }
  el.innerHTML = channels.map((c) => {
    const st = embStats(c.id);
    let info = `${st.total} vídeos recentes`;
    if (st.allBlocked) info = '<span class="warn">⚠️ Este canal não permite tocar fora do YouTube</span>';
    else if (st.blocked) info += ` · <span class="warn">${st.blocked} bloqueado(s) pelo canal, escondidos</span>`;
    return `<div class="ch-row"><img src="${esc(c.avatar || AVATAR_FALLBACK)}" alt="" referrerpolicy="no-referrer">
      <div class="ch-name">${esc(c.name || c.id)}<small>${info}</small></div>
      <button class="ch-del" data-del="${esc(c.id)}"><svg><use href="#i-trash"/></svg>Remover</button></div>`;
  }).join('');
}

async function addChannels() {
  const raw = $('#addInput').value;
  const links = raw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
  if (!links.length) { setStatus('Cole o link de um canal primeiro.', 'err'); return; }
  const btn = $('#addBtn'); btn.disabled = true;
  const added = [], failed = [], dup = [], warned = [];
  for (let k = 0; k < links.length; k++) {
    setStatus(`Procurando canal ${links.length > 1 ? (k + 1) + ' de ' + links.length : ''}…`);
    try {
      const r = await resolveChannel(links[k]);
      if (chById(r.id)) { dup.push(chById(r.id).name || links[k]); continue; }
      const d = await loadChannelVideos(r.id);
      let name = r.name || d.name, avatar = r.avatar || d.avatar || '';
      if (!avatar && !isPlaylist(r.id)) {
        try { const m = metaFromPage(await ytGet('https://www.youtube.com/channel/' + r.id)); avatar = m.avatar; name = name || m.name; } catch (e) {}
      }
      channels.push({ id: r.id, name: name || 'Canal', avatar, addedAt: Date.now() });
      cache[r.id] = { at: Date.now(), videos: d.videos };
      saveChannels(); saveCache();
      setStatus(`Testando se ${name} deixa tocar fora do YouTube…`);
      await checkEmbeds(d.videos.map((v) => v.id));
      if (embStats(r.id).allBlocked) warned.push(name);
      added.push(`${name} (${d.videos.length} vídeos)`);
      renderChannelList();
    } catch (e) {
      failed.push(`${links[k]} — ${e.message}`);
    }
  }
  btn.disabled = false;
  const lines = [];
  if (added.length) lines.push('✅ Adicionado: ' + added.join(', '));
  if (dup.length) lines.push('ℹ️ Já estava na lista: ' + dup.join(', '));
  if (warned.length) lines.push('⚠️ Não permite tocar fora do YouTube (os vídeos não vão aparecer): ' + warned.join(', '));
  if (failed.length) lines.push('❌ Não consegui: ' + failed.join('; '));
  setStatus(lines.join('\n'), failed.length && !added.length ? 'err' : 'ok');
  if (added.length) $('#addInput').value = failed.map((f) => f.split(' — ')[0]).join('\n');
}
function setStatus(msg, cls) { const s = $('#addStatus'); s.textContent = msg; s.className = 'status ' + (cls || ''); }

/* ---------- eventos ---------- */
function bind() {
  $('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    filter = b.dataset.f; renderAll(); window.scrollTo(0, 0);
  });
  $('#feed').addEventListener('click', (e) => {
    const b = e.target.closest('.vcard'); if (b) openPlayer(Number(b.dataset.i));
  });
  new IntersectionObserver((ents) => { if (ents[0].isIntersecting) appendMore(); }, { rootMargin: '800px' }).observe($('#sentinel'));

  $('#btnRefresh').addEventListener('click', () => refresh(true));
  // portão dos pais: segurar o cadeado por 5 segundos, depois a senha
  const lock = $('#btnParent');
  let holdT = null;
  const holdStop = () => { clearTimeout(holdT); lock.classList.remove('holding'); };
  lock.addEventListener('pointerdown', (e) => {
    e.preventDefault(); holdStop(); void lock.offsetWidth; lock.classList.add('holding');
    holdT = setTimeout(() => { holdStop(); askPin(openParent); }, 5000);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => lock.addEventListener(ev, holdStop));
  lock.addEventListener('contextmenu', (e) => e.preventDefault());

  $('#shield').addEventListener('click', () => {
    const c = $('#controls');
    if (c.classList.contains('off')) showControls(); else c.classList.add('off');
  });
  $('#pausedCover').addEventListener('click', () => { if (playerReady) player.playVideo(); });
  $('#pToggle').addEventListener('click', () => { togglePlay(); showControls(); });
  $('#pBack').addEventListener('click', closePlayer);
  const seek = $('#pSeek');
  seek.addEventListener('input', () => { seeking = true; $('#pCur').textContent = fmtTime(seek.value); showControls(true); });
  seek.addEventListener('change', () => { if (playerReady) player.seekTo(Number(seek.value), true); seeking = false; scheduleHide(); });
  $('#endMore').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) openPlayer(Number(b.dataset.i)); });
  $('#endReplay').addEventListener('click', () => { $('#endScreen').classList.add('hidden'); $('#ytwrap').classList.remove('gone'); if (playerReady) { player.seekTo(0, true); player.playVideo(); } });
  $('#endBack').addEventListener('click', closePlayer);

  $('#pinPad').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pinKey(b.dataset.k); });

  $('#parentClose').addEventListener('click', closeParent);
  $('#parentDone').addEventListener('click', closeParent);
  $('#addBtn').addEventListener('click', addChannels);
  $('#chList').addEventListener('click', (e) => {
    const b = e.target.closest('.ch-del'); if (!b) return;
    if (!b.classList.contains('confirm')) {
      b.classList.add('confirm'); b.lastChild.textContent = 'Confirmar?';
      setTimeout(() => { if (b.isConnected) { b.classList.remove('confirm'); b.lastChild.textContent = 'Remover'; } }, 3000);
      return;
    }
    const id = b.dataset.del;
    channels = channels.filter((c) => c.id !== id);
    delete cache[id];
    if (filter === id) filter = 'all';
    saveChannels(); saveCache(); renderChannelList();
    toast('Canal removido');
  });
  $('#optShorts').addEventListener('change', (e) => { settings.shorts = e.target.checked; saveSettings(); });
  $('#exportBtn').addEventListener('click', () => {
    const box = $('#exportBox');
    box.value = channels.map((c) => isPlaylist(c.id) ? 'https://www.youtube.com/playlist?list=' + c.id : 'https://www.youtube.com/channel/' + c.id).join('\n');
    box.classList.remove('hidden'); box.focus(); box.select();
  });
  $('#changePin').addEventListener('click', () => {
    askPin(() => toast('Senha trocada!'), true);
  });
}

/* chamados pelo Android */
window.tkBack = function () {
  if (!$('#pin').classList.contains('hidden')) { $('#pin').classList.add('hidden'); return true; }
  if (!$('#parent').classList.contains('hidden')) { closeParent(); return true; }
  if (!$('#player').classList.contains('hidden')) { closePlayer(); return true; }
  if (filter !== 'all') { filter = 'all'; renderAll(); return true; }
  return false;
};
/** Algo tentou abrir o YouTube ou outro site: só abre com a senha dos pais. */
window.tkExternal = function (url) {
  window.tkPause();
  askPin(() => { if (NATIVE && NATIVE.openExternal) NATIVE.openExternal(url); }, false, 'Para abrir fora do app, digite a senha');
};
window.tkPause = function () { if (playerReady && current) { try { player.pauseVideo(); } catch (e) {} } };
window.tkResume = function () { seedDefaults().then(() => refresh(false)); };

bind();
renderAll();
seedDefaults().then(() => refresh(false));

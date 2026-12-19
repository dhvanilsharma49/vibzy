const $ = (id) => document.getElementById(id);
const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const save = () => {
  localStorage.setItem('favs', JSON.stringify(favs));
  localStorage.setItem('playlists', JSON.stringify(playlists));
  localStorage.setItem('recents', JSON.stringify(recents));
};

let favs = load('favs', []);
let playlists = load('playlists', []); // [{id, name, songs}]
let recents = load('recents', []);
let results = [];
let view = 'home'; // 'home' | 'search' | 'library' | 'favs' | playlist id
let queue = [], index = -1;
let shuffle = false, repeat = false;
let movedOnItsOwn = false; // the queue advanced without a tap
let player, ready = false, pending = null;

const isFav = (song) => favs.some((s) => s.id === song.id);
const playlist = () => playlists.find((p) => p.id === view);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const videoId = (text) => text.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/)([\w-]{11})/)?.[1];
const current = () => queue[index];

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(className, onClick, ...children) {
  const b = el('button', className, ...children);
  b.onclick = (e) => { e.stopPropagation(); onClick(); };
  return b;
}

function picture(src, className = 'cover') {
  const img = el('img', className);
  img.src = src;
  img.alt = '';
  return img;
}

const cover = (songs, symbol, extra = '') =>
  songs[0] ? picture(songs[0].thumb) : el('span', `cover ${extra}`, symbol);

const playFrom = (songs, i) => { queue = [...songs]; playAt(i); };

function toggleFav(song) {
  favs = isFav(song) ? favs.filter((s) => s.id !== song.id) : [...favs, song];
  save(); render();
}

function row(song, songs, i, list) {
  const info = el('div', 'info', el('b', '', song.title), el('small', '', song.artist));
  const fav = button(isFav(song) ? 'icon on' : 'icon', () => toggleFav(song), isFav(song) ? '♥' : '♡');
  const li = el('div', 'row', picture(song.thumb), info, fav, button('icon', () => openAdd(song), '＋'));
  li.classList.toggle('playing', current()?.id === song.id);
  li.onclick = () => playFrom(songs, i);
  if (list) li.append(button('icon', () => { list.songs.splice(i, 1); save(); render(); }, '✕'));
  return li;
}

function libraryRow(name, detail, art, open) {
  const li = el('div', 'row', art, el('div', 'info', el('b', '', name), el('small', '', detail)));
  li.onclick = open;
  return li;
}

const count = (songs) => `${songs.length} song${songs.length === 1 ? '' : 's'}`;

function newPlaylistButton() {
  return button('pill plain', () => { const p = createPlaylist(); if (p) show(p.id); }, '+ New playlist');
}

function home() {
  const tiles = [
    button('tile', () => show('favs'), el('span', 'cover fav', '♥'), el('b', '', 'Liked songs')),
    ...playlists.slice(0, 5).map((p) => button('tile', () => show(p.id), cover(p.songs, '♫'), el('b', '', p.name))),
    ...recents.slice(0, Math.max(0, 5 - playlists.length)).map((s, i) => button('tile', () => playFrom(recents, i), picture(s.thumb), el('b', '', s.title))),
  ];
  const parts = [el('div', 'grid', ...tiles)];
  for (const [name, songs] of [['Recently played', recents], ['Your favourites', favs]]) {
    if (!songs.length) continue;
    parts.push(el('h2', '', name), el('div', 'shelf', ...songs.slice(0, 12).map((s, i) =>
      button('card', () => playFrom(songs, i), picture(s.thumb, ''), el('b', '', s.title), el('small', '', s.artist)))));
  }
  if (!recents.length && !favs.length) parts.push(el('h2', '', 'Find your first song'), button('pill', () => show('search'), 'Search'));
  return parts;
}

function library() {
  return [
    newPlaylistButton(),
    libraryRow('Liked songs', count(favs), el('span', 'cover fav', '♥'), () => show('favs')),
    ...playlists.map((p) => libraryRow(p.name, `Playlist · ${count(p.songs)}`, cover(p.songs, '♫'), () => show(p.id))),
  ];
}

function songList() {
  const list = playlist();
  const songs = view === 'search' ? results : view === 'favs' ? favs : list?.songs ?? [];
  const parts = songs.map((song, i) => row(song, songs, i, list));
  if (view !== 'search' && songs.length) parts.unshift(button('pill', () => playFrom(songs, 0), '▶ Play'));
  if (list) parts.unshift(button('pill plain', () => deletePlaylist(list), 'Delete playlist'));
  if (view !== 'search' && !songs.length) parts.push(el('p', '', 'No songs yet. Add some from Search.'));
  return parts;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function render() {
  const titles = { home: greeting(), search: 'Search', library: 'Your Library', favs: 'Liked songs' };
  $('title').textContent = titles[view] ?? playlist().name;
  $('searchForm').hidden = view !== 'search';
  document.querySelector('main').classList.toggle('home', view === 'home');
  const tab = view === 'home' || view === 'search' ? view : 'library';
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === tab));
  $('content').replaceChildren(...(view === 'home' ? home() : view === 'library' ? library() : songList()));
  renderNow();
}

function renderNow() {
  const song = current();
  $('mini').hidden = !song;
  if (!song) return;
  $('miniTitle').textContent = $('nowTitle').textContent = song.title;
  $('miniArtist').textContent = $('nowArtist').textContent = song.artist;
  $('miniImg').src = $('art').src = song.thumb;
  document.querySelectorAll('[data-act="fav"]').forEach((b) => {
    b.textContent = isFav(song) ? '♥' : '♡';
    b.classList.toggle('on', isFav(song));
  });
}

function show(next) {
  view = next;
  $('status').textContent = '';
  render();
  document.querySelector('main').scrollTop = 0;
  if (next === 'search' && !results.length) $('query').focus();
}

function createPlaylist() {
  const name = prompt('Playlist name')?.trim();
  if (!name) return null;
  const p = { id: 'p' + Date.now(), name, songs: [] };
  playlists.push(p);
  save();
  return p;
}

function deletePlaylist(p) {
  if (!confirm(`Delete "${p.name}"?`)) return;
  playlists = playlists.filter((other) => other !== p);
  save(); show('library');
}

function addTo(p, song) {
  if (!p.songs.some((s) => s.id === song.id)) p.songs.push(song);
  save(); render();
  $('addDialog').close();
}

function openAdd(song) {
  $('choices').replaceChildren(
    ...playlists.map((p) => button('', () => addTo(p, song), p.name)),
    button('', () => { const p = createPlaylist(); if (p) addTo(p, song); }, '+ New playlist'),
  );
  $('addDialog').showModal();
}

async function search(text) {
  view = 'search';
  const id = videoId(text);
  if (id) {
    results = [{ id, title: 'YouTube video ' + id, artist: '', thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }];
    queue = [...results];
    render();
    return playAt(0);
  }
  render();
  $('status').textContent = 'Searching…';
  try {
    results = await findSongs(text);
    render();
    $('status').textContent = results.length ? '' : 'No songs found.';
  } catch (err) {
    $('status').textContent = 'Search failed: ' + err.message;
  }
}

// server.py does the searching. It is normally the server showing this page; the second
// address covers a plain file server on 8765 with server.py running beside it on 8766.
async function findSongs(text) {
  const path = '/search?q=' + encodeURIComponent(text);
  for (const base of ['', 'http://127.0.0.1:8766']) {
    const res = await fetch(base + path).catch(() => null);
    if (!res?.headers.get('content-type')?.includes('json')) continue;
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data.songs;
  }
  return findWithKey(text); // no server, e.g. on GitHub Pages
}

// Official YouTube search. The key is typed once and stays in this browser only.
async function findWithKey(text) {
  const key = localStorage.getItem('apiKey') || prompt('Paste your YouTube Data API key to search')?.trim();
  if (!key) throw new Error('searching here needs a YouTube API key.');
  const params = new URLSearchParams({
    part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', maxResults: '25', q: text, key,
  });
  const res = await fetch('https://www.googleapis.com/youtube/v3/search?' + params);
  const data = await res.json();
  if (!res.ok) {
    localStorage.removeItem('apiKey'); // ask again next time, in case it was mistyped
    throw new Error(data.error?.message ?? res.statusText);
  }
  localStorage.setItem('apiKey', key);
  const decode = (t) => new DOMParser().parseFromString(t, 'text/html').documentElement.textContent;
  return data.items.map((v) => ({
    id: v.id.videoId,
    title: decode(v.snippet.title),
    artist: decode(v.snippet.channelTitle),
    thumb: v.snippet.thumbnails.medium.url,
  }));
}

function playAt(i, auto = false) {
  const song = queue[i];
  if (!song) return;
  index = i;
  movedOnItsOwn = auto;
  $('onYouTube').hidden = true;
  recents = [song, ...recents.filter((s) => s.id !== song.id)].slice(0, 20);
  save();
  if (ready) player.loadVideoById(song.id);
  else pending = song.id;
  render();
}

function step(direction, auto) {
  if (!queue.length) return;
  if (shuffle && direction > 0 && queue.length > 1) {
    let i;
    do { i = Math.floor(Math.random() * queue.length); } while (i === index);
    return playAt(i, auto);
  }
  const i = index + direction;
  if (auto && i >= queue.length && !repeat) return;
  playAt((i + queue.length) % queue.length, auto);
}

window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('player', {
    playerVars: { playsinline: 1 },
    events: {
      onReady: () => {
        ready = true;
        player.setVolume(+$('volume').value);
        if (pending) player.loadVideoById(pending);
      },
      onStateChange: ({ data }) => {
        setPlayIcons(data === YT.PlayerState.PLAYING);
        if (data === YT.PlayerState.ENDED) step(1, true);
        // Pasted links have no title until the player loads them
        const song = queue[index];
        const info = player.getVideoData();
        if (data === YT.PlayerState.PLAYING && song?.title.startsWith('YouTube video ') && info.title) {
          song.title = info.title;
          song.artist = info.author;
          save(); render();
        }
      },
      // Some labels only let their upload play on YouTube itself.
      onError: () => {
        setPlayIcons(false);
        if (movedOnItsOwn && index < queue.length - 1) return step(1, true);
        $('miniArtist').textContent = 'Only plays on YouTube. Tap to open.';
        $('onYouTube').href = 'https://www.youtube.com/watch?v=' + current().id;
        $('onYouTube').hidden = false;
      },
    },
  });
};

const setPlayIcons = (playing) => document.querySelectorAll('[data-act="play"]').forEach((b) => { b.textContent = playing ? '⏸' : '▶'; });

let dragging = false;
setInterval(() => {
  if (!ready || !current()) return;
  const now = player.getCurrentTime() || 0, total = player.getDuration() || 0;
  $('elapsed').textContent = clock(now);
  $('total').textContent = clock(total);
  if (!dragging) $('seek').value = total ? (now / total) * 1000 : 0;
  $('miniBar').style.width = total ? `${(now / total) * 100}%` : '0';
}, 500);

$('searchForm').onsubmit = (e) => { e.preventDefault(); const q = $('query').value.trim(); if (q) { $('query').blur(); search(q); } };
document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => show(b.dataset.view); });
document.querySelectorAll('[data-act="play"]').forEach((b) => { b.onclick = () => {
  if (!ready || index < 0) return;
  player.getPlayerState() === YT.PlayerState.PLAYING ? player.pauseVideo() : player.playVideo();
}; });
document.querySelectorAll('[data-act="fav"]').forEach((b) => { b.onclick = () => current() && toggleFav(current()); });
$('openPlayer').onclick = () => { $('sheet').hidden = false; };
$('closePlayer').onclick = () => { $('sheet').hidden = true; };
$('addCurrent').onclick = () => current() && openAdd(current());
$('next').textContent = '⏭';
$('prev').textContent = '⏮';
$('next').onclick = () => step(1);
$('prev').onclick = () => step(-1);
$('shuffle').onclick = () => $('shuffle').classList.toggle('on', (shuffle = !shuffle));
$('repeat').onclick = () => $('repeat').classList.toggle('on', (repeat = !repeat));
$('seek').oninput = () => { dragging = true; };
$('seek').onchange = () => { dragging = false; if (ready) player.seekTo(($('seek').value / 1000) * player.getDuration(), true); };
$('volume').oninput = () => { if (ready) player.setVolume(+$('volume').value); };

setPlayIcons(false);
render();

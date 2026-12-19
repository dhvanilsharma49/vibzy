// Vibzy search on Cloudflare: the same YouTube Music "Songs" search as server.py.
const ORIGINS = ['https://dhvanilsharma49.github.io', 'http://127.0.0.1:8765', 'http://localhost:8765'];

// Every value stored under `key`, anywhere in the data, in page order.
function* find(node, key) {
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if (k === key) yield v;
    else yield* find(v, key);
  }
}

const text = (column) =>
  (column.musicResponsiveListItemFlexColumnRenderer.text.runs ?? []).map((r) => r.text).join('');

async function search(query) {
  const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'User-Agent': 'Mozilla/5.0', 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240101.01.00', hl: 'en' } },
      query,
      params: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==',
    }),
  });
  if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
  const songs = [];
  for (const item of find(await res.json(), 'musicResponsiveListItemRenderer')) {
    const id = item.playlistItemData?.videoId;
    const columns = item.flexColumns ?? [];
    if (!id || columns.length < 2) continue;
    const art = find(item.thumbnail, 'thumbnails').next().value?.at(-1)?.url
      ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    songs.push({
      id,
      title: text(columns[0]),
      artist: text(columns[1]).split(' • ')[0],
      thumb: art.replace(/=w\d+-h\d+/, '=w544-h544'),
    });
  }
  return songs.slice(0, 25);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const headers = ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    if (url.pathname !== '/search') return new Response('Not found', { status: 404 });
    const query = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
    try {
      return Response.json({ songs: query ? await search(query) : [] }, { headers });
    } catch (err) {
      return Response.json({ error: `YouTube search failed (${err.message})` }, { status: 502, headers });
    }
  },
};

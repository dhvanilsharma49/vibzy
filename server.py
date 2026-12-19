#!/usr/bin/env python3
"""Serves Vibzy and searches YouTube Music for songs without an API key.  Run: python3 server.py"""
import json
import re
import sys
import urllib.parse
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Pages allowed to call this from another local port.
ORIGINS = {"http://127.0.0.1:8765", "http://localhost:8765"}


def find(node, key):
    """Every value stored under `key`, anywhere in the data, in page order."""
    if isinstance(node, dict):
        for k, v in node.items():
            if k == key:
                yield v
            else:
                yield from find(v, key)
    elif isinstance(node, list):
        for v in node:
            yield from find(v, key)


def text(column):
    return "".join(run["text"] for run in column["musicResponsiveListItemFlexColumnRenderer"]["text"].get("runs", []))


def search(query):
    """Songs only: YouTube Music's search with its "Songs" filter."""
    body = {
        "context": {"client": {"clientName": "WEB_REMIX", "clientVersion": "1.20240101.01.00", "hl": "en"}},
        "query": query,
        "params": "EgWKAQIIAWoKEAkQBRAKEAMQBA==",
    }
    request = urllib.request.Request(
        "https://music.youtube.com/youtubei/v1/search?prettyPrint=false", data=json.dumps(body).encode(),
        headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/json", "Origin": "https://music.youtube.com"})
    with urllib.request.urlopen(request, timeout=10) as response:
        data = json.load(response)
    songs = []
    for item in find(data, "musicResponsiveListItemRenderer"):
        video_id = item.get("playlistItemData", {}).get("videoId")
        columns = item.get("flexColumns", [])
        if not video_id or len(columns) < 2:
            continue
        # The second line reads "Artist • Album • 3:05".
        artist = text(columns[1]).split(" • ")[0]
        thumbs = next(find(item.get("thumbnail", {}), "thumbnails"), [])
        art = thumbs[-1]["url"] if thumbs else f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg"
        songs.append({
            "id": video_id,
            "title": text(columns[0]),
            "artist": artist,
            "thumb": re.sub(r"=w\d+-h\d+", "=w544-h544", art),
        })
    return songs[:25]


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path != "/search":
            return super().do_GET()
        query = urllib.parse.parse_qs(url.query).get("q", [""])[0].strip()
        try:
            status, body = 200, {"songs": search(query) if query else []}
        except Exception as error:
            status, body = 502, {"error": f"YouTube search failed ({error})"}
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        if self.headers.get("Origin") in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    handler = partial(Handler, directory=str(Path(__file__).parent))
    print(f"Vibzy: http://127.0.0.1:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()

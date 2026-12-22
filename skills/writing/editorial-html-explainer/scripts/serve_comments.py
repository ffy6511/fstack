#!/usr/bin/env python3
"""Serve trusted local explainers with per-document annotations, notes and reading positions."""

import argparse
import errno
import hmac
from contextlib import closing
from datetime import datetime
from functools import lru_cache
import html as markup
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import sqlite3
import stat
import subprocess
import sys
import tempfile
import threading
import time
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote


SCRIPT = re.compile(rb"<script\b([^>]*)>(.*?)</script\s*>", re.I | re.S)
STORE_ID = re.compile(rb"""\sid\s*=\s*["']editorial-comments-data["']""", re.I)
STORE_TYPE = re.compile(rb"""\stype\s*=\s*["']application/json["']""", re.I)
PORT = 56171
MAX_BODY = 2 * 1024 * 1024


ASSETS = Path(__file__).resolve().parent.parent / "assets"
SHARED_FILES = ("editorial.css", "comments.css", "editorial.js", "notes.min.js", "comments.js")
SHARED_LINK = re.compile(
    rb'(?:<link rel="stylesheet" data-editorial-css="([\w.-]+)" href="[^"]*">'
    rb'|<script data-editorial-js="([\w.-]+)" src="[^"]*"></script>)'
)


def link_assets(html, path=None):
    """Keep file links relative on disk and scope preview links to the article's token."""
    seen = []

    def replace(match):
        css = match[1] is not None
        name = (match[1] or match[2]).decode("ascii")
        if name not in SHARED_FILES or css != name.endswith(".css"):
            raise ValueError("Unexpected reader asset")
        seen.append(name)
        url = "assets/" + name
        if path is not None:
            url = quote(Path(os.path.relpath(ASSETS / name, path.parent)).as_posix())
        if css:
            return f'<link rel="stylesheet" data-editorial-css="{name}" href="{url}">'.encode()
        return f'<script data-editorial-js="{name}" src="{url}"></script>'.encode()

    linked = SHARED_LINK.sub(replace, html)
    if tuple(seen) != SHARED_FILES:
        raise ValueError("Expected the scaffold's two styles and three ordered script references")
    return linked


def read_store(html):
    stores = [m for m in SCRIPT.finditer(html) if STORE_ID.search(m[1]) and STORE_TYPE.search(m[1])]
    if len(stores) != 1:
        raise ValueError("Expected one editorial-comments-data JSON script")
    match = stores[0]
    data = json.loads(match[2])
    if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("threads"), list):
        raise ValueError("Invalid comment store")
    return match.span(2), data


def string(obj, key):
    value = obj[key]
    if not isinstance(value, str) or not value:
        raise ValueError(key)
    return value


def clean_tags(values):
    if not isinstance(values, list) or len(values) > 64:
        raise ValueError("Invalid tags")
    tags = {}
    for value in values:
        if not isinstance(value, str):
            raise ValueError("Expected a tag")
        label = value.strip().lstrip("#")
        if not re.fullmatch(r"[^\s#,，]{1,48}", label):
            raise ValueError("Invalid tag")
        tags.setdefault(label.lower(), label)
    return list(tags.values())


def favorite(thread, at):
    if at is None:
        thread.pop("favoritedAt", None)
    else:
        if not isinstance(at, str) or not at.endswith("Z"):
            raise ValueError("Expected a UTC timestamp")
        datetime.fromisoformat(at[:-1])
        thread["favoritedAt"] = at


def apply_edit(data, edit):
    """Apply only the fields changed by this operation, including on a stale tab."""
    action = string(edit, "action")
    tid = string(edit, "id")
    at = string(edit, "at")
    threads = data["threads"]
    deleted = data.setdefault("deletedIds", [])
    thread = next((t for t in threads if t["id"] == tid), None)
    if action == "restore":
        if tid not in deleted or thread:
            return
        thread = edit["thread"]
        if (thread["id"] != tid or thread["status"] not in ("highlight", "open", "solved")
                or thread["anchor"]["type"] not in ("page", "text")
                or not isinstance(thread["replies"], list)):
            raise ValueError("Invalid annotation")
        deleted.remove(tid)
        threads.insert(max(0, edit["index"]), thread)
    elif tid in deleted:
        return
    elif action == "delete":
        deleted.append(tid)
        if thread:
            threads.remove(thread)
    elif action == "favorite" and thread:
        favorite(thread, edit["favoritedAt"])
    elif action == "tags" and thread:
        thread["tags"] = clean_tags(edit["tags"])
    elif action == "editReply" and thread:
        reply_id = string(edit, "replyId")
        text = string(edit, "text")
        reply = next((r for r in thread["replies"] if r["id"] == reply_id), None)
        if not reply or not text.strip() or reply["text"] not in (string(edit, "before"), text):
            raise ValueError("Reply changed during editing")
        reply["text"] = text
    elif action == "removeReply" and thread:
        reply_id = string(edit, "replyId")
        remaining = [reply for reply in thread["replies"] if reply["id"] != reply_id]
        if not remaining:
            if not thread.get("color"):
                raise ValueError("Cannot remove initial comment")
            thread["status"] = "highlight"
        thread["replies"] = remaining
    elif action == "highlight" and edit["color"] is None:
        if not thread or not thread["replies"]:
            raise ValueError("Expected a comment with a color")
        thread.pop("color", None)
    elif action == "highlight":
        color = string(edit, "color")
        if color not in ("yellow", "green", "blue", "pink", "purple"):
            raise ValueError("Invalid highlight color")
        if not thread:
            anchor = edit["anchor"]
            if anchor["type"] != "text" or not string(anchor, "quote").strip():
                raise ValueError("Invalid highlight anchor")
            thread = dict(id=tid, status="highlight", anchor=anchor, replies=[], solvedBy=None, solvedAt=None)
            if edit.get("favoritedAt"):
                favorite(thread, edit["favoritedAt"])
            threads.insert(0, thread)
        thread["color"] = color
    elif action in ("create", "reply"):
        reply = {k: string(edit["reply"], k) for k in ("id", "text", "at", "author")}
        if action == "create":
            if thread:
                return
            anchor = edit["anchor"]
            if anchor["type"] not in ("page", "text"):
                raise ValueError("Invalid anchor")
            thread = dict(id=tid, status="open", anchor=anchor, replies=[], solvedBy=None, solvedAt=None)
            threads.insert(0, thread)
        if not thread:
            raise ValueError("Unknown thread")
        if any(r["id"] == reply["id"] for r in thread["replies"]):
            return
        if thread["status"] == "highlight":
            thread["status"] = "open"
        thread["replies"].append(reply)
    elif action == "status" and thread and edit["status"] in ("open", "solved"):
        solved = edit["status"] == "solved"
        thread.update(status=edit["status"], solvedAt=(edit.get("solvedAt") or at) if solved else None,
                      solvedBy=string(edit, "author") if solved else None)
    else:
        raise ValueError("Invalid edit")
    if thread:
        thread["updatedAt"] = max(at, thread.get("updatedAt") or "")
    data["updatedAt"] = max(at, data.get("updatedAt") or "")


def write_edits(path, edits):
    if not isinstance(edits, list) or not edits:
        raise ValueError("Expected comment edits")
    original = path.read_bytes()
    (start, end), data = read_store(original)
    for edit in edits:
        apply_edit(data, edit)
    payload = json.dumps(data, ensure_ascii=False, indent=2).replace("<", "\\u003c")
    replace_file(path, original, original[:start] + b"\n" + payload.encode() + b"\n" + original[end:])


def replace_file(path, original, content):
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    temp = Path(tmp.name)
    try:
        with tmp:
            tmp.write(content)
        if original is None:
            os.link(temp, path)
        else:
            temp.chmod(stat.S_IMODE(path.stat().st_mode))
            if path.read_bytes() != original:
                raise ValueError("Document changed during save")
            os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def note_request(document, request):
    """The client supplies text only. Never overwrite a changed sidecar."""
    path = document.with_suffix(".notes.md")
    if path.is_symlink():
        raise ValueError("Expected a regular note")
    original = path.read_bytes() if path.exists() else None
    text = (original or b"").decode("utf-8")
    if request == {}:
        return json.dumps({"markdown": text}, ensure_ascii=False).encode("utf-8")
    markdown = request["markdown"]
    if not isinstance(markdown, str):
        raise ValueError("Invalid note")
    if markdown != text:
        if request["base"] != text:
            raise ValueError("Note changed during editing")
        replace_file(path, original, markdown.encode("utf-8"))
    return b""


def library_db():
    root = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "editorial-html-explainer"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    return sqlite3.connect(root / "library.sqlite3")


def read_document(path):
    if path.is_symlink() or not path.is_file() or path.resolve() != path:
        raise ValueError("Expected a registered regular file")
    html = path.read_bytes()
    read_store(html)
    return html


def register(path, html):
    match = re.search(rb"<title\b[^>]*>(.*?)</title\s*>", html, re.I | re.S)
    title = markup.unescape(match[1].decode("utf-8")).strip() if match else path.stem
    with closing(library_db()) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS articles (
            path TEXT PRIMARY KEY, title TEXT NOT NULL, opened REAL DEFAULT 0, position TEXT
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS article_labels (
            path TEXT PRIMARY KEY, alias TEXT DEFAULT '', tags TEXT DEFAULT '[]', hidden INTEGER DEFAULT 0
        )""")
        db.execute("UPDATE article_labels SET hidden=0 WHERE path=? AND hidden=1", (str(path),))
        db.execute("""INSERT INTO articles(path, title) VALUES (?, ?)
                      ON CONFLICT(path) DO UPDATE SET title=excluded.title""", (str(path), title))


def library_key():
    """One local secret for the library, independent of its article count."""
    with closing(library_db()) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS preview (id INTEGER PRIMARY KEY, secret BLOB NOT NULL)")
        db.execute("INSERT OR IGNORE INTO preview VALUES (1, ?)", (secrets.token_bytes(32),))
        return db.execute("SELECT secret FROM preview WHERE id=1").fetchone()[0]


def route_for(key, path):
    token = hmac.digest(key, os.fsencode(path), "sha256").hex()[:48]
    return "/editorial/" + token + "/" + quote(path.name)


def document_route(server, path):
    route = route_for(server.key, path)
    server.documents[route.split("/")[2]] = path
    server.pages[route] = path
    return route


def lookup(server, mapping, key):
    if key not in mapping:
        # Another launcher may have added an article since this process started.
        with closing(library_db()) as db:
            for (path,) in db.execute("SELECT path FROM articles"):
                document_route(server, Path(path))
    return mapping.get(key)


def update_article(path, data):
    """The token selects the registered article. No pathname is accepted from the browser."""
    with closing(library_db()) as db, db:
        db.execute("INSERT OR IGNORE INTO article_labels(path) VALUES (?)", (str(path),))
        if data == {"action": "remove"}:
            db.execute("UPDATE article_labels SET hidden=1 WHERE path=?", (str(path),))
        elif data["action"] == "label":
            alias = data["alias"]
            if not isinstance(alias, str) or len(alias) > 160:
                raise ValueError("Invalid display name")
            db.execute("UPDATE article_labels SET alias=?, tags=?, hidden=0 WHERE path=?",
                       (alias.strip(), json.dumps(clean_tags(data["tags"])), str(path)))
        else:
            raise ValueError("Invalid library action")


@lru_cache(maxsize=256)
def favorite_summary(path, modified_ns, size):
    # Rebuild on edits from any server or an external editor. Never store a second
    # editable copy of the replies or Markdown in the catalog.
    threads = read_store(path.read_bytes())[1]["threads"]
    return ([t for t in threads if t.get("favoritedAt")],
            sorted({tag for t in threads for tag in t.get("tags", [])}))


def library_request(server, current):
    items = []
    with closing(library_db()) as db:
        rows = db.execute("""SELECT a.path,a.title,b.alias,b.tags FROM articles a
            LEFT JOIN article_labels b ON a.path=b.path WHERE coalesce(b.hidden,0)=0
            ORDER BY a.opened DESC, a.title""")
        for name, title, alias, tags in rows:
            path = Path(name)
            if not path.is_file() or path.is_symlink() or path.resolve() != path:
                continue
            try:
                info = path.stat()
                favorites, thread_tags = favorite_summary(path, info.st_mtime_ns, info.st_size)
            except (OSError, ValueError, TypeError, KeyError):
                continue
            display = "~/" + str(path.relative_to(Path.home())) if path.is_relative_to(Path.home()) else name
            items.append(dict(title=alias or title, originalTitle=title, alias=alias or "",
                              path=display, current=path == current, tags=json.loads(tags or "[]"),
                              favorites=favorites, threadTags=thread_tags, url=document_route(server, path)))
    return json.dumps(items, ensure_ascii=False).encode()


def position_request(path, data):
    with closing(library_db()) as db, db:
        if data == {}:
            row = db.execute("SELECT position FROM articles WHERE path=?", (str(path),)).fetchone()
            return (row[0] or "null").encode()
        if not isinstance(data, dict) or set(data) != {"section", "block", "progress", "fraction", "line"}:
            raise ValueError("Invalid position")
        for key in ("progress", "fraction", "line"):
            if type(data[key]) not in (int, float) or not 0 <= data[key] <= 1:
                raise ValueError(key)
        if type(data["block"]) is not int or not -1 <= data["block"] <= 1000000:
            raise ValueError("block")
        if not isinstance(data["section"], str) or len(data["section"]) > 512:
            raise ValueError("section")
        db.execute("UPDATE articles SET position=? WHERE path=?", (json.dumps(data), str(path)))
        return b""


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass  # The URL contains a private article token.

    def respond(self, status, body=b"", content_type="text/html; charset=utf-8"):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        # Launchers identify this library before sending any private article URL.
        if self.path != "/" or self.headers.get("Host") != self.server.host:
            return self.respond(404)
        self.send_response(204)
        self.send_header("X-Editorial-Server", identity(self.server.key))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def do_GET(self):
        server = self.server
        if self.headers.get("Host") != server.host:
            return self.respond(404)
        resource = re.fullmatch(r"/editorial/([a-f0-9]{48})/assets/([\w.-]+)", self.path)
        if resource:
            token, name = resource.groups()
            if name not in SHARED_FILES or not lookup(server, server.documents, token):
                return self.respond(404)
            try:
                data = (ASSETS / name).read_bytes()
            except OSError:
                return self.respond(404)
            mime = "text/css" if name.endswith(".css") else "text/javascript"
            return self.respond(200, data, mime + "; charset=utf-8")
        if not re.fullmatch(r"/editorial/[a-f0-9]{48}/[^/]+", self.path):
            return self.respond(404)
        document = lookup(server, server.pages, self.path)
        if document is None:
            return self.respond(404)
        try:
            html = link_assets(read_document(document))
            with closing(library_db()) as db, db:
                db.execute("UPDATE articles SET opened=? WHERE path=?", (time.time(), str(document)))
        except (OSError, ValueError):
            return self.respond(404)
        self.respond(200, html)

    def do_POST(self):
        server = self.server
        token = self.headers.get("X-Editorial-Token", "")
        if (self.headers.get("Host") != server.host or
                self.headers.get("Origin") != "http://" + server.host or
                not re.fullmatch(r"[a-f0-9]{48}", token)):
            return self.respond(403)
        document = lookup(server, server.documents, token)
        if document is None:
            return self.respond(403)
        if self.path not in ("/ping", "/comments", "/notes", "/library", "/position", "/threads"):
            return self.respond(404)
        if self.path == "/ping":
            return self.respond(204)
        if self.headers.get_content_type() != "application/json":
            return self.respond(415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            limit = 4096 if self.path in ("/position", "/threads") else MAX_BODY
            if not 0 < size <= limit:
                return self.respond(413)
            payload = json.loads(self.rfile.read(size))
            result = b""
            with server.lock:
                if self.path == "/library":
                    if payload == {}:
                        result = library_request(server, document)
                    else:
                        update_article(document, payload)
                elif self.path == "/position":
                    result = position_request(document, payload)
                elif document.is_symlink() or document.resolve() != document:
                    return self.respond(404)
                elif self.path == "/threads":
                    result = json.dumps(read_store(document.read_bytes())[1], ensure_ascii=False).encode()
                elif self.path == "/notes":
                    result = note_request(document, payload)
                else:
                    write_edits(document, payload)
        except (ValueError, KeyError, TypeError, RecursionError):
            return self.respond(409)
        except (OSError, sqlite3.Error):
            return self.respond(500)
        self.respond(200 if result else 204, result, "application/json; charset=utf-8")


def identity(key):
    return hmac.digest(key, b"editorial-preview", "sha256").hex()


def same_library(port, key):
    try:
        with closing(HTTPConnection("127.0.0.1", port, timeout=1)) as client:
            client.request("HEAD", "/")
            reply = client.getresponse()
            return reply.status == 204 and reply.getheader("X-Editorial-Server") == identity(key)
    except (OSError, HTTPException):
        return False


class PreviewServer(ThreadingHTTPServer):
    # Swap handlers between requests. Keep the listener and in-flight saves alive.
    source = Path(__file__).resolve()
    loaded = source.stat().st_mtime_ns

    def process_request(self, request, client_address):
        try:
            revision = self.source.stat().st_mtime_ns
            if revision != self.loaded:
                handler = runpy.run_path(str(self.source))["Handler"]
                self.RequestHandlerClass = handler
                self.loaded = revision
        except (OSError, SyntaxError, ImportError, KeyError):
            # An editor may still be writing the file. Retry on the next request.
            pass
        super().process_request(request, client_address)


def make_server(path, port=0):
    register(path, link_assets(read_document(path)))
    server = PreviewServer(("127.0.0.1", port), Handler)
    server.lock = threading.Lock()
    server.host = "127.0.0.1:" + str(server.server_port)
    server.key = library_key()
    server.documents, server.pages = {}, {}
    server.route = document_route(server, path)
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--link-assets", action="store_true", help="Point the document at the shared skill assets")
    parser.add_argument("--register", action="store_true", help="Add a trusted explainer without opening it")
    parser.add_argument("--port", type=int, default=PORT, help="Use 0 for an isolated disposable preview")
    parser.add_argument("--foreground", action="store_true", help="Keep the server in this process")
    args = parser.parse_args()
    path = args.html.resolve(strict=True)
    if path.suffix.lower() not in (".html", ".htm"):
        parser.error("Expected an HTML document")
    if args.link_assets:
        original = path.read_bytes()
        updated = link_assets(original, path)
        if original != updated:
            replace_file(path, original, updated)
        return
    if args.register:
        register(path, link_assets(read_document(path)))
        return
    if args.foreground:
        try:
            server = make_server(path, args.port)
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE:
                raise
            key = library_key()
            if not same_library(args.port, key):
                parser.error(f"Port {args.port} is occupied by another service or library")
            print(f"http://127.0.0.1:{args.port}" + route_for(key, path), flush=True)
            return
        with server:
            print("http://" + server.host + server.route, flush=True)
            server.serve_forever()
        return

    # Keep the server alive after the agent's launch command finishes.
    process = subprocess.Popen(
        [sys.executable, __file__, "--foreground", "--port", str(args.port), str(path)],
        start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True,
    )
    url = process.stdout.readline().strip()
    if not url.startswith("http://127.0.0.1:"):
        sys.exit(url + "\n" + process.stdout.read())
    print(url)


if __name__ == "__main__":
    main()

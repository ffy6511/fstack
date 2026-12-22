#!/usr/bin/env python3
"""Serve trusted local explainers with per-document annotations, notes and reading positions."""

import argparse
from contextlib import closing
import html as markup
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import stat
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote


SCRIPT = re.compile(rb"<script\b([^>]*)>(.*?)</script\s*>", re.I | re.S)
STORE_ID = re.compile(rb"""\sid\s*=\s*["']editorial-comments-data["']""", re.I)
STORE_TYPE = re.compile(rb"""\stype\s*=\s*["']application/json["']""", re.I)
IDLE_SECONDS = 30 * 60
MAX_BODY = 2 * 1024 * 1024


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
    if b"X-Editorial-Token" not in html:
        raise ValueError("Inline the current assets/comments.js before serving this document")
    return html


def register(path, html):
    match = re.search(rb"<title\b[^>]*>(.*?)</title\s*>", html, re.I | re.S)
    title = markup.unescape(match[1].decode("utf-8")).strip() if match else path.stem
    with closing(library_db()) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS articles (
            path TEXT PRIMARY KEY, title TEXT NOT NULL, opened REAL DEFAULT 0, position TEXT
        )""")
        db.execute("""INSERT INTO articles(path, title) VALUES (?, ?)
                      ON CONFLICT(path) DO UPDATE SET title=excluded.title""", (str(path), title))


def document_route(server, path):
    # A separate session token binds every API call to exactly one registered path.
    if path not in server.routes:
        token = secrets.token_hex(24)
        route = "/editorial/" + token + "/" + quote(path.name)
        server.routes[path] = route
        server.documents[token] = path
        server.pages[route] = path
    return server.routes[path]


def library_request(server, current):
    items = []
    with closing(library_db()) as db:
        for name, title in db.execute("SELECT path,title FROM articles ORDER BY opened DESC, title"):
            path = Path(name)
            if not path.is_file() or path.is_symlink() or path.resolve() != path:
                continue
            display = "~/" + str(path.relative_to(Path.home())) if path.is_relative_to(Path.home()) else name
            items.append(dict(title=title, path=display, current=path == current,
                              url=document_route(server, path)))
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
        pass  # The URL contains a private session token.

    def respond(self, status, body=b"", content_type="text/html; charset=utf-8"):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        server = self.server
        document = server.pages.get(self.path)
        if self.headers.get("Host") != server.host or document is None:
            return self.respond(404)
        try:
            html = read_document(document)
            with closing(library_db()) as db, db:
                db.execute("UPDATE articles SET opened=? WHERE path=?", (time.time(), str(document)))
        except (OSError, ValueError):
            return self.respond(404)
        server.last_seen = time.monotonic()
        self.respond(200, html)

    def do_POST(self):
        server = self.server
        document = server.documents.get(self.headers.get("X-Editorial-Token"))
        if (self.headers.get("Host") != server.host or
                self.headers.get("Origin") != "http://" + server.host or
                document is None):
            return self.respond(403)
        if self.path not in ("/ping", "/comments", "/notes", "/library", "/position"):
            return self.respond(404)
        server.last_seen = time.monotonic()
        if self.path == "/ping":
            return self.respond(204)
        if self.headers.get_content_type() != "application/json":
            return self.respond(415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            limit = 4096 if self.path in ("/position", "/library") else MAX_BODY
            if not 0 < size <= limit:
                return self.respond(413)
            payload = json.loads(self.rfile.read(size))
            result = b""
            with server.lock:
                if self.path == "/library":
                    result = library_request(server, document)
                elif self.path == "/position":
                    result = position_request(document, payload)
                elif document.is_symlink() or document.resolve() != document:
                    return self.respond(404)
                elif self.path == "/notes":
                    result = note_request(document, payload)
                else:
                    write_edits(document, payload)
        except (ValueError, KeyError, TypeError, RecursionError):
            return self.respond(409)
        except (OSError, sqlite3.Error):
            return self.respond(500)
        self.respond(200 if result else 204, result, "application/json; charset=utf-8")


def make_server(path):
    register(path, read_document(path))
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.lock = threading.Lock()
    server.host = "127.0.0.1:" + str(server.server_port)
    server.routes, server.documents, server.pages = {}, {}, {}
    server.route = document_route(server, path)
    server.last_seen = time.monotonic()
    server.timeout = 5
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--register", action="store_true", help="Add a trusted explainer without opening it")
    parser.add_argument("--foreground", action="store_true", help="Keep the server in this process")
    args = parser.parse_args()
    path = args.html.resolve(strict=True)
    if path.suffix.lower() not in (".html", ".htm"):
        parser.error("Expected an HTML document")
    if args.register:
        register(path, read_document(path))
        return
    if args.foreground:
        with make_server(path) as server:
            print("http://" + server.host + server.route, flush=True)
            while time.monotonic() - server.last_seen < IDLE_SECONDS:
                server.handle_request()
        return

    # Keep the server alive after the agent's launch command finishes.
    process = subprocess.Popen(
        [sys.executable, __file__, "--foreground", str(path)],
        start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True,
    )
    url = process.stdout.readline().strip()
    if not url.startswith("http://127.0.0.1:"):
        sys.exit(url + "\n" + process.stdout.read())
    print(url)


if __name__ == "__main__":
    main()

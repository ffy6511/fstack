#!/usr/bin/env python3
"""Serve one local explainer, its embedded annotations and its Markdown note."""

import argparse
import json
import os
from pathlib import Path
import re
import secrets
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
        if self.headers.get("Host") != server.host or self.path != server.route:
            return self.respond(404)
        try:
            html = server.document.read_bytes()
        except OSError:
            return self.respond(404)
        server.last_seen = time.monotonic()
        self.respond(200, html)

    def do_POST(self):
        server = self.server
        if (self.headers.get("Host") != server.host or
                self.headers.get("Origin") != "http://" + server.host or
                self.headers.get("X-Editorial-Token") != server.token):
            return self.respond(403)
        if self.path not in ("/ping", "/comments", "/notes"):
            return self.respond(404)
        server.last_seen = time.monotonic()
        if self.path == "/ping":
            return self.respond(204)
        if self.headers.get_content_type() != "application/json":
            return self.respond(415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BODY:
                return self.respond(413)
            payload = json.loads(self.rfile.read(size))
            result = b""
            with server.lock:
                if self.path == "/notes":
                    result = note_request(server.document, payload)
                else:
                    write_edits(server.document, payload)
        except (ValueError, KeyError, TypeError, RecursionError):
            return self.respond(409)
        except OSError:
            return self.respond(500)
        self.respond(200 if result else 204, result, "application/json; charset=utf-8")


def make_server(path):
    html = path.read_bytes()
    read_store(html)
    if b"X-Editorial-Token" not in html:
        raise ValueError("Inline the current assets/comments.js before serving this document")
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.document = path
    server.lock = threading.Lock()
    server.host = "127.0.0.1:" + str(server.server_port)
    server.token = secrets.token_hex(24)
    server.route = "/editorial/" + server.token + "/" + quote(path.name)
    server.last_seen = time.monotonic()
    server.timeout = 5
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--foreground", action="store_true", help="Keep the server in this process")
    args = parser.parse_args()
    path = args.html.resolve(strict=True)
    if path.suffix.lower() not in (".html", ".htm"):
        parser.error("Expected an HTML document")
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

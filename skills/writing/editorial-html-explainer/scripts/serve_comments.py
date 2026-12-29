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
import ipaddress
import socket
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
from html.parser import HTMLParser
from http.client import HTTPConnection, HTTPSConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, unquote, urljoin, urlsplit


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


def check_tooltip(anchor, replies):
    if (anchor.get("type") != "text" or anchor.get("source") == "note" or not string(anchor, "quote").strip()
            or len(replies) != 1 or not string(replies[0], "text").strip()):
        raise ValueError("Expected one definition on article text")


def apply_edit(data, edit):
    """Apply only the fields changed by this operation, including on a stale tab."""
    action = string(edit, "action")
    tid = string(edit, "id")
    at = string(edit, "at")
    threads = data["threads"]
    deleted = data.setdefault("deletedIds", [])
    thread = next((t for t in threads if t["id"] == tid), None)
    if thread and thread["status"] == "tooltip" and action in ("highlight", "reply", "removeReply", "status"):
        raise ValueError("A tooltip has one editable definition")
    if action == "restore":
        if tid not in deleted or thread:
            return
        thread = edit["thread"]
        if (thread["id"] != tid or thread["status"] not in ("highlight", "open", "solved", "tooltip")
                or thread["anchor"]["type"] not in ("page", "text")
                or not isinstance(thread["replies"], list)):
            raise ValueError("Invalid annotation")
        if thread["status"] == "tooltip":
            check_tooltip(thread["anchor"], thread["replies"])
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
            status = "tooltip" if edit.get("status") == "tooltip" else "open"
            if status == "tooltip":
                check_tooltip(anchor, [reply])
            thread = dict(id=tid, status=status, anchor=anchor, replies=[], solvedBy=None, solvedAt=None)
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


def notebook_path(document):
    return document if document.suffix == ".md" else document.with_suffix(".notes.md")


def note_request(document, request):
    """The client supplies text only. Never overwrite a changed sidecar."""
    path = notebook_path(document)
    if path == document and (not path.is_file() or path.resolve() != path):
        raise ValueError("Global note moved or missing")
    if path.is_symlink():
        raise ValueError("Expected a regular note")
    original = path.read_bytes() if path.exists() else None
    text = (original or b"").decode("utf-8")
    if request == {}:
        with closing(library_db()) as db:
            row = db.execute("SELECT position FROM note_positions WHERE path=?", (str(path),)).fetchone()
        return json.dumps({"markdown": text, "position": json.loads(row[0]) if row else None},
                          ensure_ascii=False).encode("utf-8")
    markdown = request["markdown"]
    if not isinstance(markdown, str):
        raise ValueError("Invalid note")
    if markdown != text:
        if request["base"] != text:
            raise ValueError("Note changed during editing")
        replace_file(path, original, markdown.encode("utf-8"))
    return b""


def library_root():
    root = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "editorial-html-explainer"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    return root.resolve()


def library_db():
    db = sqlite3.connect(library_root() / "library.sqlite3")
    db.execute("""CREATE TABLE IF NOT EXISTS global_notes (
        path TEXT PRIMARY KEY, title TEXT NOT NULL, ref_key TEXT UNIQUE NOT NULL, opened REAL DEFAULT 0
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS articles (
        path TEXT PRIMARY KEY, title TEXT NOT NULL, opened REAL DEFAULT 0, position TEXT
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS bookmarks (
        path TEXT PRIMARY KEY, href TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
        ref_key TEXT UNIQUE NOT NULL, opened REAL DEFAULT 0, hidden INTEGER DEFAULT 0
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS note_positions (
        path TEXT PRIMARY KEY, position TEXT NOT NULL, updated INTEGER NOT NULL
    )""")
    db.execute("CREATE TABLE IF NOT EXISTS read_documents (path TEXT PRIMARY KEY)")
    db.execute("""CREATE TABLE IF NOT EXISTS article_labels (
        path TEXT PRIMARY KEY, alias TEXT DEFAULT '', tags TEXT DEFAULT '[]', hidden INTEGER DEFAULT 0
    )""")
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='library_folders'").fetchone():
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS library_folders (
                kind TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY(kind,path))""")
            for kind in KINDS:
                for folder in set(folder_members(db, kind).values()):
                    add_parents(db, kind, folder)
    return db


def read_document(path):
    if path.is_symlink() or not path.is_file() or path.resolve() != path:
        raise ValueError("Expected a registered regular file")
    html = path.read_bytes()
    read_store(html)
    return html


ARTICLE_TITLE = re.compile(rb"<title\b[^>]*>(.*?)</title\s*>", re.I | re.S)


def article_page(path):
    """Apply a library rename only to the response, never to the source file."""
    html = read_document(path)
    with closing(library_db()) as db:
        row = db.execute("SELECT alias FROM article_labels WHERE path=?", (str(path),)).fetchone()
    if not row or not row[0]:
        return html
    title = f'<title data-library-alias>{markup.escape(row[0])}</title>'.encode()
    return ARTICLE_TITLE.sub(lambda _: title, html, count=1)


def register(path, html):
    match = ARTICLE_TITLE.search(html)
    title = markup.unescape(match[1].decode("utf-8")).strip() if match else path.stem
    with closing(library_db()) as db, db:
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
            for (path,) in db.execute("SELECT path FROM articles UNION ALL SELECT path FROM global_notes UNION ALL SELECT path FROM bookmarks"):
                document_route(server, Path(path))
    return mapping.get(key)


# Paths in the tree are virtual. Only registered document tokens select real files.
KINDS = {"article": "articles", "note": "global_notes", "bookmark": "bookmarks"}


def folder_path(value):
    if not isinstance(value, str):
        raise ValueError("请选择有效的文件夹")
    if not value.strip() or value.strip() == "未分类":
        return ""
    parts = [part.strip() for part in value.split("/")]
    if len(parts) > 32 or any(part in ("", ".", "..", "全部", "未分类") or
                              len(part) > 80 or re.search(r"[#，,\\\x00-\x1f]", part) for part in parts):
        raise ValueError("请使用有效的文件夹名，每层最多 80 字，最多 32 层")
    return "/".join(parts)


def add_parents(db, kind, folder):
    while folder:
        db.execute("INSERT OR IGNORE INTO library_folders VALUES (?,?)", (kind, folder))
        folder = folder.rpartition("/")[0]


def folder_members(db, kind):
    table = KINDS[kind]
    return {name: next(iter(json.loads(tags)), "") for name, tags in db.execute(
        f"SELECT d.path,l.tags FROM {table} d JOIN article_labels l ON d.path=l.path")}


def move_item(db, path, folder):
    db.execute("""INSERT INTO article_labels(path,tags) VALUES(?,?)
                  ON CONFLICT(path) DO UPDATE SET tags=excluded.tags""",
               (str(path), json.dumps([folder] if folder else [])))


def organize(path, data):
    action, kind = data["action"], data["kind"]
    if kind not in KINDS:
        raise ValueError("未知类型")
    with closing(library_db()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        folders = {row[0] for row in db.execute("SELECT path FROM library_folders WHERE kind=?", (kind,))}
        parent = folder_path(data.get("parent", ""))
        if parent and parent not in folders:
            raise ValueError("目标文件夹已变动，请刷新后重试")
        if action in ("move-item", "edit-note", "delete-note", "restore-note"):
            if not db.execute(f"SELECT 1 FROM {KINDS[kind]} WHERE path=?", (str(path),)).fetchone():
                raise ValueError("条目已失效")
            if action == "move-item":
                move_item(db, path, parent)
                return
            if kind != "note":
                raise ValueError("仅支持管理全局笔记")
            if action == "edit-note":
                title = string(data, "title").strip()
                if not title or len(title) > 160 or re.search(r"[\x00-\x1f]", title):
                    raise ValueError("请填写 1 至 160 字的名称")
                db.execute("UPDATE global_notes SET title=? WHERE path=?", (title, str(path)))
                move_item(db, path, parent)
            else:
                db.execute("""INSERT INTO article_labels(path,hidden) VALUES(?,?)
                              ON CONFLICT(path) DO UPDATE SET hidden=excluded.hidden""",
                           (str(path), int(action == "delete-note")))
            return

        source = folder_path(data.get("source", ""))
        if action != "new-folder" and source not in folders:
            raise ValueError("文件夹已变动，请刷新后重试")
        if action == "delete-folder":
            members = {name for name, folder in folder_members(db, kind).items() if folder == source}
            hidden = "b.hidden" if kind == "bookmark" else "l.hidden"
            removed = {name for (name,) in db.execute(
                f"SELECT b.path FROM {KINDS[kind]} b JOIN article_labels l ON b.path=l.path WHERE {hidden}=1")}
            if any(f.startswith(source + "/") for f in folders) or members - removed:
                raise ValueError("请先移出文件夹中的条目和子文件夹")
            # A later restore should land in the nearest surviving parent.
            for name in members:
                move_item(db, name, source.rpartition("/")[0])
            db.execute("DELETE FROM library_folders WHERE kind=? AND path=?", (kind, source))
            return
        name = folder_path(data["name"])
        if not name or "/" in name:
            raise ValueError("请输入单层文件夹名")
        target = folder_path("/".join(filter(None, (parent, name))))
        if target in folders:
            raise ValueError("同一层已存在这个文件夹")
        if action == "new-folder":
            db.execute("INSERT INTO library_folders VALUES (?,?)", (kind, target))
            return
        if action != "edit-folder" or parent == source or parent.startswith(source + "/"):
            raise ValueError("文件夹不能移到自身或其子文件夹")
        branch = {f: folder_path(target + f[len(source):]) for f in folders
                  if f == source or f.startswith(source + "/")}
        for old, new in branch.items():
            db.execute("UPDATE library_folders SET path=? WHERE kind=? AND path=?", (new, kind, old))
        for filename, folder in folder_members(db, kind).items():
            if folder in branch:
                move_item(db, filename, branch[folder])


def save_labels(db, path, alias, category):
    if not isinstance(alias, str) or len(alias) > 160:
        raise ValueError("请填写不超过 160 字的标题")
    category = folder_path(category)
    add_parents(db, "bookmark" if Path(path).suffix == ".md" else "article", category)
    tags = [category] if category else []
    db.execute("""INSERT INTO article_labels(path,alias,tags) VALUES(?,?,?)
                  ON CONFLICT(path) DO UPDATE SET alias=excluded.alias,tags=excluded.tags,hidden=0""",
               (str(path), alias.strip(), json.dumps(tags)))


def update_article(path, data):
    """Only the registered article or bookmark token selects the document."""
    if not isinstance(data, dict):
        raise ValueError("Invalid library action")
    with closing(library_db()) as db, db:
        if data == {"action": "remove"} and path.suffix != ".md":
            db.execute("""INSERT INTO article_labels(path,hidden) VALUES (?,1)
                          ON CONFLICT(path) DO UPDATE SET hidden=1""", (str(path),))
        elif data.get("action") == "label":
            save_labels(db, path, data["alias"], data["category"])
        elif data.get("action") == "reading" and type(data.get("read")) is bool:
            if data["read"]:
                db.execute("INSERT OR IGNORE INTO read_documents(path) VALUES (?)", (str(path),))
            else:
                db.execute("DELETE FROM read_documents WHERE path=?", (str(path),))
        else:
            raise ValueError("Invalid library action")


@lru_cache(maxsize=256)
def favorite_summary(path, modified_ns, size):
    # Rebuild on edits from any server or an external editor. Never store a second
    # editable copy of the replies or Markdown in the catalog.
    threads = read_store(path.read_bytes())[1]["threads"]
    return ([t for t in threads if t.get("favoritedAt")],
            sorted({tag for t in threads for tag in t.get("tags", [])}))


# Notebook references are derived from the saved Markdown. Never index example code.
WIKI_LINK = re.compile(r"(?<!\\)\[\[([^\[\]\n|]+?)(?:\\?\|[^\[\]\n]*)?\]\]")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")


@lru_cache(maxsize=512)
def note_links(path, modified_ns, size):
    links = []
    fence = ""
    for line in path.read_text(encoding="utf-8").splitlines():
        if fence:
            if re.fullmatch(r" {0,3}" + fence[0] + "{" + str(len(fence)) + r",}\s*", line):
                fence = ""
            continue
        match = FENCE.match(line)
        if match:
            fence = match[1]
            continue
        if line.startswith(("    ", "\t")):
            continue
        line = re.sub(r"(`+).*?\1", "", line)
        for target in WIKI_LINK.findall(line):
            target = target.strip()
            if target and target[0] not in "#@":
                links.append(target)
    return links


def outgoing(path):
    note = notebook_path(path)
    try:
        if note.is_file() and note.resolve() == note:
            info = note.stat()
            return note_links(note, info.st_mtime_ns, info.st_size)
    except (OSError, UnicodeError):
        pass
    return []


def reference_keys(db):
    # Reserve keys for hidden and absent files too. Later registrations cannot
    # silently steal a saved reference to an earlier file with the same stem.
    keys = {name: key for name, key in db.execute("SELECT path, ref_key FROM global_notes UNION ALL SELECT path, ref_key FROM bookmarks")}
    used = {key.casefold() for key in keys.values()}
    for (name,) in db.execute("SELECT path FROM articles ORDER BY rowid"):
        stem = re.sub(r"[\[\]#@|\r\n]", "-", Path(name).stem).strip() or "article"
        key = stem
        n = 1
        while key.casefold() in used:
            n += 1
            key = f"{stem}~{n}"
        keys[name] = key
        used.add(key.casefold())
    return keys


def create_global_note(title, directory="", folder_name=""):
    if not isinstance(title, str) or not isinstance(directory, str):
        raise ValueError("请填写笔记名称和文件夹")
    title = re.sub(r"\.md$", "", title.strip(), flags=re.I).strip()
    if (not title or title.startswith(".") or title.lower().endswith(".notes") or
            re.search(r"[/\\\x00-\x1f]", title) or len(title.encode()) > 240):
        raise ValueError("请使用有效的文件名，避开隐藏文件和 .notes.md 后缀")
    if directory.strip():
        folder = Path(directory.strip())
        if not folder.is_absolute() and not directory.strip().startswith("~/"):
            raise ValueError("请填写文件夹的绝对路径或 ~/ 开头的路径")
        folder = folder.expanduser()
        if not folder.is_dir():
            raise ValueError("找不到这个文件夹，请填写已有的文件夹路径")
    else:
        folder = library_root() / "notes"
        folder.mkdir(mode=0o700, exist_ok=True)
    path = folder.resolve() / (title + ".md")
    with closing(library_db()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        keys = reference_keys(db)
        if str(path) in keys or path.exists() or path.is_symlink():
            raise ValueError("同名文件已存在或已登记，请换一个名称或位置")
        stem = "笔记:" + re.sub(r"[\[\]#@|]", "-", title)
        used = {k.casefold() for k in keys.values()}
        key, n = stem, 1
        while key.casefold() in used:
            n += 1
            key = f"{stem}~{n}"
        db.execute("INSERT INTO global_notes(path,title,ref_key,opened) VALUES(?,?,?,?)",
                   (str(path), title, key, time.time()))
        if folder_name:
            destination = folder_path(folder_name)
            add_parents(db, "note", destination)
            move_item(db, path, destination)
        # File creation must succeed exclusively before the registration is committed.
        path.touch(mode=0o600, exist_ok=False)
    return path, key


def web_address(href):
    if not isinstance(href, str) or len(href) > 8192 or re.search(r"[\\\x00-\x20]", href):
        raise ValueError("请检查网址和标题")
    try:
        parts = urlsplit(href)
        if (parts.scheme not in ("https", "http") or not parts.hostname or
                parts.username is not None or parts.port == 0):
            raise ValueError()
    except ValueError:
        raise ValueError("请输入有效的 http 或 https 网址") from None
    return parts


class PageTitle(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_title = False
        self.text = []
        self.social = ""

    def handle_starttag(self, tag, attrs):
        if tag == "title" and not self.text:
            self.in_title = True
        elif tag == "meta":
            meta = dict(attrs)
            if (meta.get("property") or meta.get("name") or "").lower() in ("og:title", "twitter:title"):
                self.social = self.social or meta.get("content") or ""

    def handle_data(self, data):
        if self.in_title:
            self.text.append(data)

    def handle_endtag(self, tag):
        if tag in ("title", "head"):
            self.in_title = False


def extract_title(raw, charset=None):
    if not charset:
        match = re.search(rb"""<meta\s[^>]*?charset\s*=\s*["']?([a-zA-Z0-9._-]+)""", raw[:4096], re.I)
        charset = match[1].decode() if match else "utf-8"
    parser = PageTitle()
    try:
        text = raw.decode(charset, "replace")
    except (LookupError, ValueError):
        text = raw.decode("utf-8", "replace")
    parser.feed(text)
    return " ".join(("".join(parser.text).strip() or parser.social).split())[:160]


def public_connection(address, timeout, source_address=None):
    # Connect to the validated IP, retaining the original hostname for TLS and Host.
    host, port = address
    for family, _, _, _, endpoint in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM):
        ip = ipaddress.ip_address(endpoint[0])
        if ip.is_global and not ip.is_multicast:
            return socket.create_connection((str(ip), port), timeout, source_address)
    raise ValueError("Expected a public web address")


def bookmark_title(href):
    # This lookup never holds the notebook write lock or sends browser cookies.
    deadline = time.monotonic() + 5
    for _ in range(5):
        parts = web_address(href)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        client = HTTPSConnection if parts.scheme == "https" else HTTPConnection
        with closing(client(parts.hostname, parts.port, timeout=min(remaining, 3))) as conn:
            conn._create_connection = public_connection
            target = (parts.path or "/") + ("?" + parts.query if parts.query else "")
            conn.request("GET", target, headers={"Accept": "text/html, application/xhtml+xml",
                                                 "User-Agent": "Editorial-Bookmark/1.0"})
            with conn.getresponse() as response:
                if response.status in (301, 302, 303, 307, 308) and response.getheader("Location"):
                    href = urljoin(href, response.getheader("Location"))
                    continue
                if response.status != 200 or response.headers.get_content_type() not in ("text/html", "application/xhtml+xml"):
                    break
                raw = bytearray()
                while len(raw) < 196608 and time.monotonic() < deadline:
                    block = response.read1(16384)
                    if not block:
                        break
                    raw.extend(block)
                    if b"</title>" in raw.lower() or b"</head>" in raw.lower():
                        break
                return extract_title(bytes(raw), response.headers.get_content_charset())
    return ""


def add_bookmark(href, title, category=""):
    parts = web_address(href)
    if not isinstance(title, str) or len(title) > 160:
        raise ValueError("请检查标题")
    title = title.strip() or (parts.hostname + unquote(parts.path).rstrip("/"))[:160]
    with closing(library_db()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT path,hidden FROM bookmarks WHERE href=?", (href,)).fetchone()
        if existing:
            if not existing[1]:
                raise ValueError("这个网址已收藏")
            db.execute("UPDATE bookmarks SET hidden=0,opened=? WHERE href=?", (time.time(), href))
            save_labels(db, existing[0], title, category)
            return Path(existing[0])
        stem = re.sub(r'[\\/\x00-\x1f#@|\[\]:]', "-", title).strip(". ")[:42] or "网页"
        folder = library_root() / "notes"
        folder.mkdir(mode=0o700, exist_ok=True)
        path = folder.resolve() / f"{stem}-{secrets.token_hex(5)}.md"
        used = {key.casefold() for key in reference_keys(db).values()}
        key, n = "书签:" + stem, 1
        while key.casefold() in used:
            n += 1
            key = f"书签:{stem}~{n}"
        db.execute("INSERT INTO bookmarks(path,href,title,ref_key,opened) VALUES(?,?,?,?,?)",
                   (str(path), href, title, key, time.time()))
        save_labels(db, path, "", category)
        return path


def bookmark_for(path):
    if path.suffix != ".md":
        return None
    with closing(library_db()) as db:
        return db.execute("""SELECT coalesce(nullif(l.alias,''),b.title),b.href FROM bookmarks b
                             LEFT JOIN article_labels l ON l.path=b.path WHERE b.path=?""", (str(path),)).fetchone()


def bookmark_page(title, href):
    url = markup.escape(href)
    content = (f'<div class="ed-web-address"><span dir="ltr" title="{url}">{url}</span>'
               f'<a href="{url}" target="_blank" rel="noopener noreferrer" '
               'title="网站不允许嵌入时，请在新标签页打开原文">打开原文 ↗</a></div>'
               f'<iframe title="{markup.escape(title)}" src="{url}" referrerpolicy="no-referrer" '
               'sandbox="allow-scripts allow-same-origin allow-forms allow-popups" allowfullscreen></iframe>')
    return reader_page(title, "data-bookmark", content)


def global_page(path):
    if not path.is_file() or path.resolve() != path:
        raise ValueError("Missing global note")
    with closing(library_db()) as db:
        title = db.execute("SELECT title FROM global_notes WHERE path=?", (str(path),)).fetchone()
    return reader_page(title[0] if title else path.stem, "data-global-note", "")


def reader_page(title, attribute, content, assets="assets/"):
    title = markup.escape(title)
    styles = "".join(f'<link rel="stylesheet" href="{assets}{f}">' for f in SHARED_FILES if f.endswith(".css"))
    scripts = "".join(f'<script data-editorial-js="{f}" src="{assets}{f}"></script>'
                      for f in SHARED_FILES if f.endswith(".js"))
    return (f'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
            f'<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{title}</title>{styles}</head><body {attribute}>'
            f'<div class="pe-reading" data-title="{title}"><main>{content}</main></div>{scripts}</body></html>').encode()


def library_request(server, current, tree=False):
    items = []
    with closing(library_db()) as db:
        keys = reference_keys(db)
        read = {name for (name,) in db.execute("SELECT path FROM read_documents")}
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
            items.append(dict(kind="article", read=name in read, title=alias or title, originalTitle=title, alias=alias or "",
                              path=display, refKey=keys[name], outgoing=outgoing(path),
                              current=path == current, category=next(iter(json.loads(tags or "[]")), ""),
                              favorites=favorites, threadTags=thread_tags, url=document_route(server, path)))
        trash = []
        for name, title, tags, hidden in db.execute("""SELECT n.path,n.title,l.tags,l.hidden FROM global_notes n
                LEFT JOIN article_labels l ON n.path=l.path ORDER BY n.opened DESC,n.title"""):
            path = Path(name)
            if not path.is_file() or path.resolve() != path:
                continue
            display = "~/" + str(path.relative_to(Path.home())) if path.is_relative_to(Path.home()) else name
            if hidden:
                if tree:
                    trash.append(dict(title=title, path=display, url=document_route(server, path)))
                continue
            items.append(dict(kind="note", title=title, originalTitle=path.stem, alias="", category=next(iter(json.loads(tags or "[]")), ""),
                              path=display, refKey=keys[name], outgoing=outgoing(path), current=path == current,
                              favorites=[], threadTags=[], url=document_route(server, path)))
        rows = db.execute("""SELECT b.path,b.title,b.href,l.alias,l.tags FROM bookmarks b
                             LEFT JOIN article_labels l ON l.path=b.path WHERE b.hidden=0 ORDER BY b.opened DESC""")
        for name, title, href, alias, tags in rows:
            path = Path(name)
            items.append(dict(kind="bookmark", read=name in read, title=alias or title, originalTitle=title,
                              alias=alias or "", category=next(iter(json.loads(tags or "[]")), ""),
                              path=name, href=href, refKey=keys[name], outgoing=outgoing(path), current=path == current,
                              favorites=[], threadTags=[], url=document_route(server, path)))
        if tree:
            folders = {kind: [] for kind in KINDS}
            for kind, folder in db.execute("SELECT kind,path FROM library_folders ORDER BY path COLLATE NOCASE"):
                folders[kind].append(folder)
            return json.dumps(dict(items=items, folders=folders, trash=trash), ensure_ascii=False).encode()
    return json.dumps(items, ensure_ascii=False).encode()


def save_note_position(document, data):
    """Only the registered document determines the notebook path."""
    if not isinstance(data, dict) or set(data) != {"position", "updated"}:
        raise ValueError("Invalid note position")
    pos, updated = data["position"], data["updated"]
    if type(updated) is not int or not 0 <= updated <= 2**53 - 1:
        raise ValueError("updated")
    if not isinstance(pos, dict) or type(pos.get("raw")) is not bool:
        raise ValueError("raw")
    if type(pos.get("top")) not in (int, float) or not 0 <= pos["top"] <= 2**31 - 1:
        raise ValueError("top")
    if pos["raw"]:
        if set(pos) != {"raw", "top", "start", "end", "direction"} or pos["direction"] not in ("forward", "backward", "none"):
            raise ValueError("Source selection")
        offsets = ("start", "end")
    else:
        if set(pos) != {"raw", "top", "anchor", "head"}:
            raise ValueError("Rich selection")
        offsets = ("anchor", "head")
    if any(type(pos[k]) is not int or not 0 <= pos[k] <= 2**31 - 1 for k in offsets):
        raise ValueError("Selection offset")
    # Timestamp zero imports a legacy browser position only into an empty row.
    with closing(library_db()) as db, db:
        db.execute("""INSERT INTO note_positions(path, position, updated) VALUES (?, ?, ?)
                      ON CONFLICT(path) DO UPDATE SET position=excluded.position, updated=excluded.updated
                      WHERE excluded.updated > note_positions.updated""",
                   (str(notebook_path(document)), json.dumps(pos), updated))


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


def preview_origin(server, headers):
    """Serve terminates HTTPS and supplies the authenticated owner's login on loopback."""
    host = headers.get("Host", "")
    if headers.get_all("Host") != [host]:
        return None
    if host == server.host and not any(k in headers for k in (
            "Tailscale-User-Login", "X-Forwarded-For", "X-Forwarded-Proto", "X-Forwarded-Host")):
        return "http://" + host
    if server.server_port != PORT or not re.fullmatch(r"[a-z0-9-]+[.][a-z0-9-]+[.]ts[.]net", host):
        return None
    try:
        access = json.loads((library_root() / "tailscale.json").read_text(encoding="utf-8"))
        login = access["login"]
        if (host == access["host"] and isinstance(login, str) and login and
                headers.get_all("Tailscale-User-Login") == [login]):
            return "https://" + host
    except (OSError, ValueError, TypeError, KeyError):
        pass
    return None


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
        if self.path != "/" or preview_origin(self.server, self.headers) != "http://" + self.server.host:
            return self.respond(404)
        self.send_response(204)
        self.send_header("X-Editorial-Server", identity(self.server.key))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def do_GET(self):
        server = self.server
        origin = preview_origin(server, self.headers)
        if not origin:
            return self.respond(404)
        if self.path == "/" and origin.startswith("https://"):
            return self.respond(200, library_home(server))
        resource = re.fullmatch(r"/editorial/([a-f0-9]{48})/assets/([\w.-]+)", self.path)
        if resource:
            token, name = resource.groups()
            if name not in (*SHARED_FILES, "highlight.min.js") or not lookup(server, server.documents, token):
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
            is_note = document.suffix == ".md"
            bookmark = bookmark_for(document)
            if is_note and not bookmark and not registered_note(document):
                return self.respond(200, library_home(server))
            if bookmark:
                html = bookmark_page(*bookmark)
            else:
                html = global_page(document) if is_note else link_assets(article_page(document))
            with closing(library_db()) as db, db:
                table = "bookmarks" if bookmark else "global_notes" if is_note else "articles"
                db.execute(f"UPDATE {table} SET opened=? WHERE path=?", (time.time(), str(document)))
        except (OSError, ValueError):
            return self.respond(404)
        self.respond(200, html)

    def do_POST(self):
        server = self.server
        token = self.headers.get("X-Editorial-Token", "")
        origin = preview_origin(server, self.headers)
        if (not origin or self.headers.get_all("Origin") != [origin] or
                not re.fullmatch(r"[a-f0-9]{48}", token)):
            return self.respond(403)
        document = lookup(server, server.documents, token)
        if document is None:
            return self.respond(403)
        if self.path not in ("/ping", "/comments", "/notes", "/library", "/bookmark-title", "/position", "/note-position", "/threads", "/targets"):
            return self.respond(404)
        if self.path == "/ping":
            return self.respond(204)
        is_note = document.suffix == ".md"
        if is_note and self.path != "/library" and not bookmark_for(document) and not registered_note(document):
            return self.respond(409)
        if is_note and self.path not in ("/library", "/bookmark-title", "/notes", "/note-position"):
            return self.respond(404)
        if self.headers.get_content_type() != "application/json":
            return self.respond(415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            limit = 4096 if self.path in ("/position", "/note-position", "/threads") else MAX_BODY
            if self.path == "/bookmark-title":
                limit = 16384
            if not 0 < size <= limit:
                return self.respond(413)
            payload = json.loads(self.rfile.read(size))
            if self.path == "/bookmark-title":
                try:
                    title = bookmark_title(payload["href"])
                except (ValueError, OSError, HTTPException, OverflowError):
                    title = ""
                return self.respond(200, json.dumps({"title": title}).encode(), "application/json")
            result = b""
            with server.lock:
                if self.path == "/library":
                    if payload == {}:
                        result = library_request(server, document)
                    elif payload == {"action": "tree"}:
                        result = library_request(server, document, tree=True)
                    elif isinstance(payload, dict) and payload.get("action") in (
                            "new-folder", "edit-folder", "delete-folder", "move-item",
                            "edit-note", "delete-note", "restore-note"):
                        try:
                            organize(document, payload)
                        except ValueError as exc:
                            return self.respond(409, json.dumps({"error": str(exc)}).encode(), "application/json")
                    elif isinstance(payload, dict) and payload.get("action") == "add-bookmark":
                        try:
                            path = add_bookmark(payload.get("href"), payload.get("title", ""), payload.get("category", ""))
                        except ValueError as exc:
                            return self.respond(409, json.dumps({"error": str(exc)}).encode(), "application/json")
                        result = json.dumps(dict(url=document_route(server, path))).encode()
                    elif payload == {"action": "remove-bookmark"} and bookmark_for(document):
                        with closing(library_db()) as db, db:
                            db.execute("UPDATE bookmarks SET hidden=1 WHERE path=?", (str(document),))
                    elif isinstance(payload, dict) and payload.get("action") == "create-note":
                        try:
                            path, key = create_global_note(payload.get("title"), payload.get("directory", ""), payload.get("folder", ""))
                        except ValueError as exc:
                            return self.respond(409, json.dumps({"error": str(exc)}).encode(), "application/json")
                        result = json.dumps(dict(url=document_route(server, path), refKey=key)).encode()
                    elif is_note and not bookmark_for(document):
                        return self.respond(404)
                    else:
                        update_article(document, payload)
                elif self.path == "/position":
                    result = position_request(document, payload)
                elif document.is_symlink() or document.resolve() != document:
                    return self.respond(404)
                elif self.path == "/note-position":
                    save_note_position(document, payload)
                elif self.path == "/targets":
                    with closing(library_db()) as db:
                        hidden = db.execute("SELECT hidden FROM article_labels WHERE path=?", (str(document),)).fetchone()
                    if hidden and hidden[0]:
                        return self.respond(404)
                    # The shared directory builder reads an inert template, never a live page.
                    result = json.dumps(article_page(document).decode("utf-8"), ensure_ascii=False).encode()
                elif self.path == "/threads":
                    result = json.dumps(read_store(document.read_bytes())[1], ensure_ascii=False).encode()
                elif self.path == "/notes":
                    if payload == {} and is_note and not document.exists() and bookmark_for(document):
                        document.touch(mode=0o600, exist_ok=False)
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


def library_home(server):
    folder = server.route.rsplit("/", 1)[0]
    return reader_page("文章库", "data-library-home", "", folder + "/assets/")


def registered_note(path):
    with closing(library_db()) as db:
        return db.execute("""SELECT 1 FROM global_notes n LEFT JOIN article_labels l ON n.path=l.path
                           WHERE n.path=? AND coalesce(l.hidden,0)=0""", (str(path),)).fetchone() is not None


def make_server(path, port=0):
    if path.suffix == ".md":
        if not registered_note(path):
            raise ValueError("Expected a registered global note")
    else:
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
    parser.add_argument("document", type=Path)
    parser.add_argument("--link-assets", action="store_true", help="Point the document at the shared skill assets")
    parser.add_argument("--register", action="store_true", help="Add a trusted explainer without opening it")
    parser.add_argument("--port", type=int, default=PORT, help="Use 0 for an isolated disposable preview")
    parser.add_argument("--foreground", action="store_true", help="Keep the server in this process")
    args = parser.parse_args()
    path = args.document.resolve(strict=True)
    if path.suffix == ".md" and not (args.link_assets or args.register):
        if not registered_note(path):
            parser.error("Expected a registered global note")
    elif path.suffix.lower() not in (".html", ".htm"):
        parser.error("Expected an HTML document or registered global note")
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

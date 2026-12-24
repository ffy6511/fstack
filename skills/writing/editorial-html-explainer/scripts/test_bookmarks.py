"""Bookmarks store URLs and create Markdown only when a reader opens the notebook."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import serve_comments as server


class BookmarkTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        env = patch.dict(os.environ, XDG_DATA_HOME=temp.name)
        env.start()
        self.addCleanup(env.stop)

    def test_web_urls_and_escaped_reader(self):
        for url in ("", "file:///tmp/page", "javascript:alert(1)", "data:text/html,abc",
                    "https://", "http://user:secret@site.test", "https://test:invalid"):
            with self.assertRaises(ValueError):
                server.add_bookmark(url, "测试")
        page = server.bookmark_page('"><script>bad()</script>', "https://site.test/?a=1&b=2")
        self.assertNotIn(b"<script>bad()", page)
        self.assertIn(b"referrerpolicy=\"no-referrer\"", page)
        self.assertIn(b"https://site.test/?a=1&amp;b=2", page)

    def test_title_fallback_encoding_and_private_hosts(self):
        raw = '<meta charset="gb18030"><title>中文  &amp;  标题</title>'.encode("gb18030")
        self.assertEqual(server.extract_title(raw), "中文 & 标题")
        self.assertEqual(server.extract_title(b'<meta property="og:title" content="Blog">'), "Blog")
        self.assertEqual(server.extract_title(b'<title></title>'), "")
        with patch.object(server.socket, "create_connection") as connect:
            for address in ("127.0.0.1", "::1", "192.168.1.1"):
                with self.assertRaises(ValueError):
                    server.public_connection((address, 80), 1)
            connect.assert_not_called()

    def test_bookmark_lifecycle(self):
        note, _ = server.create_global_note("入口")
        href = "https://site.test/post?a=1#section"
        with server.make_server(note) as http:
            worker = threading.Thread(target=http.serve_forever, args=(.01,), daemon=True)
            worker.start()
            origin = "http://" + http.host

            def post(route, endpoint, payload):
                request = Request(origin + endpoint, json.dumps(payload).encode(), {
                    "Origin": origin, "Content-Type": "application/json",
                    "X-Editorial-Token": route.split("/")[2]})
                with urlopen(request) as response:
                    return json.loads(response.read() or b"null")

            try:
                with patch.object(server, "bookmark_title", return_value="标题"):
                    self.assertEqual(post(http.route, "/bookmark-title", dict(href=href)), {"title": "标题"})
                create = dict(action="add-bookmark", href=href, title="阅读", category="调研")
                route = post(http.route, "/library", create)["url"]
                with self.assertRaises(HTTPError) as err:
                    post(http.route, "/library", create)
                self.assertEqual(err.exception.code, 409)
                item = next(i for i in post(http.route, "/library", {}) if i["kind"] == "bookmark")
                path = Path(item["path"])
                self.assertEqual(path.parent, server.library_root() / "notes")
                self.assertEqual(item["href"], href)
                with urlopen(origin + route) as response:
                    self.assertIn(b"data-bookmark", response.read())
                self.assertFalse(path.exists())
                self.assertEqual(post(route, "/notes", {})["markdown"], "")
                self.assertEqual(path.read_bytes(), b"")
                post(route, "/notes", dict(base="", markdown="我的笔记"))
                self.assertFalse(item["read"])
                self.assertEqual(item["category"], "调研")
                post(route, "/library", dict(action="reading", read=True))
                post(route, "/library", dict(action="label", alias="新标题", category="论文"))
                updated = next(i for i in post(route, "/library", {}) if i["current"])
                self.assertTrue(updated["read"])
                self.assertEqual((updated["title"], updated["category"]), ("新标题", "论文"))
                for key in ("path", "refKey", "url", "href"):
                    self.assertEqual(item[key], updated[key])
                with urlopen(origin + route) as response:
                    self.assertIn("<title>新标题</title>".encode(), response.read())
                post(route, "/library", dict(action="remove-bookmark"))
                self.assertFalse(any(i["kind"] == "bookmark" for i in post(http.route, "/library", {})))
                self.assertEqual(path.read_text(), "我的笔记")
                self.assertEqual(post(http.route, "/library", create)["url"], route)
                self.assertEqual(post(route, "/notes", {})["markdown"], "我的笔记")
                other = server.add_bookmark("https://site.test/other", "阅读")
                self.assertNotEqual(path, other)
                self.assertFalse(other.exists())
                self.assertFalse(list(server.library_root().rglob("*.html")))
            finally:
                http.shutdown()
                worker.join()
        with server.make_server(note) as restarted:
            self.assertEqual(server.lookup(restarted, restarted.pages, route), path)

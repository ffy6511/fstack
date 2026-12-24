"""Checks for linked documents and token-scoped shared files."""
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

import serve_comments as server


class SharedAssetsTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name).resolve() / "article.html"
        self.scaffold = (server.ASSETS / "scaffold.html").read_bytes()

    def test_scaffold_keeps_reader_code_out_of_documents(self):
        self.assertNotIn(b"highlight.min.js", self.scaffold)
        self.assertNotRegex(self.scaffold, rb"<style\b|\sstyle=")
        for script in server.SCRIPT.finditer(self.scaffold):
            if not server.STORE_TYPE.search(script[1]):
                self.assertFalse(script[2].strip(), "Move reader scripts to the shared assets")

    def test_shared_reader_owns_public_controls(self):
        reader = (server.ASSETS / "editorial.js").read_bytes()
        self.assertIn(b'<a class="product" href="#">', reader)
        self.assertNotIn(b'class="brand"', reader)
        self.assertNotIn(b"editorial-nav", self.scaffold)
        self.assertNotIn(b"<nav", self.scaffold)
        self.assertIn(b'<div class="pe-reading" data-title="{{SHORT_TITLE}}">', self.scaffold)
        self.assertNotIn(b"{{SECTION_COUNT}}", self.scaffold)
        for marker in (b'class="pe-topbar"', b'id="settings-list"', b'id="directory"',
                       b'id="lightbox"', b'id="tooltip"', b'class="pe-symbols"', b'id="left-toc-toggle"'):
            self.assertNotIn(marker, self.scaffold)
            self.assertEqual(reader.count(marker), 1)

    def test_links_preserve_article_and_comments(self):
        custom = b"<script>demo()</script>"
        html = self.scaffold.replace(b"<!-- Place article-specific scripts", custom + b"<!-- Place article-specific scripts")
        linked = server.link_assets(html, self.path)
        self.assertEqual(server.link_assets(linked, self.path), linked)
        self.assertIn(custom, linked)
        self.assertEqual(server.read_store(linked)[1], server.read_store(html)[1])
        self.assertNotIn(b"X-Editorial-Token", linked)
        self.assertNotIn(b"data-editorial-loader", linked)
        self.assertNotIn(b"data-file=", linked)
        for name in server.SHARED_FILES:
            self.assertNotIn((server.ASSETS / name).read_bytes().strip(), linked)

    def test_server_delivers_latest_allowed_file(self):
        self.path.write_bytes(self.scaffold)
        with patch.dict("os.environ", XDG_DATA_HOME=str(self.path.parent)), patch.object(server, "ASSETS", self.path.parent):
            http = server.make_server(self.path)
            with http:
                worker = threading.Thread(target=http.serve_forever, args=(0.02,), daemon=True)
                worker.start()
                try:
                    base = "http://" + http.host + http.route
                    page = urlopen(base).read()
                    self.assertIn(b'src="assets/comments.js"', page)
                    prefix = base.rsplit("/", 1)[0] + "/assets/"
                    (server.ASSETS / "highlight.min.js").write_bytes(b"optional")
                    self.assertEqual(urlopen(prefix + "highlight.min.js").read(), b"optional")
                    for version in (b"first", b"next"):
                        (server.ASSETS / "comments.js").write_bytes(version)
                        self.assertEqual(urlopen(prefix + "comments.js").read(), version)
                    for url in (prefix + "article.html", prefix.replace(http.route.split("/")[2], "0" * 48) + "comments.js"):
                        with self.assertRaises(HTTPError) as error:
                            urlopen(url)
                        self.assertEqual(error.exception.code, 404)
                    self.assertEqual(self.path.read_bytes(), self.scaffold)
                finally:
                    http.shutdown()
                    worker.join()

    def test_reject_missing_duplicate_or_reordered_scripts(self):
        marker = b'<script data-editorial-js="notes.min.js" src="notes.min.js"></script>'
        self.assertIn(marker, self.scaffold)
        wrong_order = self.scaffold.replace(b"notes.min.js", b"temp.js").replace(
            b"comments.js", b"notes.min.js").replace(b"temp.js", b"comments.js")
        for bad in (self.scaffold.replace(marker, b""), self.scaffold.replace(marker, marker * 2), wrong_order):
            with self.assertRaises(ValueError):
                server.link_assets(bad, self.path)

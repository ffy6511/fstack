"""Stable preview addresses and request-time updates in an isolated library."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

import serve_comments as preview


class PreviewTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        env = patch.dict(os.environ, XDG_DATA_HOME=str(self.root))
        env.start()
        self.addCleanup(env.stop)
        self.a, self.b = (self.root / folder / "同名 文章.html" for folder in ("a", "b"))
        for path in (self.a, self.b):
            path.parent.mkdir()
            path.write_bytes((preview.ASSETS / "scaffold.html").read_bytes())

    def start(self, path, port=0):
        server = preview.make_server(path, port)
        worker = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
        worker.start()
        return server

    def launch(self, server, path, **env):
        return subprocess.run([sys.executable, preview.__file__, "--port", str(server.server_port), str(path)],
                              env={**os.environ, **env}, capture_output=True, text=True, timeout=4)

    def test_library_title_is_response_only(self):
        original = self.a.read_bytes()
        preview.register(self.a, original)
        preview.update_article(self.a, dict(action="label", alias='A & B </title> <b>', category=""))
        html = preview.article_page(self.a)
        self.assertIn(b'<title data-library-alias>A &amp; B &lt;/title&gt; &lt;b&gt;</title>', html)
        self.assertEqual(self.a.read_bytes(), original)
        preview.update_article(self.a, dict(action="label", alias="", category=""))
        self.assertEqual(preview.article_page(self.a), original)

    def test_inline_tooltip(self):
        def write(action, **fields):
            preview.write_edits(self.a, [dict(action=action, id="t", at="2026-12-22", **fields)])
        reply = dict(id="r", author="User", at="2026-12-22", text="定义")
        anchor = dict(type="text", quote="术语")
        write("create", status="tooltip", anchor=anchor, reply=reply)
        write("editReply", replyId="r", before="定义", text="新定义")
        thread = preview.read_store(self.a.read_bytes())[1]["threads"][0]
        self.assertEqual(thread["status"], "tooltip")
        self.assertEqual(thread["replies"][0]["text"], "新定义")
        with self.assertRaises(ValueError):
            write("reply", reply=dict(reply, id="extra"))
        write("delete")
        write("restore", thread=thread, index=0)
        self.assertEqual(preview.read_store(self.a.read_bytes())[1]["threads"], [thread])

    def test_reuse_and_restart(self):
        with self.start(self.a) as first:
            try:
                port = first.server_port
                a = "http://" + first.host + first.route
                result = self.launch(first, self.b)
                self.assertEqual(result.returncode, 0, result.stderr)
                b = result.stdout.strip()
                self.assertNotEqual(a, b)
                self.assertTrue(b.startswith("http://" + first.host + "/editorial/"))
                self.assertEqual(urlopen(b).status, 200)
                self.assertEqual(self.launch(first, self.a).stdout.strip(), a)
                other = self.launch(first, self.b, XDG_DATA_HOME=str(self.root / "other"))
                self.assertNotEqual(other.returncode, 0)
                self.assertIn("occupied", other.stderr)
                self.assertNotIn("/editorial/", other.stderr)
            finally:
                first.shutdown()
        with self.start(self.b, port) as second:
            try:
                self.assertEqual("http://" + second.host + second.route, b)
                self.assertEqual(urlopen(a).status, 200)
                with self.assertRaises(HTTPError) as error:
                    urlopen(a.replace(a.split("/")[4], "0" * 48))
                self.assertEqual(error.exception.code, 404)
            finally:
                second.shutdown()

    def test_reload_handler_without_rebinding(self):
        source = self.root / "serve_comments.py"
        source.write_text(Path(preview.__file__).read_text())
        with self.start(self.a) as server:
            try:
                server.source = source
                server.loaded = source.stat().st_mtime_ns
                url = "http://" + server.host + server.route
                self.assertEqual(urlopen(url).headers["Cache-Control"], "no-store")
                source.write_text("class Handler(")
                os.utime(source, ns=(server.loaded + 10000,) * 2)
                self.assertEqual(urlopen(url).status, 200)
                source.write_text(Path(preview.__file__).read_text().replace('"no-store"', '"private, no-store"'))
                os.utime(source, ns=(server.loaded + 20000,) * 2)
                self.assertEqual(urlopen(url).headers["Cache-Control"], "private, no-store")
            finally:
                server.shutdown()

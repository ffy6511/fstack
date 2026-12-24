"""Independent notebooks, shared reference keys and non-destructive Agent edits."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import global_notes as agent
import serve_comments as server


class GlobalNotesTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        env = patch.dict(os.environ, XDG_DATA_HOME=str(self.root))
        env.start()
        self.addCleanup(env.stop)

    def test_agent_and_graph(self):
        path, key = server.create_global_note("研究方向")
        self.assertEqual(path, server.library_root() / "notes" / "研究方向.md")
        self.assertEqual(key, "笔记:研究方向")
        original = "保留原文  \r\n第二行".encode()
        path.write_bytes(original)
        other, other_key = server.create_global_note("研究方向.md", str(self.root))
        self.assertEqual(other_key, key + "~2")
        addition = f"## 下一步\n\n[[实验#method]] [[{other_key}]]\n\n[[实验@c7]]"
        self.assertTrue(agent.append_note(key, addition)[1])
        self.assertFalse(agent.append_note(key, addition)[1])
        self.assertEqual(path.read_bytes(), original + ("\n\n" + addition + "\n").encode())
        self.assertEqual(len(list(agent.entries(False))), 2)
        article = self.root / "实验.html"
        article.write_bytes((server.ASSETS / "scaffold.html").read_bytes())
        sidecar = article.with_suffix(".notes.md")
        sidecar.write_text(f"[[{key}]]")
        with server.make_server(article) as http:
            rows = {i["refKey"]: i for i in json.loads(server.library_request(http, path))}
            self.assertEqual(rows[key]["kind"], "note")
            self.assertTrue(rows[key]["current"])
            self.assertEqual(rows[key]["outgoing"], ["实验#method", other_key, "实验@c7"])
            self.assertEqual(rows["实验"]["outgoing"], [key])
            self.assertEqual(rows[other_key]["outgoing"], [])
            route = rows[key]["url"]
        with server.make_server(other) as fresh:
            self.assertEqual(server.lookup(fresh, fresh.pages, route), path)
        self.assertFalse(path.with_suffix(".notes.md").exists())
        self.assertEqual(sidecar.read_text(), f"[[{key}]]")

    def test_exclusive_creation_and_conflicts(self):
        existing = self.root / "已有.md"
        existing.write_text("原文")
        for title in ["已有", "../路径", "文章.notes.md", ".hidden", ""]:
            with self.assertRaises(ValueError):
                server.create_global_note(title, str(self.root))
        self.assertEqual(existing.read_text(), "原文")
        with self.assertRaises(ValueError):
            server.make_server(existing)
        path, key = server.create_global_note("新主题")
        path.write_text("用户已编辑")
        with self.assertRaises(ValueError):
            server.note_request(path, dict(base="", markdown="旧草稿"))
        self.assertEqual(path.read_text(), "用户已编辑")
        path.unlink()
        with self.assertRaises(ValueError):
            agent.append_note(key, "修改")
        self.assertFalse(path.exists())

    def test_positions_follow_markdown_paths_and_preserve_reading_position(self):
        first = self.root / "研究.html"
        second = self.root / "other" / "研究.html"
        second.parent.mkdir()
        for article in (first, second):
            article.write_bytes((server.ASSETS / "scaffold.html").read_bytes())
            server.register(article, article.read_bytes())
        reading = dict(section="intro", block=1, fraction=.5, progress=.25, line=.2)
        server.position_request(first, reading)
        rich = dict(raw=False, top=133.5, anchor=20, head=16)
        source = dict(raw=True, top=947, start=75, end=79, direction="backward")

        def view(path):
            return json.loads(server.note_request(path, {}))["position"]

        self.assertIsNone(view(first))
        server.save_note_position(first, dict(position=rich, updated=0))
        self.assertEqual(view(first), rich)
        self.assertIsNone(view(second))
        server.save_note_position(first, dict(position=source, updated=21))
        for timestamp in (20, 0):
            server.save_note_position(first, dict(position=rich, updated=timestamp))
        self.assertEqual(view(first), source)
        self.assertEqual(json.loads(server.position_request(first, {})), reading)
        self.assertFalse(server.notebook_path(first).exists())
        for invalid in (dict(rich, top=-1), dict(rich, anchor=True), dict(source, direction="up"),
                        dict(source, path=str(second)), dict(rich, top=float("nan"))):
            with self.assertRaises(ValueError):
                server.save_note_position(first, dict(position=invalid, updated=22))
        self.assertEqual(view(first), source)

    def test_note_session_without_article(self):
        first, _ = server.create_global_note("起点")
        with server.make_server(first) as http:
            worker = threading.Thread(target=http.serve_forever, args=(.01,), daemon=True)
            worker.start()
            origin = "http://" + http.host

            def post(route, endpoint, data):
                return urlopen(Request(origin + endpoint, json.dumps(data).encode(), {
                    "Origin": origin, "Content-Type": "application/json",
                    "X-Editorial-Token": route.split("/")[2]})).read()

            try:
                created = json.loads(post(http.route, "/library", dict(
                    action="create-note", title="独立笔记", directory=str(self.root))))
                route = created["url"]
                self.assertIn(b"data-global-note", urlopen(origin + route).read())
                post(route, "/notes", dict(base="", markdown="[[笔记:起点]]"))
                self.assertEqual((self.root / "独立笔记.md").read_text(), "[[笔记:起点]]")
                self.assertEqual(json.loads(post(route, "/notes", {}))["markdown"], "[[笔记:起点]]")
                position = dict(raw=False, top=99, anchor=2, head=2)
                post(route, "/note-position", dict(position=position, updated=1))
                self.assertEqual(json.loads(post(route, "/notes", {}))["position"], position)
                self.assertIsNone(json.loads(post(http.route, "/notes", {}))["position"])
                self.assertEqual(len(json.loads(post(route, "/library", {}))), 2)
                for endpoint in ("/threads", "/targets", "/comments", "/position"):
                    with self.assertRaises(HTTPError) as error:
                        post(route, endpoint, {})
                    self.assertEqual(error.exception.code, 404)
            finally:
                http.shutdown()
                worker.join()

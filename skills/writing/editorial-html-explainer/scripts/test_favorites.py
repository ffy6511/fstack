"""Local registry coverage with two unrelated documents sharing an annotation ID."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import serve_comments as server


class FavoritesTest(unittest.TestCase):
    at = "2026-01-01T00:00:00.000Z"

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        env = patch.dict(os.environ, {"XDG_DATA_HOME": str(root)})
        env.start()
        self.addCleanup(env.stop)
        self.a, self.b = (root / d / "item.html" for d in ("a", "b"))
        for path in (self.a, self.b):
            path.parent.mkdir()
            path.write_bytes((server.ASSETS / "scaffold.html").read_bytes())
            path.with_suffix(".notes.md").write_text("保留正文")
            self.write(path, "highlight", color="yellow", favoritedAt=self.at,
                       anchor=dict(type="text", source="note", quote="正文"))
        self.server = server.make_server(self.a)
        self.addCleanup(self.server.server_close)
        server.register(self.b, self.b.read_bytes())

    def write(self, path, action, **fields):
        server.write_edits(path, [dict(id="same", action=action, at=self.at, **fields)])

    def items(self):
        return {item["current"]: item for item in json.loads(server.library_request(self.server, self.a))}

    def test_independent_labels_and_favorites(self):
        a, b = self.a, self.b
        self.assertNotEqual(self.items()[True]["url"], self.items()[False]["url"])
        server.update_article(a, dict(action="label", alias="读书", tags=["#ML", "ml"]))
        server.register(a, a.read_bytes())
        self.write(b, "tags", tags=["实验"])
        self.write(b, "reply", reply=dict(id="r", text="草稿", author="me", at=self.at))
        self.write(b, "editReply", replyId="r", before="草稿", text="完成")
        items = self.items()
        self.assertEqual((items[True]["title"], items[True]["tags"]), ("读书", ["ML"]))
        self.assertEqual(items[False]["favorites"][0]["replies"][0]["text"], "完成")
        self.assertEqual(items[True]["favorites"][0]["replies"], [])
        self.write(b, "favorite", favoritedAt=None)
        self.assertEqual(self.items()[False]["favorites"], [])
        self.assertEqual(self.items()[False]["threadTags"], ["实验"])
        thread = server.read_store(b.read_bytes())[1]["threads"][0]
        self.assertEqual(thread["replies"][0]["text"], "完成")
        self.assertEqual(thread["color"], "yellow")
        self.assertEqual(b.with_suffix(".notes.md").read_text(), "保留正文")

    def test_delete_restore_and_remove(self):
        thread = self.items()[False]["favorites"][0]
        self.write(self.b, "delete")
        self.assertEqual(self.items()[False]["favorites"], [])
        self.write(self.b, "restore", index=0, thread=thread)
        self.assertEqual(self.items()[False]["favorites"], [thread])
        before = self.b.read_bytes()
        server.update_article(self.b, dict(action="remove"))
        self.assertNotIn(False, self.items())
        self.assertEqual(self.b.read_bytes(), before)
        server.register(self.b, before)
        self.assertEqual(self.items()[False]["favorites"], [thread])

    def test_invalid_edits_leave_original_intact(self):
        original = self.a.read_bytes()
        with self.assertRaises(ValueError):
            self.write(self.a, "tags", tags=["bad tag"])
        with self.assertRaises(ValueError):
            self.write(self.a, "favorite", favoritedAt="not a timestamp")
        self.assertEqual(self.a.read_bytes(), original)

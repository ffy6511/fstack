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
        server.update_article(a, dict(action="label", alias="读书", category="ML"))
        server.register(a, a.read_bytes())
        self.write(b, "tags", tags=["实验"])
        self.write(b, "reply", reply=dict(id="r", text="草稿", author="me", at=self.at))
        self.write(b, "editReply", replyId="r", before="草稿", text="完成")
        items = self.items()
        self.assertEqual((items[True]["title"], items[True]["category"]), ("读书", "ML"))
        self.assertEqual(items[False]["favorites"][0]["replies"][0]["text"], "完成")
        self.assertEqual(items[True]["favorites"][0]["replies"], [])
        self.write(b, "favorite", favoritedAt=None)
        self.assertEqual(self.items()[False]["favorites"], [])
        self.assertEqual(self.items()[False]["threadTags"], ["实验"])
        thread = server.read_store(b.read_bytes())[1]["threads"][0]
        self.assertEqual(thread["replies"][0]["text"], "完成")
        self.assertEqual(thread["color"], "yellow")
        self.assertEqual(b.with_suffix(".notes.md").read_text(), "保留正文")

    def test_read_state_independent_of_position_and_category(self):
        position = dict(section="first", block=1, progress=.3, line=.5, fraction=.8)
        server.position_request(self.a, position)
        self.assertFalse(self.items()[True]["read"])
        for value in (True, True, False):
            server.update_article(self.a, dict(action="reading", read=value))
            server.update_article(self.a, dict(action="label", alias="新标题", category="调研"))
            self.assertEqual(self.items()[True]["read"], value)
            self.assertFalse(self.items()[False]["read"])
            self.assertEqual(json.loads(server.position_request(self.a, {})), position)
        with self.assertRaises(ValueError):
            server.update_article(self.a, dict(action="reading", read="false"))

    def test_category_is_single_and_independent_of_thread_tags(self):
        self.write(self.a, "tags", tags=["研究", "操作"])
        for category in ("调研", "blog", ""):
            server.update_article(self.a, dict(action="label", alias="", category=category))
            row = self.items()[True]
            self.assertEqual(row["category"], category)
            self.assertEqual(set(row["threadTags"]), {"研究", "操作"})
        for invalid in (["调研", "blog"], "调研,blog", "调研，blog", "全部"):
            with self.assertRaises(ValueError):
                server.update_article(self.a, dict(action="label", alias="", category=invalid))
        self.assertEqual(self.items()[True]["category"], "")

    def test_notebook_index_uses_registry_keys_and_skips_code(self):
        items = self.items()
        self.assertEqual([items[i]["refKey"] for i in (True, False)], ["item", "item~2"])
        note = self.a.with_suffix(".notes.md")
        note.write_text("""[[#local]] [[@same]] [[item~2@same]]
[[item~2#method|方法]] [[item~2]]
`[[sample@id]]`
```md
[[sample#heading]]
```
""")
        self.assertEqual(self.items()[True]["outgoing"], ["item~2@same", "item~2#method", "item~2"])
        note.write_text("[[item~2@same]]")
        self.assertEqual(self.items()[True]["outgoing"], ["item~2@same"])
        server.update_article(self.a, {"action": "remove"})
        self.assertEqual(self.items()[False]["refKey"], "item~2")
        self.assertEqual(note.read_text(), "[[item~2@same]]")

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

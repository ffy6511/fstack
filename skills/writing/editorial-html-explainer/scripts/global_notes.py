#!/usr/bin/env python3
"""Find, create and append to registered global Markdown research notes."""
import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3

from serve_comments import create_global_note, library_db, note_request, outgoing, reference_keys, folder_members


def entries(include_articles):
    with closing(library_db()) as db:
        keys = reference_keys(db)
        folders = folder_members(db, "note")
        rows = list(db.execute("""SELECT n.path,n.title FROM global_notes n LEFT JOIN article_labels l
                                ON n.path=l.path WHERE coalesce(l.hidden,0)=0 ORDER BY n.opened DESC,n.title"""))
        if include_articles:
            folders.update(folder_members(db, "article"))
            rows.extend(db.execute("""SELECT a.path,coalesce(nullif(b.alias,''),a.title) FROM articles a
                LEFT JOIN article_labels b ON a.path=b.path WHERE coalesce(b.hidden,0)=0"""))
        for name, title in rows:
            path = Path(name)
            if path.is_file() and path.resolve() == path:
                yield dict(kind="note" if path.suffix == ".md" else "article",
                           title=title, refKey=keys[name], path=name, folder=folders.get(name, ""), outgoing=outgoing(path))


def append_note(key, addition):
    if not addition.strip():
        raise ValueError("Empty addition")
    with closing(library_db()) as db:
        row = db.execute("""SELECT n.path FROM global_notes n LEFT JOIN article_labels l ON n.path=l.path WHERE n.ref_key=? AND coalesce(l.hidden,0)=0""", (key,)).fetchone()
    if not row:
        raise ValueError("Unknown global note key")
    path = Path(row[0])
    base = json.loads(note_request(path, {}))["markdown"]
    addition = addition.strip("\r\n")
    previous = base.rstrip("\r\n")
    if previous == addition or previous.endswith("\n" + addition):
        return path, False
    sep = "" if not base or base.endswith(("\n\n", "\r\n\r\n")) else "\n" if base.endswith("\n") else "\n\n"
    note_request(path, {"base": base, "markdown": base + sep + addition + "\n"})
    return path, True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list").add_argument("--all", action="store_true", help="Include registered articles")
    create = commands.add_parser("create")
    create.add_argument("title")
    create.add_argument("--directory", default="")
    create.add_argument("--folder", default="", help="Virtual notebook folder, e.g. Projects/Systems")
    append = commands.add_parser("append")
    append.add_argument("key")
    append.add_argument("--file", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == "list":
            result = list(entries(args.all))
        elif args.command == "create":
            path, key = create_global_note(args.title, args.directory, args.folder)
            result = dict(path=str(path), refKey=key)
        else:
            path, added = append_note(args.key, args.file.read_text(encoding="utf-8"))
            result = dict(path=str(path), appended=added, outgoing=outgoing(path))
    except (ValueError, OSError, sqlite3.Error) as exc:
        parser.error(str(exc))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

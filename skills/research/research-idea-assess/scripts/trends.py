"""Count canonical papers in adjacent UTC date windows. See references/trends.md."""
import argparse
import csv
from datetime import date, timedelta
from pathlib import Path
import re
import sys


def rows(path, required):
    with path.open(encoding="utf-8-sig", newline="") as src:
        reader = csv.DictReader(src)
        if not set(required) <= set(reader.fieldnames or []):
            raise ValueError(f"{path}: expected columns {required}")
        for row in reader:
            values = tuple((row[k] or "").strip() for k in required)
            if not all(values):
                raise ValueError(f"{path}:{reader.line_num}: empty field")
            yield values


def count(args):
    seen = {}
    topics = {t: set() for t in args.topic}
    for topic, key, raw in rows(args.papers, ("topic", "paper_id", "first_date")):
        day = date.fromisoformat(raw)
        if day > args.as_of:
            continue
        key = re.sub(r"^(?:https?://arxiv.org/abs/|arxiv:)", "", key, flags=re.I)
        key = re.sub(r"^(\d{4}\.\d{4,5})v\d+$", r"\1", key, flags=re.I)
        seen[key] = min(day, seen.get(key, day))
        topics.setdefault(topic, set()).add(key)
    totals = {}
    if args.totals:
        for days, a, b in rows(args.totals, ("days", "current", "previous")):
            n = int(days)
            if n in totals or min(n, int(a), int(b)) <= 0:
                raise ValueError("expected one positive field total pair per window")
            totals[n] = int(a), int(b)
    if not topics:
        raise ValueError("no topics at cutoff, supply --topic to report zero hits")
    for topic, ids in sorted(topics.items()):
        ages = [(args.as_of - seen[k]).days for k in ids]
        for n in sorted(set(args.days)):
            if n <= 0 or (args.totals and n not in totals):
                raise ValueError(f"invalid window or missing totals: {n}")
            current = sum(age < n for age in ages)
            previous = sum(n <= age < 2*n for age in ages)
            growth = round(current / previous - 1, 8) if previous else ""
            shares = ("", "")
            if args.totals:
                a, b = totals[n]
                if current > a or previous > b:
                    raise ValueError(f"{topic}: counts exceed field totals")
                shares = round(current/a, 9), round(previous/b, 9)
            yield (topic, n, args.as_of - timedelta(days=2*n-1),
                   args.as_of - timedelta(days=n-1), args.as_of, current,
                   previous, growth, *shares)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("papers", type=Path)
    p.add_argument("--as-of", type=date.fromisoformat, required=True)
    p.add_argument("--days", type=int, nargs="+", default=[30, 90, 180])
    p.add_argument("--topic", action="append", default=[])
    p.add_argument("--totals", type=Path)
    args = p.parse_args()
    try:
        records = list(count(args))
    except (OSError, ValueError, csv.Error) as exc:
        p.error(str(exc))
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow("topic days previous_start current_start cutoff current previous growth current_share previous_share".split())
    out.writerows(records)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Prepare side-by-side text diffs from a JSON object or array on stdin."""

import json
import re
import sys
from difflib import SequenceMatcher
from itertools import zip_longest

TOKEN = re.compile(
    r'[A-Za-z][A-Za-z0-9_-]*(?:[.:/][A-Za-z0-9_-]+)*'
    r'|\d+(?:[.,]\d+)*%?|[^\S\n]+|[\s\S]'
)


def _source_lines(text):
    """Return normalized text, display lines, and their code-point offsets."""
    text = text.replace('\r\n', '\n').replace('\r', '\n')
    lines = text.split('\n') if text else []
    if text.endswith('\n'):
        lines.pop()
    offsets = [0]
    for line in lines:
        offsets.append(min(len(text), offsets[-1] + len(line) + 1))
    return text, lines, offsets


def _mark_changes(old, new, old_start, new_start, old_marks, new_marks):
    old_tokens = list(TOKEN.finditer(old))
    new_tokens = list(TOKEN.finditer(new))
    matcher = SequenceMatcher(
        a=[token.group() for token in old_tokens],
        b=[token.group() for token in new_tokens],
        autojunk=False,
    )
    for op, a, b, c, d in matcher.get_opcodes():
        if op != 'equal':
            if a < b:
                old_marks.append([old_start + old_tokens[a].start(), old_start + old_tokens[b - 1].end()])
            if c < d:
                new_marks.append([new_start + new_tokens[c].start(), new_start + new_tokens[d - 1].end()])


def _excerpt(text, anchor, limit=208):
    first = len(text) - len(text.lstrip())
    last = len(text.rstrip())
    if first >= last:
        return [0, last, False, False]
    start = text.index(anchor, first) if anchor else first
    end = last
    if last - start > limit:
        stop = max(text.rfind(mark, start + 75, start + limit) for mark in '。！？')
        end = stop + 1 if stop >= 0 else start + limit
    return [start, end, start > first, end < last]


def prepare(block):
    """Preserve source fields and add alignment, highlight spans, and excerpt bounds."""
    old, old_lines, old_offsets = _source_lines(block['old'])
    new, new_lines, new_offsets = _source_lines(block['new'])
    old_marks, new_marks, rows = [], [], []
    matcher = SequenceMatcher(a=old_lines, b=new_lines, autojunk=False)
    for op, a, b, c, d in matcher.get_opcodes():
        if op != 'equal':
            old_start, new_start = old_offsets[a], new_offsets[c]
            _mark_changes(
                old[old_start:old_offsets[b]], new[new_start:new_offsets[d]],
                old_start, new_start, old_marks, new_marks,
            )
        rows.extend(zip_longest(range(a, b), range(c, d)))
    return {
        **block,
        'diffRows': rows,
        'oldMarks': old_marks,
        'newMarks': new_marks,
        'oldClip': _excerpt(old, block.get('oldAnchor')),
        'newClip': _excerpt(new, block.get('newAnchor')),
    }


def main():
    data = json.load(sys.stdin)
    result = [prepare(block) for block in data] if isinstance(data, list) else prepare(data)
    # Escape less-than characters so the output can go inside HTML's JSON script block.
    print(json.dumps(result, ensure_ascii=False).replace('<', r'\u003c'))


if __name__ == '__main__':
    main()

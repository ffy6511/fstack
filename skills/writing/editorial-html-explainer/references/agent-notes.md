# Choosing a format for notes

For article, bookmark and global notes, keep the examples that made the discussion clear, even in a short synthesis. Choose the format by what the reader needs to understand. A single conclusion may need only a sentence.

| Reader's question | Useful Markdown format |
| --- | --- |
| How do the options, predictions or measurements differ? | A compact table with consistent units and a sentence explaining the decisive difference. |
| How would I call this interface or implement this rule? | A short fenced code example with concrete inputs and the expected output. Label conceptual APIs, pseudocode and illustrative data. |
| What happens next, and what changes after feedback? | A narrow logic diagram in a fenced `text` block. Use arrows and labeled branches to show decisions, retries and stopping conditions. |

Keep each example beside the claim it explains. For instance, when two models fit the same observation, compare their predictions for the next experiment side by side and explain which measurement would distinguish them. Keep live notebook references outside code fences.

Chapter links work inside table cells, including headers. Write `[[#method|方法]]` for a local section or `[[articleA#method|方法]]` for a registered source. Prefer `[[articleA#method\|方法]]` in Markdown tables for compatibility with other readers. Both spellings produce the same link in this reader. Use plain pipes between cells. Confirm the label opens the right chapter and the adjacent cell survives a save and reload on a disposable copy.

When using these formats, check the saved note in the rich reader. Verify that tables render as cells, code retains indentation and diagram branches stay aligned. Check the narrow dock and fullscreen view. Shorten headings, split wide tables or stack diagram steps vertically if needed.

# Global research notes

Treat “帮我们把上述思路整理到一个全局的笔记文件当中” as a request to write and register a standalone Markdown research note. The open HTML may be one source among many. Leave article bodies, sidecars and annotations unchanged unless the user also requested edits there. For “这篇文章对应的笔记”, use [the article workflow](#append-a-conversation-to-full-notes) below.

## Find or create the destination

Run these commands from the skill directory with the reader's usual environment.

```sh
python3 scripts/global_notes.py list --all
python3 scripts/global_notes.py create '数字与物理任务的评测' --folder '研究/评测'
```

1. List first. Inspect titles, virtual folder paths, full file paths, reference keys and the contents of likely matches. Prefer the user's named destination. Reuse a matching global note for a continuing topic unless the user requests a new file. Use the article entries for source discovery only.
2. Run **create** only for a new topic or an explicit new file. Choose a short title describing the research question. For a requested virtual folder use `--folder '研究/评测'`. Omit it to keep the note at the root. For a physical path, use its filename stem as the title and pass `--directory "/absolute/existing/folder"`. Creation registers the file and refuses occupied paths. The default folder is `notes/` beside the library database. Use the returned `refKey` exactly, including any disambiguating suffix. Moving or renaming the note preserves this key and the file path. Deleted notes are excluded from listing and appending. Never create an HTML stub or write directly to SQLite.
3. Read the existing Markdown before writing. Preserve its structure and language. If the point is already covered, add only the change in reasoning or skip a duplicate.

## Write a synthesis and verify

Use the [note format guidance](#choosing-a-format-for-notes) when selecting examples and checking the saved note.

Organize around the shared question. State the current decision or hypothesis, connect the specific findings that support or challenge it, and name an open question or a next experiment when appropriate. Distinguish the user's ideas, evidence and your interpretation. Preserve disagreements and uncertainty. Avoid a transcript or a list of disconnected article summaries.

Use the returned keys in `[[articleA]]`, `[[articleB#method]]` and a standalone `[[articleC@thread-id]]` for an existing annotation. Verify actual chapter and thread IDs in each source. A global note has no implicit source article, so qualify every chapter and annotation. Link another global note with its whole key, e.g. `[[笔记:评测指标]]`. Put links next to the claims they support, outside code. One link generates the backlink. Keep unregistered sources as ordinary Markdown links.

For example, with verified keys and evidence an addition could read

```md
## 控制延迟会改变什么？

我们想区分两种失败。模型可能选错了目标，也可能选对了目标，但执行时状态已经改变。[[articleA#timing]] 解释了第二种情况，[[articleB#metrics]] 提供了检查终态的办法。

下一轮固定任务和初始状态，只改变推理期间环境是否继续运行，分别记录目标选择和最终误差。
```

Write only the addition to a fresh temporary UTF-8 Markdown file. Use a quoted heredoc to preserve literal Markdown. Substitute the real key, temporary file and registered path in these commands.

```sh
python3 scripts/global_notes.py append '笔记:数字与物理任务的评测' --file "$addition"
python3 scripts/serve_comments.py "$registered_path"
```

Check the saved ending and the original prefix. Confirm the entry under **搜索文章 → 笔记** and the expected outgoing links and backlinks under **图谱**. Return the Markdown path and the local editor URL. If another editor has unsaved changes, preserve its draft and reconcile before adding overlapping material.

# Append a conversation to full notes

Use this Agent workflow for requests such as “把刚才的讨论补充到这篇文章对应的笔记里”. The deliverable is an addition at the end of the article’s **全文笔记**. Keep the existing Markdown byte for byte. Leave the article body, layout and scripts untouched. Skip article assembly and the comment resolution pass.

## Find the notebook and plan the addition

1. Identify the working HTML from the user's file, current article or trusted local library entry. Match the full path. For `研究/实验.html`, the notebook is `研究/实验.notes.md`. If given the notebook, use its matching article in the same folder. A standalone share export or a browser-only draft may have different content. Check the [saving modes](comments.md#saving-modes) before assuming a missing file means an empty notebook.
2. Read the existing note, relevant conversation, article passages and embedded threads. Keep the user's language, heading hierarchy and conventions. Append only new information. If the same discussion is already recorded, skip it or add just the new conclusion.
3. Follow the [note format guidance](#choosing-a-format-for-notes) for the reasoning, examples, decisions and unresolved questions. Distinguish claims in the article from the user's ideas and Agent inferences. Choose a short heading when useful. Place each reference next to the point it supports.

## Choose the reference

| What the reader needs | Action |
| --- | --- |
| A section or subsection | Use `[[#midtrain]]` with the actual target ID in the generated directory. Check `#directory nav a[href^="#"]` and the corresponding element. |
| The exact passage, its annotation or an ongoing discussion | Put `[[@c_k8f2m9]]` on its own line with blank lines around it. Use the live **thread ID** from the same article. The embed shows the current passage and replies and supports editing from either view. |
| A conclusion that stands on its own | Write ordinary Markdown. No annotation is needed. |

Use real IDs in the saved note. The examples here are illustrative. Leave the double brackets outside code spans and fences. Use the thread ID even when discussing one specific reply. Keep the user's original replies in their thread. Avoid copying the whole discussion into the note.

For example, a note about an experiment can link to the method and embed the exact passage that prompted a question. Replace both example IDs with verified targets in the current article.

```md
## 下一轮实验要控制什么？

回看 [[#midtrain]] 时，我们提出一个问题。增加训练时长和改变数据配比，分别带来了多少收益？

[[@c_k8f2m9]]

下一步先固定数据配比，比较不同训练时长下的结果。
```

## References to other registered articles

When the conversation draws on another registered article, use its `refKey` from the authenticated library list or pick it in the editor. Use `[[articleA#section-id]]` for a chapter and `[[articleA@thread-id]]` for an embedded thread. Resolve IDs against the target article. Verify the filename and folder for identical titles. Keep the addition in the requested notebook. Reuse existing targets and apply any needed annotation only to the intended source article. Check the outgoing reference and backlink in [the graph](comments.md#cross-article-references-and-graph).

## Reuse or create an article annotation

Read `#editorial-comments-data` with `read_store(html.read_bytes())` from [serve_comments.py](../scripts/serve_comments.py). Match the article text, surrounding context and section. Reuse a suitable live thread, including a plain highlight. Exclude deleted IDs and note-side anchors when targeting HTML passages. Referencing a thread leaves its status, colors, author, tags and favorites intact.

When an exact passage needs a new target, use the reader’s selection toolbar or the operations below. If the user explicitly requires zero HTML writes, use only existing references and ordinary Markdown. A new annotation changes the embedded JSON even though the article body stays untouched.

- Select an exact, unambiguous passage. For a programmatic anchor use `type="text"`, the nearest article or section ID as `sectionId`, the exact rendered `quote` and up to 28 characters of matching `prefix` and `suffix`. Preserve whitespace across inline elements. Omit `source` for article text. Verify the intended occurrence when a quote repeats.
- Use `write_edits(html, edits)` from the same module. Each operation has `action`, thread `id` and UTC ISO timestamp `at` ending in `Z`. Generate unique `c_` thread and `r_` reply IDs. A `reply` object contains `id`, `at`, the Agent's own `author` and Markdown `text`. See the [embedded schema](comments.md#canonical-embedded-json-schema).

| Intent | Operation and additional fields |
| --- | --- |
| Highlight a passage without commentary | `highlight` with a fresh ID, `anchor` and `color` (default `yellow`). |
| Add a short hover definition | `create` with a fresh ID, `anchor`, `status="tooltip"` and one `reply`. |
| Start a discussion on a passage | `create` with a fresh ID, `anchor` and `reply`. |
| Contribute a comment to an existing discussion or highlight | `reply` with the existing thread ID and a new `reply`. This opens a plain highlight for discussion. A tooltip accepts a single definition. |

Only add a comment when it is useful at the passage itself. Never post on the user's behalf or auto-resolve threads during a notebook task. Persist any new targets first. Re-read the store and check the passage and thread IDs before embedding them. On retry, reuse any successful operations.

## Append and verify

Prepare a separate UTF-8 fragment containing just the addition. From the skill directory, set `html` to the absolute working HTML path and `addition` to the fragment path. The server helper checks the current version before saving. Preserve the existing text exactly, including front matter, trailing spaces and line endings. Create a missing notebook on the first nonempty addition.

```sh
python3 - "$html" "$addition" <<'PY'
import json, sys
from pathlib import Path
sys.path.insert(0, "scripts")
from serve_comments import note_request, read_store

html, fragment = map(Path, sys.argv[1:])
read_store(html.read_bytes())
note = html.with_suffix(".notes.md")
base = json.loads(note_request(html, {}))["markdown"]
extra = fragment.read_bytes().decode("utf-8").strip("\r\n")
if not extra.strip() or fragment.resolve() == note.resolve():
    raise SystemExit("Expected a separate, nonempty addition")
nl = "\r\n" if "\r\n" in base else "\n"
extra = extra.replace("\r\n", "\n").replace("\n", nl)
tail = base.rstrip("\r\n")
if tail == extra or tail.endswith(nl + extra):
    raise SystemExit("Already appended")
gap = "" if not base or base.endswith(nl * 2) else nl if base.endswith(nl) else nl * 2
updated = base + gap + extra + nl
note_request(html, {"base": base, "markdown": updated})
assert note.read_bytes() == updated.encode("utf-8")
print(note)
PY
```

If another edit lands during the save, read the latest version, reconcile the addition and retry only what is missing. Preserve any unsaved browser draft before refreshing. Never force a stale write or reserialize the old note through the rich editor.

Confirm that the original bytes are an exact prefix, the addition appears once and every new reference resolves. Check that a chapter link navigates to the intended heading and a thread embed displays the intended passage. Report the notebook path, what was appended and any highlights or replies created. If the reader already has the article open, refresh after pending edits have saved.

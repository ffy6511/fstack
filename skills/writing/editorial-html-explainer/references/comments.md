# Select-and-Comment Threads (Quiet-Style) & Agent Feedback Loop

Every page built from [../assets/scaffold.html](../assets/scaffold.html) uses a shared Quiet-style annotation & comment-thread system (`assets/comments.css` + `assets/comments.js`) so the reader can select any passage, leave questions or revision requests in multi-turn threads, save back to the HTML file, and ask an Agent: **"阅读这个 html 中的评论并反馈"**.

---

## Reader Interaction (Quiet.md Parity)

With no article text selected, `N` toggles **全文笔记**. With article text selected, `N` opens the inline comment composer and keeps the current panel in place. Use `T` to toggle **目录** and `H` to toggle **高亮与批注**. Opening the notebook with `N` keeps keyboard focus on the article. Click inside to start typing. These single-letter shortcuts stay inactive in input fields and editors.

1. **划词评论 (Select to comment)**
   - Selecting text inside `<main>` opens a toolbar with five overlapping color dots, **☆**, **复制** (`C`), **注解** (`A`, article only) and **评论** (`N`). Hover or focus the dots to expand them leftward. Touch screens show the expanded palette.
   - Click a dot or press `1–5` for yellow, green, blue, pink or purple. Select the same passage again to change its color. Click its mark to jump to the sidebar and choose **添加批注** to start a discussion.
   - Clicking `评论` or pressing `N` on selected article text (also `⌘⌥M` / `Ctrl+Alt+M`) focuses a floating composer above the marked selection, or below it when space is tight. Press ⌘Enter or Ctrl+Enter to submit and release focus. Enter starts a paragraph and Shift+Enter inserts a line break. Escape cancels and removes the draft highlight. The active dock stays in place throughout.
   - **注解** or `A` opens a short definition above the selected article text. Save with ⌘Enter or Ctrl+Enter and cancel with Esc. Hover or focus the dotted text to read it. Click the mark or its preview’s edit button to revise it in place. On touch, tap the mark to preview it. Confirm deletion inline. A tooltip can coexist with a highlight or discussion on the same words. Tooltips are included in **高亮与批注** exports and excluded from questions sent to the Agent.
   - Clicking `复制` or pressing `C` copies the selected text to the clipboard with instant confirmation.
   - Existing page-wide threads remain readable. Use **全文笔记** immediately to the right of **高亮与批注** for new document-wide notes. With no selection, `⌘⌥M` opens this notebook.
2. **Inline Highlights & Bidirectional Jump**
   - Open threads highlight their anchored words in `<main>` with `<mark class="ed-hl" data-comment-id="…" data-status="open">`.
   - Solved threads keep a quiet dashed underline (`data-status="solved"`).
   - Hover or focus a mark to read its inline annotation, discussion or highlighted text. Render annotations and replies with the drawer’s Markdown renderer and styles. Show a highlight without a comment as the literal passage. The preview fits short text and caps its height to the available space. Scroll inside it to read the full text and each reply in order. Use the pencil to edit a comment in place. In a discussion each reply has its own pencil. Keep the author and dock unchanged. Save with ⌘Enter or Ctrl+Enter. Escape cancels the edit or dismisses the preview.
   - Clicking a regular highlight or comment opens the docked **高亮与批注** pane and focuses that thread; clicking a thread's quote jumps smoothly to `<mark>` and flashes it.
   - If the anchored text was later rewritten or deleted by an Agent, the thread stays intact and displays `原文已删除「…」`.
3. **Thread Lifecycle**
   - Comments and replies use rich Markdown without a toolbar. Type Markdown or use formatting shortcuts while composing or editing in the drawer, popover or an embedded thread. Save Markdown in the existing reply text and render it on display. Keep headings in embedded comments out of the notebook outline.
   - Multi-turn replies (`回复` button per thread), `解决 ✓` / `重新打开`, `删除`, and status filters (`全部` / `高亮` / `未解决` / `已解决`).
   - Open **设置** in the top bar and choose **右侧** or **底部** under **侧栏布局**. Drag the left or top edge or focus the divider and use the arrow keys. Annotations and full notes share this position and remember the two sizes independently. The same browser profile shares the dock preferences, both theme choices and explicit left directory visibility across review URLs. Keep the author, article data, notes and access token out of preference cookies.
   - Click **删除** once to show **确认** on that button. Click again to delete. Escape or a click elsewhere cancels the confirmation.
   - **⌘Z** undoes and **⇧⌘Z** redoes the last local highlight, color, favorite, thread tag, comment, reply, status change or deletion. Ctrl works in place of ⌘. Text fields keep native undo. New edits clear redo. The two stacks retain up to 100 edits and reset on reload or receipt of external thread changes. Changes made through undo and redo follow the active saving mode.
   - Replies authored by an Agent (`Antigravity`, `Claude`, `Codex`, `Gemini`, `GPT`, `Agent`, `Assistant`) automatically receive an accent wash and `· Agent` tag.
4. **Saving & Agent Handoff**
   - Through the skill’s local review URL, creating or recoloring a highlight, sending a comment or reply, solving, reopening, or deleting a thread automatically updates the original HTML. Unsent text stays in the composer.
   - Directly opening the file keeps the manual **保存到 HTML** action.
   - Clicking **复制给 Agent** copies a structured Markdown handoff of all open threads for instant pasting.

---

## Saving modes

**Local review URL (default).** Launch [the server](../scripts/serve_comments.py) as described in [SKILL.md](../SKILL.md#open-with-comment-autosave). All articles share one loopback server on port `56171`. A single library secret and the resolved file path determine each private URL. Launching another article reuses the running service. Moving the file or replacing the registry changes its URL. Keep the listener on loopback. The script checks the host, origin, and token on writes. The document’s only companion file is its Markdown notebook.

- The page sends ordered edits to `POST /comments`. The server reads the latest HTML from disk, applies the edits by thread and reply ID, and replaces only the JSON inside `#editorial-comments-data`. This preserves external prose edits, Agent replies, Mermaid sources, and review decisions. Review cards keep their own [save workflow](review-mode.md).
- Wait for **高亮与批注已写入原文件** before closing the page or handing off to an Agent. Pending changes use per-tab `sessionStorage` when available. On failure the drawer offers **重试保存**. The same tab retries on reload and every minute. If the server has stopped, leave the tab open and relaunch any article in the same library. Retry the pending saves in the original tab.
- The server stays available when idle. Refresh the same tab to load changes to the article, shared assets or Python request handlers. A process restart retains the same URLs. For an older generated page, use the latest scaffold and shared asset references, preserving the article, navigation targets and embedded JSON, before launching autosave. Undo can remove a reply by ID, clear a color, or restore a deleted thread with its original ID.

**Direct file access.** Opening the file directly with its linked assets or via an ordinary static host uses guarded `localStorage` and sends no comment requests. **保存到 HTML** builds a clean standalone document, removes temporary highlights, restores Mermaid sources, and updates the embedded JSON. The File System Access API prompts for a destination and reuses the handle in this tab. If unavailable, the page downloads an updated copy. The Agent needs the saved file or the copied Markdown.

## Private access with Tailscale Serve

Keep the standard preview running on `127.0.0.1:56171`. Check `tailscale status --json` for the connected Mac’s `Self.DNSName` (strip the final dot) and `User[Self.UserID].LoginName`. Check `tailscale serve status` for an existing HTTPS route before enabling access. Keep personal values outside the skill.

1. With explicit authorization, save a private `tailscale.json` beside `library.sqlite3` (mode 0600) with fields `host` and `login` set to those exact values. Unconfigured libraries and disposable ports stay local.
2. Run `tailscale serve --bg 56171`. Use [Serve](https://tailscale.com/docs/features/tailscale-serve) for private access only. Retain the exact host, Serve identity and same-origin POST checks. Leave Funnel disabled.
3. Connect a device signed in with the same account to Tailscale. Open the printed HTTPS root in Safari for the shared library. The Mac must be awake with both services running. If an HTTP proxy intercepts the connection, route the exact Serve hostname directly. Check the root, all tabs, a chapter, a global note, the reading position and the original loopback URL. Use a disposable library for edit tests.
4. To withdraw this dedicated route, run `tailscale serve --https=443 off` and remove the private configuration. Check Serve status afterwards.

A phone starts with the bottom dock unless a layout has been saved. Tap an annotation to preview it, then choose **打开批注** for the full thread. The browser keeps layout preferences locally. The server shares reading positions, annotations and saved Markdown across devices.

## Local library and reading position

**Bookmarks.** Use **书签** for external URLs. Pasting a public URL requests a title suggestion from the local service. Manual edits take priority. Bookmarks have their own folder tree and use the same reading states as articles. Use **···** to edit titles and folders and the list status button to toggle 待读 / 已读. The local reader embeds the original site and keeps **打开原文** visible. Do not proxy third-party HTML into the trusted reader origin. A bookmark has its own Markdown path in the registry, distinct from global notes. Its file is created only on the first notebook open. Use the notebook picker to edit it beside another document. The external page has no local annotation store or article directory.

The server registers trusted files by resolved path in `$XDG_DATA_HOME/editorial-html-explainer/library.sqlite3` (default `~/.local/share/editorial-html-explainer/library.sqlite3`). It stores title, path, last open time and reading position. No background directory scan runs. The library is shared across local preview sessions for this OS user. Treat review URLs as private access to the registered library.

- Press **⌘P** or **Ctrl+P** for **文章 / 书签 / 笔记 / 收藏 / 图谱**. Each of the first three views has its own nested folders. The registry imports existing categories as folders and keeps physical paths unchanged. Use the folder icon for a new folder and **＋** on a folder for a child. Drag rows or whole folders into a folder or to the footer for the root. On touch screens drag only by the grip. The **···** editor lets you choose a parent, rename a folder or delete an empty folder.
- Use **笔记 → ···** to rename a global note or select **删除 → 确认**. **已删除** restores the saved entry. Keys, disk names, Markdown and cursor positions stay intact. When deleting a folder that once contained removed notes, those notes inherit its parent.
- In **文章**, use **···** to set the display name or move an article. Removing an entry hides it and its favorites without changing either file. Launching or registering that file again restores the entry.
- In the article or rich Markdown, select text and press **☆** to favorite a new yellow highlight or toggle an existing thread. The hover preview and thread cards offer the same star. Removing the star keeps the passage, color, tags and replies. Deleting a thread removes its favorite. Undo restores both.
- **收藏** lists starred threads by most recent star. Filter by keywords, color or **#标签**. Multiple active tags must all match the starred thread. Folder membership is independent. Click the passage or its source to jump, or ⌘/Ctrl-click to open another tab. Edit the original reply, color, status or tags directly on its card. The server scopes edits by document token and thread ID. Returning to an open article refreshes changed threads when no saves are pending.
- Thread metadata lives in the embedded JSON. `favoritedAt` is an optional UTC timestamp. `tags` is an optional list of strings. Markdown selections use `anchor.source = "note"` with quote, offset and surrounding text. The [rich editor](../scripts/notes/annotations.js) renders them as decorations. The Markdown remains clean. Keep the HTML with its matching notebook for navigation.

- **搜索文章** loads the current list via authenticated `POST /library`. Filter by title, filename or folder. Click to navigate in place, ⌘/Ctrl-click for another tab. Arrow keys select a result, Enter opens it and Escape closes search. Missing files are hidden. The browser never supplies a filesystem path to open. Standalone exports omit the temporary results and links.
- `POST /position` reads or saves the current article's section, block and relative location. If the block disappears, the reader falls back to page progress. Direct chapter links open at the specified anchor. Standalone pages use browser storage keyed by pathname when available and omit the local library.

## Global notes

Use **搜索文章 → 笔记 → 新建笔记** to create an independent Markdown document. Leave the directory blank for the library's notes folder or specify an existing absolute directory. Select a note from an article to edit it in the current dock. Use ⌘/Ctrl-click for the independent page. The editor saves directly to that registered file. In either type of notebook, type `[[` to choose articles or global notes. Global notes accept whole-document links by key, such as `[[笔记:研究方向]]`. Use article keys for chapters and annotations. In **图谱**, diamonds represent global notes and circles represent articles.

For Agent requests to organize a discussion across sources, use [Global research notes](agent-notes.md#global-research-notes).

## Notebook switching

From any article, use **切换笔记** in the notebook toolbar to browse **全局笔记 / 文章笔记 / 书签笔记**. Each group uses the corresponding library tree and shares its folder collapse state. The picker shows branches containing notes and leaves folder management in **搜索文章**. Search by title, virtual folder or file path to reveal the matching branches. Clearing the query restores the previous folds. Open the result in the existing editor pane, keeping the reading page in place. **返回当前文章笔记** goes directly to the host article’s own Markdown. **全屏显示** enlarges the editor. Use **退出全屏** or Esc to restore the previous layout.

The preview service stores each notebook’s scroll position, caret or selection and editing mode in the registry’s SQLite table `note_positions`, keyed by the Markdown path. Opening the same note from another browser on this computer restores the view. The first open imports an older browser position if the database has none. Direct file and standalone copies use browser storage. The choice of which notebook is open stays local to each tab. With the notebook open, internal article navigation replaces the reading surface in place. The editor, selection, history and Markdown destination remain attached while the new page loads. Article scripts should bind to their own elements. Use window.editorialPage.listen for page-scoped window or document listeners. The return button now targets the newly displayed article. An explicit notebook or backlink destination opens that notebook.

The selected document owns the Markdown file, download, draft key and relative references. Wait for writes before switching. A save conflict keeps the current editor and draft available. A global note uses qualified article references. Article export always uses the host’s own sidecar. For Agent edits, distinguish “当前文章的笔记” from the separately selected notebook and confirm its displayed name and registry path before writing.

## Full notes

When a user asks an Agent to add a conversation or explanation to **全文笔记**, use [Append a conversation to full notes](agent-notes.md). This workflow preserves the existing Markdown and links to article sections and live threads.

**全文笔记** opens a rich Markdown editor with one compact toolbar. Download and Close stay at the right end of the row. Format controls move into **更多** as the available width shrinks. Select text to format it, expand the overflow menu for more commands, or switch to Markdown source at the bottom. In the rich editor, click a web link to open it in a new tab. Drag across the text to select it. Images use URLs. The Markdown download button exports the current draft. Notes stay out of thread counts and Agent handoffs.

- Three nonempty headings reveal a compact outline on the right edge of the note, in both rich text and source mode. Hover or focus the markers to see labels. Selecting a heading scrolls just the note. The outline follows edits, scroll and dock resizing.
- The local server handles reads and writes through the same authenticated session at `POST /notes`. It derives `<stem>.notes.md` from the HTML path and creates it on the first nonempty edit. Opening an existing note leaves its bytes untouched. Wait for **已保存** before closing.
- The browser caches pending edits locally. Use **重试保存** after a failed write. If the disk copy changed elsewhere, download the draft, check the download, then refresh to read the disk copy and merge your edits. Download pending edits before moving to a new server URL.
- On a standalone page, notes stay in browser storage. Download Markdown to keep a separate file.
- To rebuild the shared notebook bundle after changing [editor.js](../scripts/notes/editor.js), [markdown.js](../scripts/notes/markdown.js) or related modules, run `npm install && npm run build` inside `scripts/notes`. Refresh the preview to use the new bundle. The scaffold loads it before `assets/comments.js`. Use **设置 → 导出独立 HTML** for sharing. Both export checkboxes start unchecked. **高亮与批注** includes article threads. **全文笔记** embeds the current Markdown, replacing private `[[@…]]` references with a short notice when annotations are excluded. Select both to include annotations anchored in the note and keep live references. The exported copy embeds the shared reader assets and retains external services and CDN links. The original HTML and Markdown sidecar stay untouched. Reading and serving the HTML require no Node installation.

### Article references in notes

Type `[[` in the rich editor or Markdown source to see the two reference types. Filter by typing, use the arrow keys to select a suggestion and press Enter or Tab to insert it. Escape dismisses the list.

- `[[#` searches the current article’s sections and subsections. The editor shows a title and saves its stable target, for example `[[#midtrain]]`. Clicking the title scrolls the article with the note pane open.
- `[[@` searches passages and replies, including highlights without comments. The rich editor always embeds the thread. Source mode stores only `[[@thread-id]]`. Multiple references to the same thread share one record. Use **编辑** and **保存** to update an existing reply in either view, or add a reply, change the highlight color, or resolve and reopen a discussion. **定位原文** jumps to the passage.
- Removing a reference leaves the original annotation intact. Deleting the thread in **高亮与批注** leaves a visible missing-reference message in notes. Undoing deletion restores the embed. For edits to existing replies, the server checks the previous text before applying `editReply` and preserves the reply ID, author and date.

### Cross-article references and graph

On the preview server, type `[[` in full notes and search registered articles by title or filename. Pick one to choose its chapters or annotations. Direct forms include `[[articleA#methods]]` and `[[articleA@c_123]]`. In an article notebook an empty article name keeps the reference local. In a global note always specify the source article. Use the article key returned by the registry for same-name files. Check the path in the picker. A remote edit belongs to the target article. Removing a reference keeps the target intact.

Open **搜索文章 → 图谱** to inspect the direction of saved notebook references. Select a node to see incoming and outgoing links. Click an outgoing link to visit the target or a backlink to find the citation in the source notebook. Edges join distinct registered documents, including article-to-note, note-to-article and note-to-note references. The registry excludes hidden and missing files. Standalone exports leave remote content private.

## Canonical Embedded JSON Schema

All persisted comments live inside one `<script>` block near the bottom of `<body>`:

```html
<script id="editorial-comments-data" type="application/json">
{
  "version": 1,
  "updatedAt": "2026-12-17T22:15:00.000Z",
  "threads": [
    {
      "id": "c_k8f2m9",
      "status": "open",
      "anchor": {
        "type": "text",
        "sectionId": "sec-roadmap",
        "quote": "完全不需要先做模型训练",
        "prefix": "Phase 1（主线，纯 Training-Free）：",
        "suffix": "。OpenRUA 与 StreamRUA 已证明"
      },
      "replies": [
        {
          "id": "r_1a2b3c",
          "author": "zhuo",
          "at": "2026-12-17T22:14:20.000Z",
          "text": "如果后面要投稿，纯框架不训练会不会被审稿人质疑？"
        }
      ],
      "solvedBy": null,
      "solvedAt": null,
      "updatedAt": "2026-12-17T22:14:20.000Z"
    }
  ],
  "deletedIds": []
}
</script>
```

| Field | Meaning |
| --- | --- |
| `id` | Unique thread id (`c_…`) |
| `status` | `"highlight"` for a color mark with empty `replies`, `"open"` after its first comment, `"solved"`, or `"tooltip"` for an article definition with exactly one editable reply |
| `color` | Optional. Preserve `yellow`, `green`, `blue`, `pink` or `purple` across replies and status changes. |
| `favoritedAt` | UTC timestamp for a starred thread. Absent for an ordinary highlight or discussion. |
| `tags` | Optional array of thread tags. The article folder lives in the registry. |
| `anchor.source` | `"note"` for a rich Markdown passage. Absent for article text. |
| `anchor.offset` / `sectionTitle` | Optional note text offset and human-readable source heading. |
| `anchor.type` | `"text"` (inline selection) or `"page"` (全文评论) |
| `anchor.sectionId` | Nearest `<section id>` / `<article id>` for scoped resilient re-anchoring |
| `anchor.quote` / `prefix` / `suffix` | Exact selected text + up to 28 chars of surrounding context |
| `replies[]` | Ordered `{id, author, at, text}` entries (`text` supports inline `**bold**`, `` `code` ``, `[label](https://…)`, and `\n`) |
| `deletedIds` | Tombstone list preventing deleted threads from resurrecting during `localStorage` merge |

---

## Agent Workflow: `"阅读这个 html 中的评论并反馈"`

If the requested destination is the notebook, follow [the append workflow](agent-notes.md) even when the source is a comment thread. Leave unrelated open comments alone.

When the user asks you to read comments in an HTML explainer and respond (or address their annotations):

1. **Read `#editorial-comments-data`** from the target `.html` file (use `read_file` or a small read-only script to extract `<script id="editorial-comments-data">`).
2. **Filter for `status === "open"` threads** (skip plain highlights and solved threads unless explicitly requested).
3. **For each open thread**:
   - Inspect `anchor.sectionId`, `anchor.quote`, and every reply in `replies` to understand the full conversation.
   - If the comment asks for a **document edit** (clarification, correction, expansion, restructure), apply the minimal clean edit in `<main>` directly via `edit_file`.
   - Append your reply to `thread.replies` with a new `r_…` id, your own `author` name (e.g. `"Antigravity"`, `"Claude"`, `"Codex"`), current ISO-8601 `at`, and a concise, helpful `text`.
   - Update `thread.updatedAt` and top-level `updatedAt` to the new ISO-8601 timestamp (**critical**: the browser merge compares `updatedAt` so your Agent reply and status immediately surface on page reload!).
   - **Solve vs. Leave Open**:
     - If you fulfilled the requested edit cleanly → set `"status": "solved"`, `"solvedBy": "<YourName>"`, `"solvedAt": "<ISO>"`.
     - If the comment asked an open design question or awaits the user's decision → reply clearly and **leave `"status": "open"`** (never auto-solve unanswered decisions or delete user comments).
4. **Escape `<` as `\u003c`** inside the JSON payload (never put a raw closing script tag inside `<script>`).
5. **Report to the user**: list which threads you replied to, what prose/diagram changes you made, which threads were solved vs. left open, and remind them to **refresh the browser tab** to see your inline replies in the thread drawer.

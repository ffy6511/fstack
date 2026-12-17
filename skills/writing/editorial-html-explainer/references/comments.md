# Select-and-Comment Threads (Quiet-Style) & Agent Feedback Loop

Every page built from [../assets/scaffold.html](../assets/scaffold.html) embeds a Quiet-style inline annotation & comment-thread system (`assets/comments.css` + `assets/comments.js`) so the reader can select any passage, leave questions or revision requests in multi-turn threads, save back to the HTML file, and ask an Agent: **"阅读这个 html 中的评论并反馈"**.

---

## Reader Interaction (Quiet.md Parity)

1. **划词评论 (Select to comment)**
   - Selecting any text inside `<main>` pops up a compact dark bar with two actions: **复制** (`C`) and **评论** (`N`).
   - Clicking `评论` or pressing `N` (or `⌘⌥M` / `Ctrl+Alt+M`) smoothly opens the **docked right-side comment pane** (shifting the main article left on viewports `>= 1080px` instead of covering prose with a floating modal), highlights the selected passage inline, and focuses the draft composer at the top of the right pane.
   - Clicking `复制` or pressing `C` copies the selected text to the clipboard with instant confirmation.
   - Also supports **全文评论** (`+ 全文评论` in the comment pane header, or `⌘⌥M` with no selection).
2. **Inline Highlights & Bidirectional Jump**
   - Open threads highlight their anchored words in `<main>` with `<mark class="ed-hl" data-comment-id="…" data-status="open">`.
   - Solved threads keep a quiet dashed underline (`data-status="solved"`).
   - Clicking a `<mark>` opens the right-side slide-over **批注与评论** drawer and focuses that thread; clicking a thread's quote jumps smoothly to `<mark>` and flashes it.
   - If the anchored text was later rewritten or deleted by an Agent, the thread stays intact and displays `原文已删除「…」`.
3. **Thread Lifecycle**
   - Multi-turn replies (`回复` button per thread), `解决 ✓` / `重新打开`, `删除`, and status filters (`未解决` / `已解决` / `全部`).
   - Replies authored by an Agent (`Antigravity`, `Claude`, `Codex`, `Gemini`, `GPT`, `Agent`, `Assistant`) automatically receive an accent wash and `· Agent` tag.
4. **Saving & Agent Handoff**
   - All edits auto-persist to guarded `localStorage` immediately.
   - Clicking **保存到 HTML** writes the clean HTML (unwrapping transient `<mark>` tags, restoring clean `pre.mermaid` source from `data-mermaid-src`, and updating `<script id="editorial-comments-data">`) directly back to disk via File System Access API (`showSaveFilePicker`, caching the handle so subsequent saves overwrite in 1 click) with automatic `<a download>` fallback.
   - Clicking **复制给 Agent** copies a structured Markdown handoff of all open threads for instant pasting.

---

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
| `status` | `"open"` or `"solved"` |
| `anchor.type` | `"text"` (inline selection) or `"page"` (全文评论) |
| `anchor.sectionId` | Nearest `<section id>` / `<article id>` for scoped resilient re-anchoring |
| `anchor.quote` / `prefix` / `suffix` | Exact selected text + up to 28 chars of surrounding context |
| `replies[]` | Ordered `{id, author, at, text}` entries (`text` supports inline `**bold**`, `` `code` ``, `[label](https://…)`, and `\n`) |
| `deletedIds` | Tombstone list preventing deleted threads from resurrecting during `localStorage` merge |

---

## Agent Workflow: `"阅读这个 html 中的评论并反馈"`

When the user asks you to read comments in an HTML explainer and respond (or address their annotations):

1. **Read `#editorial-comments-data`** from the target `.html` file (use `read_file` or a small read-only script to extract `<script id="editorial-comments-data">`).
2. **Filter for `status === "open"` threads** (skip already solved threads unless the user specifically mentions one).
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

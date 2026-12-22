---
name: editorial-html-explainer
description: >
  Write a self-contained long-form visual HTML explainer (scrollable article,
  not slides) in the Agentero paper-html-explainer editorial print language:
  open paper, hairline hierarchy, serif/sans/math/Maple Mono CN typography,
  switchable Minimal / Claude / Nature presets (light & dark + Agentero host
  sync), interactive editorial components (Hero, TL;DR, Triad, KPI strip,
  margin callouts, pipeline, stepper, equation inspector, booktabs tables,
  bars, SVG plots, figures/lightbox, glossary tooltips), Mermaid 11 click-to-zoom
  diagrams, highlight.js code, and five-color highlights and Quiet-style comment threads that
  auto-save to the original HTML via a loopback server for Agent feedback ("阅读这个 html 中的评论并反馈").
  Includes a separate rich Markdown notebook saved beside the article, a searchable local library and per-file reading positions.
  Also covers review mode (decision cards + editable draft) and side-by-side text diff.
  Invoke with /editorial-html-explainer. Manual only — do not auto-run on
  generic "write HTML" or architecture-review requests.
disable-model-invocation: true
---

# Editorial HTML Explainer

One self-contained `.html`. Visual first, open-paper editorial print aesthetic, sparse prose. Copy the scaffold and inline the annotation styles, notebook bundle and annotation script. Keep the supplied reading controls.

## Workflow

1. **Identify the job**:
   - **Explain (default)** → build a visual HTML explainer from [assets/scaffold.html](assets/scaffold.html).
   - **Comment Feedback (`阅读这个 html 中的评论并反馈`)** → read [references/comments.md](references/comments.md), parse `<script id="editorial-comments-data">` in the user's HTML file, address open threads, write replies/status directly back into `#editorial-comments-data`, and tell the user to refresh.
   - **拍板 / 审批 (Review mode)** → read [references/review-mode.md](references/review-mode.md) and use its decision-card spine.
2. **Collect ground truth**: topic, audience, language (match `html lang` to the user), output path. If explaining a codebase or paper, read the real source files first — never invent snippets or metrics.
3. **Read the references you need**:
   - [references/style.md](references/style.md) — editorial print tokens, typography, `minimal` / `claude` / `nature` presets (light & dark), layout, sticky topbar, resizable dock.
   - [references/components.md](references/components.md) — full component catalog ported from `paper-html-explainer` (Hero, TL;DR, Triad, KPI strip, Callouts, Compare, Pipeline, Stepper, Equation Inspector, Tabs, Booktabs Tables, Bars, SVG Plots, Figures/Lightbox, Glossary Tooltips, Details, Critique, BibTeX).
   - [references/diagrams.md](references/diagrams.md) — Mermaid 11 click-to-zoom diagrams + hand-built mass/stack/state-row patterns.
   - [references/comments.md](references/comments.md) — Quiet-style select-and-comment thread system & Agent feedback loop.
   - [references/text-diff.md](references/text-diff.md) — side-by-side text diff for before/after prose comparisons.
4. **Assemble the standalone HTML**:
   - Start from [assets/scaffold.html](assets/scaffold.html).
   - Inline [assets/comments.css](assets/comments.css) at the `/* === INLINE assets/comments.css HERE === */` marker. At the script marker before `</body>`, inline [assets/notes.min.js](assets/notes.min.js) followed by [assets/comments.js](assets/comments.js) in separate script elements. Insert each file verbatim with a literal replacement or callback to preserve dollar signs in the bundled code.
   - Keep `<script id="editorial-comments-data" type="application/json">` in place so the user can select text, comment in threads, save back to the HTML file, and ask any Agent to read and reply.
   - Wire section and article IDs to `#directory nav`. Keep the article and footer in `.pe-reading`. Keep `#index-open`, `#comments-toggle` and `#notes-toggle` adjacent in that order. Contents, annotations and full notes share a draggable dock. Use one top-right settings list for dock position and light/dark mode. Default to the right and allow switching to the full-width bottom dock. Keep the shared preference store in the scaffold. Local previews in the same browser profile remember the palette, light/dark mode, dock position, right width and bottom height across articles and ports. Keep notes, threads and reading position specific to each article. Leave the library control and reading restoration in the inline comment runtime.
5. **Run the QA checklist below**, then launch the review URL as described below. Give the user the live review link for commenting and the absolute path to the standalone file.

Default output: a path the user named; else next to the topic files, not inside an unrelated repo.

## Open with comment autosave

Use [scripts/serve_comments.py](scripts/serve_comments.py) by default for both explainers and review pages. Run from this skill directory with `html` set to the absolute path of the finished file. The script uses Python 3.9+ and the standard library, starts a background server, and prints a private loopback URL. On macOS:

```sh
url="$(python3 scripts/serve_comments.py "$html")" && printf '%s\n' "$url" && open "$url"
```

On other systems open the printed URL in the default browser. Do not use a static server. Use only trusted HTML with the current inline comment assets. If serving fails, fix missing assets or invalid comment JSON first. If Python or loopback is unavailable, open the standalone file and describe manual saving.

Launching a finished article registers its absolute path and title in the local library. To add a trusted, compatible article without opening it, run `python3 scripts/serve_comments.py --register "$html"`. Use a temporary `XDG_DATA_HOME` for disposable QA servers. The library is shared across folders and preview ports. Only register finished, trusted files. The search button lets the reader switch documents without starting another server.

While the page is open it keeps the server alive. After 30 minutes without requests the server exits. Run the command again to reopen the document with autosave. Opening the file directly uses the standalone fallback. See [comment persistence](references/comments.md#saving-modes) for failure recovery and the boundary with review decisions.

## Hard rules

- **Single self-contained `.html` file.** Core editorial layout, all components, 3 theme presets (`minimal`, `claude`, `nature` × light/dark), and select-and-comment threads are pure inline CSS/JS (zero Tailwind CDN needed, degrades cleanly offline). Load Mermaid 11 ESM + highlight.js 11 only when diagrams/code are used; always keep `data-mermaid-src` backup so saving comments back to HTML never corrupts Mermaid blocks.
- **Open paper + hairline hierarchy** (from `paper-html-explainer`): set content directly on `--paper` separated by `1px` hairlines (`--hair` inside sections, `1px solid var(--ink)` between top-level sections). Do not wrap every paragraph in heavy bordered cards or neon gradients.
- **Three switchable presets + Light/Dark + Agentero host sync**: keep the single `#preset-toggle` button and dropdown list (`minimal`, `claude`, `nature`), `#settings-toggle` and `#settings-list` with layout and light/dark choices, and the `agentero:theme` postMessage bridge intact.
- **Highlights and comments**: always include `#comments-toggle`, `#editorial-comments-data`, `comments.css`, and `comments.js` so the reader can select text in `<main>` to highlight (hover the five dots or press `1–5`), copy (`C`) or comment (`N`), build multi-turn threads in the docked pane, solve/reopen, save back to HTML, or copy Markdown for an Agent.
- **Code**: local **Maple Mono CN** stack (`--mono`); every highlighted block uses `<figure class="code-block"><figcaption>…</figcaption><pre><code class="language-…">`. Never let highlight.js touch `pre.mermaid` or `.text-diff`.
- **Never write a literal closing script tag inside a `<script>` block** (even in comments or JSON) — escape `<` as `\u003c` inside JSON data blocks.
- **Diagrams**: mix Mermaid (`flowchart` / `sequenceDiagram` inside `.diagram-box` with click-to-zoom lightbox) and hand-built visuals (`.pe-pipeline`, `.pe-stepper`, `.pe-svg-card`, `.mass-grid`, `.stack-bands`, `.state-row`). Quote Mermaid labels containing `()`, `/`, or `:`.
- **Open the local review URL after writing.** Keep the standalone manual save and download paths intact.

## Do not

- Produce a slide deck (different skill).
- Use architecture-review nouns unless the user asked for an architecture review — then follow [diagrams.md § Architecture review](references/diagrams.md#architecture-review).
- Put GitHub issue numbers (`#12`) on reader-facing pages.
- Drop the 3 theme presets, the comment thread system, or the Mermaid click-to-zoom lightbox.

## After write (QA)

Verify and fix any failures in the same turn before opening:

- Every `<nav>` anchor matches a real `id` on `<section>` or `<article>`.
- All 3 theme presets (`minimal`, `claude`, `nature`) and light/dark toggle switch tokens cleanly (`--paper`, `--ink`, `--brand-color`, `--emphasis`, `--wash`), and dark mode re-renders Mermaid diagrams cleanly with legible text.
- Each `pre.mermaid` renders cleanly with zero “Syntax error in text”, retains `data-mermaid-src`, and opens the fullscreen zoom lightbox on click (`Esc` / `+/-` / `0`).
- Selecting text opens the floating toolbar. The color dots expand left on hover or focus. Keys `1–5` mark the selection yellow, green, blue, pink or purple. Plain highlights stay out of the open-comment count.
- Hover or focus a highlight and a comment. Preview text stops at four lines with an ellipsis. Clicking the mark opens its thread. Inline links inherit the surrounding text size, including in margin notes.
- On a disposable copy, format text in **全文笔记**, switch to Markdown source and check the sibling `<stem>.notes.md` after saving and reloading. Keep format controls, download and close on one row with no title. Check overflow under 更多 at narrow widths. With three headings, check the right-edge note outline in both modes. Hover to reveal the titles and jump within the note without moving the article. Check `[[#` chapter jumps and `[[@` live annotations in notes. Keep the shared thread in the comment JSON and only its reference in Markdown. Opening the pane alone leaves the file system unchanged.
- The directory, annotations and full notes open on the right by default. Switch any pane to the bottom, check that it spans the viewport and that the article footer can scroll above it. The palette opens all three presets. Settings offers **侧栏布局** and **明暗主题** with the current choices selected. Escape closes only the active list.
- Drag the divider in each pane. Check that position and both size ratios persist when switching panes or reloading. Open another article on a different review port in the same browser profile. Check all five preferences on first load and when returning to the first tab after a change. Check Left/Right on the right and Up/Down at the bottom, including both size limits. Midway through the article, keep the same text or figure at its screen height when opening, resizing or closing the pane. Check again after scrolling with the pane open.
- Use ⌘Z and ⇧⌘Z to undo and redo annotations, including replies, colors, status changes and deletions. Leave native editing shortcuts intact inside text fields. Check that 删除 changes to 确认 in place, Escape or clicking elsewhere cancels, and a second click deletes without a modal. Check the saved result on a disposable copy after reload.
- On a disposable copy, select a passage and click 评论 or press N. The floating composer follows the passage. Check Markdown formatting in new comments, replies and embeds without any comment toolbar. ⌘Enter saves and releases focus. Escape cancels without saving. Keep the current pane and reading position unchanged in each case.
- Creating a comment wraps `<mark class="ed-hl">`, renders the thread in the drawer, supports replies & solve/reopen, and `EditorialComments.buildCleanHtml()` produces clean HTML with updated `#editorial-comments-data` and unwrapped text / restored Mermaid source.
- Check two registered files in different folders. Open **搜索文章**, filter by title or path, follow a result in the same tab and use ⌘/Ctrl-click for a new tab. Each article should resume independently after switching files or restarting the server. An explicit chapter link takes priority on initial navigation.
- The local review URL enables automatic comment writes without a file picker. Test writes on a disposable copy only. A direct `file://` open still offers **保存到 HTML**.
- Highlight.js touches only `pre code[class*='language-']` (never `pre.mermaid` or `.text-diff`); code blocks escape `<` / `>`.
- Review mode (when used): all items render, radio updates progress/summary, `一键采用推荐` never overwrites decided items.

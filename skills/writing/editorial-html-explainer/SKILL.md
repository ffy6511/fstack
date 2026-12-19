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
  Also covers review mode (decision cards + editable draft) and side-by-side text diff.
  Invoke with /editorial-html-explainer. Manual only — do not auto-run on
  generic "write HTML" or architecture-review requests.
disable-model-invocation: true
---

# Editorial HTML Explainer

One self-contained `.html`. Visual first, open-paper editorial print aesthetic, sparse prose. Copy the scaffold and inline `assets/comments.css` + `assets/comments.js`; do not invent new chrome.

## Workflow

1. **Identify the job**:
   - **Explain (default)** → build a visual HTML explainer from [assets/scaffold.html](assets/scaffold.html).
   - **Comment Feedback (`阅读这个 html 中的评论并反馈`)** → read [references/comments.md](references/comments.md), parse `<script id="editorial-comments-data">` in the user's HTML file, address open threads, write replies/status directly back into `#editorial-comments-data`, and tell the user to refresh.
   - **拍板 / 审批 (Review mode)** → read [references/review-mode.md](references/review-mode.md) and use its decision-card spine.
2. **Collect ground truth**: topic, audience, language (match `html lang` to the user), output path. If explaining a codebase or paper, read the real source files first — never invent snippets or metrics.
3. **Read the references you need**:
   - [references/style.md](references/style.md) — editorial print tokens, typography, `minimal` / `claude` / `nature` presets (light & dark), layout, sticky topbar, docked right TOC.
   - [references/components.md](references/components.md) — full component catalog ported from `paper-html-explainer` (Hero, TL;DR, Triad, KPI strip, Callouts, Compare, Pipeline, Stepper, Equation Inspector, Tabs, Booktabs Tables, Bars, SVG Plots, Figures/Lightbox, Glossary Tooltips, Details, Critique, BibTeX).
   - [references/diagrams.md](references/diagrams.md) — Mermaid 11 click-to-zoom diagrams + hand-built mass/stack/state-row patterns.
   - [references/comments.md](references/comments.md) — Quiet-style select-and-comment thread system & Agent feedback loop.
   - [references/text-diff.md](references/text-diff.md) — side-by-side text diff for before/after prose comparisons.
4. **Assemble the standalone HTML**:
   - Start from [assets/scaffold.html](assets/scaffold.html).
   - Inline [assets/comments.css](assets/comments.css) at the `/* === INLINE assets/comments.css HERE === */` marker and [assets/comments.js](assets/comments.js) before `</body>` so the output stays a single self-contained `.html` file.
   - Keep `<script id="editorial-comments-data" type="application/json">` in place so the user can select text, comment in threads, save back to the HTML file, and ask any Agent to read and reply.
   - Wire section and article IDs to `#directory nav`. Keep the article and footer in `.pe-reading`. The adjacent icons `#index-open` and `#comments-toggle` switch between contents and annotations in the right sidebar. Reserve its width at every breakpoint. Use the shared draggable divider from the comment assets for both panes.
5. **Run the QA checklist below**, then launch the review URL as described below. Give the user the live review link for commenting and the absolute path to the standalone file.

Default output: a path the user named; else next to the topic files, not inside an unrelated repo.

## Open with comment autosave

Use [scripts/serve_comments.py](scripts/serve_comments.py) by default for both explainers and review pages. Run from this skill directory with `html` set to the absolute path of the finished file. The script uses Python 3.9+ and the standard library, starts a background server, and prints a private loopback URL. On macOS:

```sh
url="$(python3 scripts/serve_comments.py "$html")" && printf '%s\n' "$url" && open "$url"
```

On other systems open the printed URL in the default browser. Do not use a static server. Use only trusted HTML with the current inline comment assets. If serving fails, fix missing assets or invalid comment JSON first. If Python or loopback is unavailable, open the standalone file and describe manual saving.

While the page is open it keeps the server alive. After 30 minutes without requests the server exits. Run the command again to reopen the document with autosave. Opening the file directly uses the standalone fallback. See [comment persistence](references/comments.md#saving-modes) for failure recovery and the boundary with review decisions.

## Hard rules

- **Single self-contained `.html` file.** Core editorial layout, all components, 3 theme presets (`minimal`, `claude`, `nature` × light/dark), and select-and-comment threads are pure inline CSS/JS (zero Tailwind CDN needed, degrades cleanly offline). Load Mermaid 11 ESM + highlight.js 11 only when diagrams/code are used; always keep `data-mermaid-src` backup so saving comments back to HTML never corrupts Mermaid blocks.
- **Open paper + hairline hierarchy** (from `paper-html-explainer`): set content directly on `--paper` separated by `1px` hairlines (`--hair` inside sections, `1px solid var(--ink)` between top-level sections). Do not wrap every paragraph in heavy bordered cards or neon gradients.
- **Three switchable presets + Light/Dark + Agentero host sync**: keep the single `#preset-toggle` button and dropdown list (`minimal`, `claude`, `nature`), `#theme` light/dark toggle, and the `agentero:theme` postMessage bridge intact.
- **Highlights and comments**: always include `#comments-toggle`, `#editorial-comments-data`, `comments.css`, and `comments.js` so the reader can select text in `<main>` to highlight (hover the five dots or press `1–5`), copy (`C`) or comment (`N`), build multi-turn threads in the docked right pane, solve/reopen, save back to HTML, or copy Markdown for an Agent.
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
- The directory and annotations each dock on the right without covering the text. The theme button opens a list of all three presets.
- Drag the divider in each pane. Switching panes, closing and reopening, and reloading at the same origin must retain the chosen split. Check the arrow keys and both width limits.
- Use ⌘Z and ⇧⌘Z to undo and redo annotations, including replies, colors, status changes and deletions. Leave native editing shortcuts intact inside text fields. Check that 删除 changes to 确认 in place, Escape or clicking elsewhere cancels, and a second click deletes without a modal. Check the saved result on a disposable copy after reload.
- Creating a comment wraps `<mark class="ed-hl">`, renders the thread in the drawer, supports replies & solve/reopen, and `EditorialComments.buildCleanHtml()` produces clean HTML with updated `#editorial-comments-data` and unwrapped text / restored Mermaid source.
- The local review URL enables automatic comment writes without a file picker. Test writes on a disposable copy only. A direct `file://` open still offers **保存到 HTML**.
- Highlight.js touches only `pre code[class*='language-']` (never `pre.mermaid` or `.text-diff`); code blocks escape `<` / `>`.
- Review mode (when used): all items render, radio updates progress/summary, `一键采用推荐` never overwrites decided items.

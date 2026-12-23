---
name: editorial-html-explainer
description: >
  Write a long-form visual HTML explainer (scrollable article,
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

One linked working `.html`. Visual first, open-paper editorial print aesthetic, sparse prose. Use the scaffold’s references to shared styles and scripts. Keep the supplied reading controls.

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
4. **Assemble the working HTML**:
   - Start new articles from [assets/scaffold.html](assets/scaffold.html). When revising an existing HTML file, work in place and follow [Placing additional explanations](#placing-additional-explanations), including for edits prompted by reader comments.
   - Keep both `link[data-editorial-css]` and all three `script[data-editorial-js]` references in order. Use the shared reader for Mermaid, syntax highlighting and reusable layouts such as `main.pe-study`. Mark only unique figure styles and interactions with `<style data-editorial-article>` and `<script data-editorial-article>`. Keep diagram data and templates in the document.
   - Keep `<script id="editorial-comments-data" type="application/json">` in place so the user can select text, comment in threads, save back to the HTML file, and ask any Agent to read and reply.
   - Set `data-title` on `.pe-reading` for the short title. Write the article and footer inside it. The reader generates the directory from `main > section` headings and their articles or direct `h3` headings. Use stable, unique IDs on these targets and preserve them across edits. Use `aria-label` for a navigable block with no visible title. Keep the toolbar, directory, settings and previews in the shared reader. Mark generated UI with `data-editorial-ui` so saved copies stay clean.
   - Set relative asset URLs at the final path with `python3 scripts/serve_comments.py --link-assets "$html"`. The working HTML contains references only. Use **设置 → 导出独立 HTML** to download a shareable copy.
5. **Run the QA checklist below**, then launch the review URL as described below. Give the user the live review link for commenting and the absolute path to the working file.

Default output: a path the user named; else next to the topic files, not inside an unrelated repo.

## Placing additional explanations

Read the passage and the paragraph that follows it. Judge the size of each addition first.

- **Brief clarification.** Work a definition, correction or short example directly into the sentence, paragraph or figure caption where the question arises.
- **Longer explanation or new subtopic.** If the answer needs several paragraphs or a heading of its own, decide whether it helps the reader follow the next step in the argument.
  - **Helps the reader continue.** Keep the essential point in the main text. Put the supporting explanation immediately after the relevant paragraph or figure in a collapsed callout using `<details class="pe-details">` without the `open` attribute. Phrase the clickable `<summary>` as the specific question it answers.
  - **Takes the reader on a detour.** Add the answer under its own `<h3>` in the final **补充问题** section of `<main>`. Reuse that section if it exists. Give each question a stable, unique ID and link directly to it from the original passage using descriptive text, such as `<a href="#q-mel-scale">Mel 频率是怎么定义的？</a>`.

## Shared styles and scripts

The preview server serves five shared files under the article’s private URL. Direct file opens use relative links. Refresh to pick up changes. The share action embeds those five files. Each export starts with both **高亮与批注** and **全文笔记** unchecked. Include only selected data. Note highlights require both options. Preserve online resources, including Mermaid and Highlight.js. Keep global edits in the following sources.

- [editorial.css](assets/editorial.css) and [editorial.js](assets/editorial.js) handle the shared HTML structure, layout, themes, navigation, widgets and diagram controls. Mount the reader before binding controls. Mark generated roots with `data-editorial-ui` so saving removes them.
- [comments.css](assets/comments.css) and [comments.js](assets/comments.js) handle the dock, annotations, search and reading position.
- Edit [the notebook sources](scripts/notes/editor.js) and run `npm run build` in `scripts/notes` to update [notes.min.js](assets/notes.min.js). Install the package dependencies first if missing.

Use ordinary script elements in this order — reader, article interactions, notebook, comments. Preserve each article’s custom styles, behavior, content and embedded data. Run `python3 -m unittest discover -s scripts -p 'test_*.py'` when changing the asset workflow.

## Open with comment autosave

Use [scripts/serve_comments.py](scripts/serve_comments.py) by default for both explainers and review pages. Run from this skill directory with `html` set to the absolute path of the finished file. The script uses Python 3.9+ and the standard library, starts or reuses one background server on `127.0.0.1:56171`, and prints a stable private URL for the article. On macOS:

```sh
url="$(python3 scripts/serve_comments.py "$html")" && printf '%s\n' "$url" && open "$url"
```

On other systems open the printed URL in the default browser. Do not use a static server. Use only trusted HTML with the current shared file references. If serving fails, fix missing assets or invalid comment JSON first. If Python or loopback is unavailable, open the linked file and describe manual saving.

Launching a finished article registers its absolute path and title in the local library. To add a trusted, compatible article without opening it, run `python3 scripts/serve_comments.py --register "$html"`. For disposable QA, use a temporary `XDG_DATA_HOME` with `--foreground --port 0` and stop the test process when done. The regular library is shared across folders on one port. Only register finished, trusted files. The search button lets the reader switch documents without starting another server.

Use the shared **文章 / 收藏** search for article tags and saved highlights. Keep article labels in the local registry. Preserve thread IDs, `tags`, `favoritedAt`, and all anchor fields when revising or migrating an article. A favorite references the original thread, including when the selection comes from rich Markdown. Never copy the passage into a separate collection or edit the Markdown to add markers. Use the existing preview URL after updates. A refresh picks up shared assets and request handler changes. See [library and favorites](references/comments.md#local-library-and-reading-position).

The background server stays up until stopped or the computer restarts. After a restart, launch any registered article once to restore all existing links. Keep the registry and article paths stable. If the port belongs to a different service, report the conflict and leave that service running. Direct opens use relative links and browser storage. See [comment persistence](references/comments.md#saving-modes) for failure recovery and the boundary with review decisions.

## Hard rules

- **Shared working files and standalone exports.** Keep shared code in the skill. Exported HTML includes the reader CSS and JavaScript. Load Mermaid 11 ESM and Highlight.js only when diagrams or code need them. Keep `data-mermaid-src` so saving comments preserves Mermaid source.
- **Article typography.** Use the reader’s independent prose and caption preferences. Prose and figure titles default to 17px. Use the shared caption size (default 14px) for prefixes such as METHOD and FIG., side descriptions, captions, source notes, legends and table headings. Use the body sans-serif family for Chinese text in these roles, including descriptions marked up as `code` or `em`. Keep actual code monospaced. In article-specific CSS, inherit prose and use `var(--ed-caption-size)` for custom labels. Let narrow layouts wrap or scroll inside the figure. Check local container queries for smaller font overrides.
- **Open paper + hairline hierarchy** (from `paper-html-explainer`): set content directly on `--paper` separated by `1px` hairlines (`--hair` inside sections, `1px solid var(--ink)` between top-level sections). Do not wrap every paragraph in heavy bordered cards or neon gradients.
- **Three switchable presets + Light/Dark + Agentero host sync**: the shared reader supplies the single `#preset-toggle` button and dropdown list (`minimal`, `claude`, `nature`), `#settings-toggle` and `#settings-list` with layout and light/dark choices, and the `agentero:theme` postMessage bridge.
- **Highlights and comments**: the reader creates `#comments-toggle`. Include `#editorial-comments-data`, `comments.css`, and `comments.js` so the reader can select text in `<main>` to highlight (hover the five dots or press `1–5`), copy (`C`) or comment (`N`), build multi-turn threads in the docked pane, solve/reopen, save back to HTML, or copy Markdown for an Agent.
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

- For revisions, read the passage with the callout closed or the supplemental link skipped. The argument should still flow. Check that each callout starts closed and expands on click, and each supplemental link lands on the intended question.

- The working HTML has exactly five shared references. Inspect inline styles and scripts too. Move reusable code into shared assets, including diagram setup. Check **设置 → 导出独立 HTML** on a disposable document. The download contains the five inline assets and article interactions. Check all four combinations of the two export options. Re-export the fully annotated copy with neither selected and check for leaked text, IDs, note excerpts and private preview URLs. Preserve online resources.
- Check that reordering or renaming a section in the body updates the directory on reload. Its links and `[[#` references must reach the same targets. Keep one directory, toolbar and settings menu after saving and re-exporting.
- All 3 theme presets (`minimal`, `claude`, `nature`) and light/dark toggle switch tokens cleanly (`--paper`, `--ink`, `--brand-color`, `--emphasis`, `--wash`), and dark mode re-renders Mermaid diagrams cleanly with legible text.
- Each `pre.mermaid` renders cleanly with zero “Syntax error in text”, retains `data-mermaid-src`, and opens the fullscreen zoom lightbox on click (`Esc` / `+/-` / `0`).
- Selecting text opens the floating toolbar. The color dots expand left on hover or focus. Keys `1–5` mark the selection yellow, green, blue, pink or purple. Plain highlights stay out of the open-comment count.
- For library changes, test with two temporary registered documents under an isolated `XDG_DATA_HOME`. Verify that a starred selection in the article and rich notebook returns to the right source, even when two documents have the same thread ID. Unstarring must leave the original highlight, replies and notebook intact.
- Check both wide and narrow layouts. At default settings, figure prefixes and side notes should compute to 14px, titles and prose to 17px. Change each size separately in 设置 and check a second article, a reload and a return to the first tab. Reset each value by clicking its number. Confirm that a .kv-grid between paragraphs has space on both sides. Compare the computed font family of Chinese descriptions with the body and check for overlap with the directory open.
- Hover or focus a highlight and a comment. Preview text stops at four lines with an ellipsis. Clicking the mark opens its thread. Inline links inherit the surrounding text size, including in margin notes. Use the theme color at rest. Show underlines only on hover or keyboard focus.
- On a disposable copy, format text in **全文笔记**, switch to Markdown source and check the sibling `<stem>.notes.md` after saving and reloading. Keep format controls, download and close on one row with no title. Check overflow under 更多 at narrow widths. With three headings, check the right-edge note outline in both modes. Hover to reveal the titles and jump within the note without moving the article. Check `[[#` chapter jumps and `[[@` live annotations in notes. Keep the shared thread in the comment JSON and only its reference in Markdown. Opening the pane alone leaves the file system unchanged.
- Both directory buttons toggle one outline in the left margin. With enough space, compare the article’s left edge and width before and after opening it. Both must stay fixed, including with notes or annotations open. Only annotations and notes use the right or bottom dock. Switch the notes or annotations to the bottom, check that it spans the viewport and that the article footer can scroll above it. The palette opens all three presets. Settings offers **侧栏布局** and **明暗主题** with the current choices selected. Escape closes only the active list.
- Drag the divider in each pane. Check that position and both size ratios persist when switching panes or reloading. Open another registered article on the same preview server in the same browser profile. Check both themes, dock position, both size ratios and directory visibility on first load and when returning to the first tab. Test both directory buttons and Escape. Following a directory link on a narrow screen dismisses the overlay while preserving the saved choice. Check Left/Right on the right and Up/Down at the bottom, including both size limits. Midway through the article, keep the same text or figure at its screen height when opening, resizing or closing the pane. Check again after scrolling with the pane open.
- Use ⌘Z and ⇧⌘Z to undo and redo annotations, including replies, colors, status changes and deletions. Leave native editing shortcuts intact inside text fields. Check that 删除 changes to 确认 in place, Escape or clicking elsewhere cancels, and a second click deletes without a modal. Check the saved result on a disposable copy after reload.
- On a disposable copy, select a passage and click 评论 or press N. The floating composer follows the passage. Check Markdown formatting in new comments, replies and embeds without any comment toolbar. ⌘Enter saves and releases focus. Escape cancels without saving. Keep the current pane and reading position unchanged in each case.
- Creating a comment wraps `<mark class="ed-hl">`, renders the thread in the drawer, supports replies & solve/reopen, and `EditorialComments.buildCleanHtml()` produces clean HTML with updated `#editorial-comments-data` and unwrapped text / restored Mermaid source.
- Check two registered files in different folders. Open **搜索文章**, filter by title or path, follow a result in the same tab and use ⌘/Ctrl-click for a new tab. Both URLs must use the same port and remain unchanged after a server restart. Each article should resume independently. An explicit chapter link takes priority on initial navigation.
- The local review URL enables automatic comment writes without a file picker. Test writes on a disposable copy only. A direct `file://` open still offers **保存到 HTML**.
- Highlight.js touches only `pre code[class*='language-']` (never `pre.mermaid` or `.text-diff`); code blocks escape `<` / `>`.
- Review mode (when used): all items render, radio updates progress/summary, `一键采用推荐` never overwrites decided items.

---
name: editorial-html-explainer
description: >
  Use automatically for explicit global research notebook requests such as
  “帮我们把上述思路整理到一个全局的笔记文件当中” or “追加到全局笔记”.
  Find or create a registered standalone Markdown note, synthesize the conversation and
  link evidence from multiple Editorial HTML articles, annotations and other notes.
  For other jobs use /editorial-html-explainer explicitly. These include writing
  visual long-form HTML explainers with the shared reader, diagrams, interactive
  figures, syntax highlighting, themes and local comment saving, addressing
  article feedback, appending to the current article’s Markdown sidecar, review
  decision cards and text diffs. Skip generic HTML and architecture requests.
---

# Editorial HTML Explainer

For article creation, deliver one linked working `.html`. Visual first, open-paper editorial print aesthetic, sparse prose. Use the scaffold’s references to shared styles and scripts. Keep the supplied reading controls.

## Workflow

When writing, appending or revising article, bookmark or global notes, follow [Choosing a format for notes](references/agent-notes.md#choosing-a-format-for-notes). Preserve useful examples and use tables, code samples or logic diagrams where they clarify the reasoning.

1. **Identify the job**:
   - **Global research note (全局笔记 / 把上述思路整理到一个全局的笔记文件当中 / 跨文章研究笔记)** → follow [Global research notes](references/agent-notes.md#global-research-notes) and finish there. Find or create one registered Markdown file, synthesize the discussion around the research question and append only new material. This takes precedence over the currently open HTML.
   - **Append to full notes (补充到对应笔记 / 记到全文笔记 / 追加到 Markdown)** → follow [Agent notebook workflow](references/agent-notes.md) and finish there. Append to the matching `<stem>.notes.md` and keep every existing byte. Leave article prose untouched. Use `[[#section-id]]` and `[[@thread-id]]` where useful. Reuse existing targets first. Only add annotation data when a passage needs a new highlight, definition, comment or reply. Respect any explicit request to leave the HTML file untouched.
   - **Explain (default)** → build a visual HTML explainer from [assets/scaffold.html](assets/scaffold.html).
   - **Comment Feedback (`阅读这个 html 中的评论并反馈`)** → read [references/comments.md](references/comments.md), parse `<script id="editorial-comments-data">` in the user's HTML file, address open threads, write replies/status directly back into `#editorial-comments-data`, and tell the user to refresh.
   - **拍板 / 审批 (Review mode)** → read [references/review-mode.md](references/review-mode.md) and use its decision-card spine.
2. **Collect ground truth**: topic, audience, language (match `html lang` to the user), output path. If explaining a codebase or paper, read the real source files first — never invent snippets or metrics.
3. **Read the references you need**:
   - [references/style.md](references/style.md) — editorial print tokens, typography, `minimal` / `claude` / `nature` presets (light & dark), layout, sticky topbar, resizable dock.
   - [references/components.md](references/components.md) — full component catalog ported from `paper-html-explainer` (Hero, TL;DR, Triad, KPI strip, Callouts, Compare, Pipeline, Stepper, Token Stream Comparison, Equation Inspector, Tabs, Booktabs Tables, Bars, SVG Plots, Figures/Lightbox, Glossary Tooltips, Details, Critique, BibTeX).
   - [references/diagrams.md](references/diagrams.md) — Mermaid 11 click-to-zoom diagrams + hand-built mass/stack/state-row patterns.
   - [references/agent-notes.md](references/agent-notes.md) — choose a global research note or an article notebook, append a synthesis and verify live references.
   - [references/comments.md](references/comments.md) — Quiet-style select-and-comment thread system & Agent feedback loop.
   - [references/text-diff.md](references/text-diff.md) — side-by-side text diff for before/after prose comparisons.
4. **Assemble the working HTML**:
   - Start new articles from [assets/scaffold.html](assets/scaffold.html). When revising an existing HTML file, work in place and follow [Placing additional explanations](#placing-additional-explanations), including for edits prompted by reader comments.
   - Keep both `link[data-editorial-css]` and all three `script[data-editorial-js]` references in order. Use the shared reader for Mermaid, syntax highlighting and reusable layouts such as `main.pe-study`. Mark only unique figure styles and interactions with `<style data-editorial-article>` and `<script data-editorial-article>`. Keep diagram data and templates in the document.
   - Keep `<script id="editorial-comments-data" type="application/json">` in place so the user can select text, comment in threads, save back to the HTML file, and ask any Agent to read and reply.
   - Set `data-title` on `.pe-reading` for the short title. The top bar starts directly with this title and links it to the opening section. Write the article and footer inside it. The reader generates the directory from `main > section` headings and their articles or direct `h3` headings. Use stable, unique IDs on these targets and preserve them across edits. Use `aria-label` for a navigable block with no visible title. Keep the toolbar, directory, settings and previews in the shared reader. Mark generated UI with `data-editorial-ui` so saved copies stay clean.
   - Set relative asset URLs at the final path with `python3 scripts/serve_comments.py --link-assets "$html"`. The working HTML contains references only. Use **设置 → 导出独立 HTML** to download a shareable copy.
5. **Run the QA checklist below**, then launch the review URL as described below. Give the user the live review link for commenting and the absolute path to the working file.

Default output: a path the user named; else next to the topic files, not inside an unrelated repo.

## Placing additional explanations

Use these placement rules for article edits. For a notebook request, follow [Agent notebook workflow](references/agent-notes.md).

Read the passage and the paragraph that follows it. Judge the size of each addition first.

- **Brief clarification.** Work a definition, correction or short example directly into the sentence, paragraph or figure caption where the question arises.
- **Longer explanation or new subtopic.** If the answer needs several paragraphs or a heading of its own, decide whether it helps the reader follow the next step in the argument.
  - **Helps the reader continue.** Keep the essential point in the main text. Put the supporting explanation immediately after the relevant paragraph or figure in an adaptive callout using `<details class="pe-details">` without the `open` attribute. Phrase the clickable `<summary>` as the specific question it answers. The shared reader measures the body at each opening. Show a plus sign for up to four lines of rendered height and expand inline. Use outward diagonal arrows for taller explanations that open in a scrollable dialog over a dimmed page. The shared reader updates this cue before interaction as the layout changes. Keep the content in the article markup and omit per-article modal scripts.
  - **Takes the reader on a detour.** Add the answer under its own `<h3>` in the final **补充问题** section of `<main>`. Reuse that section if it exists. Give each question a stable, unique ID and link directly to it from the original passage using descriptive text, such as `<a href="#q-mel-scale">Mel 频率是怎么定义的？</a>`.

## Shared styles and scripts

The preview server serves five core files and a shared syntax highlighter under the article’s private URL. Direct file opens use relative links. Refresh to pick up changes. The share action embeds those five files and includes the highlighter when the article uses it. Each export starts with both **高亮与批注** and **全文笔记** unchecked. Include only selected data. Note highlights require both options. Preserve online resources such as Mermaid. Keep global edits in the following sources.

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

For iPhone or iPad access over Tailscale, follow [private access](references/comments.md#private-access-with-tailscale-serve). Keep the Python listener on loopback. Only configure Serve on explicit request. Use the HTTPS root to open the library. Test denied identities, the existing local URL and a touch viewport. Keep device preferences separate from the shared reading and editing positions.

Use [registered article references](references/comments.md#cross-article-references-and-graph) for cross-article Markdown links and embeds. Use the registry key, never a local path or a preview token. Check both directions in **搜索文章 → 图谱**. Draw references between distinct registered articles and global notes. Use circles for articles and diamonds for global notes.

For a short external reading, **搜索文章 → 书签 → 添加书签** registers an HTTP(S) URL without making an HTML copy. Serve the remote page inside the reader and keep a direct link for sites that block embedding. Opening its own notebook for the first time creates a blank Markdown file in the default notes folder. Test with a disposable library and an external-origin fixture. Check lazy creation, reopening, duplicate URLs and preserved notes after removal.

Use the shared **文章 / 书签 / 笔记 / 收藏 / 图谱** search for article categories and saved highlights. Articles and bookmarks each have one category (default 未分类) and a manual reading state (default 待读). Opening an item leaves the state unchanged. Check keyword, category and 待读 / 已读 filters together in both tabs. Test pasted URLs, failed title lookups and manual edits during a lookup. Keep notebook paths and reference keys stable when editing titles. Keep annotation tags independent. Use one responsive panel size across all four tabs. Preserve thread IDs, `tags`, `favoritedAt`, and all anchor fields when revising or migrating an article. A favorite references the original thread, including when the selection comes from rich Markdown. Never copy the passage into a separate collection or edit the Markdown to add markers. Use the existing preview URL after updates. A refresh picks up shared assets and request handler changes. See [library and favorites](references/comments.md#local-library-and-reading-position).

The background server stays up until stopped or the computer restarts. After a restart, launch any registered article or global note once to restore all existing links. Keep the registry and article paths stable. If the port belongs to a different service, report the conflict and leave that service running. Direct opens use relative links and browser storage. See [comment persistence](references/comments.md#saving-modes) for failure recovery and the boundary with review decisions.

## Hard rules

- **Shared working files and standalone exports.** Keep shared code in the skill. Exported HTML includes the reader CSS and JavaScript. Load Mermaid 11 ESM and Highlight.js only when diagrams or code need them. Keep `data-mermaid-src` so saving comments preserves Mermaid source.
- **Article typography.** Use the reader’s independent prose and caption preferences. Prose and figure titles default to 17px. Use the shared caption size (default 14px) for prefixes such as METHOD and FIG., side descriptions, captions, source notes, legends and table headings. Use the body sans-serif family for Chinese text in these roles, including descriptions marked up as `code` or `em`. Keep actual code monospaced. For Chinese emphasis in prose and rich Markdown use the shared 中文斜体 preference (楷体 or 宋体). Its CJK faces enlarge glyphs by about 1–2px at reading sizes while Latin italics keep their original size. Preserve the original Markdown and mixed text runs. Scope numeric index styling to its own component. In article-specific CSS, inherit prose and use `var(--ed-caption-size)` for custom labels. Let narrow layouts wrap or scroll inside the figure. Check local container queries for smaller font overrides.
- **Open paper + hairline hierarchy** (from `paper-html-explainer`): set content directly on `--paper` separated by `1px` hairlines (`--hair` inside sections, `1px solid var(--ink)` between top-level sections). Do not wrap every paragraph in heavy bordered cards or neon gradients.
- **Three switchable presets + Light/Dark + Agentero host sync**: the shared reader supplies the single `#preset-toggle` button and dropdown list (`minimal`, `claude`, `nature`), `#settings-toggle` and `#settings-list` with layout and light/dark choices, and the `agentero:theme` postMessage bridge.
- **Highlights and comments**: the reader creates `#comments-toggle`. Include `#editorial-comments-data`, `comments.css`, and `comments.js` so the reader can select text in `<main>` to highlight (hover the five dots or press `1–5`), copy (`C`), add a tooltip (`A`) or comment (`N` on selected article text, or `⌘⌥M` / `Ctrl+Alt+M`), build multi-turn threads in the docked pane, solve/reopen, save back to HTML, or copy Markdown for an Agent.
- **Code**: local **Maple Mono CN** stack (`--mono`); every highlighted block uses `<figure class="code-block"><figcaption>…</figcaption><pre><code class="language-…">`. Use `language-html` for HTML and escape the markup. The reader loads [Highlight.js](assets/highlight.min.js) on demand. Leave `pre.mermaid` and `.text-diff` untouched.
- **Never write a literal closing script tag inside a `<script>` block** (even in comments or JSON) — escape `<` as `\u003c` inside JSON data blocks.
- **Diagrams**: mix Mermaid (`flowchart` / `sequenceDiagram` inside `.diagram-box` with click-to-zoom lightbox) and hand-built visuals (`.pe-pipeline`, `.pe-stepper`, `.pe-svg-card`, `.mass-grid`, `.stack-bands`, `.state-row`). Quote Mermaid labels containing `()`, `/`, or `:`.
- **Streaming output**: use [Token Stream Comparison](references/components.md#token-stream-comparison) (`figure[data-pe-token-race]`) for synchronized decoding examples. Keep the source chunks, rate, slowdown and token counts in the article. Identify illustrative counts in the caption.
- **Open the local review URL after writing.** Keep the standalone manual save and download paths intact.

## Do not

- Produce a slide deck (different skill).
- Use architecture-review nouns unless the user asked for an architecture review — then follow [diagrams.md § Architecture review](references/diagrams.md#architecture-review).
- Put GitHub issue numbers (`#12`) on reader-facing pages.
- Drop the 3 theme presets, the comment thread system, or the Mermaid click-to-zoom lightbox.

## After write (QA)

Verify and fix any failures in the same turn before opening:

- For revisions, read the passage with the callout closed or the supplemental link skipped. The argument should still flow. Before clicking, verify the plus sign on a short callout and the expand icon on a long one. Narrow the column and change text size. Check the icon matches the subsequent action. For a long callout check the dimmed backdrop, bounded height, independent scrolling and visible close control. Search and long callouts share the backdrop and motion. Check a slight upward fade on entry and a matching downward fade on exit. Press Esc to return to the trigger at the same reading position. Respect reduced motion. Verify that each supplemental link lands on the intended question.

- The working HTML has exactly five shared references. Inspect inline styles and scripts too. Move reusable code into shared assets, including diagram setup. Check **设置 → 导出独立 HTML** on a disposable document. The download contains the five core assets, article interactions and any required syntax highlighter. Check all four combinations of the two export options. Re-export the fully annotated copy with neither selected and check for leaked text, IDs, note excerpts and private preview URLs. Preserve online resources.
- Check that reordering or renaming a section in the body updates the directory on reload. Its links and `[[#` references must reach the same targets. Keep one directory, toolbar and settings menu after saving and re-exporting.
- All 3 theme presets (`minimal`, `claude`, `nature`) and light/dark toggle switch tokens cleanly (`--paper`, `--ink`, `--brand-color`, `--emphasis`, `--wash`), and dark mode re-renders Mermaid diagrams cleanly with legible text.
- Each `pre.mermaid` renders cleanly with zero “Syntax error in text”, retains `data-mermaid-src`, and opens the fullscreen zoom lightbox on click (`Esc` / `+/-` / `0`).
- With no article selection, press `N` twice to open and close the notebook. With article text selected, `N` opens the inline comment composer and leaves all panels unchanged. Cancel, clear the selection and verify that `N` toggles the notebook again. Test `T` for the left outline and `H` for highlights and comments. Keep focus in the article on keyboard open. In an editor or search field these letters should type normally.
- Select article text and use **注解** or `A` to add a personal tooltip. Keep the text in a single `tooltip` thread. Test hover, keyboard focus, in-place editing, cancel, deletion, undo, reload and export. Preserve ordinary comments on the same text. Exclude personal tooltips from open questions and from exports unless **高亮与批注** is selected.
- Selecting text opens the floating toolbar. The color dots expand left on hover or focus. Keys `1–5` mark the selection yellow, green, blue, pink or purple. Plain highlights stay out of the open-comment count.
- For cross-article changes, check the same thread ID in two articles. Edit the remote embed, check the destination and the backlink, and verify that the local thread is unchanged. Switch categories and compare the search panel bounds across all tabs.
- For library changes, test with two temporary registered documents under an isolated `XDG_DATA_HOME`. Verify that a starred selection in the article and rich notebook returns to the right source, even when two documents have the same thread ID. Unstarring must leave the original highlight, replies and notebook intact.
- Check both wide and narrow layouts. At default settings, figure prefixes and side notes should compute to 14px, titles and prose to 17px. Change each size and the 中文斜体 face separately in 设置 and check a second article, a reload and a return to the first tab. Measure both scripts in one mixed italic phrase. Reset each value by clicking its number. Confirm that a .kv-grid between paragraphs has space on both sides. Compare the computed font family of Chinese descriptions with the body and check for overlap with the directory open.
- Hover a long inline annotation and a comment with several replies. Compare Markdown links, lists and code with the same replies in the drawer. Keep reply dividers outside Markdown lists. Edit a later reply from its preview without opening the drawer. Verify cancel, save, undo and reload against that specific reply. Move into each preview and scroll to the last line. Keep the preview open and the page still, even at the end of the list. Check that a short preview fits its text and that each new preview starts at the top. Clicking a comment mark opens its thread. Inline links inherit the surrounding text size, including in margin notes. Use the theme color at rest. Show underlines only on hover or keyboard focus.
- On a disposable copy, format text in **全文笔记**, switch to Markdown source and check the sibling `<stem>.notes.md` after saving and reloading. Keep format controls, download and close on one row with no title. Check overflow under 更多 at narrow widths. With three headings, check the right-edge note outline in both modes. Hover to reveal the titles and jump within the note without moving the article. Check `[[#` chapter jumps and `[[@` live annotations in notes. Keep the shared thread in the comment JSON and only its reference in Markdown. Opening the pane alone leaves the file system unchanged.
- Use the notebook toolbar for **切换笔记**, **返回当前文章笔记** and **全屏显示**. In a disposable library, switch from article A to B's notebook to a global note without changing the reading page. Check rapid edits, reopening, scoped drafts, local references and a return to A. Restore each notebook’s scroll, caret or selection and editing mode after switching and after opening the same registered note in a second browser with separate storage. Check rich and source modes, old browser positions migrating only into empty SQLite entries, an idle tab closing after a newer edit and the host article’s independent reading position. From global and article notes, follow chapter and annotation links and switch articles through search. During slow navigation, verify that the same editor node stays connected and visible, with its scroll, cursor, undo history and save destination intact. Check back/forward, article interactions and the new article’s annotations. Run `uv run scripts/check_reader.py` with Chrome to check independent scrolling, editor continuity and saving a draft reply after navigating between articles with identical thread IDs. Test the home button after navigation. Fullscreen and Esc preserve the dock position. Export A with notes while editing B and confirm only A’s note is included.
- In a disposable library, create a global note in the default folder and one in a custom directory. Link an article chapter, an annotation and the other note. Verify persistence, distinct graph nodes and backlink navigation. Check that an Agent append keeps the original prefix and leaves article sidecars untouched.
- Both directory buttons toggle one outline in the left margin. With enough space, compare the article’s left edge and width before and after opening it. Both must stay fixed, including with notes or annotations open. Only annotations and notes use the right or bottom dock. Scroll the article and Markdown separately. The article scrollbar must stay inside the right edge of `.pe-reading`, clear of the resize handle. Check the progress bar, active heading and restored position against that scroll container while the window stays still. Switch the notes or annotations to the bottom, check that it spans the viewport and that the article footer can scroll above it. The palette opens all three presets. Settings offers **侧栏布局** and **明暗主题** with the current choices selected. Escape closes only the active list.
- Drag the divider in each pane. Check that position and both size ratios persist when switching panes or reloading. Open another registered article on the same preview server in the same browser profile. Check both themes, dock position, both size ratios and directory visibility on first load and when returning to the first tab. Test both directory buttons and Escape. Following a directory link on a narrow screen dismisses the overlay while preserving the saved choice. Check Left/Right on the right and Up/Down at the bottom, including both size limits. Midway through the article, keep the same text or figure at its screen height when opening, resizing or closing the pane. Check again after scrolling with the pane open.
- Use ⌘Z and ⇧⌘Z to undo and redo annotations, including replies, colors, status changes and deletions. Leave native editing shortcuts intact inside text fields. Check that 删除 changes to 确认 in place, Escape or clicking elsewhere cancels, and a second click deletes without a modal. Check the saved result on a disposable copy after reload.
- On a disposable copy, select a passage and click 评论 or press N, ⌘⌥M or Ctrl+Alt+M. The floating composer follows the passage. Check Markdown formatting in new comments, replies and embeds without any comment toolbar. ⌘Enter saves and releases focus. Escape cancels without saving. Keep the current pane and reading position unchanged in each case.
- Creating a comment wraps `<mark class="ed-hl">`, renders the thread in the drawer, supports replies & solve/reopen, and `EditorialComments.buildCleanHtml()` produces clean HTML with updated `#editorial-comments-data` and unwrapped text / restored Mermaid source.
- Check two registered files in different folders. Open **搜索文章**, filter by title or path, follow a result in the same tab and use ⌘/Ctrl-click for a new tab. Both URLs must use the same port and remain unchanged after a server restart. Each article should resume independently. An explicit chapter link takes priority on initial navigation.
- The local review URL enables automatic comment writes without a file picker. Test writes on a disposable copy only. A direct `file://` open still offers **保存到 HTML**.
- Highlight.js touches only `pre code[class*='language-']` (never `pre.mermaid` or `.text-diff`); code blocks escape `<` / `>`. Check token colors and computed font sizes on the preview and exported page. Code blocks follow prose at 2px smaller with a 14px minimum. Verify that a selection across multiple tokens retains its annotation after reload and that saving restores plain source.
- Review mode (when used): all items render, radio updates progress/summary, `一键采用推荐` never overwrites decided items.

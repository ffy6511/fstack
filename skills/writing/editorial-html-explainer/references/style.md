# Style — Editorial Print Tokens, 3 Theme Presets, Typography & Layout

Adopted from Agentero's `paper-html-explainer` design system + Agentero's `tweakcn-themes.json` presets (`minimal`, `claude`, `nature`). Use [../assets/editorial.css](../assets/editorial.css) for shared design changes and [../assets/scaffold.html](../assets/scaffold.html) for document structure. Keep article-specific rules outside the two shared stylesheets.

## Core Design Principles

- **Open paper, hairline hierarchy**: Content rests directly on `--paper` separated by `1px` hairlines (`--hair` inside sections, `1px solid var(--ink)` between top-level `<section>` blocks). Avoid boxed-card clutter, drop-shadow walls, and gradients.
- **Typographic contrast**:
  - `--serif`: `"Iowan Old Style", "Palatino Linotype", "Songti SC", "STSong", "Noto Serif CJK SC", serif` — heavy display `<h1>` / `<h2>`, italic section indices (`h2 i`), `.pe-tldr p`, `.pe-kpi-grid strong`.
  - `--sans` is the body typeface. Use `--ed-prose-size` (default 17px) for prose and figure titles and `--ed-caption-size` (default 14px) for prefixes, secondary descriptions, captions, legends, column headings and sources. Keep Chinese descriptions in the same sans-serif family even inside `.label > code`. Allow wrapping at both sizes.
  - `--emphasis-font` keeps Latin italics and uses Kai or Song faces for Chinese emphasis. Use local CJK faces with 108.33% glyph scaling for about 1–2px of extra size at 12–24px. Preserve the surrounding line height, weight and color throughout rich notes, annotations and hover previews. Latin italics keep the original font size. Scope compact monospaced numbers to the directory.
  - `--math`: `"Times New Roman", "Songti SC", serif` — offline book-style math and notation symbols.
  - `--mono`: `"Maple Mono CN", "Maple Mono", "Maple Mono NF", "SFMono-Regular", Menlo, Consolas, monospace` — code blocks, numeric indices and tabular metrics. Use the body font for descriptive badges and labels with Chinese units.
- **OKLCH contrast-clamped accent**: Every theme derives `--brand-color`, `--emphasis`, and `--wash` from `--primary` (`min(l, .53)` in light mode, `max(l, .76)` in dark mode), ensuring accent links, italic numerals, and callouts stay legible across all 6 preset × mode combinations.

## Three Switchable Theme Presets (`data-preset` × `data-theme`)

Users open the palette icon `#preset-toggle` and choose a preset from `#preset-list` (`[data-preset-btn]`) and light/dark via `#settings-toggle` in the sticky topbar. Use the scaffold’s `editorialPreferences` for explicit choices (`ed-preset-v1`, `ed-theme-v1`) and dock settings, including left directory visibility (`ed-directory-v1`). Local previews share these values across ports via cookies scoped to `/editorial/`. Use guarded `localStorage` for existing choices and standalone pages. Refresh on tab return. Follow system appearance until the reader chooses a mode. Keep `agentero:theme` overrides local to the embedded view.

| Preset | Mode | `--paper` | `--ink` | `--brand` / `--primary` | Feel |
| --- | --- | --- | --- | --- | --- |
| **`minimal`** (default) | Light | `#fcfcfb` | `#202229` | `oklch(0.62 0.19 259.81)` | Agentero editorial print + cobalt blue |
| **`minimal`** | Dark | `#1a1b1e` | `#f3f3f6` | `oklch(0.707 0.165 254.624)` | Calm graphite dark + luminous cobalt |
| **`claude`** | Light | `oklch(0.98 0.01 95.10)` | `oklch(0.24 0.02 95.72)` | `oklch(0.62 0.14 39.04)` | Warm parchment + Anthropic terracotta |
| **`claude`** | Dark | `oklch(0.24 0.005 106.64)` | `oklch(0.92 0.01 93.01)` | `oklch(0.67 0.13 38.76)` | Warm charcoal + terracotta highlight |
| **`nature`** | Light | `oklch(0.97 0.01 80.72)` | `oklch(0.26 0.03 30.20)` | `oklch(0.52 0.13 144.17)` | Soft botanical paper + forest green |
| **`nature`** | Dark | `oklch(0.24 0.025 150.77)` | `oklch(0.94 0.01 72.66)` | `oklch(0.67 0.16 144.21)` | Deep pine slate + luminous sage green |

Shared restrained semantic tones (for callouts, equation terms, comment states, deltas):
- `--teal` (`#267363` / dark `#85cab9`): support / solved / positive delta
- `--gold` (`#98631b` / dark `#e7b76b`): trade-off / open comment highlight / warning
- `--rose` (`#ac394d` / dark `#f08fa0`): limitation / leak / Sim2Real failure seam
- `--blue` (`#406097` / dark `#9fbbea`) & `--purple` (`#77569f` / dark `#c6a3ec`): equation terms

## Page Layout & Responsive Shell

Write the outline as a sequence of short statements. Put the subject and the key action or finding in the heading. For example, “CRAQ 多点读，沿链写” tells the reader what happens on each operation. Use a question only for a genuine Q&A entry. Check the generated directory without reading the body.

Match `.pe-reading[data-title]` to the document title. In the library, the registered display name controls the top bar and browser tab. A custom name overrides the opening H1 and its directory label at display time. The shared reader derives the directory from each section’s `h2` or opening `h1`, then its articles and direct `h3` headings in document order. Use a stable ID on each target. Keep a heading inside an article to make one entry for that article. Headings inside cards stay out of the directory.

```
header.pe-topbar (sticky, 62px)
  article title | article search | theme palette | contents | annotations | full notes | settings
  #progress (2px reading bar)

aside#directory.rail.pe-toc (left, initially hidden until the reader sets a preference)
div.pe-reading
  div.layout.pe-layout > main.pe-main (up to 880px, container-type: inline-size)
  footer.line
aside#annotations.ed-drawer (mounted by comments.js)
aside#notes.ed-drawer (editor loads on first open)
```

- Start the top bar with the article title. The title links to the opening section and truncates on narrow screens. Keep the five reading controls visible at every width. On review URLs, prepend the **搜索文章** button to the tools. Collapse it to a magnifier on narrow screens. Show the title and path of each match, mark the current article and keep the list scrollable. The palette opens a list of Minimal, Claude and Nature with a check on the current preset. It closes on selection, outside click or Escape.
- Both the topbar and the left edge toggle `#directory`. Center the article in the space left by the editing dock. Keep the full section number on the first title baseline at every width. Wrap subsequent lines under the title text. Fit the outline in the existing left margin first. Shift the text only by the missing space and reduce its width only when needed. Keep the reading line in view. On narrow screens the left directory overlays the text and closes after navigation.
- Keep a single settings list in the topbar. It includes **侧栏布局** (右侧 or 底部), **明暗主题** (浅色 or 深色), **正文字号**, **辅助说明字号**, **中文斜体** (楷体 or 宋体) and **导出独立 HTML**. Change either size in 1px steps or click its value to reset that row. Both sizes and the emphasis face follow the reader across articles and global notes and stay out of saved copies. Changes apply immediately. Dismiss the list on outside click or Escape. Drag the divider or focus it and press Left/Right or Up/Down to resize. Share the dock position, width ratio and separate height ratio across local previews. Preserve the reading anchor when applying changes from another tab.
- Preserve the reading position when the dock moves or changes size. Keep the active line above the bottom divider. Anchor the selection or clicked mark first, then a character or figure near the upper third of the reading area. Respect page boundaries and explicit navigation.
- Inline links inherit the surrounding font size, including inside `.margin` and `.meta`. Show the theme accent at rest. Underline body links, section jumps and footer links only on hover or keyboard focus. For cards, apply this treatment to the title and preserve contrast on filled backgrounds.
- Container queries adapt the article and sidebar as the available width changes. The directory tracks the current section and article and expands the active section’s `.sub` links.

## Page Spine (Explainer)

1. **Overview (`#sec-overview`)** — `.pe-hero` (eyebrow / serif H1 / lead / meta + jump links) → `.pe-tldr` → `.pe-triad` (3-col Problem/Idea/Result) or `.pe-kpi-grid` → optional opening architecture diagram.
2. **Numbered Sections (`02`, `03`, …)** — each `<section id="sec-...">` starts with `<h2><i>02</i>Section Title</h2>` + concise 2–3 sentence lede → visual (diagram, comparison, pipeline, stepper, equation, booktabs table, or bars) → concrete findings / `<details class="pe-details">` for heavy material.
3. **Closing Section** — critique or key decisions (`.pe-critique-grid` / `.compare`), optional `.pe-bib-card`, one-sentence editorial synthesis, and footer sources line (`footer.line`).

## Code Blocks

```html
<figure class="code-block">
  <figcaption>path/to/file.py · why this snippet matters</figcaption>
  <pre><code class="language-python">…</code></pre>
</figure>
```

- Always use real source snippets; escape `<` and `>` as `&lt;` and `&gt;`.
- Label HTML snippets with `language-html` and encode literal ampersands before angle brackets. The shared reader loads the local Highlight.js common build on demand. Keep vendor scripts and token styling out of the article.
- Highlight.js targets only `pre code[class*='language-']` outside `.text-diff` and `.mermaid`.
- Let the reader size code blocks at 2px below prose with a 14px minimum. Keep article-specific wrapping rules free of font overrides. Inline `<code>` keeps the surrounding size and uses `--mono` (`Maple Mono CN`).

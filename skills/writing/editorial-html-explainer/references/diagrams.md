# Diagrams

Pick the pattern that carries the point. Mix Mermaid and hand-built editorial visuals. If a diagram needs a paragraph to be understood, redraw it.

## When to use which

| Shape | Tool |
| --- | --- |
| Call graph, architecture flow, dependency, sequence | Mermaid `flowchart` / `sequenceDiagram` inside `.diagram-box` (`theme: neutral`, `curve: basis`) |
| Short interface vs deep implementation | Hand-built `.mass-grid` (3 full-width columns) |
| Isolation / system layers | Hand-built `.stack-bands` (`border-left: 4px` bands, `.is-focus` on taught layer) |
| Ordered states / evolution timeline | Hand-built `.state-row` (horizontal `overflow-x: auto` strip) |
| 3-step method flow | `.pe-pipeline` (italic numbers + hairline arrows) |
| Step-by-step walkthrough | `.pe-stepper` (tabs + pager + explanation panel) |
| Custom animated schematic / scaling plot | `.pe-svg-card` (`svg.schema`) / `svg.plot` with `data-pe-ink` |
| Leak / failure feedback across a seam | Red dashed edge (`-.->` + `#dc2626`) or `.margin.pe-callout.is-rose` |

## Mermaid Container & Click-to-Zoom

Wrap Mermaid in:

```html
<div class="diagram-box">
  <pre class="mermaid">
flowchart LR
  A["模块 A"] --> B["模块 B"]
  B -. "失败回流" .-> A
  classDef deep fill:#0f172a,stroke:#0f172a,color:#f8fafc
  classDef accent fill:#002FA7,stroke:#002FA7,color:#ffffff
  </pre>
</div>
```

- Never put `language-*` on `<pre class="mermaid">`.
- Keep the reader’s `data-mermaid-src` backup before `mermaid.run()` so saving comment edits back to HTML restores clean Mermaid source automatically.
- Keep the scaffold's **click-to-zoom lightbox** (`+/-` / `0` / `Esc` / backdrop close). Do not invent a second overlay.

**Mermaid syntax that breaks (shows “Syntax error in text”):**
- Always quote node labels containing `()`, `/`, `:`, or `&` (`A["Label (info)"]`).
- In `sequenceDiagram`, quote aliases containing `.` or `/` (`participant A as "attempt.py"`) and avoid `()` inside message text.
- Render each `.mermaid` node inside its own `try/catch` (handled by `assets/editorial.js`).

## Hand-Built Visuals (shared styles in `assets/editorial.css`)

### Mass Columns (`.mass-grid` — full width, max 3 columns)
```html
<div class="mass-grid">
  <div class="mass-col">
    <div class="mass-head">
      <small>interface · digital</small>
      <code>edit_blueprint / sim_rollout</code>
    </div>
    <div class="mass-body">
      <small>implementation</small>
      <ul>
        <li>读写 LDraw / OpenUSD 参数化图纸</li>
        <li>静力与碰撞校验</li>
      </ul>
    </div>
    <p class="mass-cap">CUA 数字侧原语</p>
  </div>
</div>
```
Use `.mass-head.is-leak` for a failure/feedback seam column. Never park `.mass-grid` inside a half-width column.

### Stack Bands (`.stack-bands`)
```html
<div class="stack-bands">
  <div class="stack-band">
    <div class="lvl">L2</div>
    <div><strong>高层大脑</strong><p>说明文字…</p></div>
  </div>
  <div class="stack-band is-focus">
    <div class="lvl">L1</div>
    <div><strong>核心协议层（重点）</strong><p>说明文字…</p></div>
  </div>
</div>
```

### Horizontal State Row (`.state-row-wrap` + `.state-row`)
Success path left → right; put failure/gap notes as a `.margin.pe-callout.is-rose` underneath rather than vertical branches.
```html
<div class="state-row-wrap">
  <ol class="state-row">
    <li><a class="state-node" href="#"><small>2023</small><strong>Stage 1</strong><span>副标题</span></a><span class="state-arrow">→</span></li>
    <li><a class="state-node is-strong" href="#"><small>2025</small><strong>Stage 2</strong><span>副标题</span></a><span class="state-arrow">→</span></li>
    <li><a class="state-node is-terminal" href="#"><small>2026</small><strong>Stage 3</strong><span>终点状态</span></a></li>
  </ol>
</div>
```

## Architecture review

Only if the user asked for an architecture review (the `/improve-codebase-architecture` shape).

Use exactly: **module**, **interface**, **implementation**, **depth**, **deep**, **shallow**, **seam**, **adapter**, **leverage**, **locality**.

Never substitute: component / service / unit (for module) · API / signature (for interface) · boundary (for seam) · layer / wrapper (for module).

Each candidate is one `<article>`:
- Title that names the deepening
- Badge: `Strong` / `Worth exploring` / `Speculative`, plus dependency tag (`in-process` / `local-substitutable` / `ports & adapters` / `mock`)
- Files — `font-mono`
- Before / after (centrepiece)
- Problem one sentence · solution one sentence · wins ≤6 words in glossary terms (`locality: …`, `leverage: …`)
- ADR callout (`.margin.pe-callout.is-amber`) only if it contradicts an existing ADR

End with **Top recommendation**: one emphasized summary block, candidate name, one sentence why, anchor to its card.

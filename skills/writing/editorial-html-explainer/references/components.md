# Component Catalog (Ported from `paper-html-explainer`)

Component styles live in [../assets/editorial.css](../assets/editorial.css) and behavior lives in [../assets/editorial.js](../assets/editorial.js). Pick only the components that clarify your topic—do not force every widget onto every page.

---

## 1. Hero, TL;DR, Triad, KPI Strip & Margin Callouts

### Hero Header (`.pe-hero`)
```html
<div class="pe-hero">
  <div class="eyebrow"><i>Research Brief</i><span>Topic &nbsp;/&nbsp; Subtitle</span></div>
  <h1>一句话点题的大标题</h1>
  <p class="lead">两句以内的平实导语，说清核心问题与解决路径。</p>
  <div class="meta">
    <span>2026-12-17</span>
    <span>选中正文任意文字可划词批注</span>
    <span class="jumps"><a href="#sec-method">方法 ↓</a><a href="#sec-results">对比 ↓</a></span>
  </div>
</div>
```

### TL;DR Summary (`.pe-tldr`)
```html
<div class="pe-tldr" id="ex-tldr">
  <b>TL;DR</b>
  <p>用两句高信息密度的衬线体概括整篇文章的结论与核心杠杆。</p>
</div>
```

### 3-Column Problem / Idea / Result (`.pe-triad`)
```html
<div class="pe-triad">
  <div>
    <b>问题</b>
    <h3>痛点标题</h3>
    <p>简明描述现有方案的核心瓶颈。</p>
  </div>
  <div>
    <b>思路</b>
    <h3>核心机制</h3>
    <p>说明本方案如何绕开瓶颈。</p>
  </div>
  <div>
    <b>结果</b>
    <h3>关键收益</h3>
    <p>给出可验证的实证结果或交付价值。</p>
  </div>
</div>
```

### KPI Metric Strip (`.pe-kpi-grid`)
```html
<div class="pe-kpi-grid" aria-label="核心指标">
  <div><span>CaP-Bench</span><strong>99.0<i>%</i></strong><small>Zero-shot · OpenRUA</small></div>
  <div><span>首动延迟</span><strong>290.9 <i>ms</i></strong><small>StreamRUA 无思考</small></div>
  <div><span>失败消除率</span><strong>72–93<i>%</i></strong><small>RoboBuilder 视频反馈</small></div>
  <div><span>卡扣求解</span><strong>5 <i>ms</i></strong><small>BrickSim · 100% 静力</small></div>
</div>
```

### Semantic Margin Callouts (`.margin.pe-callout`)
Tones: default (`--emphasis`), `.is-teal` (`--teal`), `.is-amber` (`--gold`), `.is-rose` (`--rose`).
```html
<aside class="margin pe-callout">
  <b>核心方法</b>
  <p>主体说明文字，简洁直白。</p>
</aside>
<aside class="margin pe-callout is-teal">
  <b>实证支持</b>
  <p>数据或实验支撑。</p>
</aside>
<aside class="margin pe-callout is-amber">
  <b>权衡提醒</b>
  <p>需要提前注意的边界或代价。</p>
</aside>
<aside class="margin pe-callout is-rose">
  <b>现有缺口</b>
  <p>单向流水线在真实物理世界的断裂点。</p>
</aside>
```

---

## 2. Comparison, Method Pipeline, Stepper & Inline SVG

### Prior vs. Proposed Comparison (`.compare.pe-compare`)
```html
<div class="compare pe-compare">
  <div>
    <h3>旧范式 / 单向流水线</h3>
    <div class="sample is-dense" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <p>数字生成后直接丢给机械臂硬执行，遇错无法回流修正。</p>
  </div>
  <div>
    <h3>跨世界双向闭环</h3>
    <div class="sample" aria-hidden="true"><i></i><i class="hit"></i><i></i><i></i><i class="hit"></i><i></i><i class="hit"></i><i></i></div>
    <p>结构化异常精准定位失败步，触发重排装配序或微调 CAD。</p>
  </div>
</div>
```

### Numbered Method Pipeline (`.pe-pipeline`)
```html
<div class="pe-pipeline" role="list" aria-label="核心流程">
  <div role="listitem">
    <em>01</em>
    <h3>数字建模与验证</h3>
    <p>编写 CAD/OpenUSD 代码并在仿真中做静力与碰撞检验。</p>
    <code>Prompt → Blueprint + USD</code>
  </div>
  <div role="listitem">
    <em>02</em>
    <h3>安全门控物理执行</h3>
    <p>经 3D 证据契约与末端清隙校验后驱动机械臂执行。</p>
    <code>Blueprint → ROS 2 Action</code>
  </div>
  <div role="listitem">
    <em>03</em>
    <h3>结构化失败回流</h3>
    <p>物理异常回传 Coding Agent，归因并迭代修图或改序。</p>
    <code>Error Contract → Patch</code>
  </div>
</div>
```

### Interactive Step-Through Walkthrough (`.pe-stepper` / `[data-pe-stepper]`)
```html
<div class="pe-stepper">
  <figure data-pe-stepper>
    <div class="head">
      <span><i class="fig">Walkthrough</i>跟随一次闭环迭代</span>
      <div class="pager">
        <button type="button" class="icon" data-step-prev aria-label="上一步"><svg class="ico" style="transform:rotate(180deg)"><use href="#next"/></svg></button>
        <span data-step-counter>1 / 3</span>
        <button type="button" class="icon" data-step-next aria-label="下一步"><svg class="ico"><use href="#next"/></svg></button>
      </div>
    </div>
    <div class="switch pe-stages" role="tablist">
      <button type="button" role="tab" aria-pressed="true" data-step="0">01 出图校验</button>
      <button type="button" role="tab" aria-pressed="false" data-step="1">02 真机受阻</button>
      <button type="button" role="tab" aria-pressed="false" data-step="2">03 回流改图</button>
    </div>
    <div class="slides" aria-live="polite">
      <p data-step-panel="0">第一步说明…</p>
      <p data-step-panel="1" hidden>第二步说明…</p>
      <p data-step-panel="2" hidden>第三步说明…</p>
    </div>
  </figure>
</div>
```

### Token Stream Comparison

Use `figure[data-pe-token-race]` when two representations of the same operation finish at different times. The reader starts both outputs on entry, advances their cursors on one clock and freezes each counter and bar on completion. Replay restarts both. Reduced motion shows the complete outputs immediately.

```html
<figure data-pe-token-race data-rate="1000" data-slowdown="100">
  <div class="head"><span><i class="fig">Fig. 2</i>Two ways to encode the same action</span></div>
  <div class="pe-streams">
    <div data-tokens="5">
      <b>Named field</b>
      <code><span>action</span><span>=</span><b>click</b><span> </span><b>7</b></code>
    </div>
    <div class="is-focus" data-tokens="3">
      <b>Short form</b>
      <code><b>click</b><span> </span><b>7</b></code>
    </div>
  </div>
  <figcaption>Illustrative token counts at a fixed decode rate. Each bar shows its own completion fraction.</figcaption>
</figure>
```

- Set `data-rate` in tokens per second and `data-slowdown` to the playback multiplier (default 1). A stream with 50 tokens at 1,000 tokens/s displays 50 ms and takes 5 seconds to play at 100× slowdown.
- Supply a positive integer `data-tokens` per stream. Wrap every display chunk in a direct `span` or `b` child of `code`. Put spaces and line breaks inside those chunks and escape markup. Use `b` for meaningful values and `.is-focus` for the emphasized stream. The count determines duration, so a display chunk can group several tokens.
- Check the short stream stops while its peer continues, replay during playback, then export mid-run and reopen. The output must contain the complete source and one working replay control. Keep the animation in the shared reader.

### Theme-Aware Animated SVG Schematic (`.pe-svg-card`)
Wrap `<svg class="schema" viewBox="...">` inside `<figure data-pe-reveal>`; add `data-pe-ink` (or `data-pe-ink="300"` delay ms) to `<path>` elements for automatic scroll-in draw reveal and `.replay` button support.

---

## 3. Equations, Tabs & Symbol Table (Offline-Safe Book Math)

### Interactive Equation Inspector (`.pe-eq-card` / `[data-pe-eq]`)
Click any dashed-underline term (`data-eq-term="key"`) to show its matching `[data-eq-detail="key"]` inside `.pe-eq-drawer` with color-synced heading. Use `.t-blue`, `.t-purple`, `.t-teal`, `.t-gold`, `.t-rose` for semantic tones, `.frac` for fractions, `.paren` for tall parens, `.sigma` for big summation operators.

### Intuition / Math / Code Tab Switcher (`.pe-tabs` / `[data-pe-tabs]`)
```html
<div class="pe-tabs" data-pe-tabs>
  <div class="head">
    <span>协议视角切换</span>
    <div class="switch" role="tablist">
      <button type="button" role="tab" aria-pressed="true" data-tab="0">直觉</button>
      <button type="button" role="tab" aria-pressed="false" data-tab="1">协议字段</button>
    </div>
  </div>
  <div class="views">
    <div data-tab-panel="0"><p>平实解释…</p></div>
    <div data-tab-panel="1" hidden><p>详细结构…</p></div>
  </div>
</div>
```

### Symbol Table (`.pe-symbol-table`)
`<table class="pe-symbol-table">` renders column 1 in italic `--math` serif.

---

## 4. Tables, Bars, SVG Curves & Attribution

### Publication Booktabs Table (`.pe-table-wrap` + `.pe-table`)
- Add `.is-left` on `.pe-table` for prose comparison tables (default right-aligns numeric columns 2..N).
- Highlight the proposed/best row with `<tr class="best">`, underline second-best with `<u>`, show deltas with `<small>+2.1</small>`.

### Animated Horizontal Bar Chart (`.bars.pe-bars` inside `<figure data-pe-reveal>`)
```html
<figure data-pe-reveal>
  <div class="head">
    <span><i class="fig">Fig. 4</i>对比柱状图</span>
    <button type="button" class="icon replay" title="重播" aria-label="重播"><svg class="ico"><use href="#refresh"/></svg></button>
  </div>
  <div class="bars pe-bars">
    <div><span>提出方法</span><div><b style="width:92%"></b></div><strong>92.0%</strong></div>
    <div><span>基线方法</span><div><b style="width:64%"></b></div><strong>64.0%</strong></div>
    <div class="ticks"><span>成功率</span><div><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div></div>
  </div>
</figure>
```

### Inline SVG Scaling Curve (`svg.plot` inside `<figure data-pe-reveal>`)
Use `class="series"` + `data-pe-ink` on `<path>` curves and `class="lit"` on the highlighted end label.

---

## 5. Figures + Lightbox, Glossary Tooltip, Adaptive Callout, Critique & BibTeX

- **Figure Showcase + Zoom** (`.pe-figure-card`): `<figure data-pe-figure>` with `<button type="button" class="pe-zoom-trigger" data-pe-zoom data-caption="…"><img …></button>`, optional `[data-pe-zoom-btn]`, and numbered `.notes` (`<p><i>1</i>…</p>`). Automatically opens `<dialog id="lightbox">`.
- **Inline Glossary Term** (`.term.pe-term`): `<button type="button" class="term pe-term" aria-expanded="false" data-tip="解释文本">术语</button>`. Uses the shared `#tooltip`.
- **Adaptive callout / FAQ** — use `<details class="pe-details"><summary>对照实验只改变请求延迟</summary><p>…</p></details>`. Leave out `open`. Each time the reader opens the callout it measures the laid-out body at the current width and font size. The trigger shows a plus for up to four lines of height, a minus when expanded inline and outward arrows for dialog content. The icon updates when width or typography changes. A second click collapses inline content. Longer explanations scroll below the question in a dialog with a fixed header. Search uses the same dimmed backdrop and transitions. The dialog fades in while moving up slightly. Esc, the close button and backdrop clicks reverse the motion and return to the passage. Keep static margin callouts visible inline.
- **Strengths & Limitations** (`.pe-critique-grid`): wraps `.compare` with two hairline-divided columns.
- **BibTeX Copy** (`.pe-bib-card`): `[data-pe-copy="#bib"]` copies `#bib` with sandbox-safe fallback.

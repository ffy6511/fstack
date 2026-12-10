# Review mode — 审批卡片（带推荐方案）

Use when the page's job is **拍板**, not 讲解: approve a list of edits, choose between variants, sign off on a plan. The reader should leave with decisions, not understanding. Same chrome (IKB, serif, centered column, right rail) — different spine.

## Spine

1. **Header** — kicker · title (`N 条…逐条审批`) · lede that states the count, how items were split, and what happens after approval · chips: 目标文件 · 条目来源 · 证据源 · `审批模式：先拍板再改稿`.
2. **Diagnosis** — 4 stat cards: 条目数与优先级分布 · 待确认项（缺事实的） · 哪些不用补跑 · 哪几项直接影响评审判断.
3. **Sticky toolbar** — `已决策 n/N` + progress bar · `只看未决` · `一键采用推荐` · `导出审批`（锚到 handoff）.
4. **Sections by priority** (`P0 数据与结论` / `P1 术语` / `P2 文字`) — cards in page order inside each.
5. **Handoff** — live summary `<pre>` + 复制审批 Markdown · 导出 JSON · 保存到本页 · 清空重选 + sources line.

## Splitting rule

One user annotation ≠ one decision. Split when two changes can be approved independently **and** constrain each other — e.g. a table's “add a missing row” vs “that one cell's definition”: approving one changes what the other should say. Aim for 8–15 items; never bundle “data change + wording tweak” into one card, the user cannot answer it.

## Item model

One JSON array in a `type="application/json"` block with `id="items-data"`:

| field | meaning |
| --- | --- |
| `id` | `A01`…, stable, also the DOM `id` |
| `group` | `p0` / `p1` / `p2` → mount id `#cards-p0` |
| `page` / `prio` | chip + citation link |
| `title` | 一句话说清这项要决定什么 |
| `chips` | 证据表号、章节、`p.6` |
| `quote` | 划线原文，逐字，不改写 |
| `their` | 用户原话，逐字（含口语、错别字） |
| `verdict` | 判断 + 证据（哪张表、哪个数、哪一页） |
| `correction` | 我上一轮说错的地方，渲染成 ⚠；只在真有更正时出现 |
| `advice` | 建议改法（含取舍与代价） |
| `fix` | 可直接抄的替换文本。有前后版本时交给文字差异组件 |
| `edits` | 该项可独立调整的前后文本块，格式见[文字差异组件](text-diff.md)。`new` 为完整推荐稿，`id` 可标识同一审批项内的不同文本块 |
| `rec` | `approve` / `amend` / `reject` / `hold`，供「一键采用推荐」 |

`hold` means “缺一个只有 owner 有的事实”——Harbor 那格的定义、排除某个 benchmark 的真实原因、源码里到底怎么拼。**hold 项不要替用户编答案**，在 `advice` 里写清缺什么。

## Card anatomy (keep this order)

chips 行（id · 优先级 · 证据 · 页码 cite link · 右侧状态）→ `h3` 标题 → `.quote` 划线原文 → `.their` 用户批注 → 判断（`<strong>判断。</strong>` + 证据）+ 可选 ⚠ 更正 → `.suggest.is-rec` 建议 + 替换文本 → 五态 radio → 备注 `textarea`。

有原文和修改稿的条目统一复用[文字差异组件](text-diff.md)。在标题下展示主要差异，将完整替换文本放入可展开的对照。审批按钮仍放在同一卡片末尾。

Five states: `pending 待审` · `approve 采纳` · `amend 采纳·需调整` · `reject 不改` · `hold 待确认`. Recommended state is visually pre-marked (border + `RECOMMENDED` chip on the suggestion), **not** auto-selected — a page that opens 12/12 decided is a page the user cannot review.

## Editable draft

For text approvals with `item.edits`, use the editable diff when the reviewer chooses `采纳·需调整`. The left pane shows the read-only recommendation and marks removals in red. The right pane starts with the full recommended text and marks additions in green as the reviewer types. A multi-block item has a paragraph picker. Set `focusEdit` to the zero-based index of the main comparison to open that block first. Block IDs must be unique within the item. The component uses `id`, then `oldStart`, then the block index.

Inline [review-amendment.css](../assets/review-amendment.css) after the text-diff styles and [review-amendment.js](../assets/review-amendment.js) before calling `initReview`. Inside your existing `[data-item-form]`, place `${ReviewAmendment.fields(item, note)}` after the radios in the card template. Pass `amendment: ReviewAmendment` to `initReview`. `fields` supplies the ordinary note field for items without editable text.

The review controller persists drafts per item and block under the page’s existing storage key. Changing a decision retains its draft. The Markdown and JSON handoff includes replacement text and available line locators while the decision is `amend`. An empty replacement is an intentional deletion. The downloaded HTML embeds the draft state so the reviewer can resume editing.

## CSS (append to `<style>`)

```css
.review-toolbar { position: sticky; top: 0; z-index: 25; background: rgba(250,250,249,.96);
  backdrop-filter: blur(6px); border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; padding: .85rem 0; }
.review-card { border-top: 2px solid #cbd5e1; padding-top: 1.75rem; transition: border-color .15s ease; }
.review-card[data-decision="approve"], .review-card[data-decision="amend"] { border-top-color: #002FA7; }
.review-card[data-decision="reject"] { border-top-color: #94a3b8; }
.review-card[data-decision="hold"] { border-top-color: #d97706; }
.quote { border-left: 3px solid #cbd5e1; padding: .65rem 1rem; background: #f1f5f9; color: #475569;
  font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
.their { border-left: 3px solid #d97706; padding: .6rem 1rem; background: #fffbeb; color: #78350f;
  font-size: 14px; line-height: 1.7; }
.suggest { border: 1px solid #cbd5e1; border-radius: .5rem; background: #fff; padding: .9rem 1.1rem; }
.suggest.is-rec { border: 2px solid #002FA7; background: #f8faff; }
.fix { display: block; margin-top: .5rem; border-radius: .375rem; background: #0f172a; color: #e2e8f0;
  padding: .6rem .8rem; font-size: 12.5px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.decision-options { display: flex; flex-wrap: wrap; gap: .6rem 1.35rem; }
.decision-options label { display: inline-flex; align-items: center; gap: .4rem; font-size: 14px;
  color: #1e293b; cursor: pointer; min-height: 30px; }
input[type="radio"], input[type="checkbox"] { accent-color: #002FA7; }
.btn { display: inline-flex; align-items: center; justify-content: center; border: 1px solid #cbd5e1;
  border-radius: .375rem; background: #fff; color: #334155; font-size: 14px; font-weight: 500;
  padding: .5rem .9rem; cursor: pointer; }
.btn:hover { border-color: #002FA7; color: #002FA7; }
.btn.primary { background: #002FA7; border-color: #002FA7; color: #fff; }
.btn.primary:hover { background: #071033; border-color: #071033; }
.field-label { display: block; margin-bottom: .45rem; font-size: 13px; font-weight: 600; color: #334155; }
textarea { display: block; width: 100%; resize: vertical; border: 1px solid #cbd5e1; border-radius: .375rem;
  font: inherit; font-size: 14px; line-height: 1.7; padding: .65rem .8rem; }
textarea:focus { outline: 2px solid #002FA7; outline-offset: 2px; }
@media (max-width: 640px) { .review-toolbar { position: static; } textarea { font-size: 16px; } }
@media print { .review-toolbar, .toc-rail, .btn { display: none !important; } }
```

## Controller

Copy [../assets/review-cards.js](../assets/review-cards.js) into a `<script>` at the end of `<body>`, **after** the two JSON blocks, then:

```js
initReview({
  paper: "…",                       // summary title + exported payload
  storeKey: "…-review-v1",          // localStorage namespace, one per page
  mounts: { p0: "#cards-p0", p1: "#cards-p1", p2: "#cards-p2" },
  card: function (item, decision, note) { return "…<article class='review-card' id='" + item.id + "'>…"; }
});
```

`card()` owns the content markup and must return the `article` plus `input[type=radio][name="decision-<id>"]` (one per state) and either `textarea[data-field="note"]` or the editable draft fields inside a `[data-item-form="<id>"]`. The controller wires state, progress, filters, summary, copy / export / save / reset. Override any element id through `ids: {}`.

## Pitfalls

- **Never write a literal `</script>` inside the page's scripts** — not even in a comment. It closes the block, the rest of the script becomes text, and the page silently renders nothing (no console error). Write `<\/script>` or describe it in prose.
- Paint and `refresh()` **before** optional APIs; wrap `IntersectionObserver` in `if (window.IntersectionObserver)`. Otherwise a missing API leaves the page at 0/N and no cards.
- Never serialize live DOM into saved state. Embed `{decisions: …}` in the `id="embedded-state"` JSON block and re-render on load.
- localStorage overrides embedded state (local edits are newer); embedded state is the fallback for a fresh reader.
- Page links use a cite with the page locator, not a relative PDF path — a published page has no vault root.
- Escape `|` in notes when building the Markdown summary, else the table breaks.
- 推荐 ≠ 代替决定。`hold` 项保持未决，并在 `advice` 里点名缺哪条事实。

## QA

- [ ] N 张卡全部渲染，三节顺序与 rail 一致，每张卡都有原文 / 批注 / 判断 / 建议 / 替换文本。
- [ ] 单选后进度、状态文案、（若联动）rail 高亮同步。
- [ ] `一键采用推荐` 只填 `pending`，不覆盖已决；`hold` 项停在待确认。
- [ ] `只看未决` 在全部已决时显示 0 张。
- [ ] 复制 / 导出内容与屏幕一致，备注里的 `|` 已转义。
- [ ] 刷新后决定还在；`保存到本页` 有新版本号；无 artifact 能力时退化为下载。
- [ ] 文字审批选中 `采纳·需调整` 后，右栏从完整推荐稿开始编辑。切换段落与刷新后草稿仍在，Markdown、JSON 和下载的 HTML 都可核对调整稿。
- [ ] 打印时 toolbar 与按钮隐藏。

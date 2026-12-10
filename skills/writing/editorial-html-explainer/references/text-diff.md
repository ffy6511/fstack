# Text changes — side-by-side diff

Use the bundled component whenever an editorial page shows a before/after prose edit. The left pane shows the original with red `−` marks. The right pane shows the revision with green `+` marks. Shared text stays neutral. Line gutters show where each excerpt came from, and narrow screens scroll the diff within its panel so the two versions stay side by side.

## Prepare the text

Use exact source excerpts. Prepare adjacent modified paragraphs as one block when their alignment matters. A block takes `old` and `new` strings, optional `source`, and optional 1-based `oldStart` / `newStart` line numbers. Use an empty string for an insertion-only or deletion-only side. `oldAnchor` and `newAnchor` can select exact starting phrases for the short excerpt. The full comparison always uses the whole block.

Run [prepare_text_diff.py](../scripts/prepare_text_diff.py) with a JSON block or array on stdin. It retains the input fields and adds alignment rows, inline ranges, and excerpt bounds. It aligns matching lines first, then finds changes within revised passages using Chinese characters and whole Latin words, identifiers, or numbers.

```sh
python3 scripts/prepare_text_diff.py < blocks.json > prepared.json
```

For nested approval data, generate each block with `prepare(block)` from the same script. In the embedded JSON, escape `<` as `\u003c`. The command-line output already does this.

## Embed the component

Inline [text-diff.css](../assets/text-diff.css) in the page’s style block and [text-diff.js](../assets/text-diff.js) before the page’s rendering code. Put the prepared JSON in a `type="application/json"` script element. The component requires neither the review controller nor a separate diff library.

```js
const blocks = JSON.parse(document.getElementById('text-diffs-data').textContent);
document.getElementById('text-diffs').innerHTML = TextDiff.legend()
  + blocks.map(block => TextDiff.render(block)).join('');
```

For an approval card, use `TextDiff.render(block, { excerpt: true })` in the main card and `TextDiff.render(block)` in an expandable full comparison. Show the legend once near the first comparison. Use the scaffold’s highlight.js exclusion for `.text-diff` so it leaves the inline marks intact. Keep `pre.mermaid` separate as usual.

For direct editing after `采纳·需调整`, use the [editable draft](review-mode.md#editable-draft) with the same text blocks.

Check that a replacement has both signs, a pure insertion or deletion leaves an empty cell opposite it, and a common line after an insertion aligns on both sides. On a narrow viewport, only the diff panel should scroll sideways. If the page includes approvals, check that the diff renders without changing the decision controls or stored selections.

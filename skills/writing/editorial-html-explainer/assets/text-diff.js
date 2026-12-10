// Side-by-side prose diff for blocks prepared by prepare_text_diff.py.
(function (global) {
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function visibleLines(text, marks, firstNumber, clip) {
    const chars = Array.from(text.replace(/\r\n?/g, '\n'));
    const lines = new Map();
    if (!chars.length) return lines;
    const length = chars.length - Number(chars[chars.length - 1] === '\n');
    const [start, end, prefix, suffix] = clip || [0, length, false, false];
    if (start === end && clip) return lines;
    const selected = chars.slice(start, end).join('').split('\n');
    const first = chars.slice(0, start).filter(char => char === '\n').length;
    let offset = start;
    selected.forEach((line, index) => {
      const limit = offset + Array.from(line).length;
      const spans = marks.filter(([left, right]) => left < limit && right > offset);
      let position = offset;
      let html = index === 0 && prefix ? '<span class="diff-ellipsis">… </span>' : '';
      for (const [from, to] of spans) {
        const left = Math.max(from, offset);
        const right = Math.min(to, limit);
        html += escapeHTML(chars.slice(position, left).join(''));
        html += `<mark>${escapeHTML(chars.slice(left, right).join(''))}</mark>`;
        position = right;
      }
      html += escapeHTML(chars.slice(position, limit).join(''));
      if (index === selected.length - 1 && suffix) html += ' <span class="diff-ellipsis">…</span>';
      lines.set(first + index, { number: firstNumber + first + index, html, changed: spans.length > 0 });
      offset = limit + 1;
    });
    return lines;
  }

  function cell(line, status, unpaired) {
    if (!line) return '<div class="diff-cell diff-empty" aria-hidden="true"></div>';
    const changed = line.changed || unpaired;
    const sign = changed ? (status === 'removed' ? '−' : '+') : '';
    const modifier = changed ? ` diff-${status}` : '';
    const action = changed ? (status === 'removed' ? '删除' : '新增') : '未改';
    return `<div class="diff-cell${modifier}">
      <span class="diff-gutter" aria-hidden="true">${line.number}</span>
      <span class="diff-sign" aria-label="${action}">${sign}</span>
      <pre><code class="language-plaintext">${line.html}</code></pre>
    </div>`;
  }

  function render(block, { excerpt = false, source = block.source } = {}) {
    const old = visibleLines(block.old, block.oldMarks, block.oldStart ?? 1, excerpt ? block.oldClip : null);
    const revised = visibleLines(block.new, block.newMarks, block.newStart ?? 1, excerpt ? block.newClip : null);
    const rows = [];
    for (const [a, b] of block.diffRows) {
      const left = old.get(a);
      const right = revised.get(b);
      if (left || right) {
        rows.push(`<div class="diff-row">${cell(left, 'removed', b === null)}${cell(right, 'added', a === null)}</div>`);
      }
    }
    const label = excerpt ? '摘录' : '完整差异';
    const location = source ? `${escapeHTML(source)} · ${label}` : label;
    return `<div class="text-diff" role="group" tabindex="0" aria-label="${label}，左侧修改前，右侧修改后">
      <figure class="diff-grid">
        <figcaption class="diff-row diff-header">
          <span><strong>修改前</strong><span>${location}</span></span>
          <span><strong>修改后</strong><span>${location}</span></span>
        </figcaption>
        ${rows.join('')}
      </figure>
    </div>`;
  }

  function legend() {
    return `<div class="diff-legend" aria-label="差异图例">
      <span class="diff-removed"><b aria-hidden="true">−</b> 左侧删除</span>
      <span class="diff-added"><b aria-hidden="true">+</b> 右侧新增</span>
      <span>普通文字为两版共用</span>
    </div>`;
  }

  global.TextDiff = { render, legend };
})(window);

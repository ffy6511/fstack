// Editable review diff. Inline after text-diff.js and before initReview().
(function (global) {
  function esc(text) {
    return String(text).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function liveDiff(oldText, newText) {
    const tokenize = text => Array.from(text.matchAll(/[A-Za-z][A-Za-z0-9_-]*(?:[.:/][A-Za-z0-9_-]+)*|\d+(?:[.,]\d+)*%?|[^\S\n]+|[\s\S]/gu));
    const old = tokenize(oldText);
    const revised = tokenize(newText);
    let start = 0, oldEnd = old.length, newEnd = revised.length;
    while (start < oldEnd && start < newEnd && old[start][0] === revised[start][0]) start++;
    while (oldEnd > start && newEnd > start && old[oldEnd - 1][0] === revised[newEnd - 1][0]) {
      oldEnd--;
      newEnd--;
    }
    const oldCount = oldEnd - start, newCount = newEnd - start;
    const oldMarks = [], newMarks = [];
    const mark = (marks, tokens, from, to) => {
      if (from >= to) return;
      const last = tokens[to - 1];
      marks.push([tokens[from].index, last.index + last[0].length]);
    };
    if (oldCount && newCount && oldCount * newCount <= 400_000) {
      const width = newCount + 1;
      const lengths = new Uint32Array((oldCount + 1) * width);
      for (let i = oldCount - 1; i >= 0; i--) {
        for (let j = newCount - 1; j >= 0; j--) {
          lengths[i * width + j] = old[start + i][0] === revised[start + j][0]
            ? 1 + lengths[(i + 1) * width + j + 1]
            : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
        }
      }
      let i = 0, j = 0, oldFrom = 0, newFrom = 0;
      while (i < oldCount && j < newCount) {
        if (old[start + i][0] === revised[start + j][0]) {
          mark(oldMarks, old, start + oldFrom, start + i);
          mark(newMarks, revised, start + newFrom, start + j);
          oldFrom = ++i;
          newFrom = ++j;
        } else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) {
          i++;
        } else {
          j++;
        }
      }
      mark(oldMarks, old, start + oldFrom, oldEnd);
      mark(newMarks, revised, start + newFrom, newEnd);
    } else {
      mark(oldMarks, old, start, oldEnd);
      mark(newMarks, revised, start, newEnd);
    }
    return [oldMarks, newMarks];
  }

  function highlightedDraft(text, marks) {
    let html = '', offset = 0;
    for (const [start, end] of marks) {
      html += esc(text.slice(offset, start));
      html += `<mark>${esc(text.slice(start, end))}</mark>`;
      offset = end;
    }
    return html + esc(text.slice(offset));
  }

  function patchKey(patch, index) {
    return String(patch.id ?? patch.oldStart ?? index);
  }

  function lines(start, end, text) {
    if (start == null) return null;
    const normalized = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
    return [start, end ?? (start + normalized.split('\n').length - 1)];
  }

  function lineLabel([start, end]) {
    return start === end ? String(start) : `${start}–${end}`;
  }

  function labeledLocation(patch, index) {
    const revision = lines(patch.newStart, patch.newEnd, patch.new);
    const location = revision ? `修改稿第 ${lineLabel(revision)} 行` : `第 ${index + 1} 段`;
    return [patch.source, location].filter(Boolean).join(' · ');
  }

  function fields(item, note = '') {
    const id = esc(item.id);
    const noteField = `<div class="review-note" data-review-note>
      <label class="field-label" for="note-${id}">备注</label>
      <textarea id="note-${id}" data-field="note" rows="1">${esc(note)}</textarea>
    </div>`;
    const patches = item.edits || [];
    if (!patches.length) return noteField;
    const fieldId = `adjusted-${id}`;
    const picker = patches.length > 1 ? `
      <label class="amend-picker"><span>调整段落</span><select data-amend-patch>
        ${patches.map((patch, index) => `<option value="${esc(patchKey(patch, index))}" ${index === (item.focusEdit ?? 0) ? 'selected' : ''}>${esc(labeledLocation(patch, index))}</option>`).join('')}
      </select></label>` : `<input type="hidden" data-amend-patch value="${esc(patchKey(patches[0], 0))}">`;
    return `${noteField}
      <div class="amend-editor" data-amend-editor hidden>
        <div class="amend-tools">${picker}<span data-amend-status role="status"></span></div>
        <div class="text-diff amend-comparison" role="group" aria-label="推荐稿与调整稿对照" tabindex="0">
          <figure class="diff-grid">
            <figcaption class="diff-row diff-header">
              <span><strong>推荐稿</strong><span>修改起点</span></span>
              <span><label for="${fieldId}"><strong>调整稿</strong></label><span>直接编辑</span></span>
            </figcaption>
            <div class="diff-row">
              <div class="amend-side" data-amend-old>
                <span class="amend-sign" aria-hidden="true">−</span>
                <pre class="amend-text"><code class="language-plaintext" data-amend-reference></code></pre>
              </div>
              <div class="amend-side" data-amend-new>
                <span class="amend-sign" aria-hidden="true">+</span>
                <div class="amend-input" data-amend-input>
                  <pre class="amend-text" aria-hidden="true"><code class="language-plaintext" data-amend-highlight></code></pre>
                  <textarea class="amend-text" id="${fieldId}" data-field="adjusted" spellcheck="false" aria-label="${id} 调整稿"></textarea>
                </div>
              </div>
            </div>
          </figure>
        </div>
      </div>`;
  }

  function selected(node, item) {
    const blockId = node.querySelector('[data-amend-patch]').value;
    const patch = item.edits.find((block, index) => patchKey(block, index) === blockId);
    return { blockId, recommended: patch.new.replace(/\r\n?/g, '\n') };
  }

  function paint(node, item, entry) {
    const panel = node.querySelector('[data-amend-editor]');
    if (!panel) return;
    panel.hidden = entry.decision !== 'amend';
    node.querySelector('[data-review-note]').hidden = !panel.hidden;
    if (panel.hidden) return;
    const { blockId, recommended } = selected(node, item);
    const editor = panel.querySelector('[data-field="adjusted"]');
    const revised = Object.hasOwn(entry.adjustments || {}, blockId) ? entry.adjustments[blockId] : recommended;
    if (editor.value !== revised) editor.value = revised;
    const [removed, added] = liveDiff(recommended, revised);
    panel.querySelector('[data-amend-reference]').innerHTML = highlightedDraft(recommended, removed) + '&#8203;';
    panel.querySelector('[data-amend-highlight]').innerHTML = highlightedDraft(revised, added) + '&#8203;';
    panel.querySelector('[data-amend-old]').classList.toggle('diff-removed', removed.length > 0);
    panel.querySelector('[data-amend-new]').classList.toggle('diff-added', added.length > 0);
    const count = changes(item, entry).length;
    const status = count ? `已调整 ${count} / ${item.edits.length} 段` : '尚未修改推荐稿';
    const statusNode = panel.querySelector('[data-amend-status]');
    if (statusNode.textContent !== status) statusNode.textContent = status;
  }

  function update(node, item, entry, text) {
    const { blockId, recommended } = selected(node, item);
    const adjustments = { ...entry.adjustments, [blockId]: text };
    // Textareas normalize line endings to LF. Preserve exact source bytes when unchanged.
    if (text === recommended) delete adjustments[blockId];
    return { ...entry, adjustments };
  }

  function changes(item, entry) {
    if (entry.decision !== 'amend') return [];
    return (item.edits || []).flatMap((patch, index) => {
      const id = patchKey(patch, index);
      const text = Object.hasOwn(entry.adjustments || {}, id) ? entry.adjustments[id] : undefined;
      return typeof text === 'string' && text !== patch.new ? [{
        id,
        source: patch.source,
        original: lines(patch.oldStart, patch.oldEnd, patch.old ?? ''),
        recommended: lines(patch.newStart, patch.newEnd, patch.new),
        text,
      }] : [];
    });
  }

  function markdown(items, state) {
    let result = '';
    for (const item of items) {
      const entry = state[item.id] || {};
      if (entry.decision !== 'amend' || !item.edits?.length) continue;
      const patches = changes(item, entry);
      result += `\n### ${item.id} · ${item.title}\n`;
      if (!patches.length) result += '\n此项尚无文字改动。\n';
      for (const patch of patches) {
        const location = patch.recommended ? `修改稿第 ${lineLabel(patch.recommended)} 行` : `段落 ${patch.id}`;
        const label = [patch.source, location].filter(Boolean).join(' · ');
        if (!patch.text) {
          result += `\n${label} · 调整为空文本。\n`;
          continue;
        }
        const fenceLength = (patch.text.match(/~+/g) || []).reduce((max, run) => Math.max(max, run.length + 1), 3);
        const fence = '~'.repeat(fenceLength);
        result += `\n${label}\n\n${fence}\n${patch.text}${patch.text.endsWith('\n') ? '' : '\n'}${fence}\n`;
      }
    }
    return result ? '\n## 调整稿\n' + result : '';
  }

  for (const [event, composing] of [['compositionstart', true], ['compositionend', false]]) {
    document.addEventListener(event, e => {
      e.target.closest?.('[data-amend-input]')?.classList.toggle('is-composing', composing);
    });
  }

  global.ReviewAmendment = { fields, paint, update, changes, markdown };
})(window);

// Keep navigation outside the editable document and the saved Markdown.
export function createOutline({ panel, rich, source, focusEditor, signal }) {
  const body = panel.querySelector(".en-body");
  const toc = panel.querySelector(".en-toc");
  const mirror = panel.querySelector(".en-measure");
  let entries = [], current = -1, frame, timer;
  const scroller = () => source.hidden ? body : source;
  function expand(open) {
    toc.classList.toggle("is-open", open);
    if (!open) follow();
  }
  function follow() {
    const item = toc.children[current];
    if (!item || toc.classList.contains("is-open")) return;
    if (item.offsetTop < toc.scrollTop || item.offsetTop + item.offsetHeight > toc.scrollTop + toc.clientHeight) {
      toc.scrollTop = item.offsetTop - (toc.clientHeight - item.offsetHeight) / 2;
    }
  }
  function track() {
    if (toc.hidden || panel.hidden) return;
    const area = scroller();
    const atEnd = area.scrollTop > 0 && area.scrollHeight - area.clientHeight - area.scrollTop < 2;
    let index = entries.length - 1;
    while (!atEnd && index > 0 && entries[index].top > area.scrollTop + 24) index--;
    if (index !== current) {
      toc.children[current]?.removeAttribute("aria-current");
      current = index;
      toc.children[current].setAttribute("aria-current", "location");
    }
    follow();
  }
  function measure() {
    if (toc.hidden || panel.hidden) return;
    const area = scroller();
    if (!source.hidden) mirror.style.width = source.clientWidth + "px";
    const origin = source.hidden ? body.getBoundingClientRect().top - body.scrollTop : mirror.getBoundingClientRect().top;
    for (const entry of entries) entry.top = entry.node.getBoundingClientRect().top - origin;
    track();
  }

  // A textarea has no DOM ranges. Match its wrapping to measure heading offsets
  // even after resizing the dock. Use the editor's lexer to skip fenced code.
  function sourceEntries(parser) {
    const text = source.value;
    const result = [];
    let offset = 0, start = 0;
    for (const token of parser.lexer(text)) {
      if (token.type === "heading" && token.text.trim()) {
        const pos = text.indexOf(token.raw, offset);
        if (pos < 0) continue;
        const node = document.createElement("span");
        node.textContent = text[pos];
        mirror.append(text.slice(start, pos), node);
        start = pos + 1;
        result.push({ node, depth: token.depth, label: token.text.trim() });
        offset = pos;
      }
      offset += token.raw.length;
    }
    return result;
  }

  function render(next) {
    const same = next.length === entries.length && next.every((h, i) =>
      h.depth === entries[i].depth && h.label === entries[i].label);
    entries = next;
    toc.hidden = next.length < 3;
    if (!same) {
      current = -1;
      toc.replaceChildren();
      if (toc.hidden) { expand(false); return; }
      const shallowest = Math.min(...next.map(h => h.depth));
      next.forEach(({ depth, label }, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.dataset.index = index;
        item.style.setProperty("--depth", depth - shallowest);
        item.setAttribute("aria-label", label);
        const caption = document.createElement("span");
        caption.textContent = label;
        item.append(caption);
        toc.append(item);
      });
    }
    measure();
  }

  function update(editor, immediate = false) {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (source.hidden) {
      mirror.replaceChildren();
      frame = requestAnimationFrame(() => {
        const nodes = rich.querySelectorAll("h1,h2,h3,h4,h5,h6");
        render(Array.from(nodes).filter(node => !node.closest(".en-embed")).map(node => ({
          node, depth: Number(node.tagName[1]), label: node.textContent.trim()
        })).filter(h => h.label));
      });
    } else {
      const refresh = () => {
        mirror.replaceChildren();
        render(editor?.markdown ? sourceEntries(editor.markdown.instance) : []);
      };
      if (immediate) refresh();
      else timer = setTimeout(refresh, 120);
    }
  }

  const observer = new ResizeObserver(measure);
  observer.observe(body);
  observer.observe(rich);
  body.addEventListener("scroll", track, { passive: true });
  source.addEventListener("scroll", track, { passive: true });
  toc.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") expand(true); });
  toc.addEventListener("pointerleave", e => {
    if (e.pointerType !== "touch" && !toc.contains(document.activeElement)) expand(false);
  });
  toc.addEventListener("focusin", () => expand(true));
  toc.addEventListener("focusout", e => { if (!toc.contains(e.relatedTarget)) expand(false); });
  toc.addEventListener("mousedown", e => e.preventDefault());
  document.addEventListener("pointerdown", e => {
    if (toc.classList.contains("is-open") && !toc.contains(e.target)) expand(false);
  }, { signal });
  toc.addEventListener("click", e => {
    const item = e.target.closest("button");
    if (!item) return;
    if (!toc.classList.contains("is-open")) { expand(true); return; }
    const entry = entries[item.dataset.index];
    scroller().scrollTo({ top: entry.top - 16, behavior: "instant" });
    if (e.detail === 0) focusEditor();
    expand(false);
  });
  panel.addEventListener("keydown", e => {
    if (e.key === "Escape" && toc.classList.contains("is-open")) {
      e.preventDefault();
      expand(false);
      if (toc.contains(document.activeElement)) focusEditor();
    }
  }, { signal });
  signal.addEventListener("abort", () => {
    observer.disconnect();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  });
  return update;
}

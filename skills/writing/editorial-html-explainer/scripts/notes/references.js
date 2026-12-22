import { Node, nodeInputRule } from "@tiptap/core";

const REF = /^\[\[[#@][^\[\]\n]+\]\]/;
const DRAFT = /\[\[([#@][^\[\]\n]*)?$/;
const compact = text => text.replace(/\s+/g, " ").trim();

function sectionIndex() {
  const nav = new Map();
  for (const a of document.querySelectorAll('#directory nav a[href^="#"]')) {
    const label = a.cloneNode(true);
    label.querySelector("em")?.remove();
    nav.set(a.hash.slice(1), compact(label.textContent));
  }
  return Array.from(document.querySelectorAll("main section[id], main article[id]"), target => {
    const heading = compact(target.querySelector("h1,h2,h3,h4")?.textContent || "");
    const title = nav.get(target.id) || heading || target.id;
    const sub = target.matches("article") ? nav.get(target.closest("section")?.id) : "";
    return { id: target.id, title, heading, sub, target };
  });
}

export function createReferences({ panel, rich, source, annotations, getEditor }) {
  const sections = sectionIndex();
  const workspace = panel.querySelector(".en-workspace");
  const popup = document.createElement("div");
  popup.className = "en-suggest";
  popup.hidden = true;
  popup.setAttribute("role", "listbox");
  popup.setAttribute("aria-label", "引用文章内容");
  workspace.append(popup);

  function refreshThread(id) {
    const thread = annotations.threads().find(t => t.id === id);
    for (const el of rich.querySelectorAll(".en-embed")) {
      if (el.dataset.thread === id) drawThread(el, thread);
    }
  }
  function drawThread(dom, thread) {
    const draft = dom.querySelector("[data-ed-reply-form]:not([hidden])");
    if (thread) {
      dom.innerHTML = annotations.render(thread);
      if (draft) dom.querySelector("[data-ed-reply-form]").replaceWith(draft);
    } else dom.textContent = "原批注已删除或无法找到";
    dom.classList.toggle("is-missing", !thread);
  }
  function section(key) {
    return sections.find(s => s.id === key) || sections.find(s => s.title === key || s.heading === key);
  }
  // The note stores an atomic reference. Rendered quotes and replies never
  // enter the Markdown serializer or the note's editing history.
  const extension = Node.create({
    name: "articleRef", inline: true, group: "inline", atom: true,
    addAttributes() { return { raw: { default: "" } }; },
    parseHTML() {
      return [{ tag: "span[data-article-ref]", getAttrs: el => {
        const raw = el.dataset.articleRef;
        return REF.exec(raw)?.[0] === raw ? { raw } : false;
      } }];
    },
    renderHTML({ node }) { return ["span", { "data-article-ref": node.attrs.raw }, node.attrs.raw]; },
    renderText: ({ node }) => node.attrs.raw,
    renderMarkdown: node => node.attrs.raw,
    markdownTokenizer: {
      name: "articleRef", level: "inline",
      start: src => src.search(/\[\[[#@]/),
      tokenize(src) {
        const raw = REF.exec(src)?.[0];
        if (raw) return { type: "articleRef", raw };
      }
    },
    parseMarkdown: (token, h) => h.createNode("articleRef", { raw: token.raw }),
    addInputRules() {
      return [nodeInputRule({
        find: /\[\[[#@][^\[\]\n]+\]\]$/, type: this.type, getAttributes: match => ({ raw: match[0] })
      })];
    },
    addNodeView() {
      return ({ node }) => {
        const raw = node.attrs.raw;
        const [key, alias] = raw.slice(3, -2).split("|").map(s => s.trim());
        const dom = document.createElement("span");
        dom.contentEditable = "false";
        if (raw[2] === "@") {
          dom.className = "en-embed";
          dom.dataset.thread = key;
          drawThread(dom, annotations.threads().find(t => t.id === key));
        } else {
          dom.className = "en-section";
          const item = section(key);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.textContent = "# " + (alias || item?.title || key);
          btn.disabled = !item;
          btn.title = item ? "跳转到「" + item.title + "」" : "原章节已不存在";
          btn.addEventListener("mousedown", e => e.preventDefault());
          btn.addEventListener("click", () => item.target.scrollIntoView({ block: "start" }));
          dom.append(btn);
        }
        return { dom, stopEvent: () => true, ignoreMutation: () => true };
      };
    }
  });

  let draft, options = [], active = 0;
  function close() {
    draft = null;
    popup.hidden = true;
  }
  function match() {
    const editor = getEditor();
    if (!source.hidden) {
      if (source !== document.activeElement || source.selectionStart !== source.selectionEnd) return;
      const end = source.selectionStart;
      const before = source.value.slice(0, end);
      const found = DRAFT.exec(before);
      if (!found || /^( {0,3})(`{3,}|~{3,})/m.test(before) &&
          editor?.markdown?.instance.lexer(before).at(-1)?.type === "code") return;
      return { start: end - found[0].length, end, query: found[1] || "", raw: true };
    }
    if (!editor?.isFocused || !editor.state.selection.empty || document.activeElement.closest(".en-embed")) return;
    const { $from } = editor.state.selection;
    if ($from.parent.type.spec.code || $from.marks().some(m => m.type.spec.code)) return;
    const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\ufffc");
    const found = DRAFT.exec(before);
    if (found) return { start: $from.pos - found[0].length, end: $from.pos, query: found[1] || "" };
  }
  function candidates(query) {
    if (!query) return [
      { kind: "#", title: "引用章节", detail: "点击跳转到正文" },
      { kind: "@", title: "嵌入高亮与批注", detail: "与原批注同步编辑" }
    ];
    const kind = query[0], terms = query.slice(1).toLowerCase().trim().split(/\s+/);
    const list = kind === "#" ? sections.map(s => ({
      kind, title: s.title, detail: s.sub || "", search: s.heading, id: s.id
    })) : annotations.threads().filter(t => t.anchor?.type === "text").map(t => ({
      kind, title: compact(t.anchor.quote), color: t.color, id: t.id,
      detail: t.replies.map(r => compact(r.text)).join(" · ") || "仅高亮",
      search: section(t.anchor.sectionId)?.title || ""
    }));
    return list.filter(o => {
      const text = [o.title, o.detail, o.search, o.id].join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    });
  }
  function highlight(index) {
    if (!options.length) return;
    popup.children[active]?.setAttribute("aria-selected", "false");
    active = (index + options.length) % options.length;
    const item = popup.children[active];
    item.setAttribute("aria-selected", "true");
    if (item.offsetTop < popup.scrollTop) popup.scrollTop = item.offsetTop;
    if (item.offsetTop + item.offsetHeight > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = item.offsetTop + item.offsetHeight - popup.clientHeight;
    }
  }
  function position() {
    if (!draft || panel.hidden) return;
    const box = workspace.getBoundingClientRect();
    let caret;
    if (draft.raw) {
      const mirror = document.createElement("div");
      mirror.className = "en-measure";
      mirror.style.width = source.clientWidth + "px";
      const marker = document.createElement("span");
      marker.textContent = "\u200b";
      mirror.append(source.value.slice(0, draft.end), marker);
      workspace.append(mirror);
      const rect = marker.getBoundingClientRect();
      caret = { left: rect.left, top: rect.top - source.scrollTop, bottom: rect.bottom - source.scrollTop };
      mirror.remove();
    } else caret = getEditor().view.coordsAtPos(draft.end);
    const above = caret.top - box.top - 4, below = box.bottom - caret.bottom - 4;
    const up = above > below && below < 210;
    popup.style.maxHeight = Math.min(268, Math.max(72, up ? above : below)) + "px";
    popup.style.left = Math.max(3, Math.min(box.width - popup.offsetWidth - 3, caret.left - box.left)) + "px";
    popup.style.top = Math.max(0, Math.min(box.height - popup.offsetHeight,
      up ? above - popup.offsetHeight : box.height - below)) + "px";
  }
  function suggest() {
    const next = match();
    if (!next || panel.hidden) return close();
    if (draft && next.start === draft.start && next.query === draft.query && next.raw === draft.raw) return;
    draft = next;
    options = candidates(draft.query);
    popup.replaceChildren();
    options.forEach((item, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.tabIndex = -1;
      button.setAttribute("role", "option");
      button.dataset.choice = i;
      const icon = document.createElement("i");
      icon.textContent = item.kind;
      if (item.color) icon.dataset.edColor = item.color;
      const title = document.createElement("span");
      title.textContent = item.title;
      button.append(icon, title);
      if (item.detail) {
        const detail = document.createElement("small");
        detail.textContent = item.detail;
        button.append(detail);
      }
      popup.append(button);
    });
    if (!options.length) popup.textContent = draft.query[0] === "#" ? "没有匹配的章节" : "没有匹配的高亮或批注";
    popup.hidden = false;
    position();
    highlight(0);
  }
  function choose(index) {
    if (!draft || !options[index]) return;
    const { start, end, raw } = draft;
    const { kind, id } = options[index];
    const value = "[[" + kind + (id ? id + "]]" : "");
    close();
    if (raw) {
      source.setSelectionRange(start, end);
      if (!document.execCommand("insertText", false, value)) {
        source.setRangeText(value, start, end, "end");
        source.dispatchEvent(new Event("input"));
      }
    } else {
      const content = id ? { type: "articleRef", attrs: { raw: value } } : value;
      getEditor().chain().focus().insertContentAt({ from: start, to: end }, content).run();
    }
    if (!id) suggest();
  }
  popup.addEventListener("mousedown", e => e.preventDefault());
  popup.addEventListener("click", e => {
    const option = e.target.closest("[data-choice]");
    if (option) choose(Number(option.dataset.choice));
  });
  panel.addEventListener("keydown", e => {
    if (!draft || e.isComposing || e.keyCode === 229) return;
    if (!["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"].includes(e.key)) return;
    if (!options.length && e.key !== "Escape") { close(); return; }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") close();
    else if (e.key.startsWith("Arrow")) highlight(active + (e.key === "ArrowDown" ? 1 : -1));
    else choose(active);
  }, true);
  source.addEventListener("input", suggest);
  source.addEventListener("click", suggest);
  source.addEventListener("keyup", e => { if (["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) suggest(); });
  panel.addEventListener("focusout", close);
  document.addEventListener("pointerdown", e => { if (!popup.contains(e.target)) close(); });
  new ResizeObserver(position).observe(workspace);
  return { extension, suggest, refreshThread };
}

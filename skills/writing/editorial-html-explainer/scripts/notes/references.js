import { splitTarget, resolveArticle, destination, readTargets } from "./library.js";
import { Node, nodeInputRule } from "@tiptap/core";

const REF = /^\[\[[^\[\]\n]+\]\]/;
const DRAFT = /\[\[([^\[\]\n]*)$/;
const compact = text => text.replace(/\s+/g, " ").trim();

function sectionIndex() {
  const titles = new Map();
  return Array.from(document.querySelectorAll('#directory nav a[href^="#"]'), link => {
    const id = link.getAttribute("href").slice(1);
    const target = document.getElementById(id);
    const label = link.cloneNode(true);
    label.querySelector("em")?.remove();
    const title = compact(label.textContent);
    titles.set(id, title);
    const heading = compact(target.querySelector("h1,h2,h3,h4")?.textContent || title);
    const sub = titles.get(target.parentElement.closest("section")?.id) || "";
    return { id, title, heading, sub, target };
  });
}

export function createReferences({ panel, rich, source, annotations, post, owner, globalNote, signal, selectNote, navigateArticle, fullscreen, getEditor }) {
  let sections = sectionIndex();
  const workspace = panel.querySelector(".en-workspace");
  const popup = document.createElement("div");
  popup.className = "en-suggest";
  popup.hidden = true;
  popup.setAttribute("role", "listbox");
  popup.setAttribute("aria-label", "引用文章或笔记");
  workspace.append(popup);

  let catalog = [], loading = false, unavailable = false, revision = 0;
  const targets = new Map();
  async function loadLibrary() {
    if (!post) return;
    const current = ++revision;
    loading = true;
    try {
      const response = await post("/library", {});
      if (!response.ok) throw Error();
      const rows = await response.json();
      if (current !== revision) return;
      catalog = rows.filter(a => a.refKey);
      unavailable = false;
      targets.clear();
    } catch {
      if (current !== revision) return;
      unavailable = true;
      catalog = [];
    }
    loading = false;
    redraw();
  }
  function redraw() {
    rich.querySelectorAll("[data-remote-ref]").forEach(drawRemote);
    if (draft) { draft = null; suggest(); }
  }
  function getTargets(article, kind) {
    if (article.kind !== "article") return [];
    if (article.url === location.pathname) return kind === "#" ? sections : annotations.threads();
    const key = article.url + kind;
    if (!targets.has(key)) {
      targets.set(key, null);
      const request = revision;
      readTargets(post, article, kind).then(data => {
          if (request !== revision) return;
          targets.set(key, data);
          redraw();
        }).catch(() => {
          if (request !== revision) return;
          targets.set(key, false);
          redraw();
        });
    }
    return targets.get(key);
  }
  function drawRemote(dom) {
    const { name, kind, id, alias } = splitTarget(dom.dataset.remoteRef);
    const article = resolveArticle(catalog, name);
    const items = article && kind ? getTargets(article, kind) : [];
    const target = kind && items ? items.find(item => item.id === id) : article;
    const draftForm = dom.querySelector("[data-ed-reply-form]:not([hidden])");
    if (draftForm && !draftForm.dataset.saving) return;
    delete dom.dataset.thread;
    dom.replaceChildren();
    dom.classList.remove("is-missing");
    if (!article || !items || !target) {
      const pending = loading || items === null;
      dom.classList.toggle("is-missing", !pending);
      dom.textContent = name + " · " + (pending ? "正在读取…" : !post || unavailable ? "请在本地预览服务中查看" :
        !article ? "目标未登记或名称重复" : items === false ? "读取失败" : "原引用已失效");
      return;
    }
    const link = document.createElement("a");
    link.href = destination(article, kind, id);
    link.title = article.path;
    link.textContent = alias || article.title + (kind === "#" ? " · " + target.title : "");
    link.className = article.kind === "note" ? "en-remote-link en-note-link" : "en-remote-link";
    link.addEventListener("mousedown", e => e.preventDefault());
    link.addEventListener("click", e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (article.kind === "note" && selectNote) {
        e.preventDefault();
        selectNote(article);
      } else if (article.kind === "bookmark" && article.url !== location.pathname) {
        e.preventDefault();
        navigateArticle(link.href);
      } else if (article.url === location.pathname) {
        fullscreen?.(false);
      }
    });
    dom.append(link);
    if (kind !== "@") return;
    const body = document.createElement("span");
    body.innerHTML = annotations.render(target);
    dom.append(body);
    if (article.url === location.pathname) {
      dom.dataset.thread = id;
      return;
    }
    annotations.bind(body.querySelector(".ed-thread"), {
      thread: target,
      navigate(e) {
        e.preventDefault();
        if (e.metaKey || e.ctrlKey) window.open(link.href, "_blank", "noopener");
        else navigateArticle(link.href);
      },
      async apply(edit) {
        try {
          const latest = await post("/library", {});
          if (!latest.ok || !(await latest.json()).some(a => a.url === article.url && a.refKey === article.refKey)) throw Error();
          const response = await post("/comments", [{ ...edit, at: new Date().toISOString() }], article.url.split("/")[2]);
          if (!response.ok) throw Error();
          await loadLibrary();
          return true;
        } catch {
          const warning = document.createElement("span");
          warning.className = "en-comment-warning";
          warning.textContent = "未保存。请检查原文是否已变更。";
          dom.querySelector(".en-comment-warning")?.remove();
          dom.append(warning);
          return false;
        }
      }
    });
  }

  function refreshThread(id) {
    const thread = annotations.threads().find(t => t.id === id);
    for (const el of rich.querySelectorAll(".en-embed")) {
      if (el.dataset.thread === id) {
        if (el.dataset.remoteRef) drawRemote(el);
        else drawThread(el, thread);
      }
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
  function renderReference(dom, raw) {
    delete dom.dataset.remoteRef;
    delete dom.dataset.thread;
    dom.replaceChildren();
    const [key, alias] = raw.slice(3, -2).split("|").map(s => s.trim());
    if (!"#@".includes(raw[2]) || (owner && !globalNote)) {
      dom.dataset.remoteRef = ("#@".includes(raw[2]) ? owner.refKey : "") + raw.slice(2, -2);
      dom.className = splitTarget(dom.dataset.remoteRef).kind === "@" ? "en-embed" : "en-section";
      drawRemote(dom);
    } else if (raw[2] === "@") {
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
      btn.addEventListener("click", () => { fullscreen?.(false); item.target.scrollIntoView({ block: "start" }); });
      dom.append(btn);
    }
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
      start: src => src.indexOf("[["),
      tokenize(src) {
        const raw = REF.exec(src)?.[0];
        if (raw) return { type: "articleRef", raw };
      }
    },
    parseMarkdown: (token, h) => h.createNode("articleRef", { raw: token.raw }),
    addInputRules() {
      return [nodeInputRule({
        find: /\[\[[^\[\]\n]+\]\]$/, type: this.type, getAttributes: match => ({ raw: match[0] })
      })];
    },
    addNodeView() {
      return ({ node }) => {
        const raw = node.attrs.raw;
        const dom = document.createElement("span");
        dom.contentEditable = "false";
        dom.dataset.noteRef = raw;
        renderReference(dom, raw);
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
  let emptyMessage = "";
  function candidates(query) {
    const { name, kind, id } = splitTarget(query);
    const article = name && resolveArticle(catalog, name);
    const scope = article ? article.refKey : "";
    const actions = (!article && globalNote) || (article && article.kind !== "article") ? [] : [
      { kind: "#", title: "引用章节", detail: article?.title || "点击跳转到正文", scope },
      { kind: "@", title: "嵌入高亮与批注", detail: article?.title || "与原批注同步编辑", scope }
    ];
    emptyMessage = loading ? "正在读取登记表…" : !post || unavailable ? "请使用本地预览服务" : "没有匹配的文章或笔记";
    if (kind && ((article && article.kind !== "article") || (!name && globalNote))) {
      emptyMessage = "先选择文章，再引用章节或批注";
      return [];
    }
    if (name && !kind && article) {
      const similar = catalog.filter(a => a !== article && !a.current &&
        a.refKey.toLowerCase().startsWith(name.toLowerCase()));
      return [...actions, { kind: "↗", title: article.kind === "note" ? "引用全局笔记" : article.kind === "bookmark" ? "引用书签" : "引用整篇文章", detail: article.title, scope, article: true },
        ...similar.map(a => ({kind: "↗", title: a.title, detail: a.refKey + " · " + a.path, scope: a.refKey, article: a.kind !== "article"}))];
    }
    if (!kind || (name && !article)) {
      const parts = name.toLowerCase().split(/\s+/);
      const results = catalog.filter(a => !a.current && (!kind || a.kind === "article") && parts.every(part =>
        [a.refKey,a.title,a.originalTitle,a.path].some(v => v.toLowerCase().includes(part))));
      return [...(!name ? actions : []), ...results.map(a => ({
        kind: "↗", title: a.title, detail: a.refKey + " · " + a.path, scope: a.refKey, article: a.kind !== "article", next: kind + id
      }))];
    }
    const origin = article || owner;
    const items = origin ? getTargets(origin, kind) : kind === "#" ? sections : annotations.threads();
    if (!items) {
      emptyMessage = items === false ? "读取目标文章失败" : "正在读取目标文章…";
      return [];
    }
    emptyMessage = kind === "#" ? "没有匹配的章节" : "没有匹配的高亮或批注";
    const terms = id.toLowerCase().split(/\s+/);
    const list = kind === "#" ? items.map(s => ({
      kind, scope, title: s.title, detail: article?.title || s.sub || "", search: s.heading, id: s.id
    })) : items.filter(t => t.anchor?.type === "text").map(t => ({
      kind, scope, title: compact(t.anchor.quote), color: t.color, id: t.id,
      detail: [article?.title, t.replies.map(r => compact(r.text)).join(" · ") || "仅高亮"].filter(Boolean).join(" · "),
      search: article ? t.anchor.sectionTitle : section(t.anchor.sectionId)?.title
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
    if (!options.length) popup.textContent = emptyMessage;
    popup.hidden = false;
    position();
    highlight(0);
  }
  function choose(index) {
    if (!draft || !options[index]) return;
    const { start, end, raw } = draft;
    const { kind, scope, id, article, next } = options[index];
    const done = !!(id || article);
    const value = "[[" + scope + (kind === "↗" ? next || "" : kind + (id || "")) + (done ? "]]" : "");
    close();
    if (raw) {
      source.setSelectionRange(start, end);
      if (!document.execCommand("insertText", false, value)) {
        source.setRangeText(value, start, end, "end");
        source.dispatchEvent(new Event("input"));
      }
    } else {
      const content = done ? { type: "articleRef", attrs: { raw: value } } : value;
      getEditor().chain().focus().insertContentAt({ from: start, to: end }, content).run();
    }
    if (!done) suggest();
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
  }, { capture: true, signal });
  source.addEventListener("input", suggest);
  source.addEventListener("click", suggest);
  source.addEventListener("keyup", e => { if (["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) suggest(); });
  panel.addEventListener("focusout", close, { signal });
  document.addEventListener("pointerdown", e => { if (!popup.contains(e.target)) close(); }, { signal });
  const observer = new ResizeObserver(position);
  observer.observe(workspace);
  signal.addEventListener("abort", () => { revision++; observer.disconnect(); });
  function attach(host, entries) {
    // Cache the previous article's targets before changing the relative-reference scope.
    const previous = entries.find(item => item.current);
    if (previous?.kind === "article") {
      targets.set(previous.url + "#", sections.map(({id, title, heading, sub}) => ({id, title, heading, sub})));
      targets.set(previous.url + "@", annotations.threads());
    }
    for (const [key, items] of targets) if (!items) targets.delete(key);
    revision++;
    loading = unavailable = false;
    ({ owner, post, annotations, selectNote, navigateArticle, fullscreen } = host);
    sections = sectionIndex();
    catalog = entries.filter(item => item.refKey).map(item => ({
      ...item, current: item.url === (owner?.url || location.pathname)
    }));
    close();
    for (const dom of rich.querySelectorAll("[data-note-ref]")) {
      const form = dom.querySelector("[data-ed-reply-form]:not([hidden])");
      // A local thread becomes remote on navigation. Bind its card to the
      // original article even while editing, since IDs are local to a document.
      if (form && !dom.dataset.thread && dom.dataset.remoteRef &&
          resolveArticle(catalog, splitTarget(dom.dataset.remoteRef).name)?.url !== location.pathname) continue;
      renderReference(dom, dom.dataset.noteRef);
      if (form) dom.querySelector("[data-ed-reply-form]")?.replaceWith(form);
    }
  }
  return { extension, suggest, refreshThread, loadLibrary, attach };
}

import "./graph.js";
import { noteAnnotations } from "./annotations.js";
import { createReferences } from "./references.js";
import { createOutline } from "./outline.js";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { markdownExtensions, markdownProps } from "./markdown.js";
import {
  createElement, Heading1, Heading2, Heading3, TextQuote, Bold, Italic, Underline,
  Strikethrough, Code, Highlighter, List, ListOrdered, ListTodo, Image as Picture,
  Link, CodeXml, Eye, Download, Ellipsis, X, Undo2, Redo2, Check, RotateCw, ArrowLeftRight, CornerUpLeft, Maximize2, Minimize2,
} from "lucide";

function icon(glyph) {
  const svg = createElement(glyph);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
function button(name, title, glyph, run) {
  const el = document.createElement("button");
  el.type = "button";
  el.dataset.noteAction = name;
  el.title = title;
  el.setAttribute("aria-label", title);
  el.append(icon(glyph));
  el.addEventListener("mousedown", e => e.preventDefault());
  el.addEventListener("click", run);
  return el;
}

function readDraft(draftKey = "ed-note-v1:" + location.pathname) {
  try { return JSON.parse(localStorage.getItem(draftKey)); } catch { return null; }
}
async function readBase(post) {
  if (post) {
    const response = await post("/notes", {});
    if (!response.ok) throw new Error("读取全文笔记失败");
    return response.json();
  }
  const data = document.getElementById("editorial-notes-data");
  return { markdown: data ? JSON.parse(data.textContent).markdown : "" };
}

// Export can read a note without mounting the editor or updating its sidecar.
window.readEditorialNote = async (post, notebook) =>
  notebook?.getMarkdown() ?? readDraft()?.markdown ?? (await readBase(post)).markdown;

window.mountEditorialNotes = function ({ panel, post, filename, close, annotations, owner, pick, goHome, fullscreen, selectNote, navigateArticle }) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const draftKey = "ed-note-v1:" + (owner?.url || location.pathname);
  const globalNote = owner ? owner.kind !== "article" : document.body.matches("[data-global-note],[data-bookmark]");
  panel.classList.toggle("en-global", globalNote);
  const name = filename.replace(/\.html?$/i, ".notes.md");
  let editor, base = "", markdown = "", timer, sending = false, sourceMode = false;
  let ready = false, loading = false, conflict = false;
  panel.innerHTML = `
    <div class="en-toolbar">
      <div class="en-format" role="toolbar" aria-label="Markdown 格式"><div class="en-visible"></div><div class="en-extra" hidden></div></div>
      <div class="en-head-tools"></div>
    </div>
    <form class="en-address" hidden><input type="url" placeholder="https://" aria-label="链接地址" required></form>
    <div class="en-workspace">
      <div class="en-body"><div class="en-rich"></div><textarea class="en-source" hidden aria-label="Markdown 源码" spellcheck="false" placeholder="用 Markdown 记录想法…"></textarea></div>
      <div class="en-measure" aria-hidden="true"></div>
      <nav class="en-toc" aria-label="笔记目录" hidden></nav>
    </div>
    <div class="en-comment-warning" hidden role="alert">批注保存失败，请到「高亮与批注」重试。</div>
    <div class="en-bottom"><div class="en-views"></div><span class="en-current" hidden></span><span class="en-status" role="status"></span><span class="en-count"></span></div>`;
  const $ = sel => panel.querySelector(sel);
  const status = $(".en-status"), rich = $(".en-rich"), source = $(".en-source");
  const marks = noteAnnotations({ threads: () => owner ? [] : annotations.threads() });
  const refs = createReferences({ panel, rich, source, annotations, post, owner, globalNote, signal, selectNote, navigateArticle, fullscreen, getEditor: () => editor });
  const updateOutline = createOutline({ panel, rich, source, focusEditor, signal });
  const bar = $(".en-format"), row = $(".en-visible"), extra = $(".en-extra");
  const form = $(".en-address"), url = form.querySelector("input");
  const retry = button("retry", "重试保存", RotateCw, () => ready ? flush() : open());
  retry.hidden = true;
  const download = button("download", "下载 Markdown", Download, () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    a.download = name;
    a.click();
    if (conflict) {
      try { localStorage.removeItem(draftKey); } catch {}
      message("请确认草稿已下载，再刷新读取文件。", true);
    }
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const tools = $(".en-head-tools");
  let expand;
  function syncSize() {
    if (!expand) return;
    const full = panel.classList.contains("en-full");
    expand.title = full ? "退出全屏" : "全屏显示";
    expand.setAttribute("aria-label", expand.title);
    expand.setAttribute("aria-pressed", String(full));
    expand.replaceChildren(icon(full ? Minimize2 : Maximize2));
  }
  function bindTools() {
    const label = $(".en-current");
    label.hidden = !owner;
    label.textContent = label.title = "";
    panel.setAttribute("aria-label", owner?.title || (globalNote ? "全局笔记" : "全文笔记"));
    tools.replaceChildren();
    expand = null;
    if (owner) {
      label.textContent = owner.title;
      label.title = (owner.kind === "bookmark" ? "书签笔记" : globalNote ? "全局笔记" : "文章笔记") + " · " + (owner.path || name);
    }
    if (goHome) tools.append(button("home", document.body.hasAttribute("data-bookmark") ? "返回当前书签笔记" : "返回当前文章笔记", CornerUpLeft, goHome));
    if (pick) {
      const choose = button("switch", "切换笔记", ArrowLeftRight, pick);
      choose.setAttribute("aria-haspopup", "dialog");
      tools.append(choose);
    }
    tools.append(retry, download);
    if (fullscreen) {
      expand = button("fullscreen", "全屏显示", Maximize2, () => fullscreen(!panel.classList.contains("en-full")));
      tools.append(expand);
      syncSize();
    }
    if (close) tools.append(button("close", "关闭笔记面板", X, close));
  }
  bindTools();
  const navigationFailure = "文章加载失败，请重新点击链接";
  function message(text, error = false) {
    status.textContent = text;
    status.title = text;
    status.classList.toggle("en-error", error);
    retry.hidden = !error || conflict || !post;
  }
  function count() {
    const text = sourceMode ? markdown : editor.getText();
    $(".en-count").textContent = Array.from(text.replace(/\s/g, "")).length + " 字";
  }
  function cache() {
    try {
      if (post && markdown === base && !sending) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey, JSON.stringify({ markdown, base }));
      return true;
    } catch { return false; }
  }
  function changed(text) {
    markdown = text;
    updateOutline(editor);
    count();
    const cached = cache();
    if (!post) {
      message(cached ? "已保存到此浏览器" : "请下载笔记保存", !cached);
      return;
    }
    if (conflict) return warnConflict();
    message("正在保存…");
    clearTimeout(timer);
    timer = setTimeout(flush, 380);
  }
  function warnConflict() {
    conflict = true;
    message("文件已在别处修改。请先下载草稿，再刷新。", true);
  }
  // A switch joins any in-flight save, including edits queued during that request.
  function flush() {
    clearTimeout(timer);
    if (sending) return sending;
    if (!post || !ready || markdown === base) return Promise.resolve(true);
    if (conflict) return Promise.resolve(false);
    sending = save().finally(() => {
      sending = false;
      cache();
    });
    return sending;
  }
  async function save() {
    try {
      while (markdown !== base) {
        const sent = markdown;
        const response = await post("/notes", { base, markdown: sent });
        if (response.status === 409) { warnConflict(); return false; }
        if (response.status !== 204) throw new Error();
        base = sent;
      }
      message("已保存");
      return true;
    } catch {
      message("保存失败，请重试或下载", true);
      return false;
    }
  }

  // Each action has a rich-text command and its source-mode spelling.
  const actions = [
    ["heading1", "一级标题", Heading1, 0, "# "],
    ["heading2", "二级标题", Heading2, 0, "## "],
    ["heading3", "三级标题", Heading3, 0, "### "],
    ["blockquote", "引用", TextQuote, 0, "> "],
    ["bold", "粗体 ⌘B", Bold, 1, "**"],
    ["italic", "斜体 ⌘I", Italic, 1, "*"],
    ["underline", "下划线 ⌘U", Underline, 1, "<u>", "</u>"],
    ["strike", "删除线", Strikethrough, 1, "~~"],
    ["code", "行内代码", Code, 1, "`"],
    ["highlight", "高亮", Highlighter, 1, "=="],
    ["bulletList", "无序列表", List, 2, "- "],
    ["orderedList", "有序列表", ListOrdered, 2, "1. "],
    ["taskList", "待办列表", ListTodo, 2, "- [ ] "],
    ["link", "链接 ⌘K", Link, 3],
    ["image", "图片链接", Picture, 3],
    ["undo", "撤销 ⌘Z", Undo2, 4],
    ["redo", "重做 ⇧⌘Z", Redo2, 4],
  ];
  function sourceAction(action, href) {
    const [key, , , group, prefix, suffix = prefix] = action;
    source.focus();
    if (group === 4) return document.execCommand(key);
    let from = source.selectionStart, to = source.selectionEnd;
    const value = source.value;
    let text, caret;
    if (group === 0 || group === 2) {
      from = value.lastIndexOf("\n", from - 1) + 1;
      const end = value.indexOf("\n", Math.max(from, to - 1));
      to = end < 0 ? value.length : end;
      const lines = value.slice(from, to).split("\n");
      const has = lines.every(line => key === "orderedList" ? /^\d+\. /.test(line) : line.startsWith(prefix));
      text = lines.map((line, i) => {
        const head = key === "orderedList" ? (i + 1) + ". " : prefix;
        const raw = line.replace(/^(?:#{1,6} |>|[-*] (?:\[[ xX]\] )?|\d+\. ) ?/, "");
        return has ? raw : head + raw;
      }).join("\n");
    } else {
      const selected = value.slice(from, to);
      const left = group === 3 ? (key === "image" ? "![" : "[") : prefix;
      const right = group === 3 ? "](" + href + ")" : suffix;
      if (selected.startsWith(left) && selected.endsWith(right) && selected.length >= left.length + right.length) {
        text = selected.slice(left.length, -right.length);
      } else {
        text = left + (selected || (key === "link" ? href : "")) + right;
        if (!selected && group === 1) caret = from + left.length;
      }
    }
    source.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, text)) source.setRangeText(text, from, to, "end");
    if (caret != null) source.setSelectionRange(caret, caret);
    else if (from !== to) source.setSelectionRange(from, from + text.length);
    if (markdown !== source.value) changed(source.value);
  }
  let addressAction;
  function focusEditor() {
    if (sourceMode) source.focus({ preventScroll: true });
    else editor?.commands.focus(undefined, { scrollIntoView: false });
  }
  function run(action, href) {
    if (!ready) return;
    const [key, , , group] = action;
    menu(false);
    if (group === 3 && !href) {
      if (key === "link" && !sourceMode && editor.isActive("link")) {
        editor.chain().focus().extendMarkRange("link").unsetLink().run();
        return;
      }
      addressAction = action;
      form.hidden = false;
      url.value = "";
      url.setCustomValidity("");
      url.placeholder = key === "link" ? "链接地址 https://…" : "图片地址 https://…";
      url.focus();
      return;
    }
    if (sourceMode) return sourceAction(action, href);
    const chain = editor.chain().focus();
    if (key.startsWith("heading")) chain.toggleHeading({ level: Number(key.slice(-1)) }).run();
    else if (key === "image") chain.setImage({ src: href }).run();
    else if (key === "link") {
      if (editor.state.selection.empty) chain.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
      else chain.setLink({ href }).run();
    } else if (group === 4) chain[key]().run();
    else chain["toggle" + key[0].toUpperCase() + key.slice(1)]().run();
  }
  const accept = button("accept", "插入", Check, () => {});
  accept.type = "submit";
  form.append(accept, button("cancel", "取消", X, () => { form.hidden = true; focusEditor(); }));
  url.oninput = () => url.setCustomValidity("");
  form.onsubmit = e => {
    e.preventDefault();
    if (!/^https?:\/\//i.test(url.value)) {
      url.setCustomValidity("请输入 HTTP 或 HTTPS 地址");
      return url.reportValidity();
    }
    form.hidden = true;
    run(addressAction, new URL(url.value).href);
  };
  const buttons = actions.map((action, i) => {
    const el = button(...action.slice(0, 3), () => run(action));
    if (i && actions[i - 1][3] !== action[3]) el.className = "en-gap";
    const label = document.createElement("span");
    label.textContent = action[1];
    el.append(label);
    return el;
  });
  const more = button("more", "更多格式", Ellipsis, () => menu(extra.hidden));
  more.setAttribute("aria-expanded", "false");
  bar.insertBefore(more, extra);
  function menu(show) {
    extra.hidden = !show;
    more.setAttribute("aria-expanded", String(show));
  }
  function fit() {
    if (!bar.clientWidth) return;
    const width = Math.floor(bar.getBoundingClientRect().width);
    const sizes = buttons.map(el => el.classList.contains("en-gap") ? 41 : 30);
    let space = width - (sizes.reduce((x, y) => x + y, 0) > width ? 30 : 0);
    buttons.forEach((el, i) => {
      space -= sizes[i];
      (space >= 0 ? row : extra).append(el);
    });
    more.hidden = !extra.children.length;
    menu(false);
  }
  const observer = new ResizeObserver(fit);
  observer.observe(bar);
  document.addEventListener("pointerdown", e => { if (!bar.contains(e.target)) menu(false); }, { signal });
  function refresh() {
    if (!editor) return;
    buttons.forEach((el, i) => {
      const [key, , , group] = actions[i];
      if (group === 4) el.disabled = !sourceMode && !editor.can()[key]();
      else if (key !== "image") {
        const on = key.startsWith("heading") ? editor.isActive("heading", { level: +key.slice(-1) }) : editor.isActive(key);
        el.setAttribute("aria-pressed", String(!sourceMode && on));
      }
    });
    rich.classList.toggle("en-empty", editor.isEmpty);
  }
  function initEditor() {
    editor = new Editor({
      element: rich, injectCSS: false,
      extensions: markdownExtensions(refs.extension),
      content: markdown, contentType: "markdown",
      editorProps: { ...markdownProps("全文笔记正文", () => editor), decorations: marks.paint },
      onUpdate({ editor }) { if (!sourceMode && ready) changed(editor.getMarkdown()); },
      onTransaction({ editor, transaction }) {
        refresh();
        if (transaction.docChanged || transaction.selectionSet) {
          refs.suggest();
          if (!sourceMode) scheduleView();
        }
      }
    });
    refresh();
  }
  // Each notebook has one persistent view, independent of the tab’s open panel and drafts.
  const viewKey = "ed-note-view-v1:" + (owner?.url || location.pathname);
  const body = $(".en-body");
  let stopAlign = () => {}, viewTimer, lastView, lastMovement = 0;
  function scheduleView() {
    if (!ready || panel.hidden || signal.aborted) return;
    lastMovement = Date.now();
    clearTimeout(viewTimer);
    viewTimer = setTimeout(rememberView, 180);
  }
  body.addEventListener("scroll", scheduleView, { passive: true, signal });
  for (const type of ["scroll", "selectionchange", "select", "input"]) {
    source.addEventListener(type, scheduleView, { signal });
  }
  function viewSnapshot() {
    const selection = sourceMode
      ? { start: source.selectionStart, end: source.selectionEnd, direction: source.selectionDirection }
      : { anchor: editor.state.selection.anchor, head: editor.state.selection.head };
    const area = sourceMode ? source : body;
    return JSON.stringify({ ...selection, raw: sourceMode, top: Math.max(0, area.scrollTop) });
  }
  function rememberView() {
    clearTimeout(viewTimer);
    if (!ready || panel.hidden || signal.aborted) return;
    const snapshot = viewSnapshot();
    // Closing an idle tab must not replace a newer position saved in another tab.
    if (snapshot === lastView) return;
    lastView = snapshot;
    if (post) {
      savePosition(JSON.parse(snapshot), lastMovement || Date.now());
    } else {
      try { localStorage.setItem(viewKey, snapshot); } catch {}
    }
  }
  async function savePosition(position, updated) {
    try {
      const response = await post("/note-position", { position, updated });
      if (!response.ok) throw Error();
      if (updated === 0) {
        localStorage.removeItem(viewKey);
        sessionStorage.removeItem(viewKey);
      }
    } catch {
      if (!signal.aborted && lastView === JSON.stringify(position)) lastView = null;
    }
  }
  function restoreView(position) {
    let view = position;
    if (!view) {
      try {
        view = JSON.parse(localStorage.getItem(viewKey) ?? sessionStorage.getItem(viewKey));
      } catch {}
    }
    if (panel.hidden || !Number.isFinite(view?.top) ||
        !(view.raw ? [view.start, view.end] : [view.anchor, view.head]).every(Number.isInteger)) return false;
    if (post && !position) savePosition(view, 0);
    if (view.raw) {
      sourceStart = source.value = markdown;
      setMode(true);
      source.setSelectionRange(view.start, view.end, view.direction);
    } else if (editor) {
      const { doc, tr } = editor.state;
      const point = pos => doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
      editor.view.dispatch(tr.setSelection(TextSelection.between(point(view.anchor), point(view.head))));
    } else return false;
    const area = sourceMode ? source : body;
    const align = () => { area.scrollTop = view.top; };
    align();
    // Embedded comments and images can change the available scroll range after first paint.
    const pending = new AbortController();
    const observer = new ResizeObserver(align);
    observer.observe(rich);
    observer.observe(area);
    const timer = setTimeout(() => stopAlign(), 3000);
    stopAlign = () => {
      observer.disconnect();
      pending.abort();
      clearTimeout(timer);
      stopAlign = () => {};
    };
    for (const event of ["pointerdown", "wheel", "touchstart", "keydown", "beforeinput"]) {
      panel.addEventListener(event, stopAlign, { capture: true, passive: true, signal: pending.signal });
    }
    return true;
  }
  let sourceStart;
  const switcher = button("source", "查看 Markdown 源码", CodeXml, () => {
    if (!ready) return;
    form.hidden = true;
    if (!sourceMode) sourceStart = source.value = markdown;
    else if (markdown !== sourceStart || !editor) {
      editor?.destroy();
      editor = null;
      try { initEditor(); } catch { return message("请检查 Markdown 格式", true); }
    }
    setMode(!sourceMode);
    focusEditor();
  });
  function setMode(raw) {
    sourceMode = raw;
    rich.hidden = raw;
    source.hidden = !raw;
    updateOutline(editor, true);
    switcher.title = raw ? "返回所见即所得" : "查看 Markdown 源码";
    switcher.setAttribute("aria-label", switcher.title);
    switcher.setAttribute("aria-pressed", String(raw));
    switcher.replaceChildren(icon(raw ? Eye : CodeXml));
    scheduleView();
    refresh();
    count();
  }
  $(".en-views").append(switcher);
  source.addEventListener("input", () => changed(source.value));
  panel.addEventListener("keydown", e => {
    if (e.isComposing || e.defaultPrevented || e.target.closest(".en-embed")) return;
    if (e.key === "Escape" && (!extra.hidden || !form.hidden)) {
      e.preventDefault(); menu(false); form.hidden = true; focusEditor();
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.target === url) return;
    const key = e.key.toLowerCase();
    if (key === "s") { e.preventDefault(); flush(); return; }
    const command = { b: "bold", i: "italic", u: "underline", k: "link" }[key];
    if (command && (sourceMode || key === "k")) {
      e.preventDefault();
      run(actions.find(item => item[0] === command));
    }
  }, { signal });
  let targetId, backlink;
  function revealReference(raw, index) {
    if (!ready) { backlink = { raw, index }; return; }
    stopAlign();
    if (sourceMode) switcher.click();
    const target = [...rich.querySelectorAll("[data-remote-ref]")].filter(el =>
      el.dataset.remoteRef.split("|")[0].trim() === raw)[index];
    if (!target) { message("笔记中未找到引用"); return; }
    target.scrollIntoView({ block: "center", behavior: "instant" });
    target.animate([{backgroundColor:"var(--wash)", outline:"2px solid var(--emphasis)"},
      {backgroundColor:"transparent", outline:"2px solid transparent"}], {duration:1800});
  }
  function reveal(id) {
    if (!ready) { targetId = id; return; }
    stopAlign();
    if (sourceMode) switcher.click();
    const el = rich.querySelector('.ed-hl[data-comment-id="' + CSS.escape(id) + '"]');
    if (!el) { message("笔记中未找到原文"); return; }
    el.scrollIntoView({ block: "center", behavior: "instant" });
    // Animate without changing ProseMirror's managed DOM.
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate([{ boxShadow: "0 0 0 4px var(--brand-color)" },
                  { boxShadow: "0 0 0 0 transparent" }], { duration: 900, easing: "ease-out" });
    }
  }
  let focusOnOpen, focusOnReturn;
  async function open({ focus = true, resumeEditing = false } = {}) {
    focusOnReturn = resumeEditing;
    focusOnOpen = focus;
    refs.loadLibrary();
    if (loading) return;
    if (ready) { fit(); if (focus) focusEditor(); return; }
    loading = true;
    download.disabled = switcher.disabled = true;
    message("正在读取…");
    const draft = readDraft(draftKey);
    try {
      const note = await readBase(post);
      if (signal.aborted) return;
      base = note.markdown;
      markdown = draft?.markdown ?? base;
      try {
        initEditor();
        setMode(false);
      } catch {
        source.value = markdown;
        setMode(true);
      }
      ready = true;
      download.disabled = switcher.disabled = false;
      message(post ? (base ? "已保存" : "自动保存已开启") : "保存在此浏览器");
      if (post && draft && markdown !== base) {
        if (draft.base !== base) warnConflict();
        else flush();
      } else if (post) cache();
      fit();
      const restored = restoreView(note.position);
      lastView = viewSnapshot();
      if (!panel.hidden && (focusOnOpen || (restored && focusOnReturn))) focusEditor();
      if (backlink) {
        const { raw, index } = backlink;
        backlink = null;
        requestAnimationFrame(() => revealReference(raw, index));
      }
      if (targetId) { const id = targetId; targetId = null; requestAnimationFrame(() => reveal(id)); }
    } catch {
      if (signal.aborted) return;
      message("读取失败，请重试", true);
      if (draft) { markdown = draft.markdown; download.disabled = false; }
    } finally { loading = false; }
  }
  window.addEventListener("pagehide", () => { rememberView(); flush(); }, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { rememberView(); flush(); }
  }, { signal });
  return {
    open, flush, rememberView, reveal, revealReference, refreshLibrary: refs.loadLibrary, syncSize,
    navigationError() {
      if (conflict || status.classList.contains("en-error")) return;
      message(navigationFailure);
    },
    pinView() {
      stopAlign();
      const area = sourceMode ? source : body;
      const top = area.scrollTop;
      const width = area.clientWidth;
      const origin = area.getBoundingClientRect().top;
      const block = !sourceMode && [...editor.view.dom.children].find(el => el.getBoundingClientRect().bottom > origin);
      const offset = block && block.getBoundingClientRect().top - origin;
      return () => {
        if (block && block.isConnected && width !== area.clientWidth) {
          area.scrollTop += block.getBoundingClientRect().top - area.getBoundingClientRect().top - offset;
        } else area.scrollTop = top;
      };
    },
    // Keep ProseMirror, its history, selection and scroll container in the document.
    attach(host, entries) {
      ({ owner, post, annotations, pick, goHome, fullscreen, selectNote, navigateArticle, close } = host);
      bindTools();
      if (status.textContent === navigationFailure) message(base ? "已保存" : "自动保存已开启");
      refs.attach(host, entries);
      marks.refresh(editor);
      fit();
    },
    destroy(saveView = true) {
      if (saveView) rememberView();
      clearTimeout(viewTimer);
      stopAlign();
      lifecycle.abort();
      observer.disconnect();
      clearTimeout(timer);
      editor?.destroy();
    },
    getMarkdown: () => ready ? markdown : undefined,
    capture: () => !owner && !sourceMode && editor && marks.capture(editor),
    refreshThread(id) { refs.refreshThread(id); marks.refresh(editor); }
  };
};

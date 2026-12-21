import { createOutline } from "./outline.js";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import {
  createElement, Heading1, Heading2, Heading3, TextQuote, Bold, Italic, Underline,
  Strikethrough, Code, Highlighter, List, ListOrdered, ListTodo, Image as Picture,
  Link, CodeXml, Eye, Download, Ellipsis, X, Undo2, Redo2, Check, RotateCw,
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

// Keep Markdown outside the annotation history. A server session has one
// fixed sidecar, while a standalone copy keeps a browser-local note.
window.mountEditorialNotes = function ({ panel, post, filename, close }) {
  const name = filename.replace(/\.html?$/i, ".notes.md");
  const draftKey = "ed-note-v1:" + location.pathname;
  const readDraft = () => {
    try { return JSON.parse(localStorage.getItem(draftKey)); } catch { return null; }
  };
  let editor, base = "", markdown = "", timer, sending = false, sourceMode = false;
  let ready = false, loading = false, conflict = false;
  panel.innerHTML = `
    <div class="ed-drawer-head"><div class="ed-drawer-title"><strong>全文笔记</strong></div><div class="en-head-tools"></div></div>
    <div class="en-format" role="toolbar" aria-label="Markdown 格式"><div class="en-visible"></div><div class="en-extra" hidden></div></div>
    <form class="en-address" hidden><input type="url" placeholder="https://" aria-label="链接地址" required></form>
    <div class="en-workspace">
      <div class="en-body"><div class="en-rich"></div><textarea class="en-source" hidden aria-label="Markdown 源码" spellcheck="false" placeholder="用 Markdown 记录想法…"></textarea></div>
      <div class="en-measure" aria-hidden="true"></div>
      <nav class="en-toc" aria-label="笔记目录" hidden></nav>
    </div>
    <div class="en-bottom"><div class="en-views"></div><span class="en-status" role="status"></span><span class="en-count"></span></div>`;
  const $ = sel => panel.querySelector(sel);
  const status = $(".en-status"), rich = $(".en-rich"), source = $(".en-source");
  const updateOutline = createOutline({ panel, rich, source, focusEditor });
  const bar = $(".en-format"), row = $(".en-visible"), extra = $(".en-extra");
  const form = $(".en-address"), url = form.querySelector("input");
  const title = $(".ed-drawer-title");
  title.title = name;
  const file = document.createElement("small");
  file.textContent = name;
  title.append(file);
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
  $(".en-head-tools").append(retry, download, button("close", "关闭全文笔记", X, close));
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
  async function flush() {
    clearTimeout(timer);
    if (!post || !ready || sending || conflict) return;
    sending = true;
    try {
      while (markdown !== base) {
        const sent = markdown;
        const response = await post("/notes", { base, markdown: sent });
        if (response.status === 409) return warnConflict();
        if (response.status !== 204) throw new Error();
        base = sent;
      }
      message("已保存");
    } catch {
      message("保存失败，请重试或下载", true);
    } finally {
      sending = false;
      cache();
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
  bar.append(more);
  function menu(show) {
    extra.hidden = !show;
    more.setAttribute("aria-expanded", String(show));
  }
  function fit() {
    if (!bar.clientWidth) return;
    const width = bar.clientWidth - 12;
    const sizes = buttons.map(el => el.classList.contains("en-gap") ? 41 : 30);
    let space = width - (sizes.reduce((x, y) => x + y, 0) > width ? 30 : 0);
    buttons.forEach((el, i) => {
      space -= sizes[i];
      (space >= 0 ? row : extra).append(el);
    });
    more.hidden = !extra.children.length;
    menu(false);
  }
  new ResizeObserver(fit).observe(bar);
  document.addEventListener("pointerdown", e => { if (!bar.contains(e.target)) menu(false); });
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
      extensions: [
        StarterKit.configure({ link: { openOnClick: false }, trailingNode: false }),
        Highlight, TaskList, TaskItem.configure({ nested: true }), Image, TableKit, Markdown
      ],
      content: markdown, contentType: "markdown",
      editorProps: {
        attributes: { "aria-label": "全文笔记正文", role: "textbox", "aria-multiline": "true" },
        // Handle the completed click once, after the editor has processed text selection.
        handleDOMEvents: {
          click(view, event) {
            const link = event.target.closest("a[href]");
            if (!link || event.button !== 0 || event.defaultPrevented) return false;
            event.preventDefault();
            // ProseMirror selects the parent node on a modifier-click.
            if (!view.state.selection.empty && !event.metaKey && !event.ctrlKey) return true;
            if (link.getAttribute("href") && /^https?:$/i.test(link.protocol)) {
              window.open(link.href, "_blank", "noopener,noreferrer");
            }
            return true;
          }
        },
        handlePaste(view, event) {
          const data = event.clipboardData;
          const text = data?.getData("text/plain");
          if (!text || data.getData("text/html") || view.state.selection.$from.parent.type.spec.code) return false;
          if (!/(^|\n)(#{1,6} |[-*] |\d+\. |> |```)|\*\*.+\*\*|\[.+\]\(.+\)/.test(text)) return false;
          return editor.commands.insertContent(text, { contentType: "markdown" });
        }
      },
      onUpdate({ editor }) { if (!sourceMode && ready) changed(editor.getMarkdown()); },
      onTransaction: refresh
    });
    refresh();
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
    refresh();
    count();
  }
  $(".en-views").append(switcher);
  source.addEventListener("input", () => changed(source.value));
  panel.addEventListener("keydown", e => {
    if (e.isComposing || e.defaultPrevented) return;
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
  });
  async function open() {
    if (loading) return;
    if (ready) { fit(); focusEditor(); return; }
    loading = true;
    download.disabled = switcher.disabled = true;
    message("正在读取…");
    const draft = readDraft();
    try {
      if (post) {
        const response = await post("/notes", {});
        if (!response.ok) throw new Error();
        base = (await response.json()).markdown;
      }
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
      if (!panel.hidden) focusEditor();
    } catch {
      message("读取失败，请重试", true);
      if (draft) { markdown = draft.markdown; download.disabled = false; }
    } finally { loading = false; }
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  return { open, flush };
};

/* Quiet-style select-and-comment thread runtime for editorial-html-explainer.
 * Canonical embedded store: <script id="editorial-comments-data" type="application/json">
 * Never write a literal closing script tag anywhere in this file.
 */
(function (global) {
  "use strict";

  var DATA_ID = "editorial-comments-data";
  var COLORS = ["yellow", "green", "blue", "pink", "purple"];
  var COLOR_NAMES = ["黄", "绿", "蓝", "粉", "紫"];
  var AGENT_AUTHORS = /^(antigravity|claude|codex|gemini|gpt|agent|assistant|ai)$/i;

  function uid(prefix) {
    return (prefix || "c") + "_" + Math.random().toString(36).slice(2, 8);
  }
  function nowIso() {
    return new Date().toISOString();
  }
  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function fmtTime(iso) {
    if (!iso) return "";
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso);
      var pad = function (n) { return n < 10 ? "0" + n : "" + n; };
      return pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    } catch (_) {
      return String(iso);
    }
  }
  function storageKey() {
    var path = (location.pathname || "local").replace(/[^a-zA-Z0-9._/-]/g, "_");
    return "ed-comments-v1:" + path;
  }
  function authorKey() {
    return "ed-comments-author-v1";
  }
  function safeGet(k) {
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }
  function safeSet(k, v) {
    try { localStorage.setItem(k, v); } catch (_) {}
  }

  function readEmbedded() {
    var node = document.getElementById(DATA_ID);
    if (!node) return { version: 1, updatedAt: null, threads: [], deletedIds: [] };
    try {
      var parsed = JSON.parse(node.textContent || "{}");
      return {
        version: parsed.version || 1,
        updatedAt: parsed.updatedAt || null,
        threads: Array.isArray(parsed.threads) ? parsed.threads : [],
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
      };
    } catch (_) {
      return { version: 1, updatedAt: null, threads: [], deletedIds: [] };
    }
  }

  function mergeReplies(a, b) {
    var map = new Map();
    (a || []).forEach(function (r) { if (r && r.id) map.set(r.id, r); });
    (b || []).forEach(function (r) { if (r && r.id) map.set(r.id, r); });
    return Array.from(map.values()).sort(function (x, y) {
      return String(x.at || "").localeCompare(String(y.at || ""));
    });
  }

  function mergeStores(embedded, local) {
    if (!local || !Array.isArray(local.threads)) {
      return { state: embedded, dirty: false };
    }
    var deleted = new Set([].concat(embedded.deletedIds || [], local.deletedIds || []));
    var map = new Map();
    embedded.threads.forEach(function (t) {
      if (t && t.id && !deleted.has(t.id)) map.set(t.id, JSON.parse(JSON.stringify(t)));
    });
    local.threads.forEach(function (lt) {
      if (!lt || !lt.id || deleted.has(lt.id)) return;
      var et = map.get(lt.id);
      if (!et) {
        map.set(lt.id, JSON.parse(JSON.stringify(lt)));
      } else {
        var eTime = String(et.updatedAt || "");
        var lTime = String(lt.updatedAt || "");
        var newer = lTime > eTime ? lt : et;
        var merged = JSON.parse(JSON.stringify(newer));
        merged.replies = mergeReplies(et.replies, lt.replies);
        map.set(lt.id, merged);
      }
    });
    var threads = Array.from(map.values()).sort(function (a, b) {
      var ta = (a.replies && a.replies[0] && a.replies[0].at) || a.updatedAt || "";
      var tb = (b.replies && b.replies[0] && b.replies[0].at) || b.updatedAt || "";
      return String(tb).localeCompare(String(ta));
    });
    var dirty = JSON.stringify(threads) !== JSON.stringify(embedded.threads || []);
    return {
      state: {
        version: 1,
        updatedAt: local.updatedAt && String(local.updatedAt) > String(embedded.updatedAt || "")
          ? local.updatedAt
          : embedded.updatedAt,
        threads: threads,
        deletedIds: Array.from(deleted),
      },
      dirty: dirty,
    };
  }

  function initEditorialComments(carried) {
    const { reader, listen, cleanup, signal, dispose, session } = global.editorialPage;
    const documentPath = location.pathname;
    const commentStorage = storageKey();
    var main = document.querySelector("main");
    var md = global.editorialMarkdown;
    if (!main) return;

    // 1. State initialization & merge
    const isHome = document.body.hasAttribute("data-library-home");
    const touch = matchMedia("(hover: none) and (pointer: coarse)");
    var embedded = readEmbedded();
    var local = null;
    try {
      local = JSON.parse((session ? sessionStorage.getItem(storageKey()) : safeGet(storageKey())) || "null");
    } catch (_) {}
    var pending = session && local && Array.isArray(local.pending) ? local.pending : [];
    var saving = false;
    var saveFailed = false;
    // A cached edit can remove a reply or restore a deleted annotation.
    // Use the exact cached view until the source document changes.
    var init = local && local.baseUpdatedAt === embedded.updatedAt && Array.isArray(local.threads)
      ? { state: { version: 1, threads: local.threads, deletedIds: local.deletedIds || [], updatedAt: local.updatedAt }, dirty: true }
      : mergeStores(embedded, local);
    var state = init.state;
    var isDirty = session ? pending.length > 0 : init.dirty;
    var activeFilter = "all";
    var activeThreadId = null;
    var pendingAnchor = null;
    var selectedAnchor = null;
    var fileHandle = null;
    var defaultAuthor = safeGet(authorKey()) || "User";

    var starIcon = '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="m12 3 2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.85 6.19 20.9l1.11-6.47-4.7-4.58 6.5-.95Z"/></svg>';
    function star(thread) {
      var on = !!thread?.favoritedAt, label = on ? "取消收藏" : "收藏";
      return '<button type="button" class="ed-star" data-ed-star aria-pressed="' + on +
        '" aria-label="' + label + '" title="' + label + '">' + starIcon + '</button>';
    }
    function tagsHtml(tags) {
      return (tags || []).map(function (tag) { return '<span class="ed-tag">#' + escHtml(tag) + '</span>'; }).join("");
    }
    function toggleFavorite(thread) {
      commitEdit({ action: "favorite", id: thread.id, favoritedAt: thread.favoritedAt ? null : nowIso() });
      renderDrawer();
    }
    function starSelection() {
      var anchor = captureSelectionAnchor()?.anchor || selectedAnchor;
      if (!anchor) return;
      var existing = threadAt(anchor);
      window.getSelection().removeAllRanges();
      hideSelBar();
      if (existing) return toggleFavorite(existing);
      commitEdit({ action: "highlight", id: uid("c"), anchor: anchor, color: "yellow", favoritedAt: nowIso() });
      activeFilter = "all";
      renderDrawer();
    }
    var vocabulary = [], folders = { article: [], bookmark: [], note: [] };
    function knownTags() {
      return Array.from(new Set(vocabulary.concat(state.threads.flatMap(t => t.tags || []))));
    }
    async function fetchPageTitle(href, controller) {
      const timer = setTimeout(() => controller.abort(), 5500);
      try {
        const res = await post("/bookmark-title", { href }, null, controller.signal);
        return res.ok ? (await res.json()).title : "";
      } catch { return ""; }
      finally { clearTimeout(timer); }
    }
    function fillFolders(select, kind, value = "", exclude = "") {
      select.replaceChildren(new Option("根目录", ""));
      for (const path of folders[kind]) {
        if (exclude && (path === exclude || path.startsWith(exclude + "/"))) continue;
        select.add(new Option(path.split("/").join(" / "), path));
      }
      select.value = folders[kind].includes(value) ? value : "";
    }
    function editLabels(host, data, save, article) {
      var old = host.querySelector(".ed-label-editor");
      if (old) { old.remove(); return; }
      var bookmark = data.kind === "bookmark", note = data.kind === "note";
      var form = document.createElement("form");
      form.className = "ed-label-editor";
      form.innerHTML = (article ? '<div class="ed-edit-title"><input name="alias" maxlength="160" aria-label="显示标题" placeholder="显示标题">' +
        (bookmark ? '<button type="button" data-fetch-title>获取标题</button>' : '') + '</div>' : "") +
        (article ? '<select name="category" aria-label="所属文件夹"></select>' :
          '<input name="labels" aria-label="编辑标签" placeholder="输入标签，用空格或逗号分隔">') +
        '<div class="ed-tag-hints"></div><div class="ed-label-actions">' +
        (note ? '<button type="button" data-remove title="移入已删除，保留 Markdown 文件">删除</button>' : article ? '<button type="button" data-remove title="仅从登记表移除，保留文件">从列表移除</button>' : "") +
        '<span role="status"></span><button type="button" data-cancel>取消</button><button type="submit">保存</button></div>';
      host.append(form);
      var input = article ? form.elements.category : form.elements.labels;
      if (article) {
        fillFolders(input, data.kind, data.category);
        if (note) form.elements.alias.setAttribute("aria-label", "笔记名称");
        form.elements.alias.value = data.title;
        form.elements.alias.placeholder = data.title;
        if (bookmark) {
          const fetchTitle = form.querySelector("[data-fetch-title]");
          const status = form.querySelector('[role="status"]');
          fetchTitle.onclick = async () => {
            const controller = new AbortController();
            fetchTitle.disabled = form.querySelector("[type=submit]").disabled = true;
            status.textContent = "正在获取标题…";
            const stop = () => controller.abort();
            form.elements.alias.addEventListener("input", stop, { once: true });
            const title = await fetchPageTitle(data.href, controller);
            form.elements.alias.removeEventListener("input", stop);
            fetchTitle.disabled = form.querySelector("[type=submit]").disabled = false;
            status.textContent = "";
            if (!controller.signal.aborted && title) form.elements.alias.value = title;
            else if (document.activeElement !== form.elements.alias) status.textContent = "未获取到标题，可手动填写";
          };
        }
      }
      input.value = article ? data.category : (data.tags || []).map(t => "#" + t).join(" ");
      function split(text) {
        return text.split(/[\s,#，]+/).filter(Boolean);
      }
      function suggest() {
        var terms = split(input.value.toLowerCase());
        var last = /[\s,#，]$/.test(input.value) ? "" : terms.at(-1) || "";
        var hints = form.querySelector(".ed-tag-hints");
        hints.replaceChildren();

        knownTags().filter(t => !terms.includes(t.toLowerCase()) && t.toLowerCase().includes(last)).slice(0, 8).forEach(t => {
          var b = document.createElement("button");
          b.type = "button";
          b.textContent = "#" + t;
          b.onclick = () => {
            var values = split(input.value);
            if (last && !knownTags().some(v => v.toLowerCase() === last)) values.pop();
            input.value = values.concat(t).map(v => "#" + v).join(" ") + " ";
            suggest();
            input.focus();
          };
          hints.append(b);
        });
      }
      if (!article) { input.oninput = suggest; suggest(); }
      if (session && !article) post("/library", {}).then(r => r.json()).then(items => {
        vocabulary = items.flatMap(i => i.threadTags);
        suggest();
      }).catch(() => {});
      form.querySelector("[data-cancel]").onclick = () => form.remove();
      form.onkeydown = e => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); form.remove(); }
      };
      async function submit(remove) {
        var tags = Array.from(new Map(split(input.value).map(t => [t.toLowerCase(), t])).values());
        var status = form.querySelector('[role="status"]');
        const title = article ? form.elements.alias.value.trim() : "";
        if (note && !remove && !title) {
          status.textContent = "请填写笔记名称";
          return;
        }
        if (!article && (tags.length > 64 || tags.some(t => t.length > 48))) { status.textContent = "标签过长或过多"; return; }
        try {
          await save(note ? (remove ? { action: "delete-note", kind: "note" }
            : { action: "edit-note", kind: "note", title, parent: input.value })
            : remove ? { action: bookmark ? "remove-bookmark" : "remove" } : article
            ? { action: "label", alias: title === data.originalTitle ? "" : title, category: input.value.trim() }
            : { action: "tags", id: data.id, tags });
          form.remove();
        } catch (_) { status.textContent = "保存失败，请重试"; }
      }
      if (article) form.querySelector("[data-remove]").onclick = function () {
        if (this.dataset.confirm) submit(true);
        else {
          this.dataset.confirm = "yes";
          this.textContent = note ? "确认" : "确认移除";
          if (note) form.querySelector('[role="status"]').textContent = "移入已删除，保留原文件";
        }
      };
      form.onsubmit = e => { e.preventDefault(); submit(false); };
      const field = article ? form.elements.alias : input;
      field.focus();
      if (article) field.setSelectionRange(field.value.length, field.value.length);
      else field.select();
    }

    // Only the local review server can resolve registered files.
    // Keep document and thread identities separate, even for copies with the same thread IDs.
    var libraryCards = carried?.libraryCards || new WeakMap();
    var library, notebook;
    var isGlobal = document.body.hasAttribute("data-global-note");
    var isBookmark = document.body.hasAttribute("data-bookmark");
    var notes = carried?.notes || document.createElement("aside");
    notes.id = "notes";
    notes.setAttribute("aria-label", isGlobal ? "全局笔记" : "全文笔记");
    // The page owns the reading position and article export. Only the notebook
    // session changes when a reader picks another document in the dock.
    var noteOwner = carried?.owner || null, noteRequest = 0;
    // Carry only the notebook identity across same-tab page loads. Resolve it
    // against the live registry before mounting to get the correct relative links.
    const openNoteKey = "ed-open-notebook-v1";
    if (session && !isHome) {
      listen(window, "pagehide", () => {
        try {
          if (!notes.hidden) sessionStorage.setItem(openNoteKey, noteOwner?.url || location.pathname);
          else sessionStorage.removeItem(openNoteKey);
        } catch (_) {}
      });
      listen(window, "popstate", () => {
        if (location.pathname !== documentPath) navigateArticle(location.href, true);
        else navigation?.abort();
      });
      listen(notes, "click", e => {
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const link = e.target.closest("a[href]");
        if (!link || link.origin !== location.origin || !/^\/editorial\/[a-f0-9]{48}\/[^/]+\.html?$/i.test(link.pathname)) return;
        e.preventDefault();
        navigateArticle(link.href);
      }, true);
    }
    let navigation;
    async function navigateArticle(href, traversing = false) {
      const target = new URL(href, location.href);
      navigation?.abort();
      if (target.pathname === documentPath || !session || !notebook || notes.hidden) {
        if (traversing) return location.reload();
        setNoteFull(false);
        if (target.href !== location.href) return location.assign(target.href);
        const id = decodeURIComponent(target.hash.slice(1));
        if (id.startsWith("ed-thread=")) jumpToThread(id.slice(10));
        else document.getElementById(id)?.scrollIntoView({ block: "start" });
        return;
      }
      const request = navigation = new AbortController();
      const current = notebook;
      const source = noteOwner?.url || documentPath;
      const stale = () => signal.aborted || request.signal.aborted || current !== notebook || notes.hidden;
      let page, entries, owner;
      try {
        if (target.origin !== location.origin) throw Error();
        const registry = await post("/library", {}, null, request.signal);
        entries = await registry.json();
        if (stale()) return;
        const destination = entries.find(item => item.url === target.pathname);
        if (!destination || destination.kind === "note") {
          if (traversing) return location.reload();
          throw Error();
        }
        owner = entries.find(item => item.url === source) || noteOwner;
        if (!owner) throw Error();
        const response = await fetch(destination.url, { cache: "no-store", redirect: "error", signal: request.signal });
        if (!response.ok) throw Error();
        page = new DOMParser().parseFromString(await response.text(), "text/html");
        if (!page.querySelector(".pe-reading main") || !page.querySelector('script[data-editorial-js="comments.js"]')) throw Error();
        if (stale()) return;
        if (!await current.flush()) {
          if (!stale() && traversing) history.replaceState(null, "", documentPath);
          return;
        }
        if (stale()) return;
      } catch (_) {
        if (stale()) return;
        if (traversing) history.replaceState(null, "", documentPath);
        current.navigationError();
        return;
      }

      // Only swap the registered reading page. Never detach the live notebook, even
      // briefly: removing contenteditable drops the native selection and IME state.
      const restoreEditor = current.pinView();
      setNoteFull(false);
      dispose();
      if (!traversing) history.pushState(null, "", target.href);
      document.head.querySelector("title").replaceWith(page.head.querySelector("title"));
      document.documentElement.lang = page.documentElement.lang || "zh-CN";
      document.head.querySelectorAll("[data-editorial-article]").forEach(el => el.remove());
      for (const style of page.head.querySelectorAll("style[data-editorial-article]")) document.head.append(style);
      for (const child of Array.from(document.body.childNodes)) if (child !== notes) child.remove();
      for (const attr of [...document.body.attributes]) document.body.removeAttribute(attr.name);
      for (const attr of page.body.attributes) document.body.setAttribute(attr.name, attr.value);
      const scripts = [...page.querySelectorAll("script[data-editorial-article]")];
      page.querySelectorAll("script[data-editorial-js],script[data-editorial-article]").forEach(el => el.remove());
      document.body.prepend(...page.body.childNodes);
      global.mountEditorialReader();
      for (const script of scripts) {
        const el = document.createElement("script");
        for (const attr of script.attributes) el.setAttribute(attr.name, attr.value);
        el.textContent = script.textContent;
        document.body.append(el);
      }
      initEditorialComments({ notes, notebook: current, entries, libraryCards,
        owner: source === target.pathname ? null : owner });
      restoreEditor();
      if (target.hash && !target.hash.startsWith("#ed-")) {
        document.getElementById(decodeURIComponent(target.hash.slice(1)))?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }
    async function resumeNotebook(fromCache = false) {
      let path;
      try {
        path = sessionStorage.getItem(openNoteKey);
        sessionStorage.removeItem(openNoteKey);
      } catch (_) { return; }
      if (isGlobal || /^#ed-(note-full$|notes=)/.test(location.hash)) return;
      if (!path) {
        if (fromCache && !notes.hidden) setDock(null);
        return;
      }
      const request = noteRequest;
      let owner = null;
      if (path !== location.pathname) {
        try {
          const result = await post("/library", {});
          owner = (await result.json()).find(item => item.url === path);
        } catch (_) { return; }
        if (!owner || request !== noteRequest || (!fromCache && activePane)) return;
      }
      if (fromCache && notebook) {
        // A cached page may hold an older copy of the note edited on the page we left.
        notebook.destroy(false);
        notebook = null;
      }
      noteOwner = owner;
      setDock(notes, null, false);
    }
    function setNoteFull(full) {
      if (isGlobal || full === notes.classList.contains("en-full")) return;
      notes.classList.toggle("en-full", full);
      document.body.classList.toggle("ed-notes-full", full);
      notebook?.syncSize();
      if (!full) layoutDirectory();
    }
    function mountNotebook(retained) {
      const owner = noteOwner;
      const token = owner?.url.split("/")[2];
      const filename = owner ? decodeURIComponent(owner.url.split("/").pop()) : currentFileName();
      const host = {
        panel: notes, filename, owner,
        post: session ? (path, data, override) => post(path, data, override || token) : null,
        annotations: {
          threads: function () { return state.threads; },
          locate: locateText,
          bind: (card, binding) => libraryCards.set(card, binding),
          render: function (thread) { return threadHtml(thread, true); }
        },
        pick: library ? () => library.pickNote() : null,
        goHome: owner ? () => selectNote(null) : null,
        fullscreen: isGlobal ? null : setNoteFull,
        selectNote: session ? selectNote : null, navigateArticle,
        close: isGlobal ? null : function () { setDock(null); }
      };
      if (retained) {
        notebook = retained.notebook;
        notebook.attach(host, retained.entries);
      } else notebook = global.mountEditorialNotes(host);
    }
    async function selectNote(item) {
      if (isHome) return location.assign(item.url);
      const request = ++noteRequest;
      const next = item?.url && item.url !== location.pathname ? item : null;
      if (next?.url !== noteOwner?.url) {
        const saved = !notebook || await notebook.flush();
        if (request !== noteRequest) return false;
        if (!saved) {
          if (!isGlobal && notes.hidden) setDock(notes, null, false);
          return false;
        }
        if (isGlobal) {
          location.assign(next.url + (next.kind === "note" ? "" : "#ed-note-full"));
          return false;
        }
        hidePreview();
        hideSelBar();
        notebook?.destroy();
        notebook = null;
        noteOwner = next;
      }
      if (!isGlobal) setDock(notes, null, false, true);
      return true;
    }
    function bindLibrary() {
      library = session ? mountLibrary() : null;
      if (session && !isHome) {
        if (!carried) resumeNotebook();
        listen(window, "pageshow", e => { if (e.persisted) resumeNotebook(true); });
      }
      [listEl, notes, library?.list].filter(Boolean).forEach(function (container) {
        listen(container, "click", handleThreadAction);
        listen(container, "keydown", function (e) {
          if (!e.target.closest("[data-ed-reply-input]") || e.isComposing) return;
          var form = e.target.closest("[data-ed-reply-form]");
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            form.querySelector("[data-ed-reply-send]").click();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            form.querySelector("[data-ed-reply-cancel]").click();
          }
        }, true);
      });
    }
    if (isHome) {
      bindLibrary();
      listen(window, "pageshow", e => { if (e.persisted) library.refresh(); });
      return;
    }
    if (isGlobal) {
      reader.replaceWith(notes);
      bindLibrary();
      mountNotebook();
      notebook.open({ focus: !location.hash });
      function refreshSources() {
        library?.refresh();
        notebook.refreshLibrary();
      }
      listen(window, "focus", refreshSources);
      listen(window, "pageshow", e => { if (e.persisted) refreshSources(); });
      return;
    }
    notes.classList.add("ed-drawer");
    if (!carried) {
      notes.hidden = true;
      document.body.appendChild(notes);
    }

    // 2. Mount UI chrome (selection toolbar, floating composer and shared dock)
    var selBar = document.createElement("div");
    selBar.className = "ed-sel-bar";
    selBar.hidden = true;
    selBar.innerHTML =
      '<div class="ed-palette" role="group" aria-label="高亮颜色">' +
        COLORS.map(function (color, i) {
          return '<button type="button" data-ed-color="' + color + '" style="--offset:' + (4 - i) +
            '" aria-label="' + COLOR_NAMES[i] + '色高亮" aria-keyshortcuts="' + (i + 1) + '"></button>';
        }).join("") +
      '</div><span class="ed-sel-sep" aria-hidden="true"></span>' +
      star() +
      '<button type="button" data-ed-copy-sel title="复制选中文字 (C)">' +
      '<svg class="ico" style="width:14px;height:14px" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
      '<span data-ed-copy-sel-lbl>复制</span><kbd>C</kbd></button>' +
      '<span class="ed-sel-sep" aria-hidden="true"></span>' +
      '<button type="button" data-ed-tooltip title="添加或编辑悬浮注解 (A)" aria-keyshortcuts="A">' +
      '<svg class="ico" width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></svg>' +
      '<span>注解</span><kbd>A</kbd></button>' +
      '<button type="button" data-ed-start-comment>' +
      '<svg class="ico" style="width:14px;height:14px" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' +
      '<span>评论</span><kbd>N</kbd></button>';
    document.body.appendChild(selBar);

    var drawer = document.createElement("aside");
    drawer.className = "ed-drawer";
    drawer.id = "annotations";
    drawer.hidden = true;
    drawer.setAttribute("aria-label", "高亮与批注");
    drawer.innerHTML =
      '<div class="ed-drawer-head">' +
        '<div class="ed-drawer-title"><strong>高亮与批注</strong><span data-ed-count>0 未解决</span></div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0">' +
          '<button type="button" class="icon" data-ed-close aria-label="关闭高亮与批注">' +
            '<svg class="ico" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="ed-drawer-bar">' +
        '<div class="ed-filters" role="group" aria-label="筛选批注">' +
          '<button type="button" data-ed-filter="all" aria-pressed="true">全部</button>' +
          '<button type="button" data-ed-filter="highlight" aria-pressed="false">高亮</button>' +
          '<button type="button" data-ed-filter="open" aria-pressed="false">未解决</button>' +
          '<button type="button" data-ed-filter="solved" aria-pressed="false">已解决</button>' +
        '</div>' +
        '<label class="ed-author-wrap">署名<input class="ed-author-input" type="text" data-ed-drawer-author></label>' +
      '</div>' +
      '<div class="ed-drawer-list" data-ed-list></div>' +
      '<div class="ed-drawer-foot">' +
        '<div class="ed-sync-row">' +
          '<span><i class="ed-sync-dot" data-ed-dot></i><span data-ed-sync-text role="status">与当前 HTML 文件同步</span></span>' +
        '</div>' +
        '<div class="ed-foot-btns">' +
          '<button type="button" class="ed-btn is-primary" data-ed-save>保存到 HTML</button>' +
          '<button type="button" class="ed-btn" data-ed-copy>复制给 Agent</button>' +
        '</div>' +
        '<div class="ed-foot-note" data-ed-feedback>保存回 HTML 后，直接告诉 Agent「阅读这个 html 中的评论并反馈」即可。</div>' +
      '</div>';
    document.body.appendChild(drawer);

    var composer = document.createElement("div");
    composer.className = "ed-composer";
    composer.hidden = true;
    composer.setAttribute("role", "dialog");
    composer.setAttribute("aria-label", "新建批注");
    composer.innerHTML =
      '<div class="ed-composer-quote" data-ed-quote></div>' +
      '<div class="ed-md-input" data-ed-input></div>' +
      '<div class="ed-composer-foot">' +
        '<label class="ed-author-wrap">署名<input class="ed-author-input" type="text" data-ed-author></label>' +
        '<button type="button" class="ed-btn is-ghost is-danger" data-ed-remove-tip hidden>删除</button>' +
        '<button type="button" class="ed-btn is-ghost" data-ed-cancel>取消 <kbd>Esc</kbd></button>' +
        '<button type="button" class="ed-btn is-primary" data-ed-submit><span>发送</span> <kbd>⌘↵</kbd></button>' +
      '</div>';
    document.body.appendChild(composer);

    var triggerBtn = document.getElementById("comments-toggle");
    var directory = document.getElementById("directory");
    var indexBtn = document.getElementById("index-open");
    var leftBtn = document.getElementById("left-toc-toggle");
    var composerQuote = composer.querySelector("[data-ed-quote]");
    var composerInput = composer.querySelector("[data-ed-input]");
    var composerAuthor = composer.querySelector("[data-ed-author]");
    var drawerAuthor = drawer.querySelector("[data-ed-drawer-author]");
    var listEl = drawer.querySelector("[data-ed-list]");
    var countEl = drawer.querySelector("[data-ed-count]");
    var dotEl = drawer.querySelector("[data-ed-dot]");
    var syncTextEl = drawer.querySelector("[data-ed-sync-text]");
    var feedbackEl = drawer.querySelector("[data-ed-feedback]");
    var saveBtn = drawer.querySelector("[data-ed-save]");

    var noteBtn = document.getElementById("notes-toggle");
    var activePane = null;
    // Notes and annotations share the resizable dock.
    var prefs = global.editorialPreferences;
    var dockKey = "ed-dock-position-v1";
    var widthKey = "ed-dock-ratio-v1", heightKey = "ed-dock-height-v1";
    const phone = touch.matches && matchMedia("(max-width: 760px)").matches;
    var bottom = false, widthRatio = null, heightRatio = null;
    var divider = document.createElement("div");
    divider.className = "ed-divider";
    divider.tabIndex = 0;
    divider.setAttribute("role", "separator");
    document.body.appendChild(divider);
    var drag = null;
    var positions = document.querySelectorAll("[data-dock-position]");
    function showPosition() {
      positions.forEach(function (button) {
        button.setAttribute("aria-pressed", String((button.dataset.dockPosition === "bottom") === bottom));
      });
    }
    function applyDock(next, width, height) {
      if (next === bottom && width === widthRatio && height === heightRatio) return;
      var point = activePane && readingPosition();
      bottom = next;
      widthRatio = width;
      heightRatio = height;
      showPosition();
      layoutDock();
      if (point) restoreReading(point);
    }
    function refreshDock() {
      if (drag) return;
      var position = prefs.get(dockKey);
      applyDock(position ? position === "bottom" : phone,
        Number(prefs.get(widthKey)) || widthRatio, Number(prefs.get(heightKey)) || heightRatio);
    }
    refreshDock();
    prefs.onRefresh(refreshDock);
    positions.forEach(function (button) {
      button.addEventListener("click", function () {
        prefs.set(dockKey, button.dataset.dockPosition);
        applyDock(button.dataset.dockPosition === "bottom", widthRatio, heightRatio);
      });
    });
    function layoutDock() {
      document.body.classList.toggle("ed-dock-bottom", bottom && !!activePane);
      if (!activePane) return layoutDirectory();
      divider.setAttribute("aria-controls", activePane.id);
      divider.setAttribute("aria-orientation", bottom ? "horizontal" : "vertical");
      divider.setAttribute("aria-label", bottom ? "调整底栏高度" : "调整右栏宽度");
      divider.title = bottom ? "拖动或按上下方向键调整高度" : "拖动或按左右方向键调整宽度";
      sizeDock();
    }
    function readingBottom() {
      return activePane && bottom ? activePane.getBoundingClientRect().top : innerHeight;
    }
    // Keep one reading point across repeated toggles and divider moves. Reuse
    // it only while the reader is at the scroll position we last restored.
    var readingPoint;
    function readingPosition(mark) {
      var selection = window.getSelection();
      var selected = selection && !selection.isCollapsed && main.contains(selection.anchorNode) &&
        main.contains(selection.focusNode) && selection.rangeCount;
      if (!mark && !selected && readingPoint && readingPoint.scroll === reader.scrollTop &&
          Math.abs(readingPoint.measure() - readingPoint.lastY) < 1) return readingPoint;

      if (!mark && !selected && reader.scrollTop <= 0) return { edge: "top" };
      if (!mark && !selected && reader.scrollTop + reader.clientHeight >= reader.scrollHeight - 1) return { edge: "bottom" };

      function pin(target, fraction) {
        function measure() {
          var rect = target.getBoundingClientRect();
          return rect.top + rect.height * fraction;
        }
        return { measure: measure, y: measure() };
      }
      function textPoint(range) {
        if (!range || !main.contains(range.startContainer)) return null;
        var node = range.startContainer;
        if (node.nodeType !== Node.TEXT_NODE || !node.length) return null;
        var offset = Math.min(range.startOffset, node.length - 1);
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        var rect = range.getBoundingClientRect();
        if (!rect.height || rect.top < bar || rect.bottom > readingBottom()) return null;
        var point = pin(range, .5);
        // Highlighting splits and merges text nodes. Keep the character offset
        // in its enclosing paragraph so a cancelled draft stays in place too.
        if (selected || mark) {
          var block = node.parentElement.closest("p, li, dd, dt, td, th, figcaption, h1, h2, h3, article") || main;
          var entry = collectTextNodes(block).nodes.find(function (part) { return part.node === node; });
          if (entry) {
            var index = entry.start + offset;
            point.measure = function () {
              var part = collectTextNodes(block).nodes.find(function (n) { return n.end > index; });
              if (!part) return NaN;
              range.setStart(part.node, index - part.start);
              range.setEnd(part.node, index - part.start + 1);
              var bounds = range.getBoundingClientRect();
              return bounds.top + bounds.height / 2;
            };
          }
        }
        return point;
      }
      var header = document.querySelector(".pe-topbar");
      var bar = header ? header.getBoundingClientRect().bottom : 0;
      if (selected) {
        var chosen = textPoint(selection.getRangeAt(0).cloneRange());
        if (chosen) return chosen;
      }
      if (mark) {
        var marked = document.createRange();
        marked.setStart(mark.firstChild, 0);
        return textPoint(marked) || pin(mark, 0);
      }

      var bounds = main.getBoundingClientRect();
      var x = bounds.left + bounds.width / 2;
      var y = bar + (readingBottom() - bar) / 3;
      var hit = document.elementFromPoint(x, y);
      if (!hit || !main.contains(hit)) return null;
      var figure = hit.closest("figure, .mermaid, img, video, svg, canvas");
      if (figure && !hit.closest("figcaption")) {
        var box = figure.getBoundingClientRect();
        if (box.height) return pin(figure, (y - box.top) / box.height);
      }
      // A DOM range follows the same character even when its paragraph wraps.
      for (var dy of [0, 24, -24, 52, -52]) {
        var range = null;
        if (document.caretPositionFromPoint) {
          var pos = document.caretPositionFromPoint(x, y + dy);
          if (pos) {
            range = document.createRange();
            range.setStart(pos.offsetNode, pos.offset);
          }
        } else if (document.caretRangeFromPoint) {
          range = document.caretRangeFromPoint(x, y + dy);
        }
        var point = textPoint(range);
        if (point && Math.abs(point.y - y) < 72) return point;
      }
      var rect = hit.getBoundingClientRect();
      return rect.height ? pin(hit, (y - rect.top) / rect.height) : null;
    }
    function restoreReading(point) {
      readingPoint = null;
      if (!point) return;
      // Keep the focus line above a newly raised bottom divider.
      var targetY = point.edge ? 0 : Math.min(point.y, readingBottom() - 24);
      var top = point.edge === "top" ? 0 : point.edge === "bottom"
        ? reader.scrollHeight : reader.scrollTop + (point.measure() - targetY);
      reader.scrollTo({ top: top, behavior: "instant" });
      if (!point.edge) {
        point.lastY = targetY;
        point.scroll = reader.scrollTop;
        readingPoint = point;
      }
    }
    function sizeDock(requested) {
      var root = document.documentElement;
      var header = document.querySelector(".pe-topbar");
      var available = bottom ? root.clientHeight - (header ? header.offsetHeight : 0) : root.clientWidth;
      if (available <= 0) return;
      var point = requested == null ? null : readingPosition();
      var min = bottom ? Math.min(236, available * .5) : Math.min(248, available * .42);
      var max = bottom ? Math.min(available * .65, available - Math.min(220, available * .42))
        : Math.min(available * .6, available - Math.min(360, available * .46));
      var ratio = bottom ? heightRatio : widthRatio;
      var preferred = ratio ? ratio * available : bottom ? Math.min(420, available * .42) : Math.min(380, available * .44);
      var px = Math.max(min, Math.min(max, requested == null ? preferred : requested));
      if (requested != null) {
        if (bottom) heightRatio = px / available;
        else widthRatio = px / available;
      }
      if (bottom) root.style.setProperty("--ed-drawer-h", px + "px");
      else document.body.style.setProperty("--ed-drawer-w", px + "px");
      divider.setAttribute("aria-valuemin", Math.round(min * 100 / available));
      divider.setAttribute("aria-valuemax", Math.round(max * 100 / available));
      divider.setAttribute("aria-valuenow", Math.round(px * 100 / available));
      divider.setAttribute("aria-valuetext", Math.round(px) + " 像素");
      layoutDirectory();
      if (point) restoreReading(point);
    }
    function saveSize() {
      var ratio = bottom ? heightRatio : widthRatio;
      if (ratio) prefs.set(bottom ? heightKey : widthKey, String(ratio));
    }
    function paneSize() {
      var box = activePane.getBoundingClientRect();
      return bottom ? box.height : box.width;
    }
    divider.addEventListener("pointerdown", function (e) {
      if (drag || !e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      hideSelBar();
      drag = { id: e.pointerId, start: bottom ? e.clientY : e.clientX, size: paneSize() };
      divider.setPointerCapture(e.pointerId);
      document.body.classList.add("ed-resizing");
    });
    divider.addEventListener("pointermove", function (e) {
      if (drag && drag.id === e.pointerId) sizeDock(drag.size + drag.start - (bottom ? e.clientY : e.clientX));
    });
    divider.addEventListener("lostpointercapture", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      document.body.classList.remove("ed-resizing");
      saveSize();
    });
    divider.addEventListener("keydown", function (e) {
      var grow = bottom ? "ArrowUp" : "ArrowLeft";
      var shrink = bottom ? "ArrowDown" : "ArrowRight";
      if (e.key !== grow && e.key !== shrink) return;
      e.preventDefault();
      sizeDock(paneSize() + (e.key === grow ? 16 : -16));
      saveSize();
    });
    listen(window, "resize", function () {
      if (activePane) sizeDock();
      else layoutDirectory();
    });

    function cancelDelete() {
      var button = document.querySelector("[data-ed-confirm]");
      if (!button) return false;
      button.removeAttribute("data-ed-confirm");
      button.textContent = "删除";
      return true;
    }
    function confirmDelete(button) {
      if (button.hasAttribute("data-ed-confirm")) return true;
      cancelDelete();
      button.setAttribute("data-ed-confirm", "");
      button.textContent = "确认";
      return false;
    }
    function dismissDelete(e) {
      if (!e.target.closest("[data-ed-confirm]")) cancelDelete();
    }
    listen(document, "pointerdown", dismissDelete, true);
    listen(document, "focusin", dismissDelete);

    composerAuthor.value = defaultAuthor;
    drawerAuthor.value = defaultAuthor;
    function setAuthor(val) {
      var clean = (val || "").trim() || "User";
      defaultAuthor = clean;
      composerAuthor.value = clean;
      drawerAuthor.value = clean;
      safeSet(authorKey(), clean);
    }
    composerAuthor.addEventListener("change", function () { setAuthor(composerAuthor.value); });
    drawerAuthor.addEventListener("change", function () { setAuthor(drawerAuthor.value); });

    // 3. Text indexing & resilient highlighting inside <main>
    function unwrapMarks(rootNode) {
      var marks = (rootNode || main).querySelectorAll("mark.ed-hl, mark.ed-hl-draft");
      marks.forEach(function (m) {
        var parent = m.parentNode;
        if (!parent) return;
        while (m.firstChild) parent.insertBefore(m.firstChild, m);
        parent.removeChild(m);
        parent.normalize();
      });
    }

    function collectTextNodes(container) {
      var nodes = [];
      var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) {
          if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
          var p = n.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (p.closest("script, style, svg, .mermaid, dialog:not(.pe-detail-modal), .pe-detail-header, .ed-drawer, .ed-composer, .ed-sel-bar, .ed-preview, #tooltip")) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      var full = "";
      var cur;
      while ((cur = walker.nextNode())) {
        var start = full.length;
        full += cur.nodeValue;
        nodes.push({ node: cur, start: start, end: full.length });
      }
      return { text: full, nodes: nodes };
    }

    function locateRange(container, anchor) {
      if (!anchor || anchor.type !== "text" || !anchor.quote) return null;
      var idx = collectTextNodes(container);
      var pos = locateText(idx.text, anchor);
      return pos < 0 ? null : { start: pos, end: pos + anchor.quote.length, nodes: idx.nodes };
    }

    function locateText(text, anchor) {
      var q = anchor.quote;
      var pos = -1;
      if (anchor.prefix || anchor.suffix) {
        var needle = (anchor.prefix || "") + q + (anchor.suffix || "");
        var hint = anchor.offset - (anchor.prefix || "").length;
        var hit = hint >= 0 && text.startsWith(needle, hint) ? hint : text.indexOf(needle);
        if (hit !== -1) pos = hit + (anchor.prefix || "").length;
      }
      if (pos === -1 && anchor.prefix) {
        var hitP = text.indexOf(anchor.prefix + q);
        if (hitP !== -1) pos = hitP + anchor.prefix.length;
      }
      if (pos === -1 && anchor.suffix) {
        var hitS = text.indexOf(q + anchor.suffix);
        if (hitS !== -1) pos = hitS;
      }
      if (pos === -1) pos = text.indexOf(q);
      return pos;
    }

    function wrapMatch(match, thread) {
      var segments = [];
      for (var i = 0; i < match.nodes.length; i++) {
        var entry = match.nodes[i];
        if (entry.end <= match.start || entry.start >= match.end) continue;
        var s = Math.max(0, match.start - entry.start);
        var e = Math.min(entry.node.nodeValue.length, match.end - entry.start);
        if (e > s) segments.push({ node: entry.node, start: s, end: e });
      }
      // Wrap from last to first so earlier splits don't shift offsets
      for (var j = segments.length - 1; j >= 0; j--) {
        var seg = segments[j];
        var target = seg.node;
        if (seg.end < target.nodeValue.length) target.splitText(seg.end);
        if (seg.start > 0) target = target.splitText(seg.start);
        var mark = document.createElement("mark");
        if (thread) {
          mark.className = "ed-hl" + (thread.id === activeThreadId ? " is-active" : "");
          mark.setAttribute("data-comment-id", thread.id);
          mark.setAttribute("data-status", thread.status || "open");
          if (COLORS.includes(thread.color)) mark.dataset.edColor = thread.color;
          mark.tabIndex = 0;
          mark.setAttribute("role", "button");
        } else {
          mark.className = "ed-hl-draft";
        }
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
      }
    }

    function replyBody(reply) {
      return '<div class="ed-reply-body">' + md.html(reply.text) + '</div>';
    }

    var preview = document.createElement("div");
    preview.id = "ed-preview";
    preview.className = "ed-preview";
    preview.setAttribute("role", "group");
    preview.setAttribute("aria-label", "批注预览");
    function previewEditButton(reply, label) {
      return '<button type="button" data-ed-preview-edit="' + escHtml(reply.id) + '" aria-label="' + label + '" title="' + label + '">' +
        '<svg class="ico" viewBox="0 0 24 24"><path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg></button>';
    }
    preview.innerHTML = star() + '<small></small><div class="ed-preview-list" role="list" tabindex="0"></div>';
    var previewList = preview.querySelector(".ed-preview-list");
    const previewOpen = document.createElement("button");
    previewOpen.className = "ed-preview-open";
    previewOpen.textContent = "打开批注";
    preview.append(previewOpen);
    preview.hidden = true;
    document.body.appendChild(preview);
    // Native dialogs make the background inert. Keep annotation tools in the active layer.
    main.addEventListener("editorial-callout", function (e) {
      hideSelBar();
      hidePreview();
      if (pendingAnchor) cancelComposer();
      const active = main.querySelector(".pe-detail-modal[open]");
      (active || document.body).append(selBar, preview, composer);
      if (!e.target.open) window.getSelection().removeAllRanges();
    });
    var hovered = null, hoverTimer, previousDescription;
    function hidePreview() {
      clearTimeout(hoverTimer);
      preview.hidden = true;
      if (hovered?.getAttribute("aria-describedby") === preview.id) {
        if (previousDescription) hovered.setAttribute("aria-describedby", previousDescription);
        else hovered.removeAttribute("aria-describedby");
      }
      hovered = null;
    }
    function deferHide() {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(hidePreview, 240);
    }
    function referenceFor(link) {
      if (!link?.matches("a[href]") || !main.contains(link) || link.closest(".ed-preview")) return;
      if (!link.hash.startsWith("#ref-") || link.href.split("#")[0] !== location.href.split("#")[0]) return;
      let id;
      try { id = decodeURIComponent(link.hash.slice(1)); } catch { return; }
      const entry = document.getElementById(id);
      if (entry && main.contains(entry) && !entry.contains(link)) return entry;
    }
    function renderReference(link, entry) {
      const label = "参考文献 " + link.textContent.trim();
      preview.setAttribute("aria-label", label);
      preview.querySelector(":scope > small").textContent = label;
      const content = document.createElement("div");
      content.setAttribute("role", "listitem");
      // Copy only citation text, formatting and source URLs. Never duplicate IDs or annotation controls.
      function copy(node, parent) {
        if (node.nodeType === Node.TEXT_NODE) return parent.append(node.data);
        if (node.nodeType !== Node.ELEMENT_NODE || node.matches("script,style,button,[hidden],[data-editorial-ui]")) return;
        let dest = parent;
        if (node.matches("a[href]") && /^https?:$/.test(node.protocol)) {
          dest = document.createElement("a");
          dest.href = node.href;
          dest.target = "_blank";
          dest.rel = "noopener noreferrer";
        } else if (node.matches("small,em,strong,i,b,code,br,p,div,sup,sub")) {
          dest = document.createElement(node.localName);
        }
        if (dest !== parent) parent.append(dest);
        for (const child of node.childNodes) copy(child, dest);
      }
      for (const child of entry.childNodes) {
        if (child === entry.firstElementChild && child.matches("span,sup") && child.textContent.trim() === link.textContent.trim()) continue;
        copy(child, content);
      }
      previewList.replaceChildren(content);
    }
    function showPreview(mark, pointer) {
      if (!mark.isConnected || pendingAnchor || !selBar.hidden || !window.getSelection().isCollapsed) return;
      const entry = referenceFor(mark);
      const t = entry ? null : state.threads.find(item => item.id === mark.dataset.commentId);
      if (!entry && !t) return;
      preview.classList.toggle("is-reference", !!entry);
      preview.classList.toggle("is-tooltip", t?.status === "tooltip");
      preview.querySelector(":scope > [data-ed-preview-edit]")?.remove();
      previewOpen.hidden = !t || t.status === "tooltip" || !(pointer?.pointerType === "touch" || touch.matches);
      if (entry) renderReference(mark, entry);
      else renderThreadPreview(t);
      placePreview(mark, pointer);
    }
    function renderThreadPreview(t) {
      var replies = t.replies || [];
      preview.setAttribute("aria-label", t.status === "tooltip" ? "注解" : "批注预览");
      preview.firstChild.outerHTML = star(t);
      preview.querySelector("small").textContent = replies.length
        ? (t.status === "solved" ? "已解决" : "批注") + (replies.length > 1 ? " · " + (replies.length - 1) + " 条回复" : "")
        : (COLOR_NAMES[COLORS.indexOf(t.color)] || "") + "色高亮";
      if (replies.length === 1) {
        previewList.insertAdjacentHTML("beforebegin", previewEditButton(replies[0], t.status === "tooltip" ? "编辑注解" : "编辑批注"));
      }
      previewList.innerHTML = replies.length
        ? replies.map((reply, index) => {
            var edit = replies.length > 1 ? previewEditButton(reply, index ? "编辑第 " + index + " 条回复" : "编辑批注") : "";
            return '<div role="listitem">' + replyBody(reply) + edit + "</div>";
          }).join("")
        : '<div role="listitem" class="ed-preview-quote">' + escHtml(t.anchor.quote) + '</div>';
    }
    function placePreview(mark, pointer) {
      var rects = Array.from(mark.getClientRects());
      var rect = rects.find(r => pointer && pointer.clientY >= r.top && pointer.clientY <= r.bottom) || rects[0];
      if (!rect) return;
      var space = readingSpace(notes.contains(mark) ? "note" : "article");
      var above = rect.top - 6 - space.top;
      var below = space.bottom - rect.bottom - 6;
      preview.style.setProperty("--ed-preview-space", Math.max(above, below, 0) + "px");
      const right = preview.classList.contains("is-reference") ? space.right : innerWidth;
      preview.style.setProperty("--ed-preview-width", Math.max(0, right - 24) + "px");
      preview.hidden = false;
      previewList.scrollTop = 0;
      previousDescription = mark.getAttribute("aria-describedby");
      if (main.contains(mark)) mark.setAttribute("aria-describedby", preview.id);
      var center = pointer ? pointer.clientX : rect.left + rect.width / 2;
      preview.style.left = Math.max(12, Math.min(right - preview.offsetWidth - 12, center - preview.offsetWidth / 2)) + "px";
      // Keep the edge next to the mark fixed while Markdown images load.
      var placeAbove = preview.offsetHeight <= above || above >= below;
      preview.style.top = placeAbove ? "auto" : rect.bottom + 6 + "px";
      preview.style.bottom = placeAbove ? innerHeight - rect.top + 6 + "px" : "auto";
    }
    preview.onpointerenter = () => clearTimeout(hoverTimer);
    preview.onpointerleave = e => { if (e.pointerType !== "touch" && !touch.matches) deferHide(); };
    preview.onmousedown = e => { if (e.target.closest("button")) e.preventDefault(); };
    preview.addEventListener("focusin", () => clearTimeout(hoverTimer));
    preview.addEventListener("focusout", e => {
      if (!preview.hidden && !preview.contains(e.relatedTarget) && !preview.matches(":hover")) deferHide();
    });
    preview.onclick = e => {
      var t = state.threads.find(t => t.id === hovered?.dataset.commentId);
      if (!t) return;
      if (e.target === previewOpen) return openDrawer(t.id, hovered);
      var edit = e.target.closest("[data-ed-preview-edit]");
      if (edit) {
        openComposer({ anchor: t.anchor, rect: hovered.getBoundingClientRect() },
          t.status === "tooltip", t, edit.dataset.edPreviewEdit);
      } else if (e.target.closest("[data-ed-star]")) toggleFavorite(t);
    };
    [main, notes].forEach(root => {
      root.addEventListener("pointerover", function (e) {
        if (touch.matches || e.pointerType === "touch" || e.buttons || preview.contains(e.target)) return;
        const link = root === main && e.target.closest("a[href]");
        const mark = link && referenceFor(link) ? link : e.target.closest(".ed-hl[data-comment-id]");
        if (!mark || mark.contains(e.relatedTarget)) return;
        hidePreview();
        hovered = mark;
        hoverTimer = setTimeout(() => showPreview(mark, e), 200);
      });
      root.addEventListener("pointerout", function (e) {
        if (!touch.matches && e.pointerType !== "touch" && hovered?.contains(e.target) && !hovered.contains(e.relatedTarget)) deferHide();
      });
    });
    main.addEventListener("focusin", function (e) {
      if (!e.target.matches("mark.ed-hl") &&
          !(e.target.matches("a:focus-visible") && referenceFor(e.target))) return;
      hidePreview();
      hovered = e.target;
      showPreview(hovered);
    });
    main.addEventListener("focusout", e => {
      if (!preview.contains(e.relatedTarget)) deferHide();
    });
    listen(document, "pointerdown", e => { if (!preview.contains(e.target)) hidePreview(); }, true);
    listen(window, "scroll", e => {
      // A queued scroll event may arrive just after the pointer lands on the link.
      if (preview.hidden && hovered?.matches(":hover")) return;
      if (!preview.contains(e.target)) hidePreview();
    }, true);
    listen(window, "resize", hidePreview);
    listen(window, "blur", hidePreview);
    function editTooltip(mark) {
      var thread = state.threads.find(t => t.id === mark.dataset.commentId);
      if (thread?.status === "tooltip") {
        openComposer({ anchor: thread.anchor, rect: mark.getBoundingClientRect() }, true, thread);
      }
    }
    main.addEventListener("keydown", function (e) {
      if (e.target.matches("mark.ed-hl") && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        if (e.target.dataset.status === "tooltip") editTooltip(e.target);
        else openDrawer(e.target.dataset.commentId, e.target);
      }
    });

    function applyHighlights() {
      hidePreview();
      unwrapMarks(main);
      // Wrap definitions last so a color mark on the same words cannot mask their hover target.
      state.threads.slice().sort((a, b) => (a.status === "tooltip") - (b.status === "tooltip")).forEach(function (t) {
        if (t.anchor?.source === "note") return;
        if (!t.anchor || t.anchor.type !== "text") {
          t._resolved = true;
          return;
        }
        var scope = (t.anchor.sectionId && document.getElementById(t.anchor.sectionId)) || main;
        var match = locateRange(scope, t.anchor);
        if (!match && scope !== main) match = locateRange(main, t.anchor);
        t._resolved = !!match;
        if (match) wrapMatch(match, t);
      });
      if (pendingAnchor) {
        wrapDraftHighlight(pendingAnchor);
        scheduleComposer();
      }
    }

    listen(document, "editorial:syntax-ready", applyHighlights);

    // 4. Persist & render
    // Keep failed edits across reloads of this tab. Standalone files use the
    // original localStorage cache and never contact a server.
    function cacheChanges() {
      if (!session) {
        safeSet(storageKey(), JSON.stringify(Object.assign({ baseUpdatedAt: embedded.updatedAt }, state)));
        return;
      }
      try {
        if (pending.length) sessionStorage.setItem(commentStorage, JSON.stringify(Object.assign({}, state, { pending: pending, baseUpdatedAt: embedded.updatedAt })));
        else sessionStorage.removeItem(commentStorage);
      } catch (_) {}
    }

    function post(path, edits, token, signal) {
      var body = JSON.stringify(edits);
      return fetch(location.origin + path, {
        method: "POST", signal,
        headers: { "Content-Type": "application/json", "X-Editorial-Token": token || session[1] },
        body: body,
        keepalive: new Blob([body]).size < 60000,
        redirect: "error",
      });
    }

    function mountLibrary() {
      const tools = document.querySelector(".pe-topbar .tools");
      if (!tools) return;
      const titles = global.BroadcastChannel && new BroadcastChannel("editorial-library-titles");
      function syncTitle(item) {
        if (signal.aborted || isHome || item.url !== documentPath) return;
        const changed = global.editorialPage.setTitle(item.title, item.kind === "article" ? item.alias : "");
        if (changed) applyHighlights();
      }
      if (titles) {
        titles.onmessage = e => syncTitle(e.data);
        cleanup(() => titles.close());
      }
      const group = document.createElement("div");
      group.id = "ed-library";
      const icon = '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>';
      group.innerHTML =
        '<button type="button" id="library-toggle" aria-label="搜索文章" title="搜索文章、书签、笔记、收藏和图谱 (⌘P)" aria-expanded="false" aria-controls="library-panel" aria-haspopup="dialog">' +
        icon + '<span>搜索文章</span></button>' +
        '<dialog id="library-panel" aria-label="文章、书签、笔记、收藏与图谱">' +
          '<label>' + icon + '<input id="library-query" type="text" autocomplete="off" spellcheck="false" aria-label="搜索标题、网址、文件名或目录" placeholder="搜索文章、文件夹或目录"></label>' +
          '<div class="ed-library-tabs"><button data-view="articles" aria-pressed="true">文章</button><button data-view="bookmarks" aria-pressed="false">书签</button><button data-view="notes" aria-pressed="false">笔记</button><button data-view="stars" aria-pressed="false">收藏</button><button data-view="graph" aria-pressed="false">图谱</button>' +
          '<select class="ed-reading-filter" aria-label="筛选阅读状态"><option value="">全部状态</option>' +
          '<option value="unread">待读</option><option value="read">已读</option></select>' +
          '<button type="button" class="ed-new-note" hidden>＋ 新建笔记</button>' +
          '<button type="button" class="ed-add-bookmark" aria-expanded="false" hidden>＋ 添加书签</button>' +
          '<button type="button" class="ed-new-folder" title="新建文件夹" aria-label="新建文件夹"><svg viewBox="0 0 24 24" width="19" height="19"><path d="M2 6a2 2 0 0 1 2-2h6l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM12 10v7m-3.5-3.5h7"/></svg></button>' +
          '<select aria-label="按高亮颜色筛选" hidden><option value="">全部颜色</option>' +
          COLORS.map((c, i) => '<option value="' + c + '">' + COLOR_NAMES[i] + '色</option>').join("") +
          '<option value="none">无颜色</option></select></div>' +
          '<form class="ed-note-create" hidden>' +
            '<label>笔记名称<input name="subject" placeholder="例如，数字与物理任务的评测" autocomplete="off" required maxlength="160"></label>' +
            '<label>所属文件夹<select name="folder"></select></label>' +
            '<label>保存位置<input name="directory" placeholder="留空使用默认目录，或填写已有文件夹的绝对路径" autocomplete="off"></label>' +
            '<div><span role="alert"></span><button type="button">取消</button><button type="submit">创建并打开</button></div>' +
          '</form>' +
          '<form class="ed-bookmark-create" hidden>' +
            '<label>网址<input type="url" required name="href" placeholder="https://…" maxlength="8192" autocomplete="off"></label>' +
            '<label>标题<input name="subject" placeholder="粘贴网址后自动获取，可修改" maxlength="160"></label>' +
            '<label>所属文件夹<select name="category"></select></label>' +
            '<div><span role="alert"></span><button type="button">取消</button><button type="submit">保存书签</button></div>' +
          '</form>' +
          '<div class="ed-library-tags" aria-label="按标签筛选"></div>' +
          '<div id="library-results"></div>' +
          '<div class="ed-library-footer" data-folder=""><span role="status"></span><button class="ed-trash" hidden></button><span>⌘ / Ctrl + 单击在新标签页打开</span></div>' +
        '</dialog>';
      tools.prepend(group);
      const $ = sel => group.querySelector(sel);
      const toggle = $("#library-toggle"), panel = $("#library-panel"), input = $("#library-query");
      const { show, close } = isHome ? { close() {} } : global.editorialModal(panel);
      if (isHome) {
        panel.open = true;
        panel.classList.add("is-visible");
      }
      const list = $("#library-results"), status = $('[role="status"]'), filters = $(".ed-library-tags");
      const color = $("[aria-label=按高亮颜色筛选]"), selected = new Set();
      const readingFilter = $(".ed-reading-filter");
      let entries = [], favorites = false, graph = false, noteView = false, request = 0;
      const create = $(".ed-note-create"), add = $(".ed-new-note");
      const error = create.querySelector("[role=alert]"), save = create.querySelector("[type=submit]");
      function showForm(show) {
        create.hidden = !show;
        add.setAttribute("aria-expanded", String(show));
        error.textContent = "";
        if (show) {
          fillFolders(create.elements.folder, "note", create.elements.folder.value);
          if (!create.elements.subject.value) create.elements.subject.value = input.value.trim();
          create.elements.subject.select();
        }
      }
      add.onclick = () => showForm(create.hidden);
      create.querySelector("[type=button]").onclick = () => { showForm(false); input.focus(); };
      create.onsubmit = async e => {
        e.preventDefault();
        if (save.disabled) return;
        save.disabled = true;
        error.textContent = "";
        try {
          const res = await post("/library", { action: "create-note", folder: create.elements.folder.value,
            title: create.elements.subject.value.trim(), directory: create.elements.directory.value.trim() });
          if (!res.ok) {
            error.textContent = res.status === 409 ? (await res.json()).error : "创建失败，请检查目录写入权限";
            return;
          }
          const note = await res.json();
          note.title = create.elements.subject.value.trim().replace(/\.md$/i, "");
          note.kind = "note";
          expandPath(create.elements.folder.value, "note");
          create.reset();
          if (panel.classList.contains("is-visible") && !create.hidden) {
            await close();
            await selectNote(note);
          }
          else load();
        } catch { error.textContent = "创建失败，请检查预览服务"; }
        finally { save.disabled = false; }
      };
      let bookmarks = false;
      const bookmarkForm = $(".ed-bookmark-create"), addBookmark = $(".ed-add-bookmark");
      const address = bookmarkForm.elements.href, issue = bookmarkForm.querySelector("[role=alert]");
      const subject = bookmarkForm.elements.subject, bookmarkCategory = bookmarkForm.elements.category;
      let titleTimer, titleRequest, manualTitle = false;
      function cancelTitle() {
        clearTimeout(titleTimer);
        titleRequest?.controller.abort();
        titleRequest = null;
        issue.textContent = "";
      }
      function suggestTitle() {
        cancelTitle();
        if (manualTitle || bookmarkForm.hidden) return;
        subject.value = "";
        const href = address.value.trim();
        if (!/^https?:\/\//i.test(href) || !address.validity.valid) return;
        const controller = new AbortController();
        const pending = { controller };
        titleRequest = pending;
        issue.textContent = "正在获取标题…";
        pending.promise = fetchPageTitle(new URL(href).href, controller).then(title => {
          if (titleRequest !== pending || manualTitle || address.value.trim() !== href) return;
          subject.value = title;
          issue.textContent = title ? "" : "未获取到标题，可手动填写或留空";
        });
      }
      address.oninput = () => {
        cancelTitle();
        if (!manualTitle) subject.value = "";
        titleTimer = setTimeout(suggestTitle, 350);
      };
      subject.oninput = () => {
        manualTitle = Boolean(subject.value.trim());
        cancelTitle();
      };
      function showBookmarkForm(show) {
        bookmarkForm.hidden = !show;
        addBookmark.setAttribute("aria-expanded", String(show));
        cancelTitle();
        if (show) {
          fillFolders(bookmarkCategory, "bookmark", bookmarkCategory.value);
          if (!address.value && /^https?:\/\//i.test(input.value.trim())) address.value = input.value.trim();
          if (address.value && !subject.value) suggestTitle();
          address.focus();
          address.select();
        }
      }
      addBookmark.onclick = () => showBookmarkForm(bookmarkForm.hidden);
      bookmarkForm.querySelector("[type=button]").onclick = () => { showBookmarkForm(false); input.focus(); };
      bookmarkForm.onsubmit = async e => {
        e.preventDefault();
        const submit = bookmarkForm.querySelector("[type=submit]");
        if (submit.disabled) return;
        let url;
        const entered = address.value.trim();
        try {
          url = new URL(entered);
          if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw Error();
        } catch {
          issue.textContent = "请输入有效的 http 或 https 网址";
          address.focus();
          return;
        }
        submit.disabled = true;
        try {
          if (!manualTitle && !subject.value && !titleRequest) suggestTitle();
          if (titleRequest) await titleRequest.promise;
          if (bookmarkForm.hidden || address.value.trim() !== entered) return;
          const category = bookmarkCategory.value.trim();
          const res = await post("/library", { action: "add-bookmark", href: url.href, category,
            title: subject.value.trim() });
          if (!res.ok) {
            issue.textContent = res.status === 409 ? (await res.json()).error : "保存失败，请重试";
            return;
          }
          bookmarkForm.reset();
          manualTitle = false;
          expandPath(category, "bookmark");
          filtersByKind.bookmark.reading = "";
          if (!bookmarkForm.hidden) {
            readingFilter.value = "";
            showBookmarkForm(false);
            input.value = "";
            await load();
            list.querySelector(".ed-origin")?.focus();
          }
        } catch { issue.textContent = "保存失败，请检查预览服务"; }
        finally {
          submit.disabled = false;
          if (!bookmarkForm.hidden && issue.textContent) address.focus();
        }
      };
      const filtersByKind = {
        article: { reading: "" },
        bookmark: { reading: "" }
      };
      const currentFilters = () => filtersByKind[bookmarks ? "bookmark" : "article"];
      readingFilter.onchange = () => {
        currentFilters().reading = readingFilter.value;
        render();
      };
      let picking = false, previousQuery = "", previousHint = "";
      const tabs = $(".ed-library-tabs");
      const searchLabel = panel.getAttribute("aria-label");
      function pickNote() {
        picking = true;
        previousQuery = input.value;
        previousHint = input.placeholder;
        input.value = "";
        input.placeholder = "搜索笔记、文件夹或网址";
        panel.setAttribute("aria-label", "切换笔记");
        panel.classList.add("ed-note-picker");
        tabs.hidden = filters.hidden = true;
        open();
      }
      function renderPicker(terms, top) {
        list.replaceChildren();
        const groups = { note: "全局笔记", article: "文章笔记", bookmark: "书签笔记" };
        const filtering = !!input.value.trim();
        let count = 0;
        for (const [type, title] of Object.entries(groups)) {
          const rows = [];
          for (const item of entries) {
            if (item.kind !== type) continue;
            const path = type === "bookmark" ? item.href : type === "note" ? item.path : item.path.replace(/\.html?$/i, ".notes.md");
            const host = item.current && type !== "note" ? (isBookmark ? "当前书签" : "当前文章") : "";
            const text = lower([item.title, item.originalTitle, item.refKey, path, item.path, title, host, item.category].join(" "));
            if (!terms.every(term => text.includes(term))) continue;
            const link = document.createElement("a");
            link.className = "ed-origin";
            link.href = item.url + (type === "note" ? "" : "#ed-note-full");
            link.title = path;
            if (item.url === (noteOwner?.url || location.pathname)) link.setAttribute("aria-current", "page");
            const name = document.createElement("strong"), detail = document.createElement("small");
            name.textContent = item.title;
            if (host) {
              const badge = document.createElement("span");
              badge.className = "ed-picker-host";
              badge.textContent = host;
              name.prepend(badge);
            }
            detail.textContent = path;
            link.append(name, detail);
            link.onclick = async e => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              await close();
              await selectNote(item);
            };
            rows.push({ item, row: link });
          }
          if (rows.length) renderTree(type, rows, filtering, title);
          count += rows.length;
        }
        status.textContent = count + " 篇笔记";
        if (!count) {
          const empty = document.createElement("div");
          empty.className = "ed-empty-library";
          empty.textContent = "没有匹配的笔记";
          list.append(empty);
        }
        list.scrollTop = top;
      }
      const graphState = { key: "" };
      const lower = value => value.toLowerCase();
      panel.addEventListener("close", () => {
        if (panel.open) return;
        finishDrag();
        request++;
        if (picking) {
          picking = false;
          panel.classList.remove("ed-note-picker");
          panel.setAttribute("aria-label", searchLabel);
          tabs.hidden = false;
          input.value = previousQuery;
          input.placeholder = previousHint;
        }
        showForm(false);
        showBookmarkForm(false);
        toggle.setAttribute("aria-expanded", "false");
        list.replaceChildren();
      });
      const newFolder = $(".ed-new-folder"), trashButton = $(".ed-trash");
      let trash = [], inTrash = false, drag = null, dropTarget = null;
      const kind = () => noteView ? "note" : bookmarks ? "bookmark" : "article";
      const parentOf = path => path.slice(0, Math.max(0, path.lastIndexOf("/")));
      const basename = path => path.split("/").pop();
      const inside = (path, folder) => path === folder || path.startsWith(folder + "/");
      const folded = new Set();
      try {
        for (const key of JSON.parse(safeGet("ed-folded") || "[]")) folded.add(key);
      } catch {}
      function expandPath(path, type) {
        for (; path; path = parentOf(path)) folded.delete(type + "/" + path);
        safeSet("ed-folded", JSON.stringify([...folded]));
      }
      async function changeTree(data, item) {
        const res = await post("/library", data, item?.url.split("/")[2]);
        if (!res.ok) throw Error(res.status === 409 ? (await res.json()).error : "保存失败，请重试");
        if (data.action === "new-folder") {
          input.value = "";
          if (data.kind !== "note") filtersByKind[data.kind].reading = readingFilter.value = "";
        }
        if (data.action === "edit-folder" || data.action === "delete-folder") {
          const old = data.kind + "/" + data.source;
          for (const key of [...folded]) {
            if (!inside(key, old)) continue;
            folded.delete(key);
            if (data.name) folded.add([data.kind, data.parent, data.name].filter(Boolean).join("/") + key.slice(old.length));
          }
        }
        expandPath(data.parent, data.kind);
        await load(true);
      }
      function editFolder(source = "", parent = parentOf(source), header) {
        list.querySelector(".ed-folder-editor")?.remove();
        const type = kind();
        const form = document.createElement("form");
        form.className = "ed-label-editor ed-folder-editor";
        form.innerHTML = '<input name="folderName" required maxlength="80" aria-label="文件夹名称" placeholder="文件夹名称">' +
          '<select name="parent" aria-label="上级文件夹"></select>' +
          '<div class="ed-label-actions">' + (source ? '<button type="button" data-remove>删除空文件夹</button>' : '') +
          '<span role="status"></span><button type="button" data-cancel>取消</button><button type="submit">' +
          (source ? '保存' : '创建') + '</button></div>';
        const name = form.elements.folderName, destination = form.elements.parent;
        name.value = basename(source);
        fillFolders(destination, type, parent, source);
        if (header) header.after(form);
        else { list.prepend(form); list.scrollTop = 0; }
        name.focus();
        name.setSelectionRange(name.value.length, name.value.length);
        form.querySelector("[data-cancel]").onclick = () => form.remove();
        form.onkeydown = e => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); form.remove(); }
        };
        async function saveFolder(action) {
          const title = name.value.trim();
          if (action === "edit-folder" && title === basename(source) && destination.value === parent) return form.remove();
          try {
            await changeTree({ action, kind: type, source, name: title, parent: destination.value });
          } catch (err) { form.querySelector("[role=status]").textContent = err.message; }
        }
        if (source) form.querySelector("[data-remove]").onclick = function () {
          if (this.dataset.confirm) saveFolder("delete-folder");
          else { this.dataset.confirm = "yes"; this.textContent = "确认"; }
        };
        form.onsubmit = e => { e.preventDefault(); saveFolder(source ? "edit-folder" : "new-folder"); };
      }
      newFolder.onclick = () => {
        showForm(false);
        showBookmarkForm(false);
        editFolder();
      };
      trashButton.onclick = () => { inTrash = !inTrash; input.value = ""; showForm(false); render(); };
      function renderTrash(terms) {
        list.replaceChildren();
        for (const item of trash) {
          if (!terms.every(t => lower(item.title + " " + item.path).includes(t))) continue;
          const row = document.createElement("div");
          row.className = "ed-trash-row";
          const label = document.createElement("span");
          label.textContent = item.title;
          label.title = item.path;
          const restore = document.createElement("button");
          restore.textContent = "恢复";
          restore.onclick = async () => {
            try { await changeTree({ action: "restore-note", kind: "note" }, item); notebook?.refreshLibrary(); }
            catch (err) { status.textContent = err.message; }
          };
          row.append(label, restore);
          list.append(row);
        }
        status.textContent = "已删除的笔记保留原 Markdown 文件";
      }
      function highlightDrop(target) {
        dropTarget?.classList.remove("ed-drop");
        dropTarget = target;
        target?.classList.add("ed-drop");
      }
      function finishDrag() {
        highlightDrop(null);
        drag?.node.classList.remove("ed-dragging");
        drag = null;
        panel.classList.remove("ed-moving");
      }
      function destination(el) {
        const target = el?.closest("[data-folder]");
        if (!drag || !target || !panel.contains(target)) return null;
        const path = target.dataset.folder;
        if (path === drag.parent || (!drag.item && inside(path, drag.source))) return null;
        return target;
      }
      async function moveTo(target) {
        const { item, source, type } = drag;
        finishDrag();
        if (!target) return;
        const parent = target.dataset.folder;
        const action = item ? { action: "move-item" } : { action: "edit-folder", source, name: basename(source) };
        try { await changeTree({ ...action, kind: type, parent }, item); }
        catch (err) { status.textContent = err.message; }
      }
      function movable(node, source, item) {
        const parent = item ? item.category : parentOf(source);
        function start() {
          drag = { node, source, item, parent, type: kind() };
          node.classList.add("ed-dragging");
          panel.classList.add("ed-moving");
        }
        node.draggable = !touch.matches;
        node.ondragstart = e => {
          if (node.querySelector("form")) return e.preventDefault();
          start();
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", item?.title || source);
        };
        node.ondragend = finishDrag;
        if (!touch.matches) return;
        // Reserve only the grip for moving. Swiping a title still scrolls the list.
        const grip = document.createElement("span");
        grip.className = "ed-grip";
        grip.setAttribute("aria-hidden", "true");
        grip.innerHTML = '<svg viewBox="0 0 16 20" width="16" height="20"><path d="M5 5h.1M11 5h.1M5 10h.1M11 10h.1M5 15h.1M11 15h.1" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
        node.prepend(grip);
        grip.onpointerdown = e => {
          if (!e.isPrimary || node.querySelector("form")) return;
          grip.setPointerCapture(e.pointerId);
          start();
        };
        grip.onpointermove = e => {
          if (drag?.node !== node) return;
          const bounds = list.getBoundingClientRect();
          if (e.clientY < bounds.top + 32) list.scrollTop -= 12;
          if (e.clientY > bounds.bottom - 32) list.scrollTop += 12;
          highlightDrop(destination(document.elementFromPoint(e.clientX, e.clientY)));
        };
        grip.onpointerup = e => {
          if (drag?.node === node) moveTo(destination(document.elementFromPoint(e.clientX, e.clientY)));
        };
        grip.onlostpointercapture = finishDrag;
      }
      panel.ondragover = e => {
        if (!drag) return;
        e.preventDefault();
        highlightDrop(destination(e.target));
        e.dataTransfer.dropEffect = dropTarget ? "move" : "none";
      };
      panel.ondrop = e => {
        if (!drag) return;
        e.preventDefault();
        moveTo(destination(e.target));
      };
      function renderTree(type, rows, filtering, groupTitle) {
        const branches = new Map();
        function branch(path) {
          if (!branches.has(path)) {
            branches.set(path, { folders: [], files: [], count: 0 });
            if (path) branch(parentOf(path)).folders.push(path);
          }
          return branches.get(path);
        }
        const root = branch("");
        // The picker projects matching notebooks only. Library management also needs empty folders.
        if (!picking) {
          if (!filtering) folders[type].forEach(branch);
          else if (type === "note" || !currentFilters().reading) {
            const terms = lower(input.value).trim().split(/\s+/);
            folders[type].filter(path => terms.every(t => lower(path).includes(t))).forEach(branch);
          }
          if (root.folders.length) list.querySelector(".ed-empty-library")?.remove();
        }
        for (const { item, row } of rows) {
          branch(item.category).files.push(row);
          for (let p = item.category; p; p = parentOf(p)) branch(p).count++;
          row.dataset.folder = item.category;
          if (!picking) {
            row.querySelector("a").draggable = false;
            movable(row, "", item);
          }
        }
        function draw(container, path, depth) {
          const group = branch(path);
          if (path || groupTitle) {
            const key = path ? type + "/" + path : type;
            const head = document.createElement("div");
            head.className = "ed-folder-row";
            head.dataset.folder = path;
            head.innerHTML = '<button class="ed-folder-toggle"><svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path d="m6 3 5 5-5 5"/></svg>' +
              (path ? '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path d="M2 6a2 2 0 0 1 2-2h6l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/></svg>' : '') +
              '<strong></strong><span></span></button>';
            const toggle = head.firstElementChild;
            head.querySelector("strong").textContent = path ? basename(path) : groupTitle;
            head.querySelector("span").textContent = path ? group.count : rows.length;
            toggle.title = path || groupTitle;
            if (!picking) {
              head.insertAdjacentHTML("beforeend", '<button title="新建子文件夹">＋</button><button title="管理文件夹">···</button>');
              const [, addChild, edit] = head.children;
              addChild.setAttribute("aria-label", "新建子文件夹 " + path);
              edit.setAttribute("aria-label", "管理文件夹 " + path);
              addChild.onclick = () => editFolder("", path, head);
              edit.onclick = () => editFolder(path, parentOf(path), head);
              movable(head, path);
            }
            const body = document.createElement("div");
            body.className = path ? "ed-branch" : "ed-picker-group";
            body.style.setProperty("--depth", depth);
            body.hidden = !filtering && folded.has(key);
            toggle.setAttribute("aria-expanded", String(!body.hidden));
            toggle.onclick = () => {
              body.hidden = !body.hidden;
              toggle.setAttribute("aria-expanded", String(!body.hidden));
              if (!filtering) {
                if (body.hidden) folded.add(key); else folded.delete(key);
                safeSet("ed-folded", JSON.stringify([...folded]));
              }
            };
            container.append(head, body);
            container = body;
          }
          group.folders.sort((a,b) => a.localeCompare(b, "zh-CN"));
          for (const child of group.folders) draw(container, child, depth + 1);
          container.append(...group.files);
        }
        draw(list, "", 0);
      }
      function render(keep) {
        const top = keep ? list.scrollTop : 0;
        const terms = lower(input.value).trim().split(/\s+/);
        trashButton.hidden = picking || !noteView || !trash.length;
        if (!trash.length) inTrash = false;
        if (picking) return renderPicker(terms, top);
        trashButton.textContent = inTrash ? "返回笔记" : "已删除 (" + trash.length + ")";
        newFolder.hidden = graph || favorites || inTrash;
        add.hidden = !noteView || inTrash;
        if (inTrash) return renderTrash(terms);
        const filter = currentFilters();
        const last = terms.at(-1);
        const hint = favorites && last.startsWith("#") ? last.slice(1) : "";
        filters.replaceChildren();

        function chip(title, pressed, choose) {
          const btn = document.createElement("button");
          btn.textContent = title;
          btn.setAttribute("aria-pressed", String(pressed));
          btn.onclick = () => {
            choose();
            if (favorites && last.startsWith("#")) input.value = input.value.replace(/#[^\s]*$/, "");
            render();
            if (!touch.matches) input.focus();
          };
          filters.append(btn);
        }
        if (favorites) {
          const names = knownTags();
          if (names.length) chip("全部", !selected.size && !hint, () => selected.clear());
          for (const key of new Set(names.map(lower))) {
            if (key.includes(hint) || selected.has(key)) {
              chip("#" + names.find(t => lower(t) === key), selected.has(key),
                () => selected.has(key) ? selected.delete(key) : selected.add(key));
            }
          }
        }
        filters.hidden = !filters.childElementCount;
        list.replaceChildren();
        const rows = [];
        for (const item of entries) {
          if (!graph && item.kind !== (bookmarks ? "bookmark" : noteView ? "note" : "article")) continue;
          const stars = item.current ? state.threads.filter(t => t.favoritedAt) : item.favorites;
          for (const thread of favorites ? stars : [null]) {
            const tags = (thread?.tags || []).map(lower);
            if (!favorites && !graph && !noteView && filter.reading && item.read !== (filter.reading === "read")) continue;
            if (favorites && Array.from(selected).some(tag => !tags.includes(tag))) continue;
            if (favorites && color.value && (thread.color || "none") !== color.value) continue;
            const text = lower([item.title, item.originalTitle, item.refKey, item.path, item.href, item.category || "根目录", ...tags, thread?.anchor?.quote,
              thread?.anchor?.sectionTitle, ...(thread?.replies || []).map(r => r.text)].join(" "));
            if (terms.every(q => favorites && q.startsWith("#") ? tags.some(t => t.includes(q.slice(1))) : text.includes(q))) {
              rows.push({ item, thread, count: stars.length });
            }
          }
        }
        const filtering = !!input.value.trim() || (!noteView && !!filter.reading);
        if (!rows.length && (graph || favorites || filtering || !folders[kind()].length)) {
          const empty = document.createElement("div");
          empty.className = "ed-empty-library";
          empty.textContent = bookmarks ? (input.value || filter.reading ? "没有匹配的书签" : "添加网页链接，阅读原文时可在旁边记笔记") : noteView ? (input.value ? "没有匹配的笔记" : "新建一篇全局笔记，用 [[ 串联多篇文章") :
            graph ? "没有匹配的文章或笔记" : favorites && !input.value && !selected.size && !color.value
            ? "选中文字后点击 ☆，就能在这里查看收藏" : "没有匹配的文章";
          list.append(empty);
        }
        if (graph) {
          status.textContent = global.renderEditorialGraph(list, entries, rows.map(row => row.item), graphState, post);
          list.scrollTop = top;
          return;
        }
        if (favorites) rows.sort((a,b) => b.thread.favoritedAt.localeCompare(a.thread.favoritedAt));
        const treeRows = [];
        for (const { item, thread, count } of rows) {
          const row = document.createElement("div");
          row.className = "ed-library-row";
          const link = document.createElement("a");
          link.className = "ed-origin";
          link.href = item.url + (thread ? "#ed-thread=" + encodeURIComponent(thread.id) : "");
          link.title = item.href || item.path;
          if (!thread && (noteView ? item.url === (noteOwner?.url || location.pathname) : item.current)) link.setAttribute("aria-current", "page");
          const name = document.createElement("strong");
          name.textContent = item.title;
          const detail = document.createElement("small");
          if (thread) {
            detail.textContent = [thread.anchor.source === "note" ? "MD 笔记" : "HTML 正文",
              thread.anchor.sectionTitle || thread.anchor.sectionId, fmtTime(thread.favoritedAt)].filter(Boolean).join(" · ");
          } else detail.textContent = item.href || item.path;
          link.append(name, detail);
          if (!thread && !noteView) {
            const bar = document.createElement("div");
            bar.className = "ed-origin-tags";
            if (count) bar.textContent = "★ " + count;
            link.append(bar);
          }
          row.append(link);
          const token = item.url.split("/")[2];
          async function write(path, data) {
            const deleting = data.action === "delete-note";
            const active = noteOwner?.url === item.url || (isGlobal && item.current);
            if (deleting && active && notebook) {
              notebook.rememberView();
              if (!await notebook.flush()) throw Error();
            }
            const res = await post(path, data, token);
            if (!res.ok) throw Error();
            if (deleting && active) {
              if (isGlobal) return location.reload();
              await selectNote(null);
            }
            if (data.action === "label" || data.action === "edit-note") {
              expandPath(data.category || data.parent, item.kind);
              const title = data.title || data.alias || item.originalTitle;
              const change = { url: item.url, kind: item.kind, title, alias: data.alias || "" };
              syncTitle(change);
              if (!signal.aborted) titles?.postMessage(change);
            }
            await load(true);
            if (item.kind === "note") notebook?.refreshLibrary();
          }
          async function navigate(e) {
            if (e.metaKey || e.ctrlKey) {
              e.preventDefault();
              window.open(link.href, "_blank", "noopener");
            } else if (item.kind === "note") {
              e.preventDefault();
              await close();
              return selectNote(item);
            } else if (item.current) {
              e.preventDefault();
              if (thread) jumpToThread(thread.id);
            } else {
              e.preventDefault();
              await navigateArticle(link.href);
            }
            close();
          }
          link.onclick = navigate;
          if (thread) {
            row.insertAdjacentHTML("beforeend", threadHtml(thread, true));
            const card = row.querySelector(".ed-thread");
            card.classList.remove("is-active");
            libraryCards.set(card, { thread, navigate, async apply(edit) {
              try {
                if (item.current) {
                  commitEdit(edit);
                  renderDrawer();
                  render(true);
                } else await write("/comments", [Object.assign({ at: nowIso() }, edit)]);
                return true;
              } catch (_) {
                status.textContent = "保存失败，请重新打开收藏后重试";
                return false;
              }
            } });
          } else if (!noteView) {
            row.classList.add("ed-reading-row");
            const toggleRead = document.createElement("button");
            toggleRead.type = "button";
            toggleRead.className = "ed-read-state";
            toggleRead.textContent = item.read ? "已读" : "待读";
            toggleRead.title = item.read ? "标为待读" : "标为已读";
            toggleRead.setAttribute("aria-label", toggleRead.title + " " + item.title);
            toggleRead.setAttribute("aria-pressed", String(!!item.read));
            toggleRead.onclick = async () => {
              toggleRead.disabled = true;
              try { await write("/library", { action: "reading", read: !item.read }); }
              catch { toggleRead.disabled = false; status.textContent = "阅读状态保存失败，请重试"; }
            };
            row.append(toggleRead);
          }
          if (!thread) {
            row.dataset.kind = item.kind;
            const more = document.createElement("button");
            more.className = "ed-article-more";
            more.textContent = "···";
            more.title = noteView ? "管理笔记" : bookmarks ? "管理书签" : "管理文章";
            more.setAttribute("aria-label", more.title + " " + item.title);
            more.onclick = () => editLabels(row, item, data => write("/library", data), true);
            row.append(more);
            treeRows.push({ item, row });
          } else list.append(row);
        }
        if (!favorites) renderTree(kind(), treeRows, filtering);
        list.scrollTop = top;
        status.textContent = bookmarks ? rows.length + " 个书签" : noteView ? rows.length + " 篇全局笔记" : rows.length ? rows.length + (favorites ? " 条收藏" : " 篇文章") :
          favorites && !input.value && !selected.size && !color.value ? "选中文字，点 ☆ 加入收藏" : "没有匹配的结果";
      }
      async function load(keep) {
        const id = ++request;
        try {
          if (graph && !picking && notebook) await notebook.flush();
          const response = await post("/library", { action: "tree" });
          if (!response.ok) throw Error();
          const data = await response.json();
          if (id !== request) return;
          entries = data.items;
          folders = data.folders;
          trash = data.trash;
          if (isHome) entries.forEach(item => { item.current = false; });
          vocabulary = entries.flatMap(i => i.threadTags);
          if (noteOwner) {
            const active = entries.find(i => i.url === noteOwner.url);
            if (active && active.title !== noteOwner.title) {
              noteOwner.title = active.title;
              const label = notes.querySelector(".en-current");
              if (label) label.textContent = active.title;
              notes.setAttribute("aria-label", active.title);
            }
          }
          const current = entries.find(item => item.current);
          if (current) syncTitle(current);
          render(keep);
        } catch (_) {
          if (id === request) status.textContent = "请用新版预览服务重新打开文章";
        }
      }
      function open() {
        // Returning modal focus to a textarea can temporarily reset its selection
        // just as the outgoing notebook records it. Return to the trigger instead.
        if (document.activeElement?.matches("#notes .en-source")) {
          (picking ? notes.querySelector('[data-note-action="switch"]') : toggle).focus({ preventScroll: true });
        }
        // Set the dialog's initial focus before showModal can summon the iOS keyboard.
        if (touch.matches) {
          list.tabIndex = -1;
          list.autofocus = true;
          reader.scrollTo({ top: reader.scrollTop, behavior: "instant" });
        }
        show();
        toggle.setAttribute("aria-expanded", "true");
        if (touch.matches) {
          if (document.activeElement !== list) list.focus({ preventScroll: true });
        } else {
          input.focus({ preventScroll: true });
          input.select();
        }
        status.textContent = "正在载入…";
        load();
      }
      if (isHome) { main.append(panel); load(); }
      else toggle.onclick = open;
      panel.querySelectorAll("[data-view]").forEach(btn => btn.onclick = () => {
        showForm(false);
        showBookmarkForm(false);
        inTrash = false;
        bookmarks = btn.dataset.view === "bookmarks";
        addBookmark.hidden = !bookmarks;
        noteView = btn.dataset.view === "notes";
        add.hidden = !noteView;
        favorites = btn.dataset.view === "stars";
        graph = btn.dataset.view === "graph";
        panel.classList.toggle("ed-show-graph", graph);
        panel.classList.toggle("ed-show-stars", favorites);
        panel.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
        color.hidden = !favorites;
        readingFilter.hidden = noteView || graph || favorites;
        readingFilter.value = currentFilters().reading;
        input.placeholder = bookmarks ? "搜索书签标题、文件夹或网址" : favorites ? "搜索收藏或 #标签" : noteView ? "搜索笔记名称或文件夹" : graph ? "搜索图谱中的文章或笔记" : "搜索文章、文件夹或目录";
        if (!touch.matches) input.focus();
        render();
        if (graph) load(true);
      });
      input.oninput = color.onchange = () => render();
      panel.addEventListener("keydown", e => {
        if (e.isComposing || e.defaultPrevented) return;
        const el = e.target;
        if (e.key === "Escape") {
          e.preventDefault();
          if (!bookmarkForm.hidden) { showBookmarkForm(false); input.focus(); return; }
          if (!create.hidden) { showForm(false); input.focus(); return; }
          close();
        } else if (el === input || el.matches(".ed-origin")) {
          const links = Array.from(list.querySelectorAll("a.ed-origin")).filter(a => a.getClientRects().length);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const i = links.indexOf(el);
            (links[e.key === "ArrowDown" ? i+1 : i<0 ? links.length-1 : i-1] || input).focus();
          } else if (e.key === "Enter" && el === input && links.length) {
            e.preventDefault();
            if (e.metaKey || e.ctrlKey) window.open(links[0].href, "_blank", "noopener");
            else links[0].click();
          }
        }
      });
      listen(document, "keydown", e => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p" &&
            !e.isComposing && !document.querySelector("dialog[open]:not(#library-panel), .diagram-lb.is-open")) {
          e.preventDefault();
          if (panel.open) input.focus(); else open();
        }
      });
      function follow() {
        if (location.pathname !== documentPath) return;
        if (!isGlobal && location.hash === "#ed-note-full") {
          requestAnimationFrame(async () => { if (await selectNote(null)) setNoteFull(true); });
        }
        const match = /^#ed-thread=([\w-]+)$/.exec(location.hash);
        if (match && !isGlobal) requestAnimationFrame(() => jumpToThread(match[1]));
        const backlink = /^#ed-notes=(\d+):(.+)$/.exec(location.hash);
        if (backlink) requestAnimationFrame(async () => {
          if (!await selectNote(null)) return;
          notebook.revealReference(decodeURIComponent(backlink[2]), Number(backlink[1]));
        });
      }
      list.addEventListener("click", async e => {
        const a = e.target.closest(".ed-graph-link");
        if (!a || e.metaKey || e.ctrlKey) return;
        const target = entries.find(item => item.kind === "note" && item.url === a.pathname);
        if (target && !isGlobal && !isHome) {
          e.preventDefault();
          await close();
          if (await selectNote(target)) {
            const ref = /^#ed-notes=(\d+):(.+)$/.exec(a.hash);
            if (ref) notebook.revealReference(decodeURIComponent(ref[2]), Number(ref[1]));
          }
          return;
        }
        if (a.pathname !== location.pathname && !target) {
          e.preventDefault();
          await close();
          return navigateArticle(a.href);
        }
        if (a.href === location.href && a.hash) follow();
        if (a.pathname === location.pathname) close();
      });
      listen(window, "hashchange", follow);
      follow();
      return { list, pickNote, refresh() { if (panel.open && !drag && !panel.querySelector(".ed-label-editor,[data-ed-reply-form]:not([hidden])")) load(true); } };
    }

    // Anchor a point inside a paragraph or figure. A plain scroll offset drifts
    // when the dock closes, the window changes width or diagrams finish loading.
    function rememberReading() {
      var key = "ed-reading-v1:" + location.pathname;
      var blocks = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,pre,figure,table,blockquote,aside,details";
      var header = document.querySelector(".pe-topbar");
      var timer, observer, dirty = false;
      var navigation = performance.getEntriesByType("navigation")[0];
      var resume = !location.hash || (!carried && navigation && navigation.type === "reload");
      var lastY = reader.scrollTop;
      function clamp(n) { return Math.max(0, Math.min(1, n)); }
      function extent() { return Math.max(0, reader.scrollHeight - reader.clientHeight); }
      function band() {
        var top = header ? header.getBoundingClientRect().bottom : 0;
        return { top: top, height: Math.max(1, readingBottom() - top) };
      }
      function capture() {
        var max = extent();
        var progress = reader.scrollTop >= max - 1 && max > 0 ? 1 : clamp(reader.scrollTop / Math.max(1, max));
        var pos = { progress: progress, section: "", block: -1, fraction: 0, line: 0.3 };
        if (progress === 0 || progress === 1) return pos;
        var view = band();
        var y = view.top + view.height * pos.line;
        var rect = main.getBoundingClientRect();
        var hit = document.elementsFromPoint(rect.left + rect.width / 2, y).find(function (el) { return main.contains(el); });
        var section = hit && hit.closest("article[id], section[id]");
        if (!section) return pos;
        var block = hit.closest("figure, table") || hit.closest(blocks);
        if (block && section.contains(block)) {
          pos.block = Array.prototype.indexOf.call(section.querySelectorAll(blocks), block);
        }
        var box = (pos.block < 0 ? section : block).getBoundingClientRect();
        pos.section = section.id;
        pos.fraction = clamp((y - box.top) / Math.max(1, box.height));
        return pos;
      }
      function flush() {
        clearTimeout(timer);
        if (!dirty && reader.scrollTop === lastY) return;
        dirty = false;
        lastY = reader.scrollTop;
        var pos = capture();
        if (!session) return safeSet(key, JSON.stringify(pos));
        post("/position", pos).catch(function () {});
      }
      function release() {
        resume = false;
        if (observer) observer.disconnect();
      }
      function restore(pos) {
        if (!resume || !pos || !Number.isFinite(pos.progress)) return;
        function align() {
          if (!resume) return;
          var section = pos.section && document.getElementById(pos.section);
          var target = section && main.contains(section) &&
            (pos.block < 0 ? section : section.querySelectorAll(blocks)[pos.block]);
          var top = pos.progress * extent();
          if (target && target.getBoundingClientRect().height) {
            var box = target.getBoundingClientRect();
            var view = band();
            top = reader.scrollTop + box.top + box.height * pos.fraction - view.top - view.height * pos.line;
          }
          reader.scrollTo({ top: top, behavior: "instant" });
          lastY = reader.scrollTop;
        }
        align();
        observer = new ResizeObserver(align);
        observer.observe(main);
        setTimeout(release, 5000);
      }
      ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"].forEach(function (event) {
        listen(window, event, release, { once: true, passive: true });
      });
      listen(reader, "scroll", function () {
        if (reader.scrollTop === lastY) return;
        release();
        lastY = reader.scrollTop;
        dirty = true;
        clearTimeout(timer);
        timer = setTimeout(flush, 350);
      }, { passive: true });
      listen(window, "pagehide", flush);
      cleanup(() => { flush(); release(); });
      listen(document, "visibilitychange", function () { if (document.hidden) flush(); });
      if (!resume) return;
      if (session) {
        post("/position", {}).then(function (response) {
          if (response.ok) return response.json();
        }).then(restore).catch(function () {});
      } else {
        try { restore(JSON.parse(safeGet(key))); } catch (_) {}
      }
    }

    async function flushChanges() {
      if (saving || !pending.length) return;
      saving = true;
      saveFailed = false;
      feedbackEl.textContent = "";
      updateSyncStatus();
      try {
        while (pending.length) {
          var count = pending.length;
          var response = await post("/comments", pending);
          if (response.status !== 204) throw new Error("Save failed");
          pending.splice(0, count);
          cacheChanges();
        }
        isDirty = false;
        feedbackEl.textContent = "高亮与批注已写入原文件，可让 Agent 直接读取。";
      } catch (_) {
        saveFailed = true;
        feedbackEl.textContent = "请重试。若本地服务已退出，请先复制评论给 Agent。";
      } finally {
        saving = false;
        updateSyncStatus();
      }
    }

    function saveEdit(edit) {
      refreshId++;
      state.updatedAt = edit.at;
      isDirty = true;
      if (session) pending.push(edit);
      cacheChanges();
      if (session) flushChanges();
    }

    // Record inverse operations on the affected annotation only. Replies
    // written by other readers are independent of the local undo stack.
    var undoStack = [], redoStack = [];
    function applyEdit(edit, inverseStack) {
      var id = edit.id;
      var index = state.threads.findIndex(function (item) { return item.id === id; });
      var thread = state.threads[index];
      var inverse, at = nowIso();
      if (edit.action === "delete") {
        if (!thread) return;
        var saved = Object.assign({}, thread);
        delete saved._resolved;
        inverse = { action: "restore", thread: saved, index: index };
        state.threads.splice(index, 1);
        state.deletedIds.push(id);
        if (activeThreadId === id) activeThreadId = null;
        thread = null;
      } else if (edit.action === "restore") {
        thread = Object.assign({}, edit.thread);
        state.deletedIds = state.deletedIds.filter(function (key) { return key !== id; });
        state.threads.splice(edit.index, 0, thread);
        inverse = { action: "delete" };
      } else if (!thread && (edit.action === "create" || edit.action === "highlight")) {
        thread = {
          id: id, anchor: edit.anchor, status: edit.status === "tooltip" ? "tooltip" : edit.reply ? "open" : "highlight",
          replies: edit.reply ? [edit.reply] : [], solvedBy: null, solvedAt: null
        };
        if (edit.color) thread.color = edit.color;
        if (edit.favoritedAt) thread.favoritedAt = edit.favoritedAt;
        state.threads.unshift(thread);
        inverse = { action: "delete" };
      } else if (edit.action === "favorite" && thread) {
        inverse = { action: "favorite", favoritedAt: thread.favoritedAt || null };
        if (edit.favoritedAt) thread.favoritedAt = edit.favoritedAt;
        else delete thread.favoritedAt;
      } else if (edit.action === "tags" && thread) {
        inverse = { action: "tags", tags: thread.tags || [] };
        thread.tags = edit.tags;
      } else if (edit.action === "highlight") {
        inverse = { action: "highlight", color: thread.color || null, anchor: thread.anchor };
        if (edit.color) thread.color = edit.color;
        else delete thread.color;
      } else if (edit.action === "reply") {
        inverse = { action: "removeReply", replyId: edit.reply.id };
        thread.replies = (thread.replies || []).concat(edit.reply);
        if (thread.status === "highlight") thread.status = "open";
      } else if (edit.action === "editReply") {
        var original = thread.replies.find(function (r) { return r.id === edit.replyId; });
        if (!original || original.text === edit.text) return;
        inverse = { action: "editReply", replyId: edit.replyId, text: original.text };
        edit.before = original.text;
        original.text = edit.text;
      } else if (edit.action === "removeReply") {
        var reply = thread.replies.find(function (r) { return r.id === edit.replyId; });
        if (!reply) return;
        inverse = { action: "reply", reply: reply };
        thread.replies = thread.replies.filter(function (r) { return r.id !== edit.replyId; });
        if (!thread.replies.length) thread.status = "highlight";
      } else if (edit.action === "status") {
        inverse = { action: "status", status: thread.status, author: thread.solvedBy, solvedAt: thread.solvedAt };
        thread.status = edit.status;
        thread.solvedBy = edit.status === "solved" ? edit.author : null;
        thread.solvedAt = edit.status === "solved" ? (edit.solvedAt || at) : null;
      } else return;

      if (thread) thread.updatedAt = at;
      inverse.id = id;
      inverseStack.push(inverse);
      if (inverseStack.length > 100) inverseStack.shift();
      saveEdit(Object.assign({ at: at }, edit));
      if (notebook) notebook.refreshThread(id);
      return thread;
    }
    function commitEdit(edit) {
      var thread = applyEdit(edit, undoStack);
      redoStack.length = 0;
      return thread;
    }
    function travelHistory(redo) {
      var from = redo ? redoStack : undoStack;
      var thread = applyEdit(from.pop(), redo ? undoStack : redoStack);
      if (thread && !matchesFilter(thread)) activeFilter = "all";
      hideSelBar();
      renderDrawer();
      library?.refresh();
    }

    function updateSyncStatus() {
      if (signal.aborted) return;
      var openCount = state.threads.filter(function (t) { return (t.status || "open") === "open"; }).length;
      var highlights = state.threads.filter(function (t) { return t.color; }).length;
      countEl.textContent = highlights + " 高亮 · " + openCount + " 未解决";
      if (dotEl) dotEl.classList.toggle("is-dirty", isDirty);
      var warning = notes.querySelector(".en-comment-warning");
      if (warning) warning.hidden = !saveFailed;
      if (session) {
        saveBtn.hidden = !saveFailed;
        syncTextEl.textContent = saving ? "正在保存…" : saveFailed ? "改动未写入原文件" :
          isDirty ? "有待保存的评论" : "自动保存已开启";
      } else if (syncTextEl) {
        syncTextEl.textContent = isDirty ? "有未写回 HTML 的批注改动" : "与当前 HTML 文件同步";
      }
    }

    function matchesFilter(thread) {
      if (activeFilter === "highlight") return !!thread.color;
      return activeFilter === "all" || (thread.status || "open") === activeFilter;
    }

    function renderDrawer() {
      applyHighlights();
      updateSyncStatus();
      drawer.querySelectorAll("[data-ed-filter]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.dataset.edFilter === activeFilter));
      });
      var visible = state.threads.filter(matchesFilter);
      if (!visible.length) {
        var empty = {
          all: "选中正文后按 <kbd>1–5</kbd> 高亮，按 <kbd>A</kbd> 添加注解，按 <kbd>N</kbd> 写批注。",
          highlight: "选中正文后点击色点，或按 <kbd>1–5</kbd> 高亮。",
          open: "暂无未解决的批注。",
          solved: "暂无已解决的批注。"
        };
        listEl.innerHTML = '<div class="ed-empty">' + empty[activeFilter] + "</div>";
        return;
      }
      var drafts = Array.from(listEl.querySelectorAll("[data-ed-reply-form]:not([hidden])"));
      listEl.innerHTML = visible.map(function (t) { return threadHtml(t, false); }).join("");
      drafts.forEach(form => listEl.querySelector('[data-ed-reply-form="' + CSS.escape(form.dataset.edReplyForm) + '"]')?.replaceWith(form));
    }

    function threadHtml(t, embed) {
      var isSolved = t.status === "solved";
      var tooltip = t.status === "tooltip";
      var highlightOnly = t.status === "highlight";
      var color = COLORS.indexOf(t.color);
      var colorAttr = color < 0 ? "" : ' data-ed-color="' + t.color + '"';
      var anchorClass = "ed-thread-anchor";
      var anchorLabel = "";
      if (!t.anchor || t.anchor.type === "page") {
        anchorClass += " is-page";
        anchorLabel = "全文评论";
      } else if (t._resolved === false) {
        anchorClass += " is-deleted";
        anchorLabel = "原文已删除「" + escHtml(t.anchor.quote) + "」";
      } else {
        anchorLabel = "「" + escHtml(t.anchor.quote) + "」";
      }
      var colors = !tooltip && t.anchor && t.anchor.type === "text" ? '<span class="ed-colors" role="group" aria-label="高亮颜色">' +
        COLORS.map(function (value, i) {
          return '<button type="button" data-ed-recolor="' + value + '" data-ed-color="' + value +
            '" aria-pressed="' + (value === t.color) + '" aria-label="' + COLOR_NAMES[i] + '色高亮"></button>';
        }).join("") + '</span>' : "";
      var repliesHtml = (t.replies || []).map(function (r) {
        var isAgent = AGENT_AUTHORS.test(String(r.author || "").trim());
        return (
          '<div class="ed-reply' + (isAgent ? " is-agent" : "") + '">' +
            '<div class="ed-reply-head">' +
              '<span class="ed-reply-author">' + escHtml(r.author || "User") + (isAgent && !/^agent$/i.test(r.author) ? " · Agent" : "") + '</span>' +
              '<span class="ed-reply-time">' + escHtml(fmtTime(r.at)) + '</span>' +
              '<button type="button" class="ed-edit-reply" data-ed-edit="' + escHtml(r.id) + '">编辑</button>' +
            '</div>' +
            replyBody(r) +
          '</div>'
        );
      }).join("");

      return (
        '<article class="ed-thread' + (t.id === activeThreadId ? " is-active" : "") + '" data-thread-id="' + escHtml(t.id) + '" data-status="' + escHtml(t.status || "open") + '"' + colorAttr + '>' +
          '<div class="ed-thread-top">' +
            '<button type="button" class="' + anchorClass + '" data-ed-jump="' + escHtml(t.id) + '" title="定位到原文">' + anchorLabel + '</button>' +
            '<div class="ed-thread-meta">' + colors +
              (t.anchor?.source === "note" ? '<small>笔记</small>' : "") +
              '<span class="ed-status-pill' + (isSolved ? " is-solved" : "") + '">' + (tooltip ? "注解" : highlightOnly ? COLOR_NAMES[color] + "色高亮" : isSolved ? "✓ 已解决" : "未解决") + '</span>' +
              star(t) +
            '</div>' +
          '</div>' +
          '<button type="button" class="ed-labels" data-ed-tags aria-label="编辑标签">' +
            (tagsHtml(t.tags) || "+ 标签") + '</button>' +
          '<div class="ed-replies">' + repliesHtml + '</div>' +
          '<div class="ed-reply-form" data-ed-reply-form="' + escHtml(t.id) + '" hidden>' +
            '<div class="ed-md-input" data-ed-reply-input></div>' +
            '<div class="ed-reply-form-foot">' +
              '<button type="button" class="ed-btn is-ghost" data-ed-reply-cancel>取消</button>' +
              '<button type="button" class="ed-btn is-primary" data-ed-reply-send>回复</button>' +
            '</div>' +
          '</div>' +
          '<div class="ed-thread-actions">' +
            (tooltip ? "" : '<div class="group">' +
              '<button type="button" class="ed-btn is-ghost" data-ed-open-reply="' + escHtml(t.id) + '">' + (highlightOnly ? "添加批注" : "回复") + '</button>' +
              (highlightOnly ? "" : '<button type="button" class="ed-btn is-ghost" data-ed-toggle-solve="' + escHtml(t.id) + '">' + (isSolved ? "重新打开" : "解决 ✓") + '</button>') +
            '</div>') +
            (embed ? '<button type="button" class="ed-btn is-ghost" data-ed-jump="' + escHtml(t.id) + '">定位原文</button>' :
              '<button type="button" class="ed-btn is-ghost is-danger" data-ed-delete="' + escHtml(t.id) + '">删除</button>') +
          '</div>' +
        '</article>'
      );
    }

    function setDock(panel, mark, focusNotes = true, resumeEditing = false) {
      if (panel !== notes) setNoteFull(false);
      var point = !!panel !== !!activePane ? readingPosition(mark) : null;
      cancelDelete();
      hidePreview();
      if (activePane === notes && panel !== notes) { notebook.rememberView(); notebook.flush(); }
      activePane = panel;
      notes.hidden = panel !== notes;
      if (noteBtn) noteBtn.setAttribute("aria-expanded", String(panel === notes));
      if (panel === notes && !notebook) mountNotebook();
      drawer.hidden = panel !== drawer;
      if (triggerBtn) triggerBtn.setAttribute("aria-expanded", String(panel === drawer));
      document.body.classList.toggle("ed-dock-open", !!panel);
      layoutDock();
      if (point) restoreReading(point);
      if (panel === notes) { notebook.open({ focus: focusNotes, resumeEditing }); updateSyncStatus(); }
      hideSelBar();
    }
    function openDrawer(focusThreadId, mark) {
      mark?.closest(".pe-detail-modal[open]")?.querySelector(".dismiss").click();
      setDock(drawer, mark);
      if (!focusThreadId) return;
      activeThreadId = focusThreadId;
      var thread = state.threads.find(function (x) { return x.id === focusThreadId; });
      if (thread && !matchesFilter(thread)) activeFilter = "all";
      renderDrawer();
      var card = drawer.querySelector('[data-thread-id="' + focusThreadId + '"]');
      if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    function closeDrawer() {
      setDock(null);
      activeThreadId = null;
      drawer.querySelectorAll(".is-active").forEach(function (el) { el.classList.remove("is-active"); });
    }

    function jumpToThread(id) {
      activeThreadId = id;
      renderDrawer();
      var target = state.threads.find(t => t.id === id);
      if (target?.anchor?.source === "note") {
        selectNote(null).then(ok => { if (ok) notebook.reveal(id); });
        return;
      }
      setNoteFull(false);
      var mark = main.querySelector('mark.ed-hl[data-comment-id="' + CSS.escape(id) + '"]');
      if (mark) {
        for (var el = mark.parentElement; el && el !== main; el = el.parentElement) {
          if (el.matches("details.pe-details")) {
            if (!el.open && mark.closest(".pe-detail-body")) el.querySelector("summary").click();
          } else if (el.tagName === "DETAILS") el.open = true;
        }
        mark.scrollIntoView({ behavior: "smooth", block: "center" });
        mark.classList.remove("is-flash");
        void mark.offsetWidth;
        mark.classList.add("is-flash");
      } else {
        var t = state.threads.find(function (x) { return x.id === id; });
        var sec = t && t.anchor && t.anchor.sectionId && document.getElementById(t.anchor.sectionId);
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    // 5. Text selection capture
    function captureSelectionAnchor() {
      if (isBookmark) return null;
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
      var range = sel.getRangeAt(0);
      if (notes.contains(range.commonAncestorContainer)) {
        var root = notes.querySelector(".en-rich > .tiptap");
        if (!root?.contains(range.commonAncestorContainer) || sel.anchorNode?.parentElement?.closest(".en-embed") ||
            sel.focusNode?.parentElement?.closest(".en-embed")) return null;
        var anchor = notebook?.capture();
        return anchor ? { anchor, rect: range.getBoundingClientRect() } : null;
      }
      if (!main.contains(range.commonAncestorContainer)) return null;
      var el = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      if (el && el.closest("button, input, textarea, dialog:not(.pe-detail-modal), .pe-detail-header, .mermaid, .ed-drawer, .ed-composer, .ed-sel-bar, .ed-preview, #tooltip")) {
        return null;
      }
      var quote = sel.toString().replace(/\s+/g, " ").trim();
      if (!quote || quote.length < 1) return null;
      var rawQuote = range.toString();
      var secEl = el ? el.closest("section[id], article[id]") : null;
      var scope = secEl || main;
      var idx = collectTextNodes(scope);
      var preRange = document.createRange();
      preRange.selectNodeContents(scope);
      preRange.setEnd(range.startContainer, range.startOffset);
      var preText = preRange.toString();
      var exactPos = idx.text.indexOf(rawQuote, Math.max(0, preText.length - 4));
      if (exactPos === -1) exactPos = idx.text.indexOf(rawQuote);
      var prefix = exactPos > 0 ? idx.text.slice(Math.max(0, exactPos - 28), exactPos) : "";
      var suffix = exactPos !== -1 ? idx.text.slice(exactPos + rawQuote.length, exactPos + rawQuote.length + 28) : "";
      var rect = range.getBoundingClientRect();
      return {
        anchor: {
          type: "text",
          sectionId: secEl ? secEl.id : null,
          sectionTitle: secEl?.querySelector("h1,h2,h3,h4")?.textContent.trim() || "",
          quote: rawQuote,
          prefix: prefix,
          suffix: suffix,
        },
        rect: rect,
      };
    }

    function readingSpace(source = (pendingAnchor || selectedAnchor)?.source) {
      if (main.querySelector(".pe-detail-modal[open]")) return { top: 8, right: innerWidth, bottom: innerHeight - 8 };
      if (source === "note") {
        var box = notes.querySelector(".en-body").getBoundingClientRect();
        return { top: box.top + 4, bottom: box.bottom - 4, right: box.right, left: box.left };
      }
      var header = document.querySelector(".pe-topbar");
      return {
        top: (header ? header.getBoundingClientRect().bottom : 0) + 6,
        right: activePane && !bottom ? activePane.getBoundingClientRect().left : document.documentElement.clientWidth,
        bottom: readingBottom() - 6
      };
    }
    function showSelBar(rect) {
      var oldStar = selBar.querySelector("[data-ed-star]");
      var existing = threadAt(selectedAnchor);
      oldStar.setAttribute("aria-pressed", String(!!existing?.favoritedAt));
      oldStar.title = existing?.favoritedAt ? "取消收藏" : "收藏";
      oldStar.setAttribute("aria-label", oldStar.title);
      var inNote = selectedAnchor.source === "note";
      var comment = selBar.querySelector("[data-ed-start-comment]");
      comment.title = inNote ? "添加批注 (⌘⌥M / Ctrl+Alt+M)" : "添加批注 (N)";
      comment.setAttribute("aria-keyshortcuts", (inNote ? "" : "N ") + "Meta+Alt+M Control+Alt+M");
      selBar.classList.toggle("ed-in-note", inNote);
      selBar.hidden = false;
      // Pin the right edge so the copy and comment buttons stay still.
      var width = selBar.offsetWidth;
      var expanded = width - selBar.querySelector(".ed-palette").offsetWidth + 104;
      var right = Math.max(10, Math.min(innerWidth - expanded - 10, innerWidth - rect.left - (rect.width + width) / 2));
      var space = readingSpace();
      var below = rect.top - selBar.offsetHeight - 10 < space.top;
      var top = below ? rect.bottom + 10 : rect.top - selBar.offsetHeight - 10;
      top = Math.max(space.top, Math.min(top, space.bottom - selBar.offsetHeight));
      selBar.classList.toggle("below", below);
      selBar.style.right = right + "px";
      selBar.style.top = top + "px";
    }
    function hideSelBar() {
      selBar.hidden = true;
      selectedAnchor = null;
    }

    function threadAt(anchor, tooltip = false) {
      if (anchor.type !== "text") return null;
      return state.threads.find(function (t) {
        var a = t.anchor;
        return (t.status === "tooltip") === tooltip && a && a.source === anchor.source && a.sectionId === anchor.sectionId && a.quote === anchor.quote &&
          a.prefix === anchor.prefix && a.suffix === anchor.suffix;
      });
    }

    function highlightSelection(color) {
      var cap = captureSelectionAnchor();
      var anchor = cap ? cap.anchor : selectedAnchor;
      if (!anchor || anchor.type !== "text") return;
      var existing = threadAt(anchor);
      var thread = existing && existing.color === color ? existing : commitEdit({
        action: "highlight", id: existing ? existing.id : uid("c"), color: color, anchor: anchor
      });
      window.getSelection().removeAllRanges();
      hideSelBar();
      activeThreadId = null;
      if (thread && !matchesFilter(thread)) activeFilter = "all";
      renderDrawer();
    }

    function wrapDraftHighlight(anchor) {
      if (anchor.source === "note") return;
      var scope = document.getElementById(anchor.sectionId) || main;
      var match = locateRange(scope, anchor);
      if (!match && scope !== main) match = locateRange(main, anchor);
      if (match) wrapMatch(match, null);
    }

    // Track the marked passage after focus has moved out of the selection.
    var composerFrame = 0, initialRect;
    function positionComposer() {
      if (composer.hidden) return;
      var marks = main.querySelectorAll("mark.ed-hl-draft");
      var first = marks.length ? marks[0].getBoundingClientRect() : initialRect;
      var last = marks.length ? marks[marks.length - 1].getBoundingClientRect() : first;
      var space = readingSpace();
      var gap = 10;
      composer.style.width = Math.min(352, space.right - (space.left || 0) - 2 * gap) + "px";
      composer.style.maxHeight = (space.bottom - space.top) + "px";
      var height = composer.offsetHeight;
      var above = first.top - space.top - gap;
      var below = space.bottom - last.bottom - gap;
      var flip = above < height && below > above;
      var top = flip ? last.bottom + gap : first.top - height - gap;
      var anchor = flip ? last : first;
      var left = anchor.left + (anchor.width - composer.offsetWidth) / 2;
      composer.style.left = Math.max((space.left || 0) + gap, Math.min(left, space.right - composer.offsetWidth - gap)) + "px";
      composer.style.top = Math.max(space.top, Math.min(top, space.bottom - height)) + "px";
    }
    function scheduleComposer() {
      if (composer.hidden || composerFrame) return;
      composerFrame = requestAnimationFrame(function () {
        composerFrame = 0;
        positionComposer();
      });
    }
    var composerResize = new ResizeObserver(scheduleComposer);
    cleanup(() => {
      composerResize.disconnect();
      cancelAnimationFrame(composerFrame);
      clearTimeout(selTimer);
      clearTimeout(hoverTimer);
    });
    var tooltipMode = false, editingReply = null;
    var removeTip = composer.querySelector("[data-ed-remove-tip]");
    function openComposer(cap, tooltip = false, existing = null, replyId = null) {
      if (!cap || pendingAnchor || (tooltip && cap.anchor.source === "note")) return;
      if (tooltip && !existing) existing = threadAt(cap.anchor, true);
      var reply = existing && (replyId === null ? existing.replies[0] : existing.replies.find(r => r.id === replyId));
      if (existing && !reply) return;
      tooltipMode = tooltip;
      editingReply = reply && { id: existing.id, replyId: reply.id };
      composer.classList.toggle("is-revision", tooltip || !!reply);
      composer.setAttribute("aria-label", tooltip ? (reply ? "编辑注解" : "添加注解") : (reply ? "编辑批注" : "新建批注"));
      composer.querySelector("[data-ed-submit] span").textContent = tooltip || reply ? "保存" : "发送";
      removeTip.hidden = !tooltip || !reply;
      clearTimeout(selTimer);
      hideSelBar();
      hidePreview();
      pendingAnchor = cap.anchor;
      initialRect = cap.rect;
      window.getSelection().removeAllRanges();
      wrapDraftHighlight(pendingAnchor);
      composerQuote.textContent = pendingAnchor.quote;
      md.mount(composerInput, reply ? reply.text : "",
        tooltip ? "写下悬停时显示的注解…" : "写下你的批注或问题…");
      composerAuthor.value = defaultAuthor;
      composer.hidden = false;
      positionComposer();
      composerResize.observe(main);
      composerResize.observe(composer);
      listen(window, "scroll", scheduleComposer, true);
      listen(window, "resize", scheduleComposer);
      md.focus(composerInput);
    }
    function closeComposer() {
      cancelDelete();
      tooltipMode = false;
      editingReply = null;
      composerResize.disconnect();
      window.removeEventListener("scroll", scheduleComposer, true);
      window.removeEventListener("resize", scheduleComposer);
      if (composer.contains(document.activeElement)) document.activeElement.blur();
      composer.hidden = true;
      md.dispose(composerInput);
      pendingAnchor = initialRect = null;
      window.getSelection().removeAllRanges();
    }
    function cancelComposer() {
      closeComposer();
      applyHighlights();
    }
    function submitNewThread() {
      var text = md.value(composerInput);
      if (!text || !pendingAnchor) { md.focus(composerInput); return; }
      if (editingReply) {
        commitEdit({ action: "editReply", ...editingReply, text: text });
        closeComposer();
        renderDrawer();
        return;
      }
      if (!tooltipMode) setAuthor(composerAuthor.value);
      var reply = { id: uid("r"), author: defaultAuthor, at: nowIso(), text: text };
      var thread = !tooltipMode && threadAt(pendingAnchor);
      if (thread) {
        commitEdit({ action: "reply", id: thread.id, reply: reply });
      } else {
        commitEdit({ action: "create", id: uid("c"), anchor: pendingAnchor, reply: reply,
          status: tooltipMode ? "tooltip" : "open" });
      }
      closeComposer();
      renderDrawer();
    }

    // 6. Clean HTML saveback & Copy-for-Agent
    function buildCleanHtml() {
      var clone = document.documentElement.cloneNode(true);
      clone.style.removeProperty("--ed-drawer-h");
      clone.style.removeProperty("--ed-prose-size");
      clone.style.removeProperty("--ed-caption-size");
      delete clone.dataset.emphasisFace;
      var cloneBody = clone.querySelector("body");
      if (cloneBody) {
        cloneBody.classList.remove("ed-notes-full", "ed-dock-open", "ed-dock-bottom", "ed-resizing", "ed-toc-left", "ed-toc-overlay");
        cloneBody.style.removeProperty("--ed-drawer-w");
      }
      // The reader rebuilds its controls and directory from the article.
      clone.querySelectorAll("[data-editorial-ui], .ed-sel-bar, .ed-composer, #annotations, #notes, .ed-preview, .ed-divider, .diagram-lb").forEach(function (n) { n.remove(); });
      clone.querySelectorAll("details.pe-details > .pe-detail-modal").forEach(dialog => {
        const details = dialog.parentElement;
        details.open = false;
        details.querySelector("summary").removeAttribute("aria-haspopup");
        const body = details.querySelector(".pe-detail-body");
        dialog.remove();
        details.append(...body.childNodes);
        body.remove();
      });
      // Unwrap inline marks in clone so saved HTML text stays clean
      unwrapMarks(clone);
      clone.querySelectorAll("code[data-ed-syntax]").forEach(function (code) {
        code.textContent = code.textContent;
        delete code.dataset.edSyntax;
      });
      // Restore clean Mermaid source so next load re-renders crisply
      clone.querySelectorAll("pre.mermaid[data-mermaid-src]").forEach(function (pre) {
        pre.textContent = pre.getAttribute("data-mermaid-src") || "";
        pre.removeAttribute("data-processed");
        pre.removeAttribute("data-zoom-bound");
      });
      clone.querySelectorAll("dialog[open]").forEach(function (d) { d.removeAttribute("open"); });
      // Write canonical JSON payload
      var dataNode = clone.querySelector("#" + DATA_ID);
      if (!dataNode) {
        dataNode = document.createElement("script");
        dataNode.id = DATA_ID;
        dataNode.type = "application/json";
        clone.querySelector("body").appendChild(dataNode);
      }
      dataNode.textContent = embeddedJson(annotationData(state.threads, state.deletedIds));
      return "<!doctype html>\n" + clone.outerHTML;
    }

    function embeddedJson(value) {
      return "\n" + JSON.stringify(value, null, 2).replace(/</g, "\\u003c") + "\n";
    }

    function annotationData(threads, deletedIds) {
      var cleanThreads = threads.map(function (t) {
        var copy = JSON.parse(JSON.stringify(t));
        delete copy._resolved;
        return copy;
      });
      return {
        version: 1,
        updatedAt: state.updatedAt || nowIso(),
        threads: cleanThreads,
        deletedIds: deletedIds || [],
      };
    }

    function currentFileName() {
      var raw = decodeURIComponent((location.pathname || "").split("/").pop() || "");
      return raw && /\.(html?|md)$/i.test(raw) ? raw : "explainer.html";
    }

    function downloadHtml(html, name) {
      var link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      link.download = name;
      link.click();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    }

    async function shareHtml(includeAnnotations, includeNotes) {
      // Start from the saved article when served, so editor UI and drafts never enter the copy.
      var html;
      if (session) {
        var response = await fetch(location.pathname, { cache: "no-store", redirect: "error" });
        if (!response.ok) throw Error("请检查预览服务后重试");
        html = await response.text();
      } else {
        html = buildCleanHtml();
      }
      var copy = new DOMParser().parseFromString(html, "text/html");
      var store = copy.getElementById(DATA_ID);
      // A note anchor contains a quote and surrounding text from the private note.
      var threads = includeAnnotations ? state.threads.filter(function (t) {
        return includeNotes || t.anchor?.source !== "note";
      }) : [];
      store.textContent = embeddedJson(threads.length ? annotationData(threads)
        : { version: 1, updatedAt: null, threads: [], deletedIds: [] });
      copy.getElementById("editorial-notes-data")?.remove();
      var reader = copy.querySelector('script[data-editorial-js="editorial.js"]');
      var highlighter = document.querySelector("script[data-ed-highlighter]");
      if (reader && highlighter) {
        var lib = copy.createElement("script");
        lib.dataset.editorialJs = "highlight.min.js";
        lib.src = highlighter.src;
        reader.before(lib);
      }
      var sources = Array.from(copy.querySelectorAll("link[data-editorial-css], script[data-editorial-js]"));
      var folder;
      if (sources.length && location.protocol === "file:") {
        // Local pages can execute sibling scripts but need permission to read their source.
        if (!window.showDirectoryPicker) throw Error("请从本地预览服务打开文章后导出");
        folder = await window.showDirectoryPicker({ id: "editorial-assets", mode: "read" });
      }
      if (includeNotes) {
        var markdown = await global.readEditorialNote(session ? post : null, noteOwner ? null : notebook);
        markdown = markdown.replace(/\[\[[^#@\[\]\n][^\[\]\n]*\]\]/g, "〔跨文章引用未分享〕");
        if (!includeAnnotations) markdown = markdown.replace(/\[\[@[^\[\]\n]+\]\]/g, "〔批注未分享〕");
        var note = copy.createElement("script");
        note.id = "editorial-notes-data";
        note.type = "application/json";
        note.textContent = embeddedJson({ markdown: markdown });
        store.before(note);
      }
      await Promise.all(sources.map(async function (el) {
        var name = el.dataset.editorialCss || el.dataset.editorialJs;
        var css = !!el.dataset.editorialCss;
        var content;
        if (folder) {
          var handle = await folder.getFileHandle(name);
          content = await (await handle.getFile()).text();
        } else {
          var url = new URL(el.getAttribute(css ? "href" : "src"), location.href);
          if (url.origin !== location.origin) throw Error("共享文件地址无效");
          var asset = await fetch(url, { cache: "no-store", redirect: "error" });
          if (!asset.ok) throw Error("无法读取 " + name);
          content = await asset.text();
        }
        if (!content.trim() || (css ? /<\/style/i : /<\/script/i).test(content)) {
          throw Error("请检查 " + name);
        }
        var inline = copy.createElement(css ? "style" : "script");
        inline.textContent = content;
        el.replaceWith(inline);
      }));
      return "<!doctype html>\n" + copy.documentElement.outerHTML;
    }

    function mountExport() {
      var list = document.getElementById("settings-list");
      if (!list) return;
      var row = document.createElement("form");
      row.className = "setting-row ed-export";
      row.autocomplete = "off";
      row.innerHTML = '<div class="ed-export-options" role="group" aria-label="导出时包含">' +
        '<label><input type="checkbox" name="annotations">高亮与批注</label>' +
        '<label><input type="checkbox" name="notes">全文笔记</label></div>' +
        '<button type="button" id="export-html" aria-describedby="export-status">' +
        '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>导出独立 HTML</button>' +
        '<span id="export-status" role="status"></span>';
      var button = row.querySelector("button");
      var status = row.querySelector("span");
      var hint = "";
      if (location.protocol === "file:" && document.querySelector("script[data-editorial-js]")) {
        hint = "直接打开时需选择 skill 的 assets 文件夹";
      }
      function resetStatus() { status.textContent = hint; }
      row.addEventListener("reset", resetStatus);
      row.addEventListener("change", resetStatus);
      resetStatus();
      button.addEventListener("click", async function () {
        var controls = Array.from(row.elements);
        controls.forEach(function (el) { el.disabled = true; });
        status.textContent = "正在打包…";
        try {
          var share = await shareHtml(row.elements.annotations.checked, row.elements.notes.checked);
          downloadHtml(share, currentFileName().replace(/\.html?$/i, "") + ".share.html");
          row.reset();
          status.textContent = "已导出分享版 HTML";
        } catch (error) {
          status.textContent = error.name === "AbortError" ? hint : error.name === "NotFoundError"
            ? "请选择包含阅读器文件的 assets 文件夹" : "导出失败 · " + error.message;
        } finally {
          controls.forEach(function (el) { el.disabled = false; });
        }
      });
      list.appendChild(row);
    }

    async function saveHtmlToDisk() {
      var html = buildCleanHtml();
      var name = currentFileName();
      if (typeof window.showSaveFilePicker === "function") {
        try {
          if (!fileHandle) {
            fileHandle = await window.showSaveFilePicker({
              suggestedName: name,
              types: [{ description: "HTML Document", accept: { "text/html": [".html", ".htm"] } }],
            });
          }
          var writable = await fileHandle.createWritable();
          await writable.write(html);
          await writable.close();
          isDirty = false;
          updateSyncStatus();
          feedbackEl.textContent = "已写回 " + (fileHandle.name || name) + "，直接告诉 Agent「阅读这个 html 中的评论并反馈」即可。";
          return;
        } catch (err) {
          if (err && err.name === "AbortError") {
            feedbackEl.textContent = "已取消保存。";
            return;
          }
          fileHandle = null;
        }
      }
      downloadHtml(html, name);
      isDirty = false;
      updateSyncStatus();
      feedbackEl.textContent = "已下载更新后的 " + name + "，覆盖原文件后即可让 Agent 读取评论。";
    }

    function isDiscussion(t) {
      return t.status !== "highlight" && t.status !== "tooltip";
    }
    function exportMarkdownForAgent() {
      var openThreads = state.threads.filter(function (t) { return (t.status || "open") === "open"; });
      var list = openThreads.length ? openThreads : state.threads.filter(isDiscussion);
      var lines = [
        "请阅读本页 HTML（" + currentFileName() + "）中的以下批注并给出反馈（如需修改正文请直接更新，并将回复写回 #editorial-comments-data）：",
        "",
      ];
      list.forEach(function (t, i) {
        var loc = !t.anchor || t.anchor.type === "page"
          ? "全文评论"
          : (t.anchor.sectionId ? "#" + t.anchor.sectionId + " · " : "") + "「" + t.anchor.quote + "」";
        lines.push("### " + (i + 1) + ". [" + t.id + "] " + loc + "（" + (t.status || "open") + "）");
        (t.replies || []).forEach(function (r) {
          lines.push("- **" + (r.author || "User") + "** (" + fmtTime(r.at) + "): " + r.text);
        });
        lines.push("");
      });
      return lines.join("\n");
    }

    async function copyForAgent() {
      if (!state.threads.some(isDiscussion)) {
        feedbackEl.textContent = "暂无批注。可在高亮下添加批注后再复制。";
        return;
      }
      var text = exportMarkdownForAgent();
      try {
        await navigator.clipboard.writeText(text);
        feedbackEl.textContent = "已复制批注 Markdown，可直接粘贴发给 Agent。";
      } catch (_) {
        feedbackEl.textContent = session ? "浏览器限制了剪贴板访问，请手动复制评论。" : "浏览器限制了剪贴板访问，请使用「保存到 HTML」。";
      }
    }

    function isEditableTarget(el) {
      if (!el) return false;
      var tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    }

    async function copyCurrentSelection() {
      var cap = captureSelectionAnchor();
      var text = cap && cap.anchor ? cap.anchor.quote : "";
      if (!text) return;
      var copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (_) {
        try { copied = document.execCommand("copy"); } catch (_) {}
      }
      var lbl = selBar.querySelector("[data-ed-copy-sel-lbl]");
      if (lbl) lbl.textContent = copied ? "已复制" : "失败";
      setTimeout(function () {
        if (lbl) lbl.textContent = "复制";
        hideSelBar();
        try { window.getSelection().removeAllRanges(); } catch (_) {}
      }, 650);
    }

    // 7. Event wiring
    var selTimer = null;
    function handleSelection() {
      clearTimeout(selTimer);
      selTimer = setTimeout(function () {
        if (pendingAnchor) return;
        var cap = captureSelectionAnchor();
        if (cap) {
          selectedAnchor = cap.anchor;
          showSelBar(cap.rect);
        } else {
          hideSelBar();
        }
      }, 40);
    }
    listen(document, "mouseup", function (e) {
      if (!selBar.contains(e.target)) handleSelection();
    });
    listen(document, "touchend", handleSelection);
    selBar.addEventListener("mousedown", function (e) { e.preventDefault(); });
    selBar.querySelector("[data-ed-star]").addEventListener("click", starSelection);
    selBar.querySelectorAll("[data-ed-color]").forEach(function (button) {
      button.addEventListener("click", function () { highlightSelection(button.dataset.edColor); });
    });
    listen(document, "keydown", function (e) {
      if (e.defaultPrevented || e.isComposing || document.querySelector("dialog[open]:not(.pe-detail-modal), .diagram-lb.is-open")) return;
      if (main.querySelector(".pe-detail-modal[open]")) {
        if (e.key === "Escape" || isEditableTarget(e.target) || !captureSelectionAnchor()) return;
        if (["h", "t"].includes(e.key.toLowerCase())) return;
      }
      if (e.target.closest("#library-panel")) return;
      if (pendingAnchor && e.key === "Escape") {
        e.preventDefault();
        cancelComposer();
        return;
      }
      if (e.key === "Escape" && !preview.hidden) { hidePreview(); return; }
      if (e.key === "Escape" && notes.classList.contains("en-full")) {
        e.preventDefault();
        setNoteFull(false);
        return;
      }
      var k = (e.key || "").toLowerCase();
      var commentKey = (e.metaKey || e.ctrlKey) && e.altKey && (k === "m" || e.code === "KeyM");
      var toggle = panelKeys.get(k);
      if (toggle && !e.metaKey && !e.ctrlKey && !e.altKey && !pendingAnchor && !isEditableTarget(e.target)) {
        e.preventDefault();
        if (!e.repeat) toggle(false);
        return;
      }
      if (notes.contains(e.target) && e.key !== "Escape") {
        if (commentKey) {
          var noteCap = captureSelectionAnchor();
          if (noteCap) { e.preventDefault(); openComposer(noteCap); }
        }
        if (!e.shiftKey && !e.metaKey && !e.ctrlKey) hideSelBar();
        return;
      }
      if (!isEditableTarget(e.target) && (e.metaKey || e.ctrlKey) && !e.altKey &&
          e.key.toLowerCase() === "z") {
        if ((e.shiftKey ? redoStack : undoStack).length) {
          e.preventDefault();
          travelHistory(e.shiftKey);
        }
        return;
      }
      if (e.key === "Escape") {
        if (cancelDelete()) { e.preventDefault(); return; }
        if (!selBar.hidden) hideSelBar();
        else if (!directory.hidden && (!activePane || directory.contains(e.target) || e.target === leftBtn ||
          e.target === indexBtn || document.body.classList.contains("ed-toc-overlay"))) chooseDirectory(false);
        else if (!drawer.hidden) closeDrawer();
        else if (!notes.hidden) setDock(null);
        return;
      }
      if (commentKey) {
        e.preventDefault();
        var capM = captureSelectionAnchor();
        if (capM) openComposer(capM);
        else setDock(notes);
        return;
      }
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!e.shiftKey && /^[1-5]$/.test(k)) {
        if (selBar.hidden && !captureSelectionAnchor()) return;
        e.preventDefault();
        highlightSelection(COLORS[Number(k) - 1]);
        return;
      }
      if (k === "a" && !e.repeat) {
        var cap = captureSelectionAnchor();
        if (!cap || cap.anchor.source === "note") return;
        e.preventDefault();
        openComposer(cap, true);
      } else if (!selBar.hidden && k === "c") {
        e.preventDefault();
        copyCurrentSelection();
      }
    });
    listen(document, "keyup", function (e) {
      if (e.key === "Escape" || (isEditableTarget(e.target) && !e.target.closest(".en-rich")) || selBar.contains(e.target)) return;
      handleSelection();
    });

    selBar.querySelector("[data-ed-copy-sel]").addEventListener("mousedown", function (e) {
      e.preventDefault();
      copyCurrentSelection();
    });
    selBar.querySelectorAll("[data-ed-start-comment], [data-ed-tooltip]").forEach(function (button) {
      button.addEventListener("click", function () {
        openComposer(captureSelectionAnchor() || selectedAnchor && {
          anchor: selectedAnchor, rect: selBar.getBoundingClientRect()
        }, button.hasAttribute("data-ed-tooltip"));
      });
    });
    removeTip.addEventListener("click", function () {
      if (!tooltipMode || !editingReply || !confirmDelete(removeTip)) return;
      commitEdit({ action: "delete", id: editingReply.id });
      closeComposer();
      renderDrawer();
    });
    composer.querySelector("[data-ed-cancel]").addEventListener("click", cancelComposer);
    composer.querySelector("[data-ed-submit]").addEventListener("click", submitNewThread);
    composer.addEventListener("keydown", function (e) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancelComposer();
      } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        submitNewThread();
      }
    }, true);

    // Keep the left outline independent of the right/bottom editing dock.
    function layoutDirectory() {
      var room = document.documentElement.clientWidth - (activePane && !bottom ? paneSize() : 0);
      document.body.classList.toggle("ed-toc-overlay", !directory.hidden && room < directory.offsetWidth + 360);
    }
    // Dismissing the narrow overlay leaves the explicit choice intact.
    var directoryKey = "ed-directory-v1", directoryChoice;
    function chooseDirectory(open) {
      directoryChoice = open ? "open" : "closed";
      prefs.set(directoryKey, directoryChoice);
      setDirectory(open);
    }
    function refreshDirectory() {
      if (isBookmark) return;
      var choice = prefs.get(directoryKey);
      if (!choice || choice === directoryChoice) return;
      directoryChoice = choice;
      setDirectory(choice === "open");
    }
    function setDirectory(open) {
      if (open === !directory.hidden) return;
      var point = readingPosition();
      hideSelBar();
      directory.hidden = !open;
      document.body.classList.toggle("ed-toc-left", open);
      layoutDirectory();
      indexBtn.setAttribute("aria-expanded", String(open));
      leftBtn.setAttribute("aria-expanded", String(open));
      var label = open ? "收起左侧目录" : "展开左侧目录";
      leftBtn.setAttribute("aria-label", label);
      leftBtn.title = label + " (" + leftBtn.getAttribute("aria-keyshortcuts") + ")";
      restoreReading(point);
    }
    // Click and keyboard use the same toggles. Only a click moves focus into the notebook.
    var panelKeys = new Map();
    function bindPanel(key, buttons, toggle) {
      panelKeys.set(key.toLowerCase(), toggle);
      buttons.forEach(function (button) {
        button.setAttribute("aria-keyshortcuts", key);
        button.title = button.getAttribute("aria-label") + " (" + key + ")";
        button.addEventListener("click", function () { toggle(true); });
      });
    }
    if (!isBookmark) bindPanel("T", [indexBtn, leftBtn], function () { chooseDirectory(directory.hidden); });
    if (!isBookmark) bindPanel("H", [triggerBtn], function () {
      if (drawer.hidden) openDrawer();
      else closeDrawer();
    });
    bindPanel("N", [noteBtn], function (fromClick) {
      // Read the live selection even if the floating toolbar has not appeared yet.
      var cap = !fromClick && captureSelectionAnchor();
      if (cap && cap.anchor.source !== "note") openComposer(cap);
      else setDock(notes.hidden ? notes : null, null, fromClick);
    });
    refreshDirectory();
    prefs.onRefresh(refreshDirectory);
    listen(document, "click", function (event) {
      if (!document.body.classList.contains("ed-toc-overlay")) return;
      if (event.target.closest(".pe-reading, #directory a[href]")) setDirectory(false);
    });
    drawer.querySelector("[data-ed-close]").addEventListener("click", closeDrawer);
    drawer.querySelectorAll("[data-ed-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeFilter = btn.getAttribute("data-ed-filter") || "open";
        renderDrawer();
      });
    });
    if (session) {
      saveBtn.textContent = "重试保存";
      feedbackEl.textContent = "高亮与批注会自动写入原 HTML 文件。";
      saveBtn.addEventListener("click", flushChanges);
      const heartbeat = window.setInterval(function () {
        if (pending.length) flushChanges();
        else post("/ping", []).catch(function () {});
      }, 60000);
      cleanup(() => clearInterval(heartbeat));
      flushChanges();
    } else {
      saveBtn.addEventListener("click", saveHtmlToDisk);
    }
    drawer.querySelector("[data-ed-copy]").addEventListener("click", copyForAgent);

    // Click on inline highlight inside <main>
    main.addEventListener("click", function (e) {
      var mark = e.target.closest && e.target.closest("mark.ed-hl");
      if (!mark || !window.getSelection().isCollapsed || referenceFor(mark.closest("a[href]"))) return;
      if ((mark.dataset.status === "tooltip" || touch.matches) && mark.closest("a[href]")) return;
      if (e.pointerType === "touch" || (!e.pointerType && touch.matches)) {
        e.preventDefault();
        hidePreview();
        hovered = mark;
        showPreview(mark, e);
        return;
      }
      if (mark.dataset.status === "tooltip") {
        e.preventDefault();
        editTooltip(mark);
        return;
      }
      e.preventDefault();
      var id = mark.getAttribute("data-comment-id");
      if (id) openDrawer(id, mark);
    });

    listen(notes, "click", function (e) {
      var mark = e.target.closest(".ed-hl[data-comment-id]");
      if (mark && !e.target.closest("a") && window.getSelection().isCollapsed) openDrawer(mark.dataset.commentId);
    });
    // Both the drawer and every note embed edit the same thread by ID.
    async function handleThreadAction(e) {
      var card = e.target.closest(".ed-thread");
      if (!card) return;
      var binding = libraryCards.get(card);
      var jumpBtn = e.target.closest("[data-ed-jump]");
      if (binding && jumpBtn) { binding.navigate(e); return; }
      if (jumpBtn) { jumpToThread(jumpBtn.getAttribute("data-ed-jump")); return; }

      var open = e.target.closest("[data-ed-open-reply], [data-ed-edit]");
      var form = card.querySelector("[data-ed-reply-form]");
      var input = form.querySelector("[data-ed-reply-input]");
      var id = card.dataset.threadId;
      var thread = binding ? binding.thread : state.threads.find(function (t) { return t.id === id; });
      if (!thread) return;
      function apply(op) {
        if (binding) return binding.apply(op);
        commitEdit(op);
        renderDrawer();
        return true;
      }
      if (e.target.closest("[data-ed-star]")) {
        apply({ action: "favorite", id: id, favoritedAt: thread.favoritedAt ? null : nowIso() });
        return;
      }
      if (e.target.closest("[data-ed-tags]")) {
        editLabels(card, thread, async op => { if (!await apply(op)) throw Error(); });
        return;
      }
      var colorBtn = e.target.closest("[data-ed-recolor]");
      if (colorBtn) {
        var color = colorBtn.dataset.edRecolor;
        if (color !== thread.color) {
          apply({ action: "highlight", id: id, color: color, anchor: thread.anchor });
        }
        return;
      }
      if (open) {
        var editing = open.dataset.edEdit || "";
        var reply = thread.replies.find(function (r) { return r.id === editing; });
        if (editing && !reply) return;
        form.hidden = false;
        if (form.dataset.editing !== editing) {
          md.mount(input, reply ? reply.text : "", editing ? "编辑批注…" : "写下批注或回复…");
          form.dataset.editing = editing;
        }
        form.querySelector("[data-ed-reply-send]").textContent = editing ? "保存" : "发送";
        md.focus(input);
        input.scrollIntoView({ block: "nearest", behavior: "instant" });
        return;
      }
      if (e.target.closest("[data-ed-reply-cancel]")) {
        form.hidden = true;
        md.dispose(input);
        delete form.dataset.editing;
        return;
      }
      if (e.target.closest("[data-ed-reply-send]")) {
        var text = md.value(input);
        if (!text) { md.focus(input); return; }
        if (form.dataset.saving) return;
        form.dataset.saving = "1";
        if (drawerAuthor) setAuthor(drawerAuthor.value);
        var op = form.dataset.editing
          ? { action: "editReply", id: id, replyId: form.dataset.editing, text: text,
              before: thread.replies.find(r => r.id === form.dataset.editing)?.text }
          : { action: "reply", id: id, reply: { id: uid("r"), author: defaultAuthor, at: nowIso(), text: text } };
        if (!binding) {
          activeThreadId = id;
          form.hidden = true;
        }
        if (await apply(op)) md.dispose(input);
        delete form.dataset.saving;
        return;
      }

      if (e.target.closest("[data-ed-toggle-solve]")) {
        apply({ action: "status", id: id,
          status: thread.status === "solved" ? "open" : "solved", author: defaultAuthor });
        return;
      }

      var delBtn = e.target.closest("[data-ed-delete]");
      if (delBtn) {
        if (!confirmDelete(delBtn)) return;
        commitEdit({ action: "delete", id: delBtn.dataset.edDelete });
        renderDrawer();
      }
    }

    bindLibrary();
    if (carried) {
      mountNotebook(carried);
      activePane = notes;
      noteBtn.setAttribute("aria-expanded", "true");
      document.body.classList.add("ed-dock-open");
      layoutDock();
      updateSyncStatus();
    }

    // Initial render
    renderDrawer();
    if (!isBookmark) mountExport();
    // Reconcile changes made through a favorite in another tab or preview port.
    var refreshId = 0;
    async function refreshThreads() {
      if (isBookmark) { library?.refresh(); notebook?.refreshLibrary(); return; }
      if (!session || isDirty || saving || document.hidden) return;
      var id = ++refreshId, before = state;
      try {
        var response = await post("/threads", {});
        if (!response.ok) return;
        var fresh = await response.json();
        if (signal.aborted || id !== refreshId || before !== state || isDirty || saving || !fresh.threads) return;
        if (fresh.updatedAt !== state.updatedAt || fresh.threads.length !== state.threads.length) {
          var ids = new Set(state.threads.concat(fresh.threads).map(t => t.id));
          state = fresh;
          undoStack.length = redoStack.length = 0;
          ids.forEach(key => notebook?.refreshThread(key));
          renderDrawer();
        }
        library?.refresh();
        if (!notes.hidden) notebook?.refreshLibrary();
      } catch (_) {}
    }
    listen(window, "focus", refreshThreads);
    listen(document, "visibilitychange", refreshThreads);
    listen(window, "pageshow", e => { if (e.persisted) refreshThreads(); });
    if (!isBookmark) rememberReading();

    // Expose tiny test/inspection API
    global.EditorialComments = {
      getState: function () { return state; },
      pinReadingPosition: function () {
        // A narrow settings popup can cover the point used for hit testing.
        var list = document.getElementById("settings-list");
        list.style.pointerEvents = "none";
        var point = readingPosition();
        list.style.removeProperty("pointer-events");
        return function () { restoreReading(point); };
      },
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      buildCleanHtml: buildCleanHtml,
      exportMarkdown: exportMarkdownForAgent,
      addThread: function (anchor, text, author) {
        var t = commitEdit({ action: "create", id: uid("c"), anchor: anchor,
          reply: { id: uid("r"), author: author || defaultAuthor, at: nowIso(), text: text } });
        renderDrawer();
        return t;
      },
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initEditorialComments());
  } else {
    initEditorialComments();
  }
})(window);

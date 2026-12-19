/* Quiet-style select-and-comment thread runtime for editorial-html-explainer.
 * Canonical embedded store: <script id="editorial-comments-data" type="application/json">
 * Never write a literal closing script tag anywhere in this file.
 */
(function (global) {
  "use strict";

  var DATA_ID = "editorial-comments-data";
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
  function renderInlineMd(raw) {
    var s = escHtml(raw || "");
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\n/g, "<br>");
    return s;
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

  function initEditorialComments() {
    var main = document.querySelector("main");
    if (!main) return;

    // 1. State initialization & merge
    var session = location.protocol === "http:" && location.hostname === "127.0.0.1" &&
      location.pathname.match(/^\/editorial\/([a-f0-9]{48})\//);
    var embedded = readEmbedded();
    var local = null;
    try {
      local = JSON.parse((session ? sessionStorage.getItem(storageKey()) : safeGet(storageKey())) || "null");
    } catch (_) {}
    var pending = session && local && Array.isArray(local.pending) ? local.pending : [];
    var saving = false;
    var saveFailed = false;
    var init = mergeStores(embedded, local);
    var state = init.state;
    var isDirty = session ? pending.length > 0 : init.dirty;
    var activeFilter = "open";
    var activeThreadId = null;
    var pendingAnchor = null;
    var fileHandle = null;
    var defaultAuthor = safeGet(authorKey()) || "User";

    // 2. Mount UI chrome (selection bar + docked right split-pane with inline composer slot)
    var selBar = document.createElement("div");
    selBar.className = "ed-sel-bar";
    selBar.hidden = true;
    selBar.innerHTML =
      '<button type="button" data-ed-copy-sel title="复制选中文字 (C)">' +
      '<svg class="ico" style="width:14px;height:14px" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
      '<span data-ed-copy-sel-lbl>复制</span><kbd>C</kbd></button>' +
      '<span class="ed-sel-sep" aria-hidden="true"></span>' +
      '<button type="button" data-ed-start-comment title="对选中文字添加批注 (N)">' +
      '<svg class="ico" style="width:14px;height:14px" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' +
      '<span>评论</span><kbd>N</kbd></button>';
    document.body.appendChild(selBar);

    var drawer = document.createElement("aside");
    drawer.className = "ed-drawer";
    drawer.setAttribute("aria-label", "页面评论与批注");
    drawer.innerHTML =
      '<div class="ed-drawer-head">' +
        '<div class="ed-drawer-title"><strong>评论</strong><span data-ed-count>0 未解决</span></div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0">' +
          '<button type="button" class="ed-btn" data-ed-page-comment>+ 全文评论</button>' +
          '<button type="button" class="icon" data-ed-close aria-label="关闭评论栏">' +
            '<svg class="ico" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="ed-drawer-bar">' +
        '<div class="ed-filters" role="tablist">' +
          '<button type="button" role="tab" data-ed-filter="open" aria-pressed="true">未解决</button>' +
          '<button type="button" role="tab" data-ed-filter="solved" aria-pressed="false">已解决</button>' +
          '<button type="button" role="tab" data-ed-filter="all" aria-pressed="false">全部</button>' +
        '</div>' +
        '<label class="ed-author-wrap">署名<input class="ed-author-input" type="text" data-ed-drawer-author></label>' +
      '</div>' +
      '<div class="ed-composer-slot" data-ed-composer-slot hidden>' +
        '<div class="ed-composer">' +
          '<div class="ed-composer-quote" data-ed-quote></div>' +
          '<textarea rows="3" placeholder="写下你的批注或问题…（⌘↵ 发送）" data-ed-input></textarea>' +
          '<div class="ed-composer-foot">' +
            '<label class="ed-author-wrap">署名<input class="ed-author-input" type="text" data-ed-author></label>' +
            '<div style="display:flex;gap:6px">' +
              '<button type="button" class="ed-btn is-ghost" data-ed-cancel>取消</button>' +
              '<button type="button" class="ed-btn is-primary" data-ed-submit>发送</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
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

    var composer = drawer.querySelector("[data-ed-composer-slot]");

    var triggerBtn = document.getElementById("comments-toggle");
    var badgeEl = document.getElementById("comments-badge");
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
          if (p.closest("script, style, svg, .mermaid, dialog, .ed-drawer, .ed-composer, .ed-sel-bar")) {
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
      var q = anchor.quote;
      var pos = -1;
      if (anchor.prefix || anchor.suffix) {
        var needle = (anchor.prefix || "") + q + (anchor.suffix || "");
        var hit = idx.text.indexOf(needle);
        if (hit !== -1) pos = hit + (anchor.prefix || "").length;
      }
      if (pos === -1 && anchor.prefix) {
        var hitP = idx.text.indexOf(anchor.prefix + q);
        if (hitP !== -1) pos = hitP + anchor.prefix.length;
      }
      if (pos === -1 && anchor.suffix) {
        var hitS = idx.text.indexOf(q + anchor.suffix);
        if (hitS !== -1) pos = hitS;
      }
      if (pos === -1) pos = idx.text.indexOf(q);
      if (pos === -1) return null;
      return { start: pos, end: pos + q.length, nodes: idx.nodes };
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
        mark.className = "ed-hl" + (thread.id === activeThreadId ? " is-active" : "");
        mark.setAttribute("data-comment-id", thread.id);
        mark.setAttribute("data-status", thread.status || "open");
        mark.setAttribute("title", "查看批注（" + (thread.replies ? thread.replies.length : 0) + " 条）");
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
      }
    }

    function applyHighlights() {
      unwrapMarks(main);
      state.threads.forEach(function (t) {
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
    }

    // 4. Persist & render
    // Keep failed edits across reloads of this tab. Standalone files use the
    // original localStorage cache and never contact a server.
    function cacheChanges() {
      if (!session) {
        safeSet(storageKey(), JSON.stringify(state));
        return;
      }
      try {
        if (pending.length) sessionStorage.setItem(storageKey(), JSON.stringify(Object.assign({}, state, { pending: pending })));
        else sessionStorage.removeItem(storageKey());
      } catch (_) {}
    }

    function post(path, edits) {
      var body = JSON.stringify(edits);
      return fetch(location.origin + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Editorial-Token": session[1] },
        body: body,
        keepalive: new Blob([body]).size < 60000,
        redirect: "error",
      });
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
        feedbackEl.textContent = "评论已写入原文件，可让 Agent 直接读取。";
      } catch (_) {
        saveFailed = true;
        feedbackEl.textContent = "请重试。若本地服务已退出，请先复制评论给 Agent。";
      } finally {
        saving = false;
        updateSyncStatus();
      }
    }

    function saveEdit(edit) {
      state.updatedAt = nowIso();
      isDirty = true;
      if (session) pending.push(edit);
      cacheChanges();
      if (session) flushChanges();
    }

    function updateSyncStatus() {
      var openCount = state.threads.filter(function (t) { return (t.status || "open") === "open"; }).length;
      if (badgeEl) {
        badgeEl.textContent = String(openCount);
        badgeEl.setAttribute("data-zero", String(openCount === 0));
      }
      if (countEl) {
        countEl.textContent = openCount + " 未解决 / 共 " + state.threads.length;
      }
      if (dotEl) dotEl.classList.toggle("is-dirty", isDirty);
      if (session) {
        saveBtn.hidden = !saveFailed;
        syncTextEl.textContent = saving ? "正在保存评论…" : saveFailed ? "评论未写入原文件" :
          isDirty ? "有待保存的评论" : "评论自动保存已开启";
      } else if (syncTextEl) {
        syncTextEl.textContent = isDirty ? "有未写回 HTML 的批注改动" : "与当前 HTML 文件同步";
      }
    }

    function renderDrawer() {
      applyHighlights();
      updateSyncStatus();
      var visible = state.threads.filter(function (t) {
        if (activeFilter === "all") return true;
        return (t.status || "open") === activeFilter;
      });
      if (!visible.length) {
        listEl.innerHTML =
          '<div class="ed-empty">' +
            (activeFilter === "solved"
              ? "暂无已解决的批注。"
              : "还没有批注。<br>选中正文任意文字，点击 <strong>评论</strong> 或按 <kbd>N</kbd> 发起讨论（按 <kbd>C</kbd> 复制）。") +
          "</div>";
        return;
      }
      listEl.innerHTML = visible.map(function (t) {
        var isSolved = t.status === "solved";
        var anchorClass = "ed-thread-anchor";
        var anchorLabel = "";
        if (!t.anchor || t.anchor.type === "page") {
          anchorClass += " is-page";
          anchorLabel = "全文评论";
        } else if (t._resolved === false) {
          anchorClass += " is-deleted";
          anchorLabel = "原文已删除「" + escHtml(t.anchor.quote) + "」";
        } else {
          var sec = t.anchor.sectionId ? "#" + escHtml(t.anchor.sectionId) + " · " : "";
          anchorLabel = sec + "「" + escHtml(t.anchor.quote) + "」";
        }
        var repliesHtml = (t.replies || []).map(function (r) {
          var isAgent = AGENT_AUTHORS.test(String(r.author || "").trim());
          return (
            '<div class="ed-reply' + (isAgent ? " is-agent" : "") + '">' +
              '<div class="ed-reply-head">' +
                '<span class="ed-reply-author">' + escHtml(r.author || "User") + (isAgent ? " · Agent" : "") + '</span>' +
                '<span class="ed-reply-time">' + escHtml(fmtTime(r.at)) + '</span>' +
              '</div>' +
              '<div class="ed-reply-body">' + renderInlineMd(r.text) + '</div>' +
            '</div>'
          );
        }).join("");

        return (
          '<article class="ed-thread' + (t.id === activeThreadId ? " is-active" : "") + '" data-thread-id="' + escHtml(t.id) + '" data-status="' + escHtml(t.status || "open") + '">' +
            '<div class="ed-thread-top">' +
              '<button type="button" class="' + anchorClass + '" data-ed-jump="' + escHtml(t.id) + '" title="定位到原文">' + anchorLabel + '</button>' +
              '<div class="ed-thread-meta">' +
                '<span class="ed-status-pill' + (isSolved ? " is-solved" : "") + '">' + (isSolved ? "✓ 已解决" : "未解决") + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="ed-replies">' + repliesHtml + '</div>' +
            '<div class="ed-reply-form" data-ed-reply-form="' + escHtml(t.id) + '" hidden>' +
              '<textarea rows="2" placeholder="继续回复…（⌘↵ 发送）" data-ed-reply-input></textarea>' +
              '<div class="ed-reply-form-foot">' +
                '<button type="button" class="ed-btn is-ghost" data-ed-reply-cancel>取消</button>' +
                '<button type="button" class="ed-btn is-primary" data-ed-reply-send>回复</button>' +
              '</div>' +
            '</div>' +
            '<div class="ed-thread-actions">' +
              '<div class="group">' +
                '<button type="button" class="ed-btn is-ghost" data-ed-open-reply="' + escHtml(t.id) + '">回复</button>' +
                '<button type="button" class="ed-btn is-ghost" data-ed-toggle-solve="' + escHtml(t.id) + '">' + (isSolved ? "重新打开" : "解决 ✓") + '</button>' +
              '</div>' +
              '<button type="button" class="ed-btn is-ghost is-danger" data-ed-delete="' + escHtml(t.id) + '">删除</button>' +
            '</div>' +
          '</article>'
        );
      }).join("");
    }

    function openDrawer(focusThreadId) {
      drawer.classList.add("is-open");
      document.body.classList.add("ed-comments-open");
      if (focusThreadId) {
        activeThreadId = focusThreadId;
        var t = state.threads.find(function (x) { return x.id === focusThreadId; });
        if (t && activeFilter !== "all" && activeFilter !== (t.status || "open")) {
          activeFilter = "all";
          drawer.querySelectorAll("[data-ed-filter]").forEach(function (b) {
            b.setAttribute("aria-pressed", String(b.getAttribute("data-ed-filter") === "all"));
          });
        }
        renderDrawer();
        var card = drawer.querySelector('[data-thread-id="' + focusThreadId + '"]');
        if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else {
        renderDrawer();
      }
    }
    function closeDrawer() {
      drawer.classList.remove("is-open");
      document.body.classList.remove("ed-comments-open");
      closeComposer();
    }

    function jumpToThread(id) {
      activeThreadId = id;
      renderDrawer();
      var mark = main.querySelector('mark.ed-hl[data-comment-id="' + id + '"]');
      if (mark) {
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
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
      var range = sel.getRangeAt(0);
      if (!main.contains(range.commonAncestorContainer)) return null;
      var el = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      if (el && el.closest("button, input, textarea, dialog, .mermaid, .ed-drawer, .ed-composer, .ed-sel-bar")) {
        return null;
      }
      var quote = sel.toString().replace(/\s+/g, " ").trim();
      if (!quote || quote.length < 1) return null;
      var rawQuote = sel.toString();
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
          quote: rawQuote,
          prefix: prefix,
          suffix: suffix,
        },
        rect: rect,
      };
    }

    function showSelBar(rect) {
      selBar.hidden = false;
      var bw = selBar.offsetWidth || 110;
      var bh = selBar.offsetHeight || 34;
      var left = Math.max(12, Math.min(window.innerWidth - bw - 12, rect.left + rect.width / 2 - bw / 2));
      var top = rect.top > bh + 16 ? rect.top - bh - 10 : rect.bottom + 10;
      selBar.style.left = left + "px";
      selBar.style.top = top + "px";
    }
    function hideSelBar() {
      selBar.hidden = true;
    }

    function wrapDraftHighlight(anchorObj) {
      if (!anchorObj || anchorObj.type !== "text") return;
      var scope = (anchorObj.sectionId && document.getElementById(anchorObj.sectionId)) || main;
      var match = locateRange(scope, anchorObj);
      if (!match && scope !== main) match = locateRange(main, anchorObj);
      if (!match) return;
      var segments = [];
      for (var i = 0; i < match.nodes.length; i++) {
        var entry = match.nodes[i];
        if (entry.end <= match.start || entry.start >= match.end) continue;
        var s = Math.max(0, match.start - entry.start);
        var e = Math.min(entry.node.nodeValue.length, match.end - entry.start);
        if (e > s) segments.push({ node: entry.node, start: s, end: e });
      }
      for (var j = segments.length - 1; j >= 0; j--) {
        var seg = segments[j];
        var target = seg.node;
        if (seg.end < target.nodeValue.length) target.splitText(seg.end);
        if (seg.start > 0) target = target.splitText(seg.start);
        var mark = document.createElement("mark");
        mark.className = "ed-hl-draft";
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
      }
    }

    function openComposer(anchorObj) {
      pendingAnchor = anchorObj;
      hideSelBar();
      drawer.classList.add("is-open");
      document.body.classList.add("ed-comments-open");
      renderDrawer();
      wrapDraftHighlight(anchorObj);
      composer.hidden = false;
      if (anchorObj.type === "page") {
        composerQuote.textContent = "全文评论（针对整篇文档）";
      } else {
        composerQuote.textContent = "「" + anchorObj.quote + "」";
      }
      composerInput.value = "";
      composerAuthor.value = defaultAuthor;
      try { window.getSelection().removeAllRanges(); } catch (_) {}
      setTimeout(function () { composerInput.focus(); }, 60);
    }
    function closeComposer() {
      composer.hidden = true;
      pendingAnchor = null;
      applyHighlights();
    }

    function submitNewThread() {
      var text = (composerInput.value || "").trim();
      if (!text || !pendingAnchor) return;
      setAuthor(composerAuthor.value);
      var ts = nowIso();
      var thread = {
        id: uid("c"),
        status: "open",
        anchor: pendingAnchor,
        replies: [{ id: uid("r"), author: defaultAuthor, at: ts, text: text }],
        solvedBy: null,
        solvedAt: null,
        updatedAt: ts,
      };
      state.threads.unshift(thread);
      saveEdit({ action: "create", id: thread.id, at: ts, anchor: thread.anchor, reply: thread.replies[0] });
      closeComposer();
      try { window.getSelection().removeAllRanges(); } catch (_) {}
      openDrawer(thread.id);
    }

    // 6. Clean HTML saveback & Copy-for-Agent
    function buildCleanHtml() {
      var clone = document.documentElement.cloneNode(true);
      var cloneBody = clone.querySelector("body");
      if (cloneBody) cloneBody.classList.remove("ed-comments-open");
      // Remove comment runtime overlays from clone
      clone.querySelectorAll(".ed-sel-bar, .ed-composer-slot, .ed-drawer, .diagram-lb").forEach(function (n) { n.remove(); });
      // Unwrap inline marks in clone so saved HTML text stays clean
      unwrapMarks(clone);
      // Restore clean Mermaid source so next load re-renders crisply
      clone.querySelectorAll("pre.mermaid[data-mermaid-src]").forEach(function (pre) {
        pre.textContent = pre.getAttribute("data-mermaid-src") || "";
        pre.removeAttribute("data-processed");
        pre.removeAttribute("data-zoom-bound");
      });
      // Reset progress bar & open dialogs
      var prog = clone.querySelector("#progress");
      if (prog) prog.style.transform = "scaleX(0)";
      clone.querySelectorAll("dialog[open]").forEach(function (d) { d.removeAttribute("open"); });
      var tip = clone.querySelector("#tooltip");
      if (tip) tip.hidden = true;
      // Write canonical JSON payload
      var dataNode = clone.querySelector("#" + DATA_ID);
      if (!dataNode) {
        dataNode = document.createElement("script");
        dataNode.id = DATA_ID;
        dataNode.type = "application/json";
        clone.querySelector("body").appendChild(dataNode);
      }
      var cleanThreads = state.threads.map(function (t) {
        var copy = JSON.parse(JSON.stringify(t));
        delete copy._resolved;
        return copy;
      });
      var payload = {
        version: 1,
        updatedAt: state.updatedAt || nowIso(),
        threads: cleanThreads,
        deletedIds: state.deletedIds || [],
      };
      dataNode.textContent = "\n" + JSON.stringify(payload, null, 2).replace(/</g, "\\u003c") + "\n";
      return "<!doctype html>\n" + clone.outerHTML;
    }

    function currentFileName() {
      var raw = decodeURIComponent((location.pathname || "").split("/").pop() || "");
      return raw && /\.html?$/i.test(raw) ? raw : "explainer.html";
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
      // Fallback: download updated single-file HTML
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
      isDirty = false;
      updateSyncStatus();
      feedbackEl.textContent = "已下载更新后的 " + name + "，覆盖原文件后即可让 Agent 读取评论。";
    }

    function exportMarkdownForAgent() {
      var openThreads = state.threads.filter(function (t) { return (t.status || "open") === "open"; });
      var list = openThreads.length ? openThreads : state.threads;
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
        if (!composer.hidden) return;
        var cap = captureSelectionAnchor();
        if (cap) {
          pendingAnchor = cap.anchor;
          showSelBar(cap.rect);
        } else {
          hideSelBar();
        }
      }, 40);
    }
    document.addEventListener("mouseup", handleSelection);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        hideSelBar();
        closeComposer();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        var capM = captureSelectionAnchor();
        if (capM) openComposer(capM.anchor);
        else openComposer({ type: "page", sectionId: null, quote: "" });
        return;
      }
      if (selBar.hidden || isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      var k = (e.key || "").toLowerCase();
      if (k === "n") {
        e.preventDefault();
        var capN = captureSelectionAnchor();
        if (capN) openComposer(capN.anchor);
      } else if (k === "c") {
        e.preventDefault();
        copyCurrentSelection();
      }
    });
    document.addEventListener("keyup", function (e) {
      if (e.key === "Escape" || isEditableTarget(e.target)) return;
      handleSelection();
    });

    selBar.querySelector("[data-ed-copy-sel]").addEventListener("mousedown", function (e) {
      e.preventDefault();
      copyCurrentSelection();
    });
    selBar.querySelector("[data-ed-start-comment]").addEventListener("mousedown", function (e) {
      e.preventDefault();
      var cap = captureSelectionAnchor();
      if (cap) openComposer(cap.anchor);
    });
    composer.querySelector("[data-ed-cancel]").addEventListener("click", closeComposer);
    composer.querySelector("[data-ed-submit]").addEventListener("click", submitNewThread);
    composerInput.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        submitNewThread();
      }
    });

    if (triggerBtn) {
      triggerBtn.addEventListener("click", function () {
        if (drawer.classList.contains("is-open")) closeDrawer();
        else openDrawer();
      });
    }
    drawer.querySelector("[data-ed-close]").addEventListener("click", closeDrawer);
    drawer.querySelector("[data-ed-page-comment]").addEventListener("click", function () {
      openComposer({ type: "page", sectionId: null, quote: "" });
    });
    drawer.querySelectorAll("[data-ed-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeFilter = btn.getAttribute("data-ed-filter") || "open";
        drawer.querySelectorAll("[data-ed-filter]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        renderDrawer();
      });
    });
    if (session) {
      saveBtn.textContent = "重试保存";
      feedbackEl.textContent = "发送评论后会自动写入原 HTML 文件。";
      saveBtn.addEventListener("click", flushChanges);
      window.setInterval(function () {
        if (pending.length) flushChanges();
        else post("/ping", []).catch(function () {});
      }, 60000);
      flushChanges();
    } else {
      saveBtn.addEventListener("click", saveHtmlToDisk);
    }
    drawer.querySelector("[data-ed-copy]").addEventListener("click", copyForAgent);

    // Click on inline highlight inside <main>
    main.addEventListener("click", function (e) {
      var mark = e.target.closest && e.target.closest("mark.ed-hl");
      if (!mark) return;
      var id = mark.getAttribute("data-comment-id");
      if (id) openDrawer(id);
    });

    // Delegate actions inside drawer list
    listEl.addEventListener("click", function (e) {
      var jumpBtn = e.target.closest("[data-ed-jump]");
      if (jumpBtn) { jumpToThread(jumpBtn.getAttribute("data-ed-jump")); return; }

      var openReplyBtn = e.target.closest("[data-ed-open-reply]");
      if (openReplyBtn) {
        var tid = openReplyBtn.getAttribute("data-ed-open-reply");
        var form = listEl.querySelector('[data-ed-reply-form="' + tid + '"]');
        if (form) {
          form.hidden = !form.hidden;
          if (!form.hidden) form.querySelector("[data-ed-reply-input]").focus();
        }
        return;
      }

      var cancelReply = e.target.closest("[data-ed-reply-cancel]");
      if (cancelReply) {
        var f = cancelReply.closest("[data-ed-reply-form]");
        if (f) f.hidden = true;
        return;
      }

      var sendReply = e.target.closest("[data-ed-reply-send]");
      if (sendReply) {
        var rf = sendReply.closest("[data-ed-reply-form]");
        var id = rf && rf.getAttribute("data-ed-reply-form");
        var input = rf && rf.querySelector("[data-ed-reply-input]");
        var text = input ? input.value.trim() : "";
        if (!id || !text) return;
        var t = state.threads.find(function (x) { return x.id === id; });
        if (!t) return;
        setAuthor(drawerAuthor.value);
        var ts = nowIso();
        t.replies = t.replies || [];
        t.replies.push({ id: uid("r"), author: defaultAuthor, at: ts, text: text });
        t.updatedAt = ts;
        saveEdit({ action: "reply", id: id, at: ts, reply: t.replies[t.replies.length - 1] });
        activeThreadId = id;
        renderDrawer();
        return;
      }

      var solveBtn = e.target.closest("[data-ed-toggle-solve]");
      if (solveBtn) {
        var sid = solveBtn.getAttribute("data-ed-toggle-solve");
        var st = state.threads.find(function (x) { return x.id === sid; });
        if (!st) return;
        var nowSolved = st.status !== "solved";
        st.status = nowSolved ? "solved" : "open";
        st.solvedBy = nowSolved ? defaultAuthor : null;
        st.updatedAt = nowIso();
        st.solvedAt = nowSolved ? st.updatedAt : null;
        saveEdit({ action: "status", id: sid, at: st.updatedAt, status: st.status, author: defaultAuthor });
        renderDrawer();
        return;
      }

      var delBtn = e.target.closest("[data-ed-delete]");
      if (delBtn) {
        var did = delBtn.getAttribute("data-ed-delete");
        if (!confirm("删除这条批注线程？")) return;
        state.threads = state.threads.filter(function (x) { return x.id !== did; });
        state.deletedIds = (state.deletedIds || []).concat([did]);
        if (activeThreadId === did) activeThreadId = null;
        saveEdit({ action: "delete", id: did, at: nowIso() });
        renderDrawer();
      }
    });

    listEl.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && e.target.matches("[data-ed-reply-input]")) {
        e.preventDefault();
        var btn = e.target.closest("[data-ed-reply-form]").querySelector("[data-ed-reply-send]");
        if (btn) btn.click();
      }
    });

    // Initial render
    renderDrawer();

    // Expose tiny test/inspection API
    global.EditorialComments = {
      getState: function () { return state; },
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      buildCleanHtml: buildCleanHtml,
      exportMarkdown: exportMarkdownForAgent,
      addThread: function (anchor, text, author) {
        var ts = nowIso();
        var t = {
          id: uid("c"),
          status: "open",
          anchor: anchor,
          replies: [{ id: uid("r"), author: author || defaultAuthor, at: ts, text: text }],
          solvedBy: null,
          solvedAt: null,
          updatedAt: ts,
        };
        state.threads.unshift(t);
        saveEdit({ action: "create", id: t.id, at: ts, anchor: t.anchor, reply: t.replies[0] });
        renderDrawer();
        return t;
      },
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initEditorialComments);
  } else {
    initEditorialComments();
  }
})(window);

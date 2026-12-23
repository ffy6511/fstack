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

  function initEditorialComments() {
    var main = document.querySelector("main");
    var md = global.editorialMarkdown;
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
    var vocabulary = [];
    function knownTags() {
      return Array.from(new Set(vocabulary.concat(state.threads.flatMap(t => t.tags || []))));
    }
    function editLabels(host, data, save, article) {
      var old = host.querySelector(".ed-label-editor");
      if (old) { old.remove(); return; }
      var form = document.createElement("form");
      form.className = "ed-label-editor";
      form.innerHTML = (article ? '<input name="alias" maxlength="160" aria-label="显示标题" placeholder="显示标题">' : "") +
        '<input name="labels" aria-label="编辑标签" placeholder="输入标签，用空格或逗号分隔">' +
        '<div class="ed-tag-hints"></div><div class="ed-label-actions">' +
        (article ? '<button type="button" data-remove title="仅从登记表移除，保留文件">从列表移除</button>' : "") +
        '<span role="status"></span><button type="button" data-cancel>取消</button><button type="submit">保存</button></div>';
      host.append(form);
      var input = form.elements.labels;
      if (article) {
        form.elements.alias.value = data.alias;
        form.elements.alias.placeholder = data.originalTitle;
      }
      input.value = (data.tags || []).map(t => "#" + t).join(" ");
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
      input.oninput = suggest;
      suggest();
      if (session && !article) post("/library", {}).then(r => r.json()).then(items => {
        vocabulary = items.flatMap(i => i.tags.concat(i.threadTags));
        suggest();
      }).catch(() => {});
      form.querySelector("[data-cancel]").onclick = () => form.remove();
      form.onkeydown = e => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); form.remove(); }
      };
      async function submit(remove) {
        var tags = Array.from(new Map(split(input.value).map(t => [t.toLowerCase(), t])).values());
        var status = form.querySelector('[role="status"]');
        if (tags.length > 64 || tags.some(t => t.length > 48)) { status.textContent = "标签过长或过多"; return; }
        try {
          await save(remove ? { action: "remove" } : article
            ? { action: "label", alias: form.elements.alias.value.trim(), tags }
            : { action: "tags", id: data.id, tags });
          form.remove();
        } catch (_) { status.textContent = "保存失败，请重试"; }
      }
      if (article) form.querySelector("[data-remove]").onclick = function () {
        if (this.dataset.confirm) submit(true);
        else { this.dataset.confirm = "yes"; this.textContent = "确认移除"; }
      };
      form.onsubmit = e => { e.preventDefault(); submit(false); };
      input.focus();
      input.select();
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
      '<button type="button" data-ed-start-comment title="对选中文字添加批注 (N)">' +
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
        '<button type="button" class="ed-btn is-ghost" data-ed-cancel>取消 <kbd>Esc</kbd></button>' +
        '<button type="button" class="ed-btn is-primary" data-ed-submit>发送 <kbd>⌘↵</kbd></button>' +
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
    var notes = document.createElement("aside");
    notes.id = "notes";
    notes.className = "ed-drawer";
    notes.setAttribute("aria-label", "全文笔记");
    notes.hidden = true;
    document.body.appendChild(notes);
    var notebook;
    var activePane = null;
    // Notes and annotations share the resizable dock.
    var prefs = global.editorialPreferences;
    var dockKey = "ed-dock-position-v1";
    var widthKey = "ed-dock-ratio-v1", heightKey = "ed-dock-height-v1";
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
      applyDock(position ? position === "bottom" : bottom,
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
      if (!mark && !selected && readingPoint && readingPoint.scroll === scrollY &&
          Math.abs(readingPoint.measure() - readingPoint.lastY) < 1) return readingPoint;

      var root = document.documentElement;
      if (!mark && !selected && scrollY <= 0) return { edge: "top" };
      if (!mark && !selected && scrollY + root.clientHeight >= root.scrollHeight - 1) return { edge: "bottom" };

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
        if (!rect.height || rect.top < bar || rect.bottom > innerHeight) return null;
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
        ? document.documentElement.scrollHeight : scrollY + (point.measure() - targetY);
      window.scrollTo({ top: top, behavior: "instant" });
      if (!point.edge) {
        point.lastY = targetY;
        point.scroll = scrollY;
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
    window.addEventListener("resize", function () {
      if (activePane) sizeDock();
      else layoutDirectory();
    });

    function cancelDelete() {
      var button = listEl.querySelector("[data-ed-confirm]");
      if (!button) return false;
      button.removeAttribute("data-ed-confirm");
      button.textContent = "删除";
      return true;
    }
    function dismissDelete(e) {
      if (!e.target.closest("[data-ed-confirm]")) cancelDelete();
    }
    document.addEventListener("pointerdown", dismissDelete, true);
    document.addEventListener("focusin", dismissDelete);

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

    var preview = document.createElement("div");
    preview.id = "ed-preview";
    preview.className = "ed-preview";
    preview.setAttribute("role", "group");
    preview.setAttribute("aria-label", "批注预览");
    preview.innerHTML = star() + "<small></small><span></span>";
    preview.hidden = true;
    document.body.appendChild(preview);
    var hovered = null, hoverTimer;
    function hidePreview() {
      clearTimeout(hoverTimer);
      preview.hidden = true;
      if (hovered && main.contains(hovered)) hovered.removeAttribute("aria-describedby");
      hovered = null;
    }
    function deferHide() {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(hidePreview, 240);
    }
    function showPreview(mark, pointer) {
      var t = state.threads.find(item => item.id === mark.dataset.commentId);
      if (!t || !mark.isConnected || pendingAnchor || !selBar.hidden || !window.getSelection().isCollapsed) return;
      var replies = t.replies || [];
      preview.firstChild.outerHTML = star(t);
      preview.querySelector("small").textContent = replies.length
        ? (t.status === "solved" ? "已解决" : "批注") + (replies.length > 1 ? " · " + (replies.length - 1) + " 条回复" : "")
        : (COLOR_NAMES[COLORS.indexOf(t.color)] || "") + "色高亮";
      preview.lastChild.textContent = replies.length
        ? replies.map(r => md.preview(r.text)).join("\n") : t.anchor.quote;
      var rects = Array.from(mark.getClientRects());
      var rect = rects.find(r => pointer && pointer.clientY >= r.top && pointer.clientY <= r.bottom) || rects[0];
      if (!rect) return;
      preview.hidden = false;
      if (main.contains(mark)) mark.setAttribute("aria-describedby", preview.id);
      var center = pointer ? pointer.clientX : rect.left + rect.width / 2;
      preview.style.left = Math.max(12, Math.min(innerWidth - preview.offsetWidth - 12, center - preview.offsetWidth / 2)) + "px";
      var above = rect.top - preview.offsetHeight - 6;
      var bottomEdge = notes.contains(mark) ? innerHeight : readingBottom();
      preview.style.top = Math.max(6, above > 64 ? above : Math.min(rect.bottom + 6, bottomEdge - preview.offsetHeight - 6)) + "px";
    }
    preview.onpointerenter = () => clearTimeout(hoverTimer);
    preview.onpointerleave = deferHide;
    preview.onmousedown = e => e.preventDefault();
    preview.onclick = e => {
      var t = state.threads.find(t => t.id === hovered?.dataset.commentId);
      if (t && e.target.closest("[data-ed-star]")) toggleFavorite(t);
    };
    [main, notes].forEach(root => {
      root.addEventListener("pointerover", function (e) {
        var mark = e.target.closest(".ed-hl[data-comment-id]");
        if (!mark || e.pointerType === "touch" || e.buttons) return;
        hidePreview();
        hovered = mark;
        hoverTimer = setTimeout(() => showPreview(mark, e), 200);
      });
      root.addEventListener("pointerout", function (e) {
        if (hovered?.contains(e.target) && !hovered.contains(e.relatedTarget)) deferHide();
      });
    });
    main.addEventListener("focusin", function (e) {
      if (!e.target.matches("mark.ed-hl")) return;
      hidePreview();
      hovered = e.target;
      showPreview(hovered);
    });
    main.addEventListener("focusout", deferHide);
    document.addEventListener("pointerdown", e => { if (!preview.contains(e.target)) hidePreview(); }, true);
    window.addEventListener("scroll", hidePreview, true);
    window.addEventListener("resize", hidePreview);
    window.addEventListener("blur", hidePreview);
    main.addEventListener("keydown", function (e) {
      if (e.target.matches("mark.ed-hl") && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        openDrawer(e.target.dataset.commentId, e.target);
      }
    });

    function applyHighlights() {
      hidePreview();
      unwrapMarks(main);
      state.threads.forEach(function (t) {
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

    // 4. Persist & render
    // Keep failed edits across reloads of this tab. Standalone files use the
    // original localStorage cache and never contact a server.
    function cacheChanges() {
      if (!session) {
        safeSet(storageKey(), JSON.stringify(Object.assign({ baseUpdatedAt: embedded.updatedAt }, state)));
        return;
      }
      try {
        if (pending.length) sessionStorage.setItem(storageKey(), JSON.stringify(Object.assign({}, state, { pending: pending, baseUpdatedAt: embedded.updatedAt })));
        else sessionStorage.removeItem(storageKey());
      } catch (_) {}
    }

    function post(path, edits, token) {
      var body = JSON.stringify(edits);
      return fetch(location.origin + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Editorial-Token": token || session[1] },
        body: body,
        keepalive: new Blob([body]).size < 60000,
        redirect: "error",
      });
    }

    // Only the local review server can resolve registered files.
    // Keep document and thread identities separate, even for copies with the same thread IDs.
    var libraryCards = new WeakMap();
    function mountLibrary() {
      const tools = document.querySelector(".pe-topbar .tools");
      if (!tools) return;
      const group = document.createElement("div");
      group.id = "ed-library";
      const icon = '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>';
      group.innerHTML =
        '<button type="button" id="library-toggle" aria-label="搜索文章" title="搜索文章和收藏 (⌘P)" aria-expanded="false" aria-controls="library-panel">' +
        icon + '<span>搜索文章</span></button>' +
        '<div id="library-panel" role="search" aria-label="文章与收藏" hidden>' +
          '<label>' + icon + '<input id="library-query" type="text" autocomplete="off" spellcheck="false" aria-label="搜索标题、文件名或目录" placeholder="搜索文章、收藏或 #标签"></label>' +
          '<div class="ed-library-tabs"><button data-view="articles" aria-pressed="true">文章</button><button data-view="stars" aria-pressed="false">收藏</button>' +
          '<select aria-label="按高亮颜色筛选" hidden><option value="">全部颜色</option>' +
          COLORS.map((c, i) => '<option value="' + c + '">' + COLOR_NAMES[i] + '色</option>').join("") +
          '<option value="none">无颜色</option></select></div>' +
          '<div class="ed-library-tags" aria-label="按标签筛选"></div>' +
          '<div id="library-results"></div>' +
          '<div class="ed-library-footer"><span role="status"></span><span>⌘ / Ctrl + 单击在新标签页打开</span></div>' +
        '</div>';
      tools.prepend(group);
      const $ = sel => group.querySelector(sel);
      const toggle = $("#library-toggle"), panel = $("#library-panel"), input = $("#library-query");
      const list = $("#library-results"), status = $('[role="status"]'), filters = $(".ed-library-tags");
      const color = $("select"), selected = new Set();
      let entries = [], favorites = false, request = 0;
      const lower = value => value.toLowerCase();
      function close() {
        request++;
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        list.replaceChildren();
      }
      function render(keep) {
        const top = keep ? list.scrollTop : 0;
        const terms = lower(input.value).trim().split(/\s+/);
        const labels = [...new Set(knownTags().map(lower))];
        const last = terms.at(-1);
        const hint = last.startsWith("#") ? last.slice(1) : "";
        const names = knownTags();
        filters.replaceChildren();
        function chip(title, key) {
          const btn = document.createElement("button");
          btn.textContent = title;
          btn.setAttribute("aria-pressed", String(key ? selected.has(key) : !selected.size && !hint));
          btn.onclick = () => {
            if (!key) selected.clear();
            else if (selected.has(key)) selected.delete(key);
            else selected.add(key);
            if (last.startsWith("#")) input.value = input.value.replace(/#[^\s]*$/, "");
            render();
            input.focus();
          };
          filters.append(btn);
        }
        if (labels.length) chip("全部", "");
        labels.forEach(key => {
          if (key.includes(hint) || selected.has(key)) chip("#" + names.find(t => lower(t) === key), key);
        });
        filters.hidden = !labels.length;
        list.replaceChildren();
        const rows = [];
        for (const item of entries) {
          const stars = item.current ? state.threads.filter(t => t.favoritedAt) : item.favorites;
          for (const thread of favorites ? stars : [null]) {
            const tags = item.tags.concat(thread?.tags || []).map(lower);
            if (Array.from(selected).some(tag => !tags.includes(tag))) continue;
            if (favorites && color.value && (thread.color || "none") !== color.value) continue;
            const text = lower([item.title, item.originalTitle, item.path, ...tags, thread?.anchor?.quote,
              thread?.anchor?.sectionTitle, ...(thread?.replies || []).map(r => r.text)].join(" "));
            if (terms.every(q => q.startsWith("#") ? tags.some(t => t.includes(q.slice(1))) : text.includes(q))) {
              rows.push({ item, thread, count: stars.length });
            }
          }
        }
        if (favorites) rows.sort((a,b) => b.thread.favoritedAt.localeCompare(a.thread.favoritedAt));
        for (const { item, thread, count } of rows) {
          const row = document.createElement("div");
          row.className = "ed-library-row";
          const link = document.createElement("a");
          link.className = "ed-origin";
          link.href = item.url + (thread ? "#ed-thread=" + encodeURIComponent(thread.id) : "");
          link.title = item.path;
          if (item.current && !thread) link.setAttribute("aria-current", "page");
          const name = document.createElement("strong");
          name.textContent = item.title;
          const detail = document.createElement("small");
          if (thread) {
            detail.textContent = [thread.anchor.source === "note" ? "MD 笔记" : "HTML 正文",
              thread.anchor.sectionTitle || thread.anchor.sectionId, fmtTime(thread.favoritedAt)].filter(Boolean).join(" · ");
          } else detail.textContent = item.path;
          link.append(name, detail);
          if (item.tags.length || (!thread && count)) {
            const bar = document.createElement("div");
            bar.className = "ed-origin-tags";
            bar.innerHTML = tagsHtml(item.tags) + (!thread && count ? '<span>★ ' + count + '</span>' : "");
            link.append(bar);
          }
          row.append(link);
          const token = item.url.split("/")[2];
          async function write(path, data) {
            const res = await post(path, data, token);
            if (!res.ok) throw Error();
            await load(true);
          }
          function navigate(e) {
            if (e.metaKey || e.ctrlKey) {
              e.preventDefault();
              window.open(link.href, "_blank", "noopener");
            } else if (item.current) {
              e.preventDefault();
              if (thread) jumpToThread(thread.id);
            } else {
              e.preventDefault();
              location.assign(link.href);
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
          } else {
            const more = document.createElement("button");
            more.className = "ed-article-more";
            more.textContent = "···";
            more.title = "管理文章";
            more.setAttribute("aria-label", "管理文章 " + item.title);
            more.onclick = () => editLabels(row, item, data => write("/library", data), true);
            row.append(more);
          }
          list.append(row);
        }
        list.scrollTop = top;
        status.textContent = rows.length ? rows.length + (favorites ? " 条收藏" : " 篇文章") :
          favorites && !input.value && !selected.size && !color.value ? "选中文字，点 ☆ 加入收藏" : "没有匹配的结果";
      }
      async function load(keep) {
        const id = ++request;
        try {
          const response = await post("/library", {});
          if (!response.ok) throw Error();
          const data = await response.json();
          if (id !== request) return;
          entries = data;
          vocabulary = entries.flatMap(i => i.tags.concat(i.threadTags));
          render(keep);
        } catch (_) {
          if (id === request) status.textContent = "请用新版预览服务重新打开文章";
        }
      }
      function open() {
        panel.hidden = false;
        toggle.setAttribute("aria-expanded", "true");
        input.focus({ preventScroll: true });
        input.select();
        status.textContent = "正在载入…";
        load();
      }
      toggle.onclick = () => panel.hidden ? open() : close();
      panel.querySelectorAll("[data-view]").forEach(btn => btn.onclick = () => {
        favorites = btn.dataset.view === "stars";
        panel.classList.toggle("ed-show-stars", favorites);
        panel.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
        color.hidden = !favorites;
        input.focus();
        render();
      });
      input.oninput = color.onchange = () => render();
      panel.addEventListener("keydown", e => {
        if (e.isComposing || e.defaultPrevented) return;
        const el = e.target;
        if (e.key === "Escape") {
          e.preventDefault();
          close();
          toggle.focus({ preventScroll: true });
        } else if (el === input || el.matches(".ed-origin")) {
          const links = Array.from(list.querySelectorAll("a.ed-origin"));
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
      document.addEventListener("keydown", e => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p" &&
            !e.isComposing && !document.querySelector("dialog[open], .diagram-lb.is-open")) {
          e.preventDefault();
          if (panel.hidden) open(); else input.focus();
        }
      });
      function dismiss(e) { if (!panel.hidden && !group.contains(e.target)) close(); }
      document.addEventListener("pointerdown", dismiss);
      document.addEventListener("focusin", dismiss);
      function follow() {
        const match = /^#ed-thread=([\w-]+)$/.exec(location.hash);
        if (match) requestAnimationFrame(() => jumpToThread(match[1]));
      }
      window.addEventListener("hashchange", follow);
      follow();
      return { list, refresh() { if (!panel.hidden && !panel.querySelector(".ed-label-editor,[data-ed-reply-form]:not([hidden])")) load(true); } };
    }

    // Anchor a point inside a paragraph or figure. A plain scroll offset drifts
    // when the dock closes, the window changes width or diagrams finish loading.
    function rememberReading() {
      var key = "ed-reading-v1:" + location.pathname;
      var blocks = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,pre,figure,table,blockquote,aside,details";
      var header = document.querySelector(".pe-topbar");
      var timer, observer, dirty = false;
      var navigation = performance.getEntriesByType("navigation")[0];
      var resume = !location.hash || (navigation && navigation.type === "reload");
      var lastY = scrollY;
      function clamp(n) { return Math.max(0, Math.min(1, n)); }
      function extent() { return Math.max(0, document.documentElement.scrollHeight - innerHeight); }
      function band() {
        var top = header ? header.getBoundingClientRect().bottom : 0;
        return { top: top, height: Math.max(1, readingBottom() - top) };
      }
      function capture() {
        var max = extent();
        var progress = scrollY >= max - 1 && max > 0 ? 1 : clamp(scrollY / Math.max(1, max));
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
        if (!dirty && scrollY === lastY) return;
        dirty = false;
        lastY = scrollY;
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
            top = scrollY + box.top + box.height * pos.fraction - view.top - view.height * pos.line;
          }
          window.scrollTo({ top: top, behavior: "instant" });
          lastY = scrollY;
        }
        align();
        observer = new ResizeObserver(align);
        observer.observe(main);
        setTimeout(release, 5000);
      }
      ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"].forEach(function (event) {
        window.addEventListener(event, release, { once: true, passive: true });
      });
      window.addEventListener("scroll", function () {
        if (scrollY === lastY) return;
        release();
        lastY = scrollY;
        dirty = true;
        clearTimeout(timer);
        timer = setTimeout(flush, 350);
      }, { passive: true });
      window.addEventListener("pagehide", flush);
      document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });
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
          id: id, anchor: edit.anchor, status: edit.reply ? "open" : "highlight",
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
          all: "选中正文后按 <kbd>1–5</kbd> 高亮，按 <kbd>N</kbd> 添加批注。",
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
      var colors = t.anchor && t.anchor.type === "text" ? '<span class="ed-colors" role="group" aria-label="高亮颜色">' +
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
            '<div class="ed-reply-body">' + md.html(r.text) + '</div>' +
          '</div>'
        );
      }).join("");

      return (
        '<article class="ed-thread' + (t.id === activeThreadId ? " is-active" : "") + '" data-thread-id="' + escHtml(t.id) + '" data-status="' + escHtml(t.status || "open") + '"' + colorAttr + '>' +
          '<div class="ed-thread-top">' +
            '<button type="button" class="' + anchorClass + '" data-ed-jump="' + escHtml(t.id) + '" title="定位到原文">' + anchorLabel + '</button>' +
            '<div class="ed-thread-meta">' + colors +
              (t.anchor?.source === "note" ? '<small>笔记</small>' : "") +
              '<span class="ed-status-pill' + (isSolved ? " is-solved" : "") + '">' + (highlightOnly ? COLOR_NAMES[color] + "色高亮" : isSolved ? "✓ 已解决" : "未解决") + '</span>' +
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
            '<div class="group">' +
              '<button type="button" class="ed-btn is-ghost" data-ed-open-reply="' + escHtml(t.id) + '">' + (highlightOnly ? "添加批注" : "回复") + '</button>' +
              (highlightOnly ? "" : '<button type="button" class="ed-btn is-ghost" data-ed-toggle-solve="' + escHtml(t.id) + '">' + (isSolved ? "重新打开" : "解决 ✓") + '</button>') +
            '</div>' +
            (embed ? '<button type="button" class="ed-btn is-ghost" data-ed-jump="' + escHtml(t.id) + '">定位原文</button>' :
              '<button type="button" class="ed-btn is-ghost is-danger" data-ed-delete="' + escHtml(t.id) + '">删除</button>') +
          '</div>' +
        '</article>'
      );
    }

    function setDock(panel, mark) {
      var point = !!panel !== !!activePane ? readingPosition(mark) : null;
      cancelDelete();
      hidePreview();
      if (activePane === notes && panel !== notes) notebook.flush();
      activePane = panel;
      notes.hidden = panel !== notes;
      if (noteBtn) noteBtn.setAttribute("aria-expanded", String(panel === notes));
      if (panel === notes && !notebook) {
        notebook = global.mountEditorialNotes({
          panel: notes, post: session ? post : null, filename: currentFileName(),
          annotations: {
            threads: function () { return state.threads; },
            locate: locateText,
            render: function (thread) { return threadHtml(thread, true); }
          },
          close: function () { setDock(null); }
        });
      }
      drawer.hidden = panel !== drawer;
      if (triggerBtn) triggerBtn.setAttribute("aria-expanded", String(panel === drawer));
      document.body.classList.toggle("ed-dock-open", !!panel);
      layoutDock();
      if (point) restoreReading(point);
      if (panel === notes) { notebook.open(); updateSyncStatus(); }
      hideSelBar();
    }
    function openDrawer(focusThreadId, mark) {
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
        setDock(notes);
        notebook.reveal(id);
        return;
      }
      var mark = main.querySelector('mark.ed-hl[data-comment-id="' + CSS.escape(id) + '"]');
      if (mark) {
        for (var el = mark.parentElement; el && el !== main; el = el.parentElement) {
          if (el.tagName === "DETAILS") el.open = true;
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
      if (el && el.closest("button, input, textarea, dialog, .mermaid, .ed-drawer, .ed-composer, .ed-sel-bar")) {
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

    function readingSpace() {
      if ((pendingAnchor || selectedAnchor)?.source === "note") {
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
      selBar.classList.toggle("ed-in-note", selectedAnchor?.source === "note");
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

    function threadAt(anchor) {
      if (anchor.type !== "text") return null;
      return state.threads.find(function (t) {
        var a = t.anchor;
        return a && a.source === anchor.source && a.sectionId === anchor.sectionId && a.quote === anchor.quote &&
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
    function openComposer(cap) {
      if (!cap || pendingAnchor) return;
      clearTimeout(selTimer);
      hideSelBar();
      hidePreview();
      pendingAnchor = cap.anchor;
      initialRect = cap.rect;
      window.getSelection().removeAllRanges();
      wrapDraftHighlight(pendingAnchor);
      composerQuote.textContent = pendingAnchor.quote;
      md.mount(composerInput, "", "写下你的批注或问题…");
      composerAuthor.value = defaultAuthor;
      composer.hidden = false;
      positionComposer();
      composerResize.observe(main);
      composerResize.observe(composer);
      window.addEventListener("scroll", scheduleComposer, true);
      window.addEventListener("resize", scheduleComposer);
      md.focus(composerInput);
    }
    function closeComposer() {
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
      setAuthor(composerAuthor.value);
      var reply = { id: uid("r"), author: defaultAuthor, at: nowIso(), text: text };
      var thread = threadAt(pendingAnchor);
      if (thread) {
        commitEdit({ action: "reply", id: thread.id, reply: reply });
      } else {
        commitEdit({ action: "create", id: uid("c"), anchor: pendingAnchor, reply: reply });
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
      var cloneBody = clone.querySelector("body");
      if (cloneBody) {
        cloneBody.classList.remove("ed-dock-open", "ed-dock-bottom", "ed-resizing", "ed-toc-left", "ed-toc-overlay");
        cloneBody.style.removeProperty("--ed-drawer-w");
      }
      // The reader rebuilds its controls and directory from the article.
      clone.querySelectorAll("[data-editorial-ui], .ed-sel-bar, .ed-composer, #annotations, #notes, .ed-preview, .ed-divider, .diagram-lb").forEach(function (n) { n.remove(); });
      // Unwrap inline marks in clone so saved HTML text stays clean
      unwrapMarks(clone);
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
      return raw && /\.html?$/i.test(raw) ? raw : "explainer.html";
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
      var sources = Array.from(copy.querySelectorAll("link[data-editorial-css], script[data-editorial-js]"));
      var folder;
      if (sources.length && location.protocol === "file:") {
        // Local pages can execute sibling scripts but need permission to read their source.
        if (!window.showDirectoryPicker) throw Error("请从本地预览服务打开文章后导出");
        folder = await window.showDirectoryPicker({ id: "editorial-assets", mode: "read" });
      }
      if (includeNotes) {
        var markdown = await global.readEditorialNote(session ? post : null, notebook);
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

    function exportMarkdownForAgent() {
      var openThreads = state.threads.filter(function (t) { return (t.status || "open") === "open"; });
      var list = openThreads.length ? openThreads : state.threads.filter(function (t) { return t.status !== "highlight"; });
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
      if (!state.threads.some(function (t) { return t.status !== "highlight"; })) {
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
    document.addEventListener("mouseup", function (e) {
      if (!selBar.contains(e.target)) handleSelection();
    });
    document.addEventListener("touchend", handleSelection);
    selBar.addEventListener("mousedown", function (e) { e.preventDefault(); });
    selBar.querySelector("[data-ed-star]").addEventListener("click", starSelection);
    selBar.querySelectorAll("[data-ed-color]").forEach(function (button) {
      button.addEventListener("click", function () { highlightSelection(button.dataset.edColor); });
    });
    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented || e.isComposing || document.querySelector("dialog[open], .diagram-lb.is-open")) return;
      if (e.target.closest("#library-panel")) return;
      if (pendingAnchor && e.key === "Escape") {
        e.preventDefault();
        cancelComposer();
        return;
      }
      if (e.key === "Escape" && !preview.hidden) { hidePreview(); return; }
      if (notes.contains(e.target) && e.key !== "Escape") {
        if ((e.metaKey || e.ctrlKey) && e.altKey && e.key.toLowerCase() === "m") {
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
      if ((e.metaKey || e.ctrlKey) && e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        var capM = captureSelectionAnchor();
        if (capM) openComposer(capM);
        else setDock(notes);
        return;
      }
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      var k = (e.key || "").toLowerCase();
      if (!e.shiftKey && /^[1-5]$/.test(k)) {
        if (selBar.hidden && !captureSelectionAnchor()) return;
        e.preventDefault();
        highlightSelection(COLORS[Number(k) - 1]);
        return;
      }
      if (k === "n") {
        var capN = captureSelectionAnchor();
        if (!capN) return;
        e.preventDefault();
        openComposer(capN);
      } else if (!selBar.hidden && k === "c") {
        e.preventDefault();
        copyCurrentSelection();
      }
    });
    document.addEventListener("keyup", function (e) {
      if (e.key === "Escape" || (isEditableTarget(e.target) && !e.target.closest(".en-rich")) || selBar.contains(e.target)) return;
      handleSelection();
    });

    selBar.querySelector("[data-ed-copy-sel]").addEventListener("mousedown", function (e) {
      e.preventDefault();
      copyCurrentSelection();
    });
    selBar.querySelector("[data-ed-start-comment]").addEventListener("click", function () {
      openComposer(captureSelectionAnchor() || selectedAnchor && {
        anchor: selectedAnchor, rect: selBar.getBoundingClientRect()
      });
    });
    composer.querySelector("[data-ed-cancel]").addEventListener("click", cancelComposer);
    composer.querySelector("[data-ed-submit]").addEventListener("click", submitNewThread);
    composer.addEventListener("keydown", function (e) {
      if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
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
      leftBtn.title = open ? "收起左侧目录" : "展开左侧目录";
      leftBtn.setAttribute("aria-label", leftBtn.title);
      restoreReading(point);
    }
    refreshDirectory();
    prefs.onRefresh(refreshDirectory);
    [indexBtn, leftBtn].forEach(function (button) {
      button.addEventListener("click", function () { chooseDirectory(directory.hidden); });
    });
    document.addEventListener("click", function (event) {
      if (!document.body.classList.contains("ed-toc-overlay")) return;
      if (event.target.closest(".pe-reading, #directory a[href]")) setDirectory(false);
    });
    if (triggerBtn) {
      triggerBtn.addEventListener("click", function () {
        if (!drawer.hidden) closeDrawer();
        else openDrawer();
      });
    }
    drawer.querySelector("[data-ed-close]").addEventListener("click", closeDrawer);
    if (noteBtn) noteBtn.addEventListener("click", function () { setDock(notes.hidden ? notes : null); });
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
      if (!mark || !window.getSelection().isCollapsed) return;
      e.preventDefault();
      var id = mark.getAttribute("data-comment-id");
      if (id) openDrawer(id, mark);
    });

    notes.addEventListener("click", function (e) {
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
        setAuthor(drawerAuthor.value);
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
        if (!delBtn.hasAttribute("data-ed-confirm")) {
          cancelDelete();
          delBtn.setAttribute("data-ed-confirm", "");
          delBtn.textContent = "确认";
          return;
        }
        commitEdit({ action: "delete", id: delBtn.dataset.edDelete });
        renderDrawer();
      }
    }

    var library = session ? mountLibrary() : null;
    [listEl, notes, library?.list].filter(Boolean).forEach(function (container) {
      container.addEventListener("click", handleThreadAction);
      container.addEventListener("keydown", function (e) {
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

    // Initial render
    renderDrawer();
    mountExport();
    // Reconcile changes made through a favorite in another tab or preview port.
    var refreshId = 0;
    async function refreshThreads() {
      if (!session || isDirty || saving || document.hidden) return;
      var id = ++refreshId, before = state;
      try {
        var response = await post("/threads", {});
        if (!response.ok) return;
        var fresh = await response.json();
        if (id !== refreshId || before !== state || isDirty || saving || !fresh.threads) return;
        if (fresh.updatedAt !== state.updatedAt || fresh.threads.length !== state.threads.length) {
          var ids = new Set(state.threads.concat(fresh.threads).map(t => t.id));
          state = fresh;
          undoStack.length = redoStack.length = 0;
          ids.forEach(key => notebook?.refreshThread(key));
          renderDrawer();
        }
        library?.refresh();
      } catch (_) {}
    }
    window.addEventListener("focus", refreshThreads);
    document.addEventListener("visibilitychange", refreshThreads);
    window.addEventListener("pageshow", e => { if (e.persisted) refreshThreads(); });
    rememberReading();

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
    document.addEventListener("DOMContentLoaded", initEditorialComments);
  } else {
    initEditorialComments();
  }
})(window);

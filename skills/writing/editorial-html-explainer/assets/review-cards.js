// Review-mode controller for editorial HTML pages.
// Copy this whole file into a <script> at the end of <body>, after the items JSON
// and the `#embedded-state` JSON, and after the page defines its own card markup.
//
// Required markup ids (override any of them through opts.ids):
//   #progress-count #progress-bar #only-pending #apply-rec
//   #copy-md #export-json #save-page #reset-all #summary-preview #save-feedback
//
// Page supplies three things:
//   1. a JSON block with id="items-data": [{id, group, prio, title, page, rec, ...}]
//   2. a JSON block with id="embedded-state": {"decisions":{}}
//   3. card(item, decision, note) -> HTML for one <article class="review-card" id="…" data-decision="…">
//      containing `input[type=radio][name=decision-<id>]` (one per state) and
//      `textarea[data-field="note"]` or ReviewAmendment.fields(item, note) within [data-item-form].
(function (global) {
  var STATES = {
    pending: "待审",
    approve: "采纳",
    amend: "采纳·需调整",
    reject: "不改",
    hold: "待确认",
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function initReview(opts) {
    var defaults = {
      items: "#items-data",
      embedded: "#embedded-state",
      storeKey: "review-decisions-v1",
      states: STATES,
      mounts: {},
      card: null,
      amendment: null,
      paper: "",
      exportName: "review-decisions.json",
      downloadName: "review-approved.html",
      ids: {
        progressCount: "progress-count",
        progressBar: "progress-bar",
        onlyPending: "only-pending",
        applyRec: "apply-rec",
        copyMd: "copy-md",
        exportJson: "export-json",
        savePage: "save-page",
        resetAll: "reset-all",
        summary: "summary-preview",
        feedback: "save-feedback",
      },
    };
    var o = Object.assign({}, defaults, opts || {});
    o.ids = Object.assign({}, defaults.ids, (opts && opts.ids) || {});

    var items = o.itemsNode || JSON.parse(document.querySelector(o.items).textContent);
    var itemsById = new Map(items.map(function (item) { return [item.id, item]; }));
    var embeddedNode = document.querySelector(o.embedded);
    var embedded = embeddedNode ? JSON.parse(embeddedNode.textContent || "{}") : {};
    var state = embedded.decisions || {};

    try {
      var local = JSON.parse(localStorage.getItem(o.storeKey) || "null");
      if (local && local.decisions) state = Object.assign({}, state, local.decisions);
    } catch (e) {}

    var el = function (id) {
      return id ? document.getElementById(id) : null;
    };
    var cardEl = function (id) {
      return document.getElementById(id);
    };
    var decisionOf = function (id) {
      var d = state[id] || {};
      return d.decision || "pending";
    };
    var labelOf = function (d) {
      return o.states[d] || d;
    };

    // Render
    for (var group in o.mounts) {
      var mount = document.querySelector(o.mounts[group]);
      if (!mount || !o.card) continue;
      mount.innerHTML = items
        .filter(function (i) {
          return i.group === group;
        })
        .map(function (i) {
          return o.card(i, decisionOf(i.id), (state[i.id] || {}).note);
        })
        .join("");
    }

    function paint(id) {
      var node = cardEl(id);
      if (!node) return;
      node.dataset.decision = decisionOf(id);
      node.classList.toggle("is-done", decisionOf(id) !== "pending");
      var status = node.querySelector("[data-item-status]");
      if (status) status.textContent = labelOf(decisionOf(id));
      o.amendment?.paint(node, itemsById.get(id), state[id] || {});
    }

    function doneCount() {
      return items.filter(function (i) {
        return decisionOf(i.id) !== "pending";
      }).length;
    }

    function summaryMd() {
      return (
        "# " +
        (o.paper || "审批") +
        "（" +
        doneCount() +
        "/" +
        items.length +
        " 已决）\n\n" +
        "| ID | 页/位置 | 优先级 | 条目 | 决定 | 备注 |\n| --- | --- | --- | --- | --- | --- |\n" +
        items
          .map(function (i) {
            var d = state[i.id] || {};
            return (
              "| " +
              i.id +
              " | " +
              (i.page != null ? "p." + i.page : "") +
              " | " +
              (i.prio || "") +
              " | " +
              i.title +
              " | " +
              labelOf(decisionOf(i.id)) +
              " | " +
              String(d.note || "").replace(/\|/g, "\\|") +
              " |"
            );
          })
          .join("\n") +
        "\n" + (o.amendment?.markdown(items, state) || "")
      );
    }

    function persist() {
      try {
        localStorage.setItem(o.storeKey, JSON.stringify({ decisions: state, savedAt: new Date().toISOString() }));
      } catch (e) {}
    }

    function refresh() {
      var count = el(o.ids.progressCount);
      if (count) count.textContent = doneCount();
      var bar = el(o.ids.progressBar);
      if (bar) {
        var fill = bar.querySelector("span") || bar;
        fill.style.width = Math.round((doneCount() / items.length) * 100) + "%";
      }
      var summary = el(o.ids.summary);
      if (summary) summary.textContent = summaryMd();
      var only = el(o.ids.onlyPending)?.checked;
      items.forEach(function (item) {
        var node = cardEl(item.id);
        if (node) node.hidden = !!only && decisionOf(item.id) !== "pending";
      });
    }

    document.addEventListener("change", function (e) {
      var t = e.target;
      if (o.amendment && t?.matches("select[data-amend-patch]")) {
        var editorForm = t.closest("[data-item-form]");
        if (editorForm) paint(editorForm.getAttribute("data-item-form"));
        return;
      }
      if (!t || t.type !== "radio" || !t.name || t.name.indexOf("decision-") !== 0) return;
      var id = t.name.slice("decision-".length);
      state[id] = Object.assign({}, state[id] || {}, { decision: t.value });
      var pendingBox = el(o.ids.onlyPending);
      if (t.value === "amend" && pendingBox && cardEl(id)?.querySelector("[data-amend-editor]"))
        pendingBox.checked = false;
      paint(id);
      persist();
      refresh();
    });

    document.addEventListener("input", function (e) {
      var t = e.target;
      var field = t?.getAttribute("data-field");
      if (field !== "note" && field !== "adjusted") return;
      var form = t.closest("[data-item-form]");
      if (!form) return;
      var id = form.getAttribute("data-item-form");
      if (field === "adjusted") {
        if (!o.amendment || decisionOf(id) !== "amend") return;
        state[id] = o.amendment.update(cardEl(id), itemsById.get(id), state[id], t.value);
        paint(id);
      } else {
        state[id] = Object.assign({}, state[id] || {}, { note: t.value });
      }
      persist();
      refresh();
    });

    var applyBtn = el(o.ids.applyRec);
    if (applyBtn)
      applyBtn.addEventListener("click", function () {
        items.forEach(function (i) {
          if (decisionOf(i.id) === "pending") {
            state[i.id] = Object.assign({}, state[i.id] || {}, { decision: i.rec || "approve" });
            var node = cardEl(i.id);
            if (node) {
              var radio = node.querySelector('input[type="radio"][value="' + decisionOf(i.id) + '"]');
              if (radio) radio.checked = true;
            }
          }
          paint(i.id);
        });
        persist();
        refresh();
      });

    var pendingBox = el(o.ids.onlyPending);
    if (pendingBox)
      pendingBox.addEventListener("change", refresh);

    var copyBtn = el(o.ids.copyMd);
    if (copyBtn)
      copyBtn.addEventListener("click", function () {
        var fb = el(o.ids.feedback);
        navigator.clipboard.writeText(summaryMd()).then(
          function () {
            if (fb) fb.textContent = "已复制 " + items.length + " 项审批 Markdown。";
          },
          function () {
            if (fb) fb.textContent = "复制被浏览器拒绝，请用「导出 JSON」或手工选中摘要。";
          }
        );
      });

    // Download helpers (also the fallback when the page cannot publish itself).
    function download(name, text, type) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
    }

    var exportBtn = el(o.ids.exportJson);
    if (exportBtn)
      exportBtn.addEventListener("click", function () {
        download(
          o.exportName,
          JSON.stringify(
            {
              paper: o.paper,
              savedAt: new Date().toISOString(),
              items: items.map(function (i) {
                return {
                  id: i.id,
                  page: i.page,
                  prio: i.prio,
                  title: i.title,
                  decision: decisionOf(i.id),
                  note: (state[i.id] || {}).note || "",
                  adjustments: o.amendment?.changes(i, state[i.id] || {}),
                };
              }),
            },
            null,
            2
          ),
          "application/json"
        );
      });

    function documentWithState() {
      var clone = document.documentElement.cloneNode(true);
      if (o.amendment) {
        Object.values(o.mounts).forEach(function (selector) {
          clone.querySelector(selector)?.replaceChildren();
        });
      }
      var node = clone.querySelector(o.embedded);
      if (node)
        node.textContent = JSON.stringify({ decisions: state, savedAt: new Date().toISOString() }).replace(/</g, "\\u003c");
      return "<!doctype html>\n" + clone.outerHTML;
    }

    var saveBtn = el(o.ids.savePage);
    if (saveBtn)
      saveBtn.addEventListener("click", function () {
        var fb = el(o.ids.feedback);
        persist();
        var html = documentWithState();
        var artifact = global.claude && global.claude.use ? global.claude.use("artifact") : null;
        Promise.resolve(artifact).then(
          function (a) {
            if (!a || typeof a.publish !== "function") {
              download(o.downloadName, html, "text/html");
              if (fb) fb.textContent = "已下载带审批的 HTML（本页没有直连保存能力）。";
              return;
            }
            return a.publish(html).then(
              function (res) {
                if (fb) fb.textContent = "已保存为页面新版本 v" + ((res && res.version) || "?") + "。";
              },
              function (e) {
                if (fb) fb.textContent = "保存失败：" + ((e && e.message) || e);
              }
            );
          },
          function () {
            download(o.downloadName, html, "text/html");
            if (fb) fb.textContent = "已下载带审批的 HTML。";
          }
        );
      });

    var resetBtn = el(o.ids.resetAll);
    if (resetBtn)
      resetBtn.addEventListener("click", function () {
        var details = o.amendment ? "决定、调整稿与备注" : "决定与备注";
        if (!confirm("清空全部 " + items.length + " 项的" + details + "？")) return;
        state = {};
        persist();
        items.forEach(function (i) {
          var node = cardEl(i.id);
          if (!node) return;
          var rad = node.querySelector('input[type="radio"][value="pending"]');
          if (rad) rad.checked = true;
          var note = node.querySelector('[data-field="note"]');
          if (note) note.value = "";
          paint(i.id);
        });
        refresh();
      });

    // Paint before anything optional runs, so a missing browser API cannot blank the page.
    items.forEach(function (i) {
      paint(i.id);
    });
    refresh();

    return {
      items: items,
      state: state,
      summary: summaryMd,
      refresh: refresh,
      esc: esc,
    };
  }

  global.initReview = initReview;
  global.reviewEsc = esc;
})(window);

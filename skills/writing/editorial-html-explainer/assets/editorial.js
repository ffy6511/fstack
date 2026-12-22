(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const mediaDark = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  // Each review server uses a new port. Only display choices cross that boundary.
  const localPreview = location.protocol === "http:" && location.hostname === "127.0.0.1" &&
    /^\/editorial\/[a-f0-9]{48}\//.test(location.pathname);
  const PRESETS = new Set(["minimal", "claude", "nature"]);
  const ratio = value => /^0\.\d+$/.test(value) && Number(value) > 0 && Number(value) < 1;
  const choices = new Map([
    ["ed-preset-v1", value => PRESETS.has(value)],
    ["ed-theme-v1", value => value === "light" || value === "dark"],
    ["ed-dock-position-v1", value => value === "right" || value === "bottom"],
    ["ed-dock-ratio-v1", ratio],
    ["ed-dock-height-v1", ratio]
  ]);
  function shareChoice(key, value) {
    try {
      document.cookie = key + "=" + value + "; Path=/editorial/; Max-Age=31536000; SameSite=Strict";
    } catch (_) {}
  }
  const prefs = window.editorialPreferences = {
    get(key) {
      const valid = choices.get(key);
      if (!valid) return null;
      if (localPreview) {
        try {
          const entry = document.cookie.split(/;\s*/).find(item => item.startsWith(key + "="));
          const value = entry?.slice(key.length + 1);
          if (valid(value)) return value;
        } catch (_) {}
      }
      try {
        const value = localStorage.getItem(key);
        if (valid(value)) {
          if (localPreview) shareChoice(key, value);
          return value;
        }
      } catch (_) {}
      return null;
    },
    set(key, value) {
      if (!choices.get(key)?.(value)) return;
      if (localPreview) shareChoice(key, value);
      try { localStorage.setItem(key, value); } catch (_) {}
    },
    onRefresh(refresh) {
      window.addEventListener("pageshow", refresh);
      window.addEventListener("focus", refresh);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) refresh();
      });
    }
  };

  // 1. Highlight.js (ordinary code blocks only; never touch pre.mermaid or .text-diff)
  function highlightCode() {
    $$("pre code[class*='language-']").forEach((el) => {
      if (!el.closest(".text-diff, .mermaid")) window.hljs?.highlightElement(el);
    });
  }
  if (document.readyState === "complete") highlightCode();
  else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", highlightCode, { once: true });
  else window.addEventListener("load", highlightCode, { once: true });

  // 2. Theme + 3 Presets (minimal / claude / nature) + Agentero host sync
  function syncActiveEqColor() {
    $$("[data-pe-eq]").forEach((box) => {
      const active = $(".equation button[aria-pressed='true']", box);
      const title = $(".pe-eq-drawer > div:not([hidden]) b", box);
      if (active && title) title.style.color = getComputedStyle(active).color;
    });
  }

  function applyPreset(name, persist) {
    const p = PRESETS.has(name) ? name : "minimal";
    root.style.removeProperty("--brand");
    root.style.removeProperty("--primary");
    root.dataset.preset = p;
    $$("[data-preset-btn]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-preset-btn") === p));
    });
    if (persist) prefs.set("ed-preset-v1", p);
    syncActiveEqColor();
  }
  function applyTheme(mode, persist) {
    const next = mode === "dark" ? "dark" : "light";
    const changed = root.dataset.theme !== next;
    root.dataset.theme = next;
    $$("[data-theme-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeMode === next));
    });
    if (persist) prefs.set("ed-theme-v1", root.dataset.theme);
    syncActiveEqColor();
    if (changed && document.readyState !== "loading") renderDiagrams();
  }

  let hostSynced = false;
  applyPreset(prefs.get("ed-preset-v1") || root.dataset.preset || "minimal", false);
  applyTheme(prefs.get("ed-theme-v1") || (mediaDark.matches ? "dark" : "light"), false);

  prefs.onRefresh(() => {
    if (hostSynced) return;
    const preset = prefs.get("ed-preset-v1");
    const mode = prefs.get("ed-theme-v1");
    if (preset && preset !== root.dataset.preset) applyPreset(preset, false);
    if (mode && mode !== root.dataset.theme) applyTheme(mode, false);
  });
  mediaDark.addEventListener("change", (e) => {
    if (!hostSynced && !prefs.get("ed-theme-v1")) applyTheme(e.matches ? "dark" : "light", false);
  });
  $$("[data-theme-mode]").forEach((btn) => {
    btn.addEventListener("click", () => applyTheme(btn.dataset.themeMode, true));
  });
  function topbarList(id) {
    const toggle = $("#" + id + "-toggle");
    const list = $("#" + id + "-list");
    const group = toggle.parentElement;
    function show(open) {
      if (open) list.querySelector("form.ed-export")?.reset();
      list.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
    }
    function close() {
      show(false);
      toggle.focus({ preventScroll: true });
    }
    toggle.addEventListener("click", () => show(list.hidden));
    const dismiss = (e) => { if (!group.contains(e.target)) show(false); };
    document.addEventListener("click", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !list.hidden) {
        e.preventDefault();
        close();
      }
    });
    return close;
  }
  const closePresets = topbarList("preset");
  topbarList("settings");
  $$("[data-preset-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyPreset(btn.dataset.presetBtn, true);
      closePresets();
    });
  });

  // Agentero host bridge (when opened inside Agentero's sandboxed HTML preview)
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || !e.data || e.data.type !== "agentero:theme") return;
    hostSynced = true;
    if (e.data.theme === "dark" || e.data.theme === "light") applyTheme(e.data.theme, false);
    if (typeof e.data.uiTheme === "string") {
      const mapped = e.data.uiTheme.includes("claude")
        ? "claude"
        : e.data.uiTheme.includes("nature")
          ? "nature"
          : "minimal";
      applyPreset(mapped, false);
    }
    const vars = e.data.vars;
    if (vars && typeof vars === "object") {
      if (typeof vars["--brand"] === "string" && vars["--brand"]) root.style.setProperty("--brand", vars["--brand"]);
      if (typeof vars["--primary"] === "string" && vars["--primary"]) root.style.setProperty("--primary", vars["--primary"]);
    }
    syncActiveEqColor();
  });
  if (window.parent !== window) {
    window.parent.postMessage({ type: "agentero:theme-request" }, "*");
  }

  // 3. Only figure previews use a modal. The TOC shares the annotation dock.
  const nav = $("#directory nav");
  $$("dialog").forEach((d) => {
    const closeBtn = $(".dismiss", d);
    if (closeBtn) closeBtn.addEventListener("click", () => d.close());
    d.addEventListener("click", (e) => {
      const r = d.getBoundingClientRect();
      if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) {
        d.close();
      }
    });
  });

  // 4. Reading progress bar & scroll-spy TOC
  const progress = $("#progress");
  const sections = $$("main > section[id]");
  let activeSec = null, activeArt = null;
  function track() {
    if (progress) {
      const maxScroll = Math.max(1, root.scrollHeight - innerHeight);
      progress.style.transform = "scaleX(" + Math.min(1, Math.max(0, scrollY / maxScroll)) + ")";
    }
    if (!sections.length) return;
    const marker = Math.min(190, innerHeight * 0.3);
    const atEnd = scrollY + innerHeight >= root.scrollHeight - 3;
    const s = atEnd ? sections[sections.length - 1]
      : sections.filter((el) => el.getBoundingClientRect().top < marker).pop() || sections[0];
    const secArts = $$("article[id]", s);
    const a = atEnd ? secArts[secArts.length - 1] || null
      : secArts.filter((el) => el.getBoundingClientRect().top < marker).pop() || null;
    if (activeSec === s && activeArt === a) return;
    activeSec = s;
    activeArt = a;
    $$("#directory nav a").forEach((link) => {
      const hash = link.hash.slice(1);
      const on = hash === s.id || (a && hash === a.id);
      if (on) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
      if (nav && link.parentElement && link.parentElement.parentElement === nav) {
        link.parentElement.classList.toggle("current", on);
      }
    });
  }
  addEventListener("scroll", track, { passive: true });
  addEventListener("resize", track);
  new ResizeObserver(track).observe($("main"));
  track();

  // 5. Scroll-reveal & stroke-ink helpers
  const ease = "cubic-bezier(.18, .86, .22, 1)";
  function motion(el, frames, duration, delay) {
    if (reduced.matches || !el.animate) return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(frames, { duration: duration || 700, delay: delay || 0, easing: ease, fill: "backwards" });
  }
  function playReveal(container) {
    $$("[data-pe-ink]", container).forEach((path, idx) => {
      const delay = Number(path.getAttribute("data-pe-ink")) || idx * 80;
      path.setAttribute("pathLength", "1");
      motion(path, [{ strokeDasharray: "1", strokeDashoffset: 1 }, { strokeDasharray: "1", strokeDashoffset: 0 }], 850, delay);
    });
    $$(".bars b", container).forEach((bar, idx) => {
      motion(bar, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 800, idx * 105);
    });
  }
  $$("[data-pe-reveal]").forEach((el) => {
    const replay = $(".replay", el);
    if (replay) replay.addEventListener("click", () => playReveal(el));
    if ("IntersectionObserver" in window) {
      const ob = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { playReveal(el); ob.disconnect(); }
      }, { threshold: 0.18 });
      ob.observe(el);
    }
  });

  // 6. Steppers, Equation Inspectors, Tabs
  $$("[data-pe-stepper]").forEach((stepper) => {
    const tabs = $$("[data-step]", stepper), panels = $$("[data-step-panel]", stepper);
    const prev = $("[data-step-prev]", stepper), next = $("[data-step-next]", stepper), counter = $("[data-step-counter]", stepper);
    if (!panels.length) return;
    let idx = 0;
    function show(n) {
      idx = Math.max(0, Math.min(panels.length - 1, n));
      tabs.forEach((b, i) => b.setAttribute("aria-pressed", String(i === idx)));
      panels.forEach((p, i) => { p.hidden = i !== idx; });
      if (prev) prev.disabled = idx === 0;
      if (next) next.disabled = idx === panels.length - 1;
      if (counter) counter.textContent = idx + 1 + " / " + panels.length;
    }
    tabs.forEach((b) => b.addEventListener("click", () => show(Number(b.getAttribute("data-step")))));
    if (prev) prev.addEventListener("click", () => show(idx - 1));
    if (next) next.addEventListener("click", () => show(idx + 1));
    show(0);
  });

  $$("[data-pe-eq]").forEach((card) => {
    const terms = $$("[data-eq-term]", card), details = $$("[data-eq-detail]", card);
    function select(btn) {
      const key = btn.getAttribute("data-eq-term");
      terms.forEach((t) => t.setAttribute("aria-pressed", String(t === btn)));
      details.forEach((d) => {
        const on = d.getAttribute("data-eq-detail") === key;
        d.hidden = !on;
        if (on) {
          const title = $("b", d);
          if (title) title.style.color = getComputedStyle(btn).color;
        }
      });
    }
    terms.forEach((btn) => btn.addEventListener("click", () => select(btn)));
    const initial = terms.find((t) => t.getAttribute("aria-pressed") === "true") || terms[0];
    if (initial) select(initial);
  });

  $$("[data-pe-tabs]").forEach((group) => {
    const btns = $$("[data-tab]", group), panels = $$("[data-tab-panel]", group);
    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-tab");
        btns.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        panels.forEach((p) => { p.hidden = p.getAttribute("data-tab-panel") !== key; });
      });
    });
  });

  // 7. Figure Lightbox & Glossary Tooltip & Copy
  const lightbox = $("#lightbox");
  if (lightbox) {
    const lbTitle = $("#lightbox-title", lightbox), lbArea = $(".zoom-area", lightbox), lbNotes = $(".notes", lightbox);
    function openFigure(trigger) {
      const fig = trigger.closest("[data-pe-figure]") || trigger.closest("figure");
      const media = $("img, svg", trigger);
      if (!media || !lbArea) return;
      lbArea.replaceChildren();
      const clone = media.cloneNode(true);
      clone.removeAttribute("id");
      lbArea.append(clone);
      if (lbTitle) lbTitle.textContent = trigger.getAttribute("data-caption") || media.getAttribute("alt") || "";
      if (lbNotes) {
        const srcNotes = fig ? $(".notes", fig) : null;
        lbNotes.innerHTML = srcNotes ? srcNotes.innerHTML : "";
        lbNotes.hidden = !srcNotes;
      }
      lightbox.showModal();
    }
    $$("[data-pe-zoom]").forEach((trigger) => {
      trigger.addEventListener("click", () => openFigure(trigger));
      const fig = trigger.closest("[data-pe-figure]") || trigger.closest("figure");
      const btn = fig ? $("[data-pe-zoom-btn]", fig) : null;
      if (btn) btn.addEventListener("click", () => openFigure(trigger));
    });
  }

  const tip = $("#tooltip");
  if (tip) {
    const terms = $$(".pe-term[data-tip]");
    function hideTip() { tip.hidden = true; terms.forEach((b) => b.setAttribute("aria-expanded", "false")); }
    terms.forEach((b) => {
      function show() {
        hideTip();
        b.setAttribute("aria-expanded", "true");
        tip.hidden = false;
        tip.textContent = b.getAttribute("data-tip") || "";
        const r = b.getBoundingClientRect();
        tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + "px";
        tip.style.top = (r.top > tip.offsetHeight + 14 ? r.top - tip.offsetHeight - 8 : r.bottom + 8) + "px";
      }
      b.addEventListener("mouseenter", show);
      b.addEventListener("focus", show);
      b.addEventListener("click", show);
      b.addEventListener("mouseleave", hideTip);
      b.addEventListener("blur", hideTip);
      b.setAttribute("aria-describedby", "tooltip");
    });
    addEventListener("scroll", () => { if (!tip.hidden) hideTip(); }, { passive: true });
    addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
  }

  $$("[data-pe-copy]").forEach((btn) => {
    let timer;
    const orig = btn.textContent;
    btn.addEventListener("click", async () => {
      const sel = btn.getAttribute("data-pe-copy");
      const target = sel ? $(sel) : $("#bib");
      if (!target) return;
      let copied = false;
      try { await navigator.clipboard.writeText(target.textContent || ""); copied = true; }
      catch (_) {
        const range = document.createRange(), selObj = getSelection();
        if (selObj) {
          range.selectNodeContents(target);
          selObj.removeAllRanges();
          selObj.addRange(range);
          try { copied = document.execCommand("copy"); } catch (_) {}
          if (copied) selObj.removeAllRanges();
        }
      }
      btn.textContent = copied ? "已复制" : "已选中，请手动复制";
      clearTimeout(timer);
      timer = setTimeout(() => { btn.textContent = orig; }, 2100);
    });
  });

  // 8. Mermaid click-to-zoom lightbox
  (function () {
    const MIN = 0.25, MAX = 4, STEP = 0.25;
    const icon = (d) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const I = {
      minus: icon('<circle cx="11" cy="11" r="8"/><path d="M8 11h6"/><path d="m21 21-4.3-4.3"/>'),
      plus: icon('<circle cx="11" cy="11" r="8"/><path d="M11 8v6"/><path d="M8 11h6"/><path d="m21 21-4.3-4.3"/>'),
      reset: icon('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'),
      x: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    };
    let scale = 1, lastFocus = null, lb, card, pct, btnOut, btnIn, btnReset;
    function setScale(next) {
      scale = Math.min(MAX, Math.max(MIN, next));
      card.style.width = `${100 * scale}%`;
      pct.textContent = `${Math.round(scale * 100)}%`;
      btnOut.disabled = scale <= MIN;
      btnIn.disabled = scale >= MAX;
      btnReset.disabled = scale === 1;
    }
    function close() {
      lb.classList.remove("is-open");
      document.body.style.overflow = "";
      setScale(1);
      lastFocus?.focus();
    }
    function open(svgHtml) {
      lastFocus = document.activeElement;
      card.innerHTML = svgHtml;
      setScale(1);
      lb.classList.add("is-open");
      document.body.style.overflow = "hidden";
      lb.querySelector("[data-close]").focus();
    }
    function mountLightbox() {
      lb = document.createElement("div");
      lb.className = "diagram-lb";
      lb.setAttribute("role", "dialog");
      lb.setAttribute("aria-modal", "true");
      lb.setAttribute("aria-label", "放大查看图");
      lb.innerHTML = `
        <div class="diagram-lb-bar">
          <div class="group">
            <button type="button" class="diagram-lb-btn" data-zoom-out aria-label="缩小" title="缩小">${I.minus}</button>
            <span class="diagram-lb-pct" aria-live="polite">100%</span>
            <button type="button" class="diagram-lb-btn" data-zoom-in aria-label="放大" title="放大">${I.plus}</button>
            <button type="button" class="diagram-lb-btn" data-reset aria-label="重置缩放" title="重置缩放">${I.reset}</button>
          </div>
          <button type="button" class="diagram-lb-btn" data-close aria-label="关闭" title="关闭">${I.x}</button>
        </div>
        <div class="diagram-lb-stage" data-stage>
          <div class="diagram-lb-pad" data-stage>
            <div class="diagram-lb-card" data-card></div>
          </div>
          <div class="diagram-lb-hint">滚动查看 · Esc 关闭 · +/- 缩放</div>
        </div>`;
      document.body.appendChild(lb);
      card = lb.querySelector("[data-card]");
      pct = lb.querySelector(".diagram-lb-pct");
      btnOut = lb.querySelector("[data-zoom-out]");
      btnIn = lb.querySelector("[data-zoom-in]");
      btnReset = lb.querySelector("[data-reset]");
      lb.querySelector("[data-close]").addEventListener("click", close);
      btnOut.addEventListener("click", () => setScale(scale - STEP));
      btnIn.addEventListener("click", () => setScale(scale + STEP));
      btnReset.addEventListener("click", () => setScale(1));
      lb.querySelectorAll("[data-stage]").forEach((el) => {
        el.addEventListener("click", (e) => { if (e.target === el) close(); });
      });
      window.addEventListener("keydown", (e) => {
        if (!lb.classList.contains("is-open")) return;
        if (e.key === "Escape") { e.preventDefault(); close(); }
        else if (e.key === "+" || e.key === "=") { e.preventDefault(); setScale(scale + STEP); }
        else if (e.key === "-" || e.key === "_") { e.preventDefault(); setScale(scale - STEP); }
        else if (e.key === "0") { e.preventDefault(); setScale(1); }
      });
    }
    window.__bindMermaidLightbox = function () {
      if (!lb) mountLightbox();
      document.querySelectorAll(".mermaid").forEach((node) => {
        node.setAttribute("title", "点击放大查看");
        node.setAttribute("role", "button");
        node.tabIndex = 0;
        if (node.dataset.zoomBound) return;
        node.dataset.zoomBound = "1";
        const show = () => {
          const svg = node.querySelector("svg");
          if (svg) open(svg.outerHTML);
        };
        node.addEventListener("click", show);
        node.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); }
        });
      });
    };
  })();

  async function renderDiagrams() {
    const diagrams = $$("pre.mermaid");
    if (!diagrams.length) return;
    const theme = root.dataset.theme;
    const template = $("template#diagram-" + theme);
    if (diagrams.length === 1 && template) {
      diagrams[0].replaceChildren(template.content.cloneNode(true));
      diagrams[0].dataset.processed = "true";
    } else {
      try {
        const { default: mermaid } = await import("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs");
        if (theme !== root.dataset.theme) return;
        mermaid.initialize({
          startOnLoad: false, theme: theme === "dark" ? "dark" : "neutral",
          securityLevel: "loose", flowchart: { curve: "basis", padding: 12 }
        });
        for (const el of diagrams) {
          if (theme !== root.dataset.theme) return;
          el.dataset.mermaidSrc ||= el.textContent;
          el.removeAttribute("data-processed");
          el.textContent = el.dataset.mermaidSrc;
          try { await mermaid.run({ nodes: [el] }); }
          catch (err) { console.error("Mermaid render failed", err); }
        }
      } catch (err) { console.error("Mermaid initialization failed", err); }
    }
    window.__bindMermaidLightbox();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderDiagrams, { once: true });
  } else renderDiagrams();
})();

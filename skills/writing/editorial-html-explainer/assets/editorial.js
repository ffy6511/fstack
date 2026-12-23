(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const mediaDark = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  // Only structural headings belong in the outline. Ignore titles inside cards.
  function outlineTitle(target) {
    const heading = target.matches("h3") ? target :
      $(":scope > h1, :scope > h2, :scope > .pe-hero h1", target) ||
      (target.matches("article") && $(":scope > h3, :scope > h4", target));
    const label = heading || $(":scope > .label > span:first-child, :scope.pe-tldr > b, :scope > .pe-stepper .head > span", target);
    if (!label) return target.getAttribute("aria-label")?.trim() || "";
    const copy = label.cloneNode(true);
    $$("[aria-hidden=true], [hidden], .fig", copy).forEach(el => el.remove());
    const prefix = copy.firstElementChild;
    if (prefix?.matches("i, em") && (!heading || /^\d+$/.test(prefix.textContent.trim()))) prefix.remove();
    if (copy.matches(".track-title")) $("span", copy)?.append(" · ");
    return copy.textContent.replace(/\s+/g, " ").trim();
  }

  function directoryLink(target, title, fallbackId, number) {
    if (!target.id) {
      let id = fallbackId;
      for (let n = 2; document.getElementById(id); n++) id = fallbackId + "-" + n;
      target.id = id;
    }
    const link = document.createElement("a");
    link.setAttribute("href", "#" + target.id);
    if (number) {
      const index = document.createElement("em");
      index.textContent = String(number).padStart(2, "0");
      link.append(index);
    }
    link.append(title);
    return link;
  }

  function buildDirectory(nav) {
    return $$("main > section").map((section, i) => {
      const group = document.createElement("div");
      const title = outlineTitle(section) || "第 " + (i + 1) + " 节";
      const link = directoryLink(section, title, "section-" + (i + 1), i + 1);
      group.append(link);
      const sub = document.createElement("div");
      sub.className = "sub";
      const children = [];
      for (const target of $$(":scope > article, :scope > h3", section)) {
        const caption = outlineTitle(target);
        if (!caption) continue;
        const child = directoryLink(target, caption, section.id + "-sub-" + (children.length + 1));
        sub.append(child);
        children.push({ target, link: child });
      }
      if (children.length) group.append(sub);
      nav.append(group);
      return { target: section, group, link, children };
    });
  }

  function mountReader() {
    const source = $(".pe-reading");
    source.insertAdjacentHTML("beforebegin", `
      <svg class="pe-symbols" data-editorial-ui width="0" height="0" aria-hidden="true">
        <defs>
          <symbol id="refresh" viewBox="0 0 24 24"><path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/></symbol>
          <symbol id="next" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></symbol>
          <symbol id="close" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></symbol>
          <symbol id="zoom" viewBox="0 0 24 24"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/></symbol>
        </defs>
      </svg>

      <header class="pe-topbar" data-editorial-ui>
        <div class="mast">
          <a href="#sec-overview" class="brand">
            <svg viewBox="0 0 32 30" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
              <path d="M1 26 10 4M6 26 14 4M11 26 18 4M16 26 22 4 31 26M21 26l3-11 3 11"/>
            </svg>Editorial
          </a>
          <span class="product"></span>
          <div class="tools">
            <div class="preset-group">
              <button type="button" class="icon" id="preset-toggle" title="配色预设" aria-label="配色预设" aria-expanded="false" aria-controls="preset-list">
                <svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c2.1 0 2.6-1.8 1.5-3.1-1.3-1.6-.3-3.9 1.8-3.9H18c2 0 3-1.3 3-3 0-4.4-4-8-9-8Z"/><g fill="currentColor" stroke="none"><circle cx="7" cy="12" r="1.2"/><circle cx="9" cy="8" r="1.2"/><circle cx="13.5" cy="7" r="1.2"/><circle cx="17" cy="10" r="1.2"/></g></svg>
              </button>
              <div id="preset-list" role="group" aria-label="主题预设" hidden>
                <button type="button" data-preset-btn="minimal" aria-pressed="true" title="Minimal 极简蓝">
                  <span class="preset-dot"></span><span class="p-lbl">Minimal</span>
                </button>
                <button type="button" data-preset-btn="claude" aria-pressed="false" title="Claude 暖陶土">
                  <span class="preset-dot"></span><span class="p-lbl">Claude</span>
                </button>
                <button type="button" data-preset-btn="nature" aria-pressed="false" title="Nature 森林绿">
                  <span class="preset-dot"></span><span class="p-lbl">Nature</span>
                </button>
              </div>
            </div>
            <button type="button" class="icon" id="index-open" aria-controls="directory" aria-expanded="false" aria-label="目录" title="目录">
              <svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5"/></svg>
            </button>
            <button type="button" class="icon" id="comments-toggle" aria-controls="annotations" aria-expanded="false" aria-label="高亮与批注" title="高亮与批注">
              <svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="m15 3 6 6-10 10-6-6L15 3Zm-8 12-4 4 1 1h4l2-2M14 21h7"/></svg>
            </button>
            <button type="button" class="icon" id="notes-toggle" aria-controls="notes" aria-expanded="false" aria-label="全文笔记" title="全文笔记">
              <svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="3" width="16" height="18" rx="2"/><path d="M3 7h4M3 12h4M3 17h4M10 8h7M10 12h7M10 16h4"/></svg>
            </button>
            <div class="settings-group">
              <button type="button" class="icon" id="settings-toggle" title="设置" aria-label="设置" aria-expanded="false" aria-controls="settings-list">
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.39 8.94 19.73 9.93 22.19 10.20 22.19 13.80 19.73 14.07 19.39 15.06 18.93 16.00 20.48 17.94 17.94 20.48 16.00 18.93 15.06 19.39 14.07 19.73 13.80 22.19 10.20 22.19 9.93 19.73 8.94 19.39 8.00 18.93 6.06 20.48 3.52 17.94 5.07 16.00 4.61 15.06 4.27 14.07 1.81 13.80 1.81 10.20 4.27 9.93 4.61 8.94 5.07 8.00 3.52 6.06 6.06 3.52 8.00 5.07 8.94 4.61 9.93 4.27 10.20 1.81 13.80 1.81 14.07 4.27 15.06 4.61 16.00 5.07 17.94 3.52 20.48 6.06 18.93 8.00Z"/><circle cx="12" cy="12" r="3.3"/></svg>
              </button>
              <div id="settings-list" role="group" aria-label="阅读设置" hidden>
                <div class="setting-row" role="group" aria-label="侧栏布局">
                  <span>侧栏布局</span>
                  <div class="setting-choices">
                    <button type="button" data-dock-position="right" aria-pressed="true"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>右侧</button>
                    <button type="button" data-dock-position="bottom" aria-pressed="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/></svg>底部</button>
                  </div>
                </div>
                <div class="setting-row" role="group" aria-label="明暗主题">
                  <span>明暗主题</span>
                  <div class="setting-choices">
                    <button type="button" data-theme-mode="light" aria-pressed="true"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></svg>浅色</button>
                    <button type="button" data-theme-mode="dark" aria-pressed="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/></svg>深色</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="progress" class="pe-progress-bar"></div>
      </header>

      <button type="button" class="icon" id="left-toc-toggle" data-editorial-ui aria-controls="directory" aria-expanded="false" aria-label="展开左侧目录" title="展开左侧目录">
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path class="arrow" d="m14 9 3 3-3 3"/></svg>
      </button>
      <aside class="rail pe-toc" data-editorial-ui id="directory" aria-label="目录" hidden>
        <div class="railhead">目录<span></span></div>
        <nav aria-label="目录"></nav>
      </aside>

      <dialog id="lightbox" data-editorial-ui class="pe-lightbox" aria-label="图版放大预览">
        <div class="head">
          <span id="lightbox-title">图版放大预览</span>
          <button type="button" class="icon dismiss" aria-label="关闭"><svg class="ico"><use href="#close"/></svg></button>
        </div>
        <div class="zoom-area"></div>
        <div class="notes"></div>
      </dialog>

      <div id="tooltip" data-editorial-ui role="tooltip" hidden></div>
    `);
    $(".pe-topbar .product").textContent = source.dataset.title || document.title;
  }
  mountReader();
  const nav = $("#directory nav");
  const sections = buildDirectory(nav);
  $("#directory .railhead span").textContent = sections.length + " 节";
  if (sections.length) $(".pe-topbar .brand").hash = sections[0].target.id;

  // Each review server uses a new port. Only display choices cross that boundary.
  const localPreview = location.protocol === "http:" && location.hostname === "127.0.0.1" &&
    /^\/editorial\/[a-f0-9]{48}\//.test(location.pathname);
  const PRESETS = new Set(["minimal", "claude", "nature"]);
  const ratio = value => /^0\.\d+$/.test(value) && Number(value) > 0 && Number(value) < 1;
  const choices = new Map([
    ["ed-preset-v1", value => PRESETS.has(value)],
    ["ed-theme-v1", value => value === "light" || value === "dark"],
    ["ed-directory-v1", value => value === "open" || value === "closed"],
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

  // Shared reading sizes. Keep the article defaults in the stylesheet.
  function mountSizeControl(role, label, min, max, initial) {
    const key = "ed-" + role + "-size-v1";
    const property = "--ed-" + role + "-size";
    choices.set(key, value => /^\d+$/.test(value) && +value >= min && +value <= max);
    const row = document.createElement("div");
    row.className = "setting-row";
    row.dataset.fontSize = role;
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    row.innerHTML = `<span>${label}</span>
      <div class="setting-choices size-controls">
        <button type="button" aria-label="减小${label}">−</button>
        <button type="button" class="size-value" title="点击恢复默认值 ${initial} px" aria-label="恢复默认${label}" aria-live="polite"></button>
        <button type="button" aria-label="增大${label}">+</button>
      </div>`;
    $("#settings-list").append(row);
    const [decrease, value, increase] = $$("button", row);
    let current;
    function apply(size) {
      if (size === current) return;
      const restore = window.EditorialComments?.pinReadingPosition();
      current = size;
      if (size === initial) root.style.removeProperty(property);
      else root.style.setProperty(property, size + "px");
      value.textContent = size + " px";
      value.setAttribute("aria-label", label + " " + size + " 像素，点击恢复默认值 " + initial + " 像素");
      decrease.disabled = size <= min;
      increase.disabled = size >= max;
      restore?.();
    }
    function set(size) {
      prefs.set(key, String(size));
      apply(size);
    }
    decrease.addEventListener("click", () => set(current - 1));
    increase.addEventListener("click", () => set(current + 1));
    value.addEventListener("click", () => set(initial));
    const refresh = () => apply(Number(prefs.get(key)) || initial);
    refresh();
    prefs.onRefresh(refresh);
    window.addEventListener("storage", e => { if (e.key === key) refresh(); });
  }
  mountSizeControl("prose", "正文字号", 14, 24, parseFloat(getComputedStyle($("main")).fontSize));
  mountSizeControl("caption", "辅助说明字号", 12, 20, parseFloat(getComputedStyle(root).getPropertyValue("--ed-caption-size")));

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

  // 3. Figure previews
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
  let activeSec = null, activeArt = null;
  function revealEntry() {
    const item = (activeArt || activeSec)?.link;
    if (!item || !nav.clientHeight) return;
    const box = nav.getBoundingClientRect(), row = item.getBoundingClientRect();
    if (row.top < box.top || row.bottom > box.bottom) {
      nav.scrollTop += row.top - box.top - (box.height - row.height) / 2;
    }
  }
  new ResizeObserver(revealEntry).observe(nav);
  function track() {
    const maxScroll = Math.max(1, root.scrollHeight - innerHeight);
    progress.style.transform = "scaleX(" + Math.min(1, Math.max(0, scrollY / maxScroll)) + ")";
    if (!sections.length) return;
    const marker = Math.min(190, innerHeight * 0.3);
    const atEnd = scrollY >= maxScroll - 3 && maxScroll > 1;
    const inView = entry => atEnd || entry.target.getBoundingClientRect().top < marker;
    const section = sections.findLast(inView) || sections[0];
    const child = section.children.findLast(inView);
    if (activeSec === section && activeArt === child) return;
    activeSec?.group.classList.remove("current");
    activeSec?.link.removeAttribute("aria-current");
    activeArt?.link.removeAttribute("aria-current");
    activeSec = section;
    activeArt = child;
    section.group.classList.add("current");
    section.link.setAttribute("aria-current", "location");
    child?.link.setAttribute("aria-current", "location");
    revealEntry();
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

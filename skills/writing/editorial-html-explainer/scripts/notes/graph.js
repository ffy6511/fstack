import { destination, resolveArticle, splitTarget, readTargets } from "./library.js";

function element(tag, cls, value) {
  const el = document.createElement(tag);
  el.className = cls;
  if (value != null) el.textContent = value;
  return el;
}
function svg(tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name,value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}
function kindLabel(item) {
  return item.kind === "note" ? "全局笔记" : item.kind === "bookmark" ? "书签" : "文章";
}
function articleLink(a, label, href) {
  const link = element("a", "ed-graph-link", label || a.title);
  link.href = href || a.url;
  link.title = a.href || a.path;
  if (a.current && !href) link.setAttribute("aria-current", "page");
  return link;
}

function network(host, articles, all, state, post) {
  const descriptions = new Map();
  function describe(el, to, kind, id) {
    if (!kind) return;
    const key = to.url + kind;
    if (!descriptions.has(key)) descriptions.set(key, readTargets(post, to, kind));
    descriptions.get(key).then(items => {
      const target = items.find(item => item.id === id);
      const text = kind === "@" ? target?.anchor?.quote : target?.title;
      el.textContent = text ? (kind === "@" ? "批注 · " : "章节 · ") + text : "目标已失效 · " + id;
      el.title = el.textContent;
    }).catch(() => { el.textContent = "暂时无法读取目标"; });
  }
  const edges = [], missing = new Map();
  for (const from of all) {
    const occurrences = new Map();
    for (const indexed of from.outgoing || []) {
      // Older running preview servers retained the escape before a table alias.
      const raw = indexed.replace(/\\$/, "");
      const occurrence = occurrences.get(raw) || 0;
      occurrences.set(raw, occurrence + 1);
      const { name, kind, id } = splitTarget(raw);
      const to = resolveArticle(all, name);
      if (!to || (kind && (!id || to.kind !== "article"))) {
        if (!missing.has(from)) missing.set(from, new Set());
        missing.get(from).add(raw);
      } else if (to !== from) edges.push({ from, to, kind, id, raw, occurrence });
    }
  }
  const visible = new Set(articles);
  const shown = edges.filter(e => visible.has(e.from) && visible.has(e.to));
  const graph = element("div","ed-network");
  const viewport = element("div","ed-network-viewport");
  const canvas = element("div","ed-network-canvas");
  const sidebar = element("div","ed-network-detail");
  viewport.append(canvas);
  graph.append(viewport, sidebar);
  host.append(graph);
  const notes = articles.filter(a => a.kind === "note");
  const hub = notes.length === 1 && articles.length >= 4 && articles.length <= 7 ? notes[0] : null;
  const ring = articles.filter(a => a !== hub);
  const n = ring.length;
  const width = Math.max(470, viewport.clientWidth);
  const cols = Math.max(3,Math.floor(width / 146));
  const height = n <= 6 ? 348 : Math.max(378, Math.ceil(n/cols)*116 + 30);
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  const plot = svg("svg", {width, height, "aria-hidden":"true"});
  for (const type of ["active","normal"]) {
    const marker = svg("marker", {id:"ed-arrow-"+type, viewBox:"0 0 10 10",refX:9,refY:5,markerWidth:7,markerHeight:7,orient:"auto-start-reverse"});
    marker.append(svg("path",{d:"M0 0 L10 5 L0 10 z",fill:type==="active"?"var(--emphasis)":"var(--mid)"}));
    plot.append(marker);
  }
  canvas.append(plot);
  const coords = new Map(), nodes = new Map(), paths = [];
  ring.concat(hub || []).forEach((a,i) => {
    const angle = n === 2 ? i*Math.PI + Math.PI : (i*2*Math.PI/n - Math.PI/2);
    const x = a===hub || n===1 ? width/2 : n<=6 ? width/2 + (width/2-81)*Math.cos(angle) :
      (i%cols+.5)*width/cols;
    const y = a===hub ? 162 : n<=2 ? height/2-20 : n<=6 ? 174+100*Math.sin(angle) : Math.floor(i/cols)*116 + 42;
    coords.set(a,{x,y});
    const node = element("button","ed-net-node");
    node.type="button";
    node.style.left=x+"px";
    node.style.top=y+"px";
    node.dataset.key=a.refKey;
    node.title=kindLabel(a)+" · "+a.title+" · "+(a.href || a.path);
    node.classList.toggle("is-note", a.kind === "note");
    node.classList.toggle("is-bookmark", a.kind === "bookmark");
    node.setAttribute("aria-label",node.title);
    node.classList.toggle("is-current",a.current);
    node.classList.toggle("is-above", n <= 6 && y < 143);
    node.append(element("i",""), element("span","",a.title));
    node.onclick = event => {
      if (event.metaKey || event.ctrlKey) window.open(a.url,"_blank","noopener");
      else select(a);
    };
    nodes.set(a,node);
    canvas.append(node);
  });
  const pairs = new Map();
  for (const edge of shown) {
    const key = JSON.stringify([edge.from.url, edge.to.url]);
    if (!pairs.has(key)) pairs.set(key, { ...edge, count:0 });
    pairs.get(key).count++;
  }
  for (const edge of pairs.values()) {
    const {from,to,count}=edge, a=coords.get(from), b=coords.get(to);
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy), ux=dx/len, uy=dy/len;
    const bend=Math.min(46,len*.17);
    const path=svg("path",{d:`M${a.x+ux*12} ${a.y+uy*12} Q${(a.x+b.x)/2-uy*bend} ${(a.y+b.y)/2+ux*bend} ${b.x-ux*15} ${b.y-uy*15}`,
      fill:"none","stroke-width":Math.min(3,1.45+Math.log(count)*.5)});
    const title=svg("title",{});
    title.textContent=from.title+" → "+to.title+" · "+count+" 处";
    path.append(title);
    plot.append(path);
    paths.push({from,to,path});
  }
  function select(article) {
    state.key = article.refKey;
    for (const [a,node] of nodes) node.setAttribute("aria-pressed",String(a===article));
    for (const {from,to,path} of paths) {
      const connected=from===article || to===article;
      path.setAttribute("stroke",connected ? "var(--emphasis)" : "var(--mid)");
      path.setAttribute("marker-end","url(#ed-arrow-"+(connected?"active":"normal")+")");
    }
    sidebar.replaceChildren();
    const title=articleLink(article,article.title+" ↗");
    sidebar.append(element("small","",(article.current?"当前":"选中")+kindLabel(article)), title);
    sidebar.append(element("div","ed-net-key",article.refKey));
    for (const outgoing of [true,false]) {
      const records=edges.filter(e=>(outgoing ? e.from : e.to)===article);
      sidebar.append(element("h4","",(outgoing?"引用":"被引用")+" · "+records.length));
      if (!records.length) sidebar.append(element("small","",outgoing?"暂无引用":"暂无被引用记录"));
      for (const {from,to,kind,id,raw,occurrence} of records) {
        const target=outgoing ? to : from;
        const source=from.url+"#ed-notes="+occurrence+":"+encodeURIComponent(raw);
        const link=articleLink(target,target.title,outgoing ? destination(to,kind,id) : source);
        const detail=element("small","",kind ? "读取中…" : to.kind === "bookmark" ? "网页书签" : to.kind === "note" ? "整篇笔记" : "整篇文章");
        describe(detail,to,kind,id);
        link.append(detail);
        sidebar.append(link);
      }
    }
    if (missing.has(article)) {
      sidebar.append(element("h4","","未找到引用目标"));
      for (const ref of missing.get(article)) sidebar.append(element("small","",ref));
    }
  }
  select(articles.find(a=>a.refKey===state.key) || articles.find(a=>a.current) || articles[0]);
  return shown.length;
}

window.renderEditorialGraph = function(host, entries, articles, state, post) {
  if (!articles.length) return "没有匹配的文章或笔记";
  const count=network(host,articles,entries,state,post);
  if (!count) host.prepend(element("div","ed-net-hint","在笔记中输入 [[ 选择文章、书签或全局笔记，保存后即可看到引用连线。"));
  const notes = articles.filter(a => a.kind === "note").length;
  const bookmarks = articles.filter(a => a.kind === "bookmark").length;
  return "● 文章 "+(articles.length-notes-bookmarks)+"　◆ 全局笔记 "+notes+
    (bookmarks ? "　■ 书签 "+bookmarks : "")+"　→ 引用 "+count+" 处";
};

// The Markdown stores a readable registry key. Only a live library response supplies URLs.
export function splitTarget(value) {
  const [target, alias] = value.split("|").map(s => s.trim());
  const match = /^([^#@]*)([#@]?)(.*)$/.exec(target);
  return { name: match[1].trim(), kind: match[2], id: match[3].trim(), alias };
}

export function resolveArticle(entries, name) {
  const key = name.toLowerCase();
  const direct = entries.find(a => a.refKey.toLowerCase() === key);
  if (direct) return direct;
  const matches = entries.filter(a => [a.title, a.originalTitle, a.path.split("/").pop()]
    .some(v => v.toLowerCase() === key));
  return matches.length === 1 ? matches[0] : null;
}

export function destination(article, kind, id) {
  return article.url + (kind ? (kind === "@" ? "#ed-thread=" : "#") + encodeURIComponent(id) : "");
}

export async function readTargets(post, article, kind) {
  const response = await post(kind === "#" ? "/targets" : "/threads", {}, article.url.split("/")[2]);
  if (!response.ok) throw Error("读取引用目标失败");
  const data = await response.json();
  return kind === "#" ? window.editorialSections(data) : data.threads;
}

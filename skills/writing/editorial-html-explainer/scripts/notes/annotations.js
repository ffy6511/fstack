import { Decoration, DecorationSet } from "@tiptap/pm/view";

// The plain text index deliberately excludes the rendered contents of [[@…]].
// Positions are ProseMirror offsets, so a selection may cross formatting marks.
function indexDocument(doc) {
  const runs = [];
  let text = "", heading = "";
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      if (text) text += "\n";
      if (node.type.name === "heading") heading = node.textContent;
    } else if (node.isText) {
      const start = text.length;
      text += node.text;
      runs.push({ start, end: text.length, pos, heading });
    } else if (node.isLeaf) text += node.type.name === "hardBreak" ? "\n" : "\uFFFC";
  });
  return { runs, text };
}

export function noteAnnotations(annotations) {
  let lastDoc, index, decorations;
  function read(doc) {
    if (doc !== lastDoc) {
      lastDoc = doc;
      index = indexDocument(doc);
      decorations = null;
    }
    return index;
  }
  function capture(editor) {
    const { selection: { from, to }, doc } = editor.state;
    if (from === to) return null;
    const { runs, text } = read(doc);
    const selected = runs.filter(r => r.pos < to && r.pos + r.end - r.start > from);
    if (!selected.length) return null;
    const first = selected[0], last = selected.at(-1);
    const start = first.start + Math.max(0, from - first.pos);
    const end = Math.min(last.end, last.start + to - last.pos);
    const quote = text.slice(start, end);
    if (!quote.trim() || quote.includes("\uFFFC")) return null;
    return { type: "text", source: "note", sectionId: null, sectionTitle: first.heading,
      quote, offset: start, prefix: text.slice(Math.max(0, start - 28), start), suffix: text.slice(end, end + 28) };
  }
  function paint({ doc }) {
    const { runs, text } = read(doc);
    if (decorations) return decorations;
    const spans = [];
    for (const thread of annotations.threads()) {
      const anchor = thread.anchor;
      if (anchor?.source !== "note") continue;
      const start = annotations.locate(text, anchor);
      thread._resolved = start >= 0;
      if (start < 0) continue;
      const end = start + anchor.quote.length;
      for (const run of runs) {
        if (run.end <= start || run.start >= end) continue;
        const attrs = { class: "ed-hl", "data-comment-id": thread.id, "data-status": thread.status };
        if (thread.color) attrs["data-ed-color"] = thread.color;
        spans.push(Decoration.inline(run.pos + Math.max(0, start - run.start),
          run.pos + Math.min(run.end, end) - run.start, attrs));
      }
    }
    return decorations = DecorationSet.create(doc, spans);
  }
  function refresh(editor) {
    decorations = null;
    if (editor && !editor.isDestroyed) editor.view.updateState(editor.state);
  }
  return { capture, paint, refresh };
}

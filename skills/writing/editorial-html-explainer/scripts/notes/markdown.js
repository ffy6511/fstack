import { Editor, Extension, getHTMLFromFragment } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { Table, TableKit } from "@tiptap/extension-table";

// Tables split cells before the inline articleRef tokenizer sees aliases.
// Escape only inside complete references in a candidate GFM table. The cell
// splitter removes the escape, so both handwritten and saved notes round-trip.
const referenceTables = Extension.create({
  name: "referenceTables",
  markdownTokenizer: {
    name: "referenceTables", level: "block",
    start: () => -1, // TableKit already locates table starts.
    tokenize(src, _tokens, helper) {
      const end = src.indexOf("\n\n");
      const block = end < 0 ? src : src.slice(0, end);
      if (!block.includes("[[") || Table.config.markdownTokenizer.start(block) !== 0) return;
      const escaped = block.replace(/\[\[[^\[\]\n]+\]\]/g, ref =>
        ref.replace(/\\.|\|/g, part => part === "|" ? "\\|" : part));
      if (escaped === block) return;
      const [table] = helper.blockTokens(escaped);
      if (table?.type !== "table") return;
      // A trailing newline belongs to the table, not the next heading or fence.
      const suffix = table.raw.endsWith("\n") ? "\n" : "";
      const rows = table.raw.replace(/\n$/, "").split("\n").length;
      return { ...table, raw: block.split("\n", rows).join("\n") + suffix };
    }
  }
});

export function markdownExtensions(reference) {
  return [
    StarterKit.configure({ link: { openOnClick: false }, trailingNode: false }),
    Highlight, TaskList, TaskItem.configure({ nested: true }), Image, TableKit,
    ...(reference ? [referenceTables, reference, Markdown] : [Markdown.configure({ markedOptions: { breaks: true } })])
  ];
}

export function markdownProps(label, getEditor) {
  return {
    attributes: { "aria-label": label, role: "textbox", "aria-multiline": "true" },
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
      if (!/\[\[[^\[\]\n]+\]\]|(^|\n)(#{1,6} |[-*] |\d+\. |> |```)|\*\*.+\*\*|\[.+\]\(.+\)/.test(text)) return false;
      return getEditor().commands.insertContent(text, { contentType: "markdown" });
    }
  };
}

// One headless parser renders saved comments. Only active drafts need an editor.
let parser;
function parse(text) {
  parser ??= new Editor({ element: null, extensions: markdownExtensions(), editable: false });
  return parser.schema.nodeFromJSON(parser.markdown.parse(text));
}

const drafts = new Map();
const cleanup = new MutationObserver(() => {
  for (const host of drafts.keys()) if (!host.isConnected) dispose(host);
});
function dispose(host) {
  const editor = drafts.get(host);
  if (!editor) return;
  drafts.delete(host);
  if (!drafts.size) cleanup.disconnect();
  editor.destroy();
  host.replaceChildren();
}
function mount(host, text, placeholder) {
  dispose(host);
  const editor = new Editor({
    element: host, extensions: markdownExtensions(), injectCSS: false,
    content: text, contentType: "markdown",
    editorProps: markdownProps(placeholder, () => editor),
    onUpdate({ editor }) { host.classList.toggle("is-empty", editor.isEmpty); }
  });
  host.dataset.placeholder = placeholder;
  host.classList.toggle("is-empty", editor.isEmpty);
  if (!drafts.size) cleanup.observe(document.body, { childList: true, subtree: true });
  drafts.set(host, editor);
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
}
window.editorialMarkdown = {
  mount, dispose,
  focus(host) { drafts.get(host)?.view.focus(); },
  value(host) {
    const editor = drafts.get(host);
    if (!editor || editor.isEmpty) return "";
    return editor.getMarkdown().trim();
  },
  html(text) {
    try {
      const doc = parse(text);
      return getHTMLFromFragment(doc.content, parser.schema);
    } catch {
      const p = document.createElement("p");
      p.textContent = text;
      return p.outerHTML;
    }
  },
  preview(text) {
    try { const doc = parse(text); return doc.textBetween(0, doc.content.size, "\n", "\n"); }
    catch { return text; }
  }
};

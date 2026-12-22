import { Editor, getHTMLFromFragment } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";

export function markdownExtensions(reference) {
  return [
    StarterKit.configure({ link: { openOnClick: false }, trailingNode: false }),
    Highlight, TaskList, TaskItem.configure({ nested: true }), Image, TableKit,
    ...(reference ? [reference, Markdown] : [Markdown.configure({ markedOptions: { breaks: true } })])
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
      if (!/\[\[[#@][^\]\n]+\]\]|(^|\n)(#{1,6} |[-*] |\d+\. |> |```)|\*\*.+\*\*|\[.+\]\(.+\)/.test(text)) return false;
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
  focus(host) { drafts.get(host)?.view.dom.focus({ preventScroll: true }); },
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

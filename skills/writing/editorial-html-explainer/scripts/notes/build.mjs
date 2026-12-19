import { build } from "esbuild";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(dirname(fileURLToPath(import.meta.url)));
const result = await build({
  entryPoints: ["editor.js"], bundle: true, minify: true, format: "iife",
  target: "es2022", write: false, metafile: true, legalComments: "inline",
});
const licenses = new Set();
const packages = new Set();
for (const [path, input] of Object.entries(Object.values(result.metafile.outputs)[0].inputs)) {
  if (!input.bytesInOutput || !path.includes("node_modules/")) continue;
  let dir = dirname(path);
  while (dir.includes("node_modules")) {
    const file = readdirSync(dir).find(name => /^licen[cs]e(\.md|\.txt)?$/i.test(name));
    if (file) {
      packages.add(dir.split("node_modules/").pop());
      licenses.add(readFileSync(dir + "/" + file, "utf8").trim());
      break;
    }
    dir = dirname(dir);
  }
}
const notices = "/*! " + [...packages].join(", ") + "\n" + [...licenses].join("\n\n").replaceAll("*/", "* /") + "\n*/\n";
const js = notices + result.outputFiles[0].text;
if (/<\/script/i.test(js)) throw new Error("Unsafe inline script terminator");
writeFileSync("../../assets/notes.min.js", js);

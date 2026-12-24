# /// script
# dependencies = ["playwright"]
# ///
"""Run with uv run scripts/check_reader.py and a local Chrome installation."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

import serve_comments as preview


def article(root, name):
    path = root / (name + ".html")
    template = (preview.ASSETS / "scaffold.html").read_bytes()
    content = f"""<main><section id="intro"><h2>{name}</h2>
        <p style="height:1200px">Introduction</p>
        <article id="method"><h3>Method</h3><p style="height:1100px">{name} example</p>
        </article></section></main>""".encode()
    html = template[:template.index(b"<main")] + content + template[template.index(b"</main>") + 7:]
    path.write_bytes(preview.link_assets(html, path))
    preview.register(path, html)
    preview.write_edits(path, [dict(action="create", id="same", at="2026-01-01",
        anchor=dict(type="text", sectionId="method", quote=name + " example"),
        reply=dict(id="r", text=name + " reply", at="2026-01-01", author="User"))])
    return path


def check(page, url, a, b):
    page.set_default_timeout(4000)
    page.goto(url)
    page.locator("#notes-toggle").click()
    editor = page.locator("#notes .en-rich > .tiptap")
    expect(editor).to_contain_text("first reply")
    reader = page.locator(".pe-reading")
    area = page.locator("#notes .en-body")
    right = reader.bounding_box()["width"]
    assert right == page.locator("#notes").bounding_box()["x"]
    assert right <= page.locator(".ed-divider").bounding_box()["x"]
    reader.evaluate("r => r.scrollTop = 480")
    area.evaluate("n => n.scrollTop = 280")
    assert reader.evaluate("r => r.scrollTop") == 480
    assert area.evaluate("n => n.scrollTop") == 280
    assert page.evaluate("scrollY === 0 && document.documentElement.scrollHeight === innerHeight")
    area.evaluate("n => n.scrollTop = 0")

    editor.locator("[data-ed-edit]").first.click()
    editor.locator("[data-ed-reply-input] .tiptap:visible").fill("edited first reply")
    original = editor.element_handle()
    editor.locator('a[href*="second.html#method"]').click()
    page.wait_for_url("**/second.html#method")
    expect(editor).to_be_visible()
    assert editor.evaluate("(node, old) => node === old", original)
    expect(page.locator("#method h3")).to_be_in_viewport()
    with page.expect_response(lambda r: r.url.endswith("/comments")):
        editor.locator("[data-ed-reply-send]:visible").click()
    assert b"edited first reply" in a.read_bytes()
    assert b"edited first reply" not in b.read_bytes()
    page.go_back()
    page.wait_for_url("**/first.html")
    expect(page.locator("main h2")).to_have_text("first")
    assert editor.evaluate("(node, old) => node === old", original)


def check_phone(page, url, path):
    page.set_default_timeout(4000)
    page.goto(url + "#method")
    expect(page.locator('[data-dock-position="bottom"]')).to_have_attribute("aria-pressed", "true")
    mark = page.locator("main mark.ed-hl").first
    mark.tap()
    expect(page.locator("#ed-preview")).to_contain_text("second reply")
    page.locator("#ed-preview [data-ed-preview-edit]").tap()
    page.locator(".ed-composer .tiptap").fill("phone reply")
    with page.expect_response(lambda r: r.url.endswith("/comments")) as saved:
        page.locator("[data-ed-submit]").tap()
    assert saved.value.ok and b"phone reply" in path.read_bytes()
    mark.tap()
    page.locator(".ed-preview-open").tap()
    expect(page.locator("#annotations")).to_be_visible()
    page.locator("#notes-toggle").tap()
    expect(page.locator("#notes")).to_be_visible()
    assert page.locator("#notes").bounding_box()["width"] == page.viewport_size["width"]
    with page.expect_response(lambda r: r.url.endswith("/notes") and "phone note" in r.request.post_data) as saved:
        page.locator("#notes .en-rich > .tiptap").fill("phone note")
    assert saved.value.ok and path.with_suffix(".notes.md").read_text().strip() == "phone note"


def check_diagram_zoom(page):
    # Reproduce Mermaid's intrinsic width cap and lifelines longer than its viewBox.
    page.locator("main").evaluate("""main => {
        main.insertAdjacentHTML("afterbegin", `<pre class="mermaid"><svg viewBox="0 0 300 240"
          width="100%" style="max-width:300px"><line x1="150" y1="0" x2="150" y2="2000"
          stroke="black" stroke-width="4"/></svg></pre>`);
        window.__bindMermaidLightbox();
    }""")
    source = page.locator(".mermaid > svg")
    expect(source).to_have_css("overflow", "hidden")
    source.click()
    drawing = page.locator(".diagram-lb-card > svg")
    expect(drawing).to_have_css("overflow", "hidden")
    fit = drawing.bounding_box()
    assert fit["width"] > 300 and fit["y"] + fit["height"] <= page.viewport_size["height"]
    for key, factor in [("+", 1.25), ("0", 1), ("-", .75), ("-", .5), ("-", .25)]:
        page.keyboard.press(key)
        assert abs(drawing.bounding_box()["width"] - fit["width"] * factor) < 1
    page.keyboard.press("Escape")
    expect(drawing).to_be_hidden()
    assert source.bounding_box()["width"] == 300


def main():
    with TemporaryDirectory() as temp, patch.dict(os.environ, XDG_DATA_HOME=temp):
        root = Path(temp).resolve()
        a, b = article(root, "first"), article(root, "second")
        a.with_suffix(".notes.md").write_text("[[second#method]]\n\n[[@same]]\n\n" + "Notes\n\n" * 60)
        with preview.make_server(a, 0) as server, sync_playwright() as pw:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                with pw.chromium.launch(channel="chrome") as browser:
                    page = browser.new_page(reduced_motion="reduce", viewport={"width": 1117, "height": 876})
                    check(page, "http://" + server.host + server.route, a, b)
                    check_diagram_zoom(page)
                    phone = browser.new_page(**pw.devices["iPhone 13"], reduced_motion="reduce")
                    check_phone(phone, "http://" + server.host + preview.document_route(server, b), b)
            finally:
                server.shutdown()


if __name__ == "__main__":
    main()

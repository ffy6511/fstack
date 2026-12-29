# /// script
# dependencies = ["playwright"]
# ///
"""Run with uv run scripts/check_reader.py and a local Chrome installation."""
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

import serve_comments as preview


def article(root, name):
    path = root / (name + ".html")
    template = (preview.ASSETS / "scaffold.html").read_bytes()
    content = f"""<main><section id="intro"><div class="pe-hero"><h1><span>{name}</span></h1></div>
        <p style="height:1200px">Introduction</p>
        <article id="method"><h3>Method</h3><p style="height:1100px">{name} example</p>
        </article></section></main>""".encode()
    template = template.replace(b"{{TITLE}}", name.encode()).replace(b"{{SHORT_TITLE}}", b"Short")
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
    expect(page.locator("#left-toc-toggle")).to_be_visible()
    page.locator("#library-toggle").click()
    expect(page.locator("#library-query")).to_be_focused()
    expect(page.locator("#library-results .ed-origin[aria-current] > small")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#library-panel")).to_be_hidden()
    page.locator("#notes-toggle").click()
    editor = page.locator("#notes .en-rich > .tiptap")
    expect(editor).to_contain_text("first reply")
    expect(editor.locator("td .en-section button")).to_have_text("# 本文方法")
    expect(editor.locator("td").last).to_have_text("保留说明")
    expect(editor.locator("h3")).to_have_text("表后标题")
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
    preview.update_article(b, dict(action="label", alias="新标题 & <实验>", category=""))
    editor.locator('a[href*="second.html#method"]').click()
    page.wait_for_url("**/second.html#method")
    check_title(page, "新标题 & <实验>")
    expect(editor).to_be_visible()
    assert editor.evaluate("(node, old) => node === old", original)
    expect(page.locator("#method h3")).to_be_in_viewport()
    with page.expect_response(lambda r: r.url.endswith("/comments")):
        editor.locator("[data-ed-reply-send]:visible").click()
    assert b"edited first reply" in a.read_bytes()
    assert b"edited first reply" not in b.read_bytes()
    page.go_back()
    page.wait_for_url("**/first.html")
    expect(page.locator("main h1 span")).to_have_text("first")
    expect(page.locator(".pe-topbar .product")).to_have_text("first · Editorial Explainer")
    assert editor.evaluate("(node, old) => node === old", original)


def check_selected_row(row):
    expect(row).to_be_visible()
    expect(row).to_have_css("box-shadow", "none")
    expect(row).not_to_have_css("background-color", "rgba(0, 0, 0, 0)")


def swipe_results(page):
    # Send a native gesture before any click inside the modal can change focus.
    box = page.locator("#library-results").bounding_box()
    session = page.context.new_cdp_session(page)
    try:
        for step in range(9):
            point = {"x": box["x"] + box["width"] * .45, "y": box["y"] + box["height"] * (.8 - .06 * step)}
            session.send("Input.dispatchTouchEvent", {
                "type": "touchMove" if step else "touchStart", "touchPoints": [point]})
        session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    finally:
        session.detach()
    page.wait_for_function("document.querySelector('#library-results').scrollTop > 0")


def check_phone(page, url, path):
    page.set_default_timeout(4000)
    page.goto(url + "#method")
    expect(page.locator("#left-toc-toggle")).to_be_hidden()
    layout = page.locator(".pe-reading > .layout").bounding_box()
    assert abs(2 * layout["x"] + layout["width"] - page.viewport_size["width"]) < 1
    page.locator("#index-open").tap()
    expect(page.locator("#directory")).to_be_visible()
    check_selected_row(page.locator("#directory .sub a[aria-current]"))
    expect(page.locator("#left-toc-toggle")).to_be_hidden()
    page.locator("#index-open").tap()
    expect(page.locator("#directory")).to_be_hidden()
    position = page.locator(".pe-reading").evaluate("el => el.scrollTop")
    page.locator("#library-toggle").tap()
    expect(page.locator("#library-results")).to_be_focused()
    current = page.locator("#library-results .ed-origin[aria-current]")
    check_selected_row(current)
    expect(current.locator("small")).to_be_hidden()
    title = current.locator("strong")
    title.evaluate("el => el.textContent = '并行训练与存储系统设计中的带宽分配和读写延迟'.repeat(4)")
    assert title.evaluate("el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1")
    label = title.bounding_box()
    row = page.locator(".ed-reading-row:has([aria-current])")
    state = row.locator(".ed-read-state").bounding_box()
    more = row.locator(".ed-article-more").bounding_box()
    assert label["x"] + label["width"] <= state["x"]
    assert abs(label["y"] - state["y"]) < 5 and state["y"] + state["height"] <= more["y"]
    assert abs(state["x"] + state["width"] / 2 - more["x"] - more["width"] / 2) < 1
    swipe_results(page)
    assert page.locator(".pe-reading").evaluate("el => el.scrollTop") == position
    page.locator("#library-query").tap()
    expect(page.locator("#library-query")).to_be_focused()
    page.keyboard.press("Escape")
    expect(page.locator("#library-panel")).to_be_hidden()
    expect(page.locator('[data-dock-position="bottom"]')).to_have_attribute("aria-pressed", "true")
    assert page.locator(".pe-reading").evaluate("el => el.scrollTop") == position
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


def check_table_references(page, url, note):
    # GFM cell splitting runs before inline references. Check both handwritten
    # aliases and the escaped Markdown emitted when an unrelated cell is edited.
    note.write_text(r"""| [[second#intro|项目]] | 说明 |
| --- | --- |
| [[second#method|LEAP]] | 验证候选动作 |
| [[second#method\|PhysLib]] | 检查前提 |
| [[second#method|C-IRIS]] | 区域证书 |
| [[second#method|甲]] 与 [[second#intro|乙]] | `a | b` 和 x \| y |

正文 [[second#intro|文章]]。

```md
[[second#method|literal]]
```
""")
    page.goto(url)
    table = page.locator("#notes .tiptap table")

    def check_cells():
        expect(table.locator("tr")).to_have_count(5)
        expect(table.locator("th,td")).to_have_count(10)
        expect(table.locator(".en-remote-link")).to_have_text(["项目", "LEAP", "PhysLib", "C-IRIS", "甲", "乙"])
        expect(table.locator("tr").nth(1).locator("a")).to_have_attribute("href", re.compile("#method$"))
        expect(table.locator("tr").nth(2).locator("td").last).to_have_text("检查前提")
        expect(table.locator("tr").nth(3).locator("td").last).to_have_text("区域证书")
        expect(table.locator("td").last).to_have_text("a | b 和 x | y")
        expect(page.locator("#notes pre")).to_have_text("[[second#method|literal]]")
        assert preview.outgoing(note) == ["second#intro"] + ["second#method"] * 4 + ["second#intro"] * 2

    check_cells()
    cell = table.locator("td").nth(1)
    cell.click()
    cell.evaluate("td => getSelection().collapse(td.querySelector('p').firstChild, td.textContent.length)")
    with page.expect_response(lambda r: r.url.endswith("/notes") and "markdown" in r.request.post_data) as saved:
        page.keyboard.insert_text(" OK")
    assert saved.value.ok
    expect(cell).to_have_text("验证候选动作 OK")
    page.reload()
    check_cells()
    expect(cell).to_have_text("验证候选动作 OK")
    table.locator("tr").nth(1).locator("a").click()
    page.wait_for_url("**/second.html#method")
    expect(page.locator("#method")).to_be_in_viewport()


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


def check_citations(page):
    # Exercise the live reader without adding synthetic references to the saved article.
    page.evaluate("""() => {
      const host = document.querySelector("main #intro p");
      host.insertAdjacentHTML("afterbegin", '<a href="#ref-1">[1]</a><a href="#ref-2">[2]</a><a href="#method">正文</a>');
      const refs = document.createElement("div");
      refs.innerHTML = '<div id="ref-1"><span>[1]</span><div><a href="https://example.org/one">论文一</a><small>说明</small></div></div>' +
        '<div id="ref-2"><span>[2]</span><div>论文二<small>' + "较长的说明。".repeat(400) + '</small></div></div>';
      document.querySelector("main").append(refs);
      host.scrollIntoView({block: "center", behavior: "instant"});
    }""")
    first, second = [page.locator(f'main a[href="#ref-{n}"]').first for n in (1, 2)]
    popup = page.locator("#ed-preview")
    first.hover()
    expect(popup).to_have_accessible_name("参考文献 [1]")
    expect(popup.locator("a")).to_have_attribute("href", "https://example.org/one")
    expect(popup.locator("a")).to_have_attribute("target", "_blank")
    expect(popup.locator("button:visible,[id]")).to_have_count(0)
    second.hover()
    expect(popup).to_have_accessible_name("参考文献 [2]")
    area = popup.locator(".ed-preview-list")
    area.hover()
    page.mouse.wheel(0, 260)
    page.wait_for_function("document.querySelector('.ed-preview-list').scrollTop > 0")
    page.keyboard.press("Escape")
    expect(popup).to_be_hidden()
    first.focus()
    expect(popup).to_have_accessible_name("参考文献 [1]")
    expect(popup).to_be_visible()
    first.click()
    page.wait_for_url("**#ref-1")
    expect(page.locator("#ref-1")).to_be_in_viewport()
    expect(popup).to_be_hidden()


def check_title(page, title):
    expect(page).to_have_title(title)
    expect(page.locator(".pe-topbar .product")).to_have_text(title)
    expect(page.locator(".pe-topbar .product")).to_have_attribute("title", title)
    expect(page.locator("main h1")).to_have_text(title)
    expect(page.locator("#directory nav a").first).to_have_text("01" + title)


def check_tree(page, note):
    panel = page.locator("#library-panel")
    results = panel.locator("#library-results")
    page.locator("#library-toggle").click()
    expect(results.locator(".ed-origin")).to_have_count(2)
    panel.locator(".ed-new-folder").click()
    results.locator("[name=folderName]").fill("研究")
    results.locator("form [type=submit]").click()
    results.locator('[aria-label="新建子文件夹 研究"]').click()
    results.locator("[name=folderName]").fill("视觉")
    results.locator("form [type=submit]").click()
    folder = results.locator('.ed-folder-row[data-folder="研究/视觉"]')
    row = results.locator('.ed-library-row:has([aria-current])')
    more = row.locator(".ed-article-more")
    title = row.locator(".ed-origin strong")
    original = title.inner_text()
    other = page.context.new_page()
    other.goto(page.url)
    expect(other.locator("main h1 span")).to_have_text("first")
    field = row.locator("[name=alias]")
    more.click()
    expect(field).to_have_value(original)
    page.keyboard.insert_text("（修订）")
    expect(field).to_have_value(original + "（修订）")
    field.press("Enter")
    expect(title).to_have_text(original + "（修订）")
    check_title(page, original + "（修订）")
    check_title(other, original + "（修订）")
    other.reload()
    check_title(other, original + "（修订）")
    more.click()
    expect(field).to_have_value(original + "（修订）")
    field.fill("")
    field.press("Enter")
    expect(title).to_have_text(original)
    for tab in (page, other):
        expect(tab.locator("main h1 span")).to_have_text("first")
        expect(tab.locator(".pe-topbar .product")).to_have_text(original)
        expect(tab).to_have_title(original)
    other.close()
    more.click()
    with page.expect_request(lambda r: r.url.endswith("/library") and '"action":"label"' in r.post_data) as saved:
        field.press("Enter")
    assert saved.value.post_data_json["alias"] == ""
    expect(field).to_have_count(0)
    row.drag_to(folder)
    expect(row).to_have_attribute("data-folder", "研究/视觉")
    results.locator('.ed-folder-toggle[title="研究"]').click()
    expect(row).to_be_hidden()
    panel.locator("#library-query").fill("视觉")
    expect(row).to_be_visible()
    panel.locator("#library-query").fill("")
    expect(row).to_be_hidden()
    results.locator('.ed-folder-toggle[title="研究"]').click()
    folder.drag_to(panel.locator(".ed-library-footer"))
    expect(row).to_have_attribute("data-folder", "视觉")
    panel.locator('[data-view=notes]').click()
    expect(results.locator(".ed-folder-row")).to_have_count(0)
    panel.locator(".ed-new-folder").click()
    results.locator("[name=folderName]").fill("项目")
    results.locator("form [type=submit]").click()
    expect(results.locator(".ed-folder-row")).to_have_count(1)
    results.locator(".ed-origin").click()
    expect(page.locator("#notes .en-current")).to_have_text("对照")
    page.locator("#library-toggle").click()
    results.locator(".ed-article-more").click()
    note_title = results.locator("[name=alias]")
    expect(note_title).to_have_value("对照")
    page.keyboard.insert_text("草稿")
    expect(note_title).to_have_value("对照草稿")
    note_title.fill("跨端对比")
    results.locator("[name=category]").select_option("项目")
    results.locator("[type=submit]").click()
    expect(results.locator(".ed-origin strong")).to_have_text("跨端对比")
    expect(results.locator(".ed-library-row")).to_have_attribute("data-folder", "项目")
    expect(page.locator("#notes .en-current")).to_have_text("跨端对比")
    results.locator(".ed-article-more").click()
    expect(note_title).to_have_value("跨端对比")
    note_title.fill("")
    note_title.press("Enter")
    expect(results.locator("form [role=status]")).to_have_text("请填写笔记名称")
    remove = results.locator("[data-remove]")
    remove.click()
    expect(remove).to_have_text("确认")
    remove.click()
    expect(results.locator(".ed-origin")).to_have_count(0)
    expect(page.locator("#notes .en-current")).to_be_hidden()
    panel.locator(".ed-trash").click()
    results.locator(".ed-trash-row button").click()
    expect(results.locator(".ed-origin strong")).to_have_text("跨端对比")
    expect(results.locator(".ed-library-row")).to_have_attribute("data-folder", "项目")
    assert note.read_text() == "[[first#method]]"
    page.keyboard.press("Escape")


def check_picker_tree(page):
    url = page.url
    switch = page.locator('#notes [data-note-action="switch"]')
    results = page.locator("#library-results")
    query = page.locator("#library-query")
    parent = results.locator('.ed-folder-toggle[title="项目"]')
    match = results.locator('.ed-origin[data-folder="项目/系统"]')
    page.locator("#library-toggle").click()
    page.locator('[data-view="notes"]').click()
    parent.click()
    expect(parent).to_have_attribute("aria-expanded", "false")
    page.keyboard.press("Escape")

    page.locator('#notes [data-note-action="source"]').click()
    source = page.locator("#notes .en-source")
    expect(source).to_be_visible()
    source.evaluate("el => { el.setSelectionRange(22, 32); el.scrollTop = 140; }")
    switch.click()
    expect(results.locator(".ed-picker-group")).to_have_count(3)
    expect(results.locator(".ed-grip,.ed-article-more,[draggable=true],[title=管理文件夹]")).to_have_count(0)
    expect(results.locator('.ed-origin[data-folder="视觉"][aria-current]')).to_be_visible()
    expect(results.locator('.ed-origin[data-folder="参考/网站"]')).to_be_visible()
    expect(parent).to_have_attribute("aria-expanded", "false")
    expect(match).to_be_hidden()
    query.fill("项目/系统")
    expect(match).to_be_visible()
    expect(results.locator(".ed-origin")).to_have_count(1)
    query.fill("")
    expect(match).to_be_hidden()
    parent.click()
    match.click()
    expect(page.locator("#notes .en-current")).to_have_text("设计")
    assert page.url == url
    switch.click()
    expect(match).to_have_attribute("aria-current", "page")
    results.locator('.ed-folder-toggle[title="文章笔记"]').click()
    query.fill("当前文章")
    query.press("Enter")
    expect(source).to_be_visible()
    assert source.evaluate("el => [el.selectionStart,el.selectionEnd,el.scrollTop]") == [22, 32, 140]
    assert page.url == url
    page.locator("#library-toggle").click()
    expect(parent).to_have_attribute("aria-expanded", "true")
    page.keyboard.press("Escape")


def check_touch_move(page, url):
    page.goto(url)
    page.locator("#library-toggle").tap()
    results = page.locator("#library-results")
    target = results.locator('.ed-folder-row[data-folder="研究"]')
    grip = results.locator('.ed-library-row[data-folder="视觉"] .ed-grip')
    start, end = grip.bounding_box(), target.bounding_box()
    session = page.context.new_cdp_session(page)
    try:
        for step in range(9):
            ratio = step / 8
            point = {"x": start["x"] + 12 + ratio * 64,
                     "y": start["y"] + 18 + ratio * (end["y"] - start["y"])}
            session.send("Input.dispatchTouchEvent", {
                "type": "touchMove" if step else "touchStart", "touchPoints": [point]})
        session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    finally:
        session.detach()
    expect(results.locator('.ed-library-row[data-folder="研究"]')).to_have_count(1)
    assert results.evaluate("el => el.scrollWidth === el.clientWidth")


def main():
    with TemporaryDirectory() as temp, patch.dict(os.environ, XDG_DATA_HOME=temp):
        root = Path(temp).resolve()
        a, b = article(root, "first"), article(root, "second")
        a.with_suffix(".notes.md").write_text("[[second#method]]\n\n[[@same]]\n\n"
            "| 来源 | 说明 |\n| --- | --- |\n| [[#method|本文方法]] | 保留说明 |\n"
            "### 表后标题\n\n" + "Notes\n\n" * 60)
        with preview.make_server(a, 0) as server, sync_playwright() as pw:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                with pw.chromium.launch(channel="chrome") as browser:
                    desktop = browser.new_context(reduced_motion="reduce", viewport={"width": 1117, "height": 876})
                    page = desktop.new_page()
                    check(page, "http://" + server.host + server.route, a, b)
                    check_diagram_zoom(page)
                    tree_note, _ = preview.create_global_note("对照")
                    tree_note.write_text("[[first#method]]")
                    check_tree(page, tree_note)
                    preview.create_global_note("设计", folder_name="项目/系统")
                    preview.add_bookmark("https://example.org/", "参考资料", "参考/网站")
                    check_picker_tree(page)
                    check_citations(page)
                    for index in range(8):
                        article(root, f"more-{index}")
                    phone = browser.new_page(**pw.devices["iPhone 13"], reduced_motion="reduce")
                    check_phone(phone, "http://" + server.host + preview.document_route(server, b), b)
                    check_touch_move(phone, "http://" + server.host + server.route)
                    note, _ = preview.create_global_note("项目对照")
                    check_table_references(phone, "http://" + server.host + preview.document_route(server, note), note)
            finally:
                server.shutdown()


if __name__ == "__main__":
    main()

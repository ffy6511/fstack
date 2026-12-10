# 展示

把数据或主题做成可直接在浏览器打开的 HTML：图表、看板、PPT、整页报告。

| Skill | 用途 |
| --- | --- |
| [`lieflat-charts`](lieflat-charts/SKILL.md) | 从内置图库模板生成图表页和报告页。图分 Lupi、Basics、Glance、Maps、交互大图五个库；配色默认 Mono 灰阶，按数据语义选青瓷蓝 / 椰林绿 / 编辑部红，也支持自定义色板。上游是 [larashero3-dotcom/lieflat-charts](https://github.com/larashero3-dotcom/lieflat-charts)，这里是 `4b4e75b`（2026-11-12）的拷贝，删掉了 `docs/` 宣传媒体，并同步去掉了 `validate.mjs` 里对这些图的校验。原作者「躺在废墟里」，公开分发产出内容要署名或 @ 开发者。 |

复制版和本机其他图表做法的差异在于：它强制复用 gallery 里的真实模板骨架，不允许即兴画图。要看图跑 `node lieflat-charts/scripts/validate.mjs` 自检。

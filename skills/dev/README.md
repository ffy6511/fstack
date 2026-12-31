# 开发

> "No-one knows exactly what they want"  
> — David Thomas & Andrew Hunt, _The Pragmatic Programmer_  
> （同类问题见 [mattpocock/skills §#1](https://github.com/mattpocock/skills#1-the-agent-didnt-do-what-i-want)）

| Skill                                                     | 用途                                                                                                                                                                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`as-far-as-i-know`](as-far-as-i-know/SKILL.md)           | 用户写下当前理解。agent 先给结论（共识 / 部分共识 / 未达成共识 / 证据不足），再给仓库、文档和代码里的依据。不顺着话附和。                                                                                                                    |
| [`file-github-issue`](file-github-issue/SKILL.md)         | 把已经说定的问题和方案写成公开 GitHub issue。默认英文，只用仓库里已有的 label。后面的 agent 只读 issue 就能开工。                                                                                                                            |
| [`as-the-field-knows`](as-the-field-knows/SKILL.md)       | 用户写下观点。agent 先查开源和业界的常见做法，再给结论（`主流对齐` / `部分对齐` / 偏离主流 / 领域分裂 / 证据不足）和搜索依据。默认不用 subagent。                                                                                            |
| [`issue-worktree-pr`](issue-worktree-pr/SKILL.md)         | 从干净的 `main` 开工作树，交付一个 issue 或口头目标。分阶段提交，issue 任务的最后一个 commit 带 `Closes #N` 页脚，停在本地分支。用户明确说 push 或开 PR 时才做。手动 `/issue-worktree-pr`。                                                     |
| [`nightly-hardening`](nightly-hardening/SKILL.md)         | 晚上从给定分支或当前分支开工作树，自己改一截。默认可做的 issue，或按 improve-codebase-architecture、trim-and-deepen 的启发做小范围硬化。分阶段提交，subagent 改质量，再开到源分支的 draft PR。默认直接动手；用户要先看大纲时才停。手动调用。 |
| [`staged-commit-message`](staged-commit-message/SKILL.md) | 按 staged diff 和近期 commit 的写法写 Conventional Commit。默认一条。能拆开时，或用户要求时，拆多条，写入 `COMMIT.md`。只有用户明确说“提交”才 `git commit`。                                                                                 |
| [`prepare-release`](prepare-release/SKILL.md)             | 发版准备。先核对或声明项目版本。默认只根据上次发版以来的提交起草中英双语 release note。只有用户明确说“直接发版”或 ship，才打 tag、发布。                                                                                                     |
| [`trim-and-deepen`](trim-and-deepen/SKILL.md)             | 一大批改动之后，删掉刚改过的面上多余的代码和过度防御。架构上要加深的地方只写 proposed note，不直接改结构。手动 `/trim-and-deepen`。                                                                                                          |
| [`statechart`](statechart/SKILL.md)                       | 把代码里隐含的状态机显式化：状态、事件、不变式，画成 Mermaid 状态图，给出违反不变式的最短路径。默认不做模型检查。手动 `/statechart`。                                                                                                        |
| [`herdr-dshbot`](herdr-dshbot/SKILL.md)                   | 在 herdr 的 pane 里起 dsh-tui 跑任务：共用 `dsh` workspace，一个任务一个 pane，pane 名写任务名。覆盖 `HERDR_BIN_PATH`、pane 层发任务、revision 变化后再等结算。                                                                              |
| [`astra-review`](astra-review/SKILL.md)                   | 手动调用 `/astra-review`。Gemini 通过 Herdr 请 Codex Astra 只读审查改动，逐条核实意见。默认最多两轮，第二轮只核实争议、修复结果和修复引入的回归。                                                                                            |
| [`pr-batch-review`](pr-batch-review/SKILL.md)             | 批量审 PR：脚本先做机械筛选，再按合并风险分三档（可直接合 / 要本地验证 / 要作者改）。要验证的一个 PR 一个 worktree 一个 pane 并行，最后汇总成表。默认不发评论、不 approve、不 merge。                                                        |
| [`resync-local-main`](resync-local-main/SKILL.md)         | 两种同步：把本分支的改动在本地 `main` 上重放成最新提交（源分支提交不动、不 push），或把本地未推送提交重放成最新提交接到自己的远端之上；全程备份、stash、patch-id 校验。                                                                     |
| [`reorganize-commits`](reorganize-commits/SKILL.md)       | 把当前分支上未推送的提交和工作区未提交的改动当成一个整体，按意图重排成若干提交；重排前后内容逐字节一致，不 push。                                                                                                                            |
| [`handoff`](handoff/SKILL.md)                             | 用户显式要求交接时，把进度、决策和下一步写成交接文档；不自动触发；默认写 OS 临时目录并按项目分目录，也能从文档恢复并重建任务。                                                                                                               |
| [`zoom-levels`](zoom-levels/SKILL.md)                     | 用户点名「分层写」「要点式」时，回复先一段总述给结论，再按分点展开；每个分点首句是可独立阅读的总结句，最深两层。                                                                                                                             |
| [`reframe`](reframe/SKILL.md)                             | 用户说不出自己要什么时，先给 8 到 12 个这行的专家术语（每个配真实项目的链接并逐条核实），再从 2 到 3 个解决过同构问题的邻域借词、说明类比在哪里断掉，最后用这些词重写用户的描述。只重写，不动手。上游是 [cursor/plugins](https://github.com/cursor/plugins) 的 `pstack`，pin `b7b93c3`。 |
| [`sharpen`](sharpen/SKILL.md)                             | 用户能说清但要得不深时，先答四问：顶尖从业者会多做的一步、他们会从什么原始材料开始、用什么方法和工具、除你我之外什么能证明结果对；再按这些把提示词改深不改大，实验能定的选择让 agent 先做原型，品类偏好留给人；涉及界面或交互等主观设计时，另让 agent 结尾列出未明说的默认选择及备选项菜单。只重写，不动手。上游同上。 |

本机这份 `file-github-issue` 给 IDE 里的 agent。Grok Bot 上的同名 skill 在 [`bots/skills/file-github-issue`](../../bots/skills/file-github-issue/SKILL.md)，两份各自维护。

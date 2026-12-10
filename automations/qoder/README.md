# Qoder

Qoder 桌面里到点跑的任务。都在本机执行，结果只留在各自的运行会话里，不发 IM。

| 目录 | 做什么 |
| --- | --- |
| [`工作日科技早报`](工作日科技早报/自动化任务.md) | 工作日早晨生成中文 AI 简报，讲清对 Agentero 或 BORA 的意义。 |
| [`Agentero-BORA盯梢`](Agentero-BORA盯梢/自动化任务.md) | 白天每小时查两个仓库里需要卓俊豪动手的事。 |
| [`工作日阅读日报`](工作日阅读日报/自动化任务.md) | 工作日晚上把标记待读的内容写成当天日报。 |
| [`bot自进化-每日`](bot自进化-每日/自动化任务.md) | 读三个博主过去 24 小时的更新，给 fstack 提改进建议。 |
| [`bot自进化-每周一长文`](bot自进化-每周一长文/自动化任务.md) | 读两位作者过去 7 天的长文和仓库，给 fstack 提改进建议。 |

## 计划与落点

cron 全部按 Asia/Shanghai。执行目录是 Qoder 里保存的任务范围，创建之后改不了，要换目录只能重建。

| 任务 | cron | 执行目录 | Qoder 任务 id |
| --- | --- | --- | --- |
| 工作日科技早报 | `34 9 * * 1-5` | `/Users/zhuo/Developer/work/Agentero` | `7d6f1e8b-fbe2-4679-9098-c42e56010cde` |
| Agentero + BORA 盯梢 | `0 8-23 * * *` | `/Users/zhuo/DS Bot` | `010ef262-8e1f-4c01-83c3-5e1f7e1225b0` |
| 工作日阅读日报 | `0 21 * * 1-5` | `/Users/zhuo/DS Bot` | `17de9c75-29d4-48cd-a074-c013809f2096` |
| bot 自进化·每日 | `0 9 * * *` | `/Users/zhuo/Developer/skills/fstack` | `145645d1-9c80-453a-bfd1-a97971659430` |
| bot 自进化·每周一长文 | `30 9 * * 1` | `/Users/zhuo/Developer/skills/fstack` | `52d33a61-110c-4426-a088-7b40f1d72876` |

五条都是每次运行开一个新会话，权限是完全访问，模型存的是创建时继承的那个，之后在本会话换模型不影响已建任务。

## 这份名单和 Qoder 里的关系

`自动化任务.md` 的正文按 Qoder 已保存的 prompt 原样抄下来，方便对着看。改这里不会同步到 Qoder，需要手动更新任务或重建。反过来也一样：在 Qoder 面板里改了 prompt，要顺手抄回这里，否则名单就失真了。

正文里的 `/Users/zhuo/...` 是本机绝对路径，按 Qoder 保存的原样记录，没有换成 `$HOME`。换机器时先改路径再建任务。

Qoder 的自动化只有时间触发，没有 GitHub 事件、Slack 消息这类入口。原来 Grok Bot 的 `agentero-bora` 靠 pr-opened / review-requested / ci-failed 事件叫醒，这里只能改成每小时轮询 `gh`，靠状态文件去重。

## 待确认

- 工作日科技早报和 [`automations/obsidian/每日科技雷达`](../obsidian/每日科技雷达/自动化任务.md) 覆盖面重叠。雷达那份更细（论文 3+3、开源项目 2+5、36 小时窗口、vault 去重、勾选动作交给 `knowledge-radar-actions`），早报这份是 Grok Bot 的瘦版本。要么删掉早报，要么明确两者分工。
- 工作日阅读日报的落点没定。现在的正文只写本地 `daily-*.md`，缺 DS Bot 原本那套流程：ego-browser 读 X 书签、`lark-cli --as user` 写飞书文档、书签从待读移到 done。要补齐还差三样——日报落在飞书哪个 wiki 节点、写作口径 runbook 的链接、X 书签的待读和 done 文件夹名。另外 `done-ledger.tsv` 里两条备注说明网页端没有把书签归入 folder 的入口，归类这步大概率还得退回本地台账。

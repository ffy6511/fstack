---
name: research-idea-assess
description: >
  Deliver a commentable editorial HTML assessment by default.
  Decide whether a research idea merits further work, compare candidate directions
  or reassess a project after new results. Check closest prior work, field momentum,
  changes in model capabilities, team constraints and a decisive low-cost pilot.
  Use for 科研选题、这个 idea 值不值得做、会不会被模型迭代淘汰、撞题风险、
  研究方向取舍或选题预测回测. For a reading list, one-paper explanation or
  leaderboard alone use paper-find, paper-deep-read or sota-compare.
---

# Research Idea Assessment

Decide what the next bounded investment should buy. Answer in the user's language.
Default to the linked HTML deliverable in §5 unless the user requests another
format or only a conversational answer. Evaluate the proposed claim before suggesting a different one. Keep the original
verdict visible when a revision changes the question. Plan experiments by default.
Running an assessment does not require launching training, hardware or automations.

## 1. Set a common decision

Read the brief, results, logs and constraints first. State the decision date,
target delivery date, available time, hardware, data access and team advantages.
If missing, label a planning assumption or give conditional decisions. For several
ideas use the same horizon and resource envelope. Identify shared methods,
applications and evaluation infrastructure before ranking them.

Write each claim as an intervention against a concrete baseline for a population
of tasks, under stated information and cost constraints, with a measurable outcome.
Separate the problem, proposed mechanism and evidence. Name the assumption most
likely to break the claim. For a benchmark ask which real failure it detects
that current tests miss. For an empirical finding ask which alternatives it rules out.

## 2. Check what already works

Use these fstack skills by reading their SKILL.md when relevant. Resolve sibling
paths from this skill's real directory, or use installed skills by name. Pass
evidence forward within the assessment. No separate agents or installs needed.

- [paper-find](../paper-find/SKILL.md) supplies candidate IDs, selection reasons
  and code. Search each core claim both under current terms and older names in
  adjacent fields. Follow citations from the nearest work. Check negative results.
- [paper-deep-read](../paper-deep-read/SKILL.md) supplies page or code evidence
  for the contenders that could change the decision. Batch questions on inputs,
  mechanism, assumptions, evaluation, cost and limitations. Separate author claims
  from your interpretation. For each closest work state what it covers, what
  remains different, and a comparison that would make that difference matter.
- Use [sota-compare](../sota-compare/SKILL.md) only for a matching leaderboard.
  Check metric, task version, model, tools, test budget and date before comparing.
  Without a comparable board, name the strongest fair control and skip ranking.
- Reuse available reading notes and daily radar entries as leads. Check product
  claims against releases, official code or observed deployments. For a specific
  industry practice question see [as-the-field-knows](../../dev/as-the-field-knows/SKILL.md).
  Leave filing to [paper-md-ingest](../../obsidian/paper-md-ingest/SKILL.md)
  on request. Leave radar checkboxes and receipts alone.

For this assessment borrow the evidence procedures, not setup or enrollment steps.
Distinguish a missing tool from a rejected credential. Do not infer a missing
key from the absence of a connector. If unavailable, use primary papers, public
indexes, official repositories and local artifacts directly. State the gap.
Record queries, dates, source links and coverage. Abstracts support initial
screening. Verify decisive mechanisms and numbers in the paper body or code,
or flag them as provisional. A failed search leaves novelty unresolved.

## 3. Test the delivery window

Read [evidence and trends](references/trends.md) for trend collection, counting
and interpretation. Separate independent reports of an unmet need from
independent solutions to the same claim. A curated shortlist cannot estimate
growth. A qualitative comparison is appropriate when coverage is partial.

At the intended delivery date, stress-test at least stronger base capabilities
and publication of a close competitor. Consider lower tool costs where relevant.
For each name the disappearing advantage, the surviving contribution and a
specific observation that changes the decision. Check whether the same advance
also makes the experiment cheaper. Mark scenarios as assumptions. Use
[forecast review](references/forecasts.md) for explicit forecasting, updates
and historical backtests. Never imply that future outcomes have been observed.

## 4. Decide and design a discriminating pilot

Check the strongest objection first. Look for extra compute, privileged state,
easier tasks, scoring that requires the proposed protocol, or differing budgets.
Recompute decisive comparisons from available raw data. Pair like tasks and
seeds, report spread and denominators, distinguish simulations from deployments.
For budget curves use the last completed checkpoint at or below each cap.
Label interpolation and overshoot separately. Verify that a parameter sweep
keeps the algorithm fixed. Check what the strongest baseline already implements.
Separate a refuted claim, an underpowered test and an untested mechanism.

Give one action per idea: continue, narrow, redirect or pause. Explain impact
if successful, evidence, execution risk and fit separately. Avoid a weighted
total. For multiple candidates pick the first experiment and say what would
reverse that order. Specify:

- the simplest competitive control, a stronger alternative and an ablation
  that distinguishes the mechanism from a confounder
- development versus held-out tasks, shared budget including overhead, primary
  metric, constraints, uncertainty and an affordable time or sample cap
- an actionable threshold tied to practical value, or how to set it on pilot
  data before held-out evaluation. Include go, pivot, stop and inconclusive cases.

Lead with the decision and strongest contrary evidence. Follow with the
closest work and remaining contribution, why now, why this team, what survives
to delivery, and the next test. Attach a compact evidence record when useful.
Flag unknowns and keep suggested experiments separate from observed results.

## 5. Deliver the assessment as editorial HTML

For a single idea, comparison, reassessment or forecast review, follow
[editorial-html-explainer](../../writing/editorial-html-explainer/SKILL.md)
as the rendering specification. Read it before drafting the output. Resolve
the path from this skill's real directory, or locate the installed skill by
name. This default is scoped to research assessments. Use Explain mode unless
the user asks for an approval workflow. Do not change the reader's triggers.

- Build one working HTML at the requested path or beside the topic materials.
  Use one descriptive title for the H1 and document title. Name the research
  topic and assessment scope. For comparisons, introduce the candidate set
  before the recommendation. Keep individual scenarios in the relevant section.
  Place the decision, strongest objection and pilot first. Link each candidate
  and evidence section from the directory. Distinguish observations, scenarios
  and thresholds. Choose visuals that clarify the comparison. Generate numbers
  and chart labels from the same records. Put queries, denominators, caveats and
  primary sources close to the findings. Keep evidence files when useful.
- Start with the reader's scaffold. Preserve five ordered shared assets, theme
  controls, directory, comment data, notebook and export. When revising an
  existing article preserve annotations, anchors and its sibling notes. Run
  the reader's serve_comments.py --link-assets on the final file. Follow its
  QA and private preview workflow, testing writes only on a disposable copy.
- Return the live review URL and absolute working file link with a concise
  decision. If loopback is unavailable, give the reader's direct-file fallback.
  If the reader itself is missing, report the missing dependency and supply
  the completed assessment in chat. Do not silently substitute a Markdown file.

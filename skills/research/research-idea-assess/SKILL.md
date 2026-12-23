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

## 1. Establish the project for a first-time reader

Write for a technically curious reader who has never seen the conversation,
source files or prior reports. Recover the original goal and constraints from
primary project material. Explain who does what, the input, the output and
what can fail in one concrete end-to-end example. Define each unfamiliar term
or acronym on first use, including abbreviations in the title. Show how the
research questions arise from this example. Distinguish proposed capabilities,
implemented prototypes and settings actually measured.

Before writing, reconcile candidate names across the brief, notes and prototypes.
Use full names as identities. When the same letter denotes two proposals, make
the mapping explicit, keep the requested set and distinguish the alternative.

Give each candidate a visible, directly linked section named for its method and
deliverable. Open with a concrete task, then trace inputs, who acts, what returns,
what changes on failure and what the user receives. Explain the research
hypothesis and closest alternative before results. Keep that original proposal
distinct from a narrower pilot or a new combination. A reader arriving directly
at the section must be able to reconstruct and compare the proposed solutions.

### Set a common decision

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

For EACH candidate, include the outlook in its own section, before deciding.
A combined outlook is useful for comparison but cannot replace these analyses.
1. Establish the current capability and hard limit using primary evidence.
   Distinguish a model improvement from more tools, data or a faster runtime.
2. At the user's horizons (default three and six months), explain which specific
   part of the workflow is likely to improve, why, and how the strongest baseline
   changes. Use named calendar dates and conditional projections. Discuss the
   cost of waiting, new opportunities and which advantage disappears.
3. Reassess the residual contribution if a competitor ships a close implementation.
   Give the cheapest matched comparison and an observable outcome that changes
   the decision. Say when slow versus fast progress would reverse the ranking.

Use [forecast review](references/forecasts.md) for explicit predictions,
updates or backtests. Keep future hypotheses distinct from measured evidence.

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

After the project introduction, state the decision and strongest contrary evidence. Follow with the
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
  before the recommendation. For each direction, explain the aim, concrete
  procedure and current baseline before showing numbers. Define what a trial
  counts, what varies, what is held fixed, how success is scored and what
  the evidence changes. Summarize the relevant finding of each cited paper
  in the article. Keep the essential argument visible without opening links,
  tooltips, attachments or collapsed panels. Link each candidate
  and evidence section from the directory. Distinguish observations, scenarios
  and thresholds. Choose visuals that clarify the comparison. Generate numbers
  and chart labels from the same records. Put queries, denominators, caveats and
  primary sources close to the findings. Keep evidence files when useful.
- Start with the reader's scaffold. Preserve five ordered shared assets, theme
  controls, directory, comment data, notebook and export. When revising an
  existing article preserve annotations, anchors and its sibling notes. Run
  the reader's serve_comments.py --link-assets on the final file. Follow its
  QA and private preview workflow, testing writes only on a disposable copy.
- Use the reader's ordinary section paragraphs for primary prose, including
  forecasts. Keep captions and condensed study summaries for supporting text.
  Check computed typography against an existing reader article at wide and
  narrow widths. Fix misapplied components before adding CSS overrides.
- Before delivery, check every candidate against the same coverage list:
  complete proposal, evidence, near and delivery horizons, remaining contribution,
  baseline and decision trigger. Read each section alone, with links and appendices
  closed. Can a newcomer reconstruct the original task, describe each candidate,
  interpret the comparisons, explain the choice over alternatives and name a
  result that would reverse it? Fix missing premises where they first matter.
  Check the opening, figure captions and table headers for unexplained labels.
- Return the live review URL and absolute working file link with a concise
  decision. If loopback is unavailable, give the reader's direct-file fallback.
  If the reader itself is missing, report the missing dependency and supply
  the completed assessment in chat. Do not silently substitute a Markdown file.

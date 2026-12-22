# Measuring research activity

Define a field, time zone, last complete day and reproducible searches. Include
the exact queries, pagination, counts and sampling limits. Separate arXiv first
submissions, public review dates and acceptances. Check coverage at both ends.
A topic needs two searches: a stable, countable neighborhood and a narrower
mechanism check for direct competition. Do not treat the first as the second.

For arXiv, use the [API](https://info.arxiv.org/help/api/user-manual.html)
with category filters and submittedDate windows in UTC. Save the returned
totalResults, fetch all pages for each neighborhood and compare unique IDs
with the total. If a date slice is truncated, subdivide it. A total-only query
is enough for the field denominator. Use identical scope across intervals.
For multiple indexes, reconcile identifiers before counting. Merge by verified
DOI or unversioned arXiv ID, then review normalized title and author matches.
Keep the earliest public date for each canonical work. Archive versions separately
when reconstructing past evidence.

Prepare UTF-8 CSV with topic,paper_id,first_date (YYYY-MM-DD) and optional
provenance columns. Give each paper a row for every search it matches. Resolve
aliases across sources to the same paper_id. For a topic with no hits give
its label with --topic. An optional totals CSV has days,current,previous for
each window, taken from the same broader field and cutoff.

Run from the skill directory. The cutoff is inclusive. The script compares
adjacent equal windows, with recent and earlier counts in that order.

```sh
python3 scripts/trends.py papers.csv --as-of 2026-06-30 --totals field.csv > windows.csv
```

The script deduplicates within topics and emits fractions, not percentages.
A blank growth value means a zero previous count. Windows overlap across
durations and topics can overlap each other. Never add their counts. Check
raw growth against field share. Inspect false positives, synonyms, lag and
small samples before interpreting changes. When completeness is unclear,
show examples and the gap, omit population rates.

For close papers inspect shared authors, labs, code and derivative datasets
before calling them independent. Separate demand (a reproduced bottleneck)
from competition (same decision, mechanism and evaluation). Check whether
practitioners actually used the new capability. Multiple posts about a launch
count as one source. A rising topic with a crowded solution space can still
be a poor use of the next month.

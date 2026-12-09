---
name: workloom-alignment
description: Drive a workloom task through Phase 1.1 requirement alignment as one continuous design tree (fixed root nodes → full-frontier rounds → recommended answers → fact checks → convergence confirmation). Use whenever an active workloom planning task needs requirements aligned — including design-tree pressure-testing or stress-testing requests inside a workloom task, UI/test-first applicability decisions, or confirming alignment after prd.md changed. Not for generic standalone idea stress-testing outside any workloom task.
whenToUse: Use on any workloom task in Phase 1.1 (auto-entered at creation) or when the user asks to align requirements, review the design tree, pressure-test requirements, or grill a plan inside an active workloom planning task.
---

# Workloom Alignment

Phase 1.1 of the workloom workflow is one continuous alignment pass for the active task. You drive a single **design tree** to convergence and record every settled conclusion in `prd.md` as you go. How the PRD and the design preview are confirmed depends on autonomy: `manual` presents the prd.md content for the user to confirm and records it with `workloom_task_align` (`target=prd`, `action=confirm`); `semi`/`auto` auto-record the PRD, with one human design confirmation for `semi` design tasks; `auto` needs no human design confirmation. Every record stores only the confirmation time and a text summary, never a hash. The PLAN gets its own confirmation at 1.4 (`target=plan`) after the plan review.

This skill is the workloom-owned orchestration. Read `references/ui-design.md` only when the UI node applies, `references/test-first.md` only when the test-first node applies, and `references/plan-authoring.md` before authoring plan.md; keep the body lean and disclose branch knowledge on demand.

## Root family

Walk the fixed root nodes in order and branch dynamically underneath them:

1. **Goal and value** — what the user wants, why it matters, and what done looks like.
2. **Scope and non-goals** — what is in, what is explicitly out.
3. **Environment constraints** — platform, dependencies, performance, conventions, runtime.
4. **Observable acceptance** — the criteria an observer can use to tell done from not-done.
5. **UI and test-first applicability** — whether frontend UI presentation applies (read the UI axes reference and record a `## UI Design` section in prd.md when it does, declaring one design mode: required, existing, or none), and whether implementation requires test-first delivery (read the test-first reference and confirm the seams when it does).
6. **Key decisions** — unresolved user-observable behavior, scope boundaries, external contracts, and irreversible product costs; implementation means stay with the Developer.
7. **Edge cases, failure paths and alternatives** — the paths that make happy-path acceptance wrong, and the rejected alternatives worth recording.
8. **Convergence confirmation** — the check that the frontier is empty and the record is ready to confirm.

## Rounds

Work the tree in **rounds**. The **frontier** is every node whose prerequisites are settled: the questions you can ask now without guessing. Each round asks the whole frontier as one numbered batch (workflow questioning rules: user's language, options outside the question text, no interactive question tool), and merges questions that are highly related when answering one answers the other. After every user answer, recompute the frontier: new branches mean another round. Never declare convergence just because the user answered the current batch.

Every admitted decision node gets your **recommendation with the reasoning** in the same round, so the user is choosing between an informed default and an explicit alternative — never answering an open-ended prompt alone.

## Question admission

Before a node enters the user-question frontier, apply these gates in order:

1. **Inherited answer** — check the parent PRD, confirmed task documents, and explicit user constraints. Apply an existing answer and cite its source; do not ask for it again.
2. **Observable consequence** — require different answers to change what the user can do, see, or rely on, or to change scope, an external contract, or irreversible product cost. The Source line states the concrete consequence: with one option the user gets X; with the other the user gets Y.
3. **Decision ownership** — the user owns product tradeoffs; the agent owns implementation means. Investigate facts and choose reasonable defaults for internal details.
4. **Ready now** — ask only when the node's prerequisites are settled.

Timing constants, random-number algorithms, data structures, API shape, and test naming stay with the Developer unless they change an admitted outcome. Easier testing, cleaner code, or generic implementation risk alone does not make a user question.

Present every question with the same visual template so a long batch stays skimmable:

```text
❓ **Q1** - **<question title>**

**Source:** <one or two sentences stating the concrete facts that force this question — the conflicting constraints, the gap, or the earlier answer — written so the user can decide without opening anything; file links may follow in parentheses as optional evidence>.

- A. **<option label> (recommended)**: <content>.
- B. **<option label>**: <content>.

➡️ **Why:** <the one-sentence tradeoff behind the recommendation>.
```

The title line numbers the question as `❓ **Q<n>**` followed by a bold title; `❓` and `➡️` are fixed markers, the same on every question. Titles stay plain bold text — no `#` heading, no per-topic emoji. Labels and content follow the user's language.

The Source line must be self-contained: it states the conflict or constraint in plain words, with the relevant numbers and names inline (field names, thresholds, task ids). Bare file links are never enough — a Source the user must click to understand is a failed Source; links are optional evidence, not the substance.

**Fact nodes** are investigated by you — file, LSP, and web retrieval — only when a decision is blocked on a fact. Deep implementation research is not Phase 1.1 work: it belongs to Phase 1.2's Researcher after the PRD converges.

**Technical decision boundary**: the Question admission gates decide whether a technical topic belongs in the user batch; otherwise it is a Developer choice.

For implementation work, plan authoring follows convergence at Phase 1.3/1.4 (the plan is required for every full implementation task); read `references/plan-authoring.md` before writing: the plan meets the prescriptive bar — every step anchored to a concrete file and symbol, with its Edit carrying the five protocol fields in order (Input, Output, Preconditions, Procedure, Failure) as structured pseudocode — before 1.4 presents it.

## Recording

Write every settled conclusion into the task's `prd.md` incrementally. The full-task PRD uses a fixed section set — Context, Goal, Scope, Assumptions Constraints and Dependencies, Requirements, Acceptance Criteria, Edge Cases and Failure Paths, Risks and Open Questions, Alignment Decisions, References, Notes (`UI Design` joins when it applies) — and a section whose category does not apply keeps its heading with `none` or `not applicable` plus a short reason. Keep the reading main line intact: Context explains why the task exists, Goal states the outcome that follows from it, Scope bounds the work, and Requirements map onto the Acceptance Criteria — a reader who never saw the conversation must still understand why, what, and how done is judged.

Organize Requirements by capability or behavior and number them R1, R2, ... (each a single decidable statement); never stack entries in Q&A order or transcribe per-round replies as standalone requirement items. Number Acceptance Criteria as AC1, AC2, ... (each citing the R items it covers and carrying its verification method — a runnable command or an observable action plus expected result); the plan's steps later declare the AC numbers they cover, keeping the prd → plan → review → check chain traceable by number. Give every fact one primary home section and cross-reference it elsewhere instead of re-summarizing it. Record unresolved questions directly in `## Risks and Open Questions` — the main session decides convergence from that content, and no HTML marker exists anywhere in the flow.

`## Alignment Decisions` records only the decisions that change user-observable behavior, scope, an external contract, or irreversible product cost:

- the key choices and their recommended alternatives,
- rejected options and why,
- a convergence summary.

It never stores Q/A numbering, per-round replies, or a second copy of requirement text that already lives in its home section.

## Convergence protocol

The order is fixed:

1. The frontier is empty — no open node remains.
2. Finalize `prd.md` (all skeleton sections filled, decisions recorded).
3. Run `workloom_task_align` with `action=review`. It returns the prd content snapshot, `structureIssues`, `confirmBlockers` and `readyToConfirm` — no hash anywhere.
4. **Check `readyToConfirm` before involving the user.** While it is `false`, the current `prd.md` has content blockers — a missing `prd.md`, a missing H1, a missing skeleton section (for example `## Notes`), a section still holding its placeholder text, or a Requirements/Acceptance Criteria traceability defect (no R/AC items, duplicated numbers, an AC citing an undefined R, or a missing verification method). Fix every entry of `structureIssues` / `confirmBlockers` in `prd.md`, then re-run `action=review`. Do not show the snapshot to the user and do not request a confirmation while any content blocker remains.
5. With `readyToConfirm` true, under `manual` present the prd.md content to the user and ask them to confirm it; under `semi`/`auto` the PRD is auto-recorded, and a `semi` design task must first complete step 7.
6. Under `manual`, after the user confirms the content, run `workloom_task_align` with `target=prd`, `action=confirm`, and a non-empty `summary` of the confirmation (nodes covered, key decisions, confirmation result). The record stores only the confirmation time and the summary; repeating the confirm refreshes both, and no hash is computed, received, or returned. Under `semi`/`auto` the same call auto-records the PRD and ignores the `summary` argument.
7. For a `semi` design task, the human design confirmation uses this literal order: `workloom_task_align` with `target=design action=review` returns `readyToConfirm` true → ask the user to confirm the design preview → `workloom_task_align` with `target=design action=confirm` with a non-empty `summary` → a separate `workloom_task_align` call with `target=prd action=confirm` auto-records the PRD at the current manifest revision.
8. Keep the design and PRD calls independent: if the later PRD call fails, the human design confirmation stays recorded and the error states that the PRD was not recorded. A design revision requires repeating step 7 before refreshing the PRD confirmation; the PLAN still waits for the Judger review track to be clean and is never skipped at design confirmation time.

`readyToConfirm` covers prd/design content only: a missing `summary` is required for manual content confirmations and semi design confirmations, and ignored on auto-recorded paths; task status is a separate gate — neither belongs to the review's content diagnostics.

`workloom_task_align` runs only in the main session — the PRD/PLAN/design confirmations are user decisions, never a subagent one. If prd.md changes after the confirm, the record is not invalidated automatically: when the user proposes the change themselves, that message is the change confirmation — update the affected documents and re-run `action=confirm` to refresh the record, then continue without asking again; when you discover a blocker, a scope change, or an acceptance-baseline change yourself, re-enter alignment focused on the changed area, recompute the full frontier, and batch the questions to the user before touching the documents.

**Autonomy** changes who records the confirmations: `workloom_task_autonomy` switches the level (`manual`, `semi`, `auto`; task creation accepts the same values). New tasks default to `semi`; existing tasks keep their recorded value and are never migrated. `manual` keeps both PRD and PLAN content confirmations human (for design tasks the design preview is confirmed together with the PRD). `semi` auto-records both content confirmations — the PLAN only after the plan review track is clean — and adds exactly one human design confirmation for design tasks, in the four-step order of step 7. `auto` records everything automatically and needs no human design confirmation: drive the design tree to full recommendation convergence — every admitted decision node's recommendation and reasoning is the recorded outcome — then run `action=confirm`; the tool writes the credential with `source: auto` and the autonomy snapshot, so the confirmation origin stays auditable and distinguishable from a human confirmation. The review gates stay: `readyToConfirm` true still precedes any confirmation, and the plan-review-clean guard applies at every autonomy level.

## Boundaries

- Phase 1.1 converges requirements to a review-ready prd.md and records the PRD confirmation right there (target=prd, human under `manual`, auto-recorded under `semi`/`auto`). A `semi` design task adds one human design confirmation (target=design) before the auto-recorded PRD; `auto` needs none. The PLAN confirmation is the only later one, at 1.4 after the plan review; no other fixed document confirmation exists.
- Do not write implementation code during alignment.
- When the work contains three or more pieces that could be delivered and accepted independently, raise the split once scope and acceptance are determined; never create subtask tasks before the user confirms the candidate list and the split itself.

## Completion criteria

The frontier is empty, prd.md has no grey areas and records nothing undecided in Risks and Open Questions, `workloom_task_align` action=review returns `readyToConfirm` true, and the PRD confirmation is recorded via `action=confirm` (`target=prd`) — under `manual` with a non-empty summary right after the user confirms the content; under `semi`/`auto` auto-recorded, with a `semi` design task's human design confirmation already recorded from the four-step sequence in step 7.

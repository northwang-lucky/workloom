# workloom

workloom is a working method that has AI deliver requirements through a fixed process. It turns one requirement into clear role responsibilities and a traceable record.

[中文](./README.md)

## Contents

- [Quick start](#quick-start)
- [What workloom is](#what-workloom-is)
- [Role design](#role-design)
- [Role collaboration](#role-collaboration)
- [Workflow](#workflow)
- [Configuration](#configuration)

## Quick start

### Install the plugin

workloom is distributed as a DSH bundle named `@workloom-ai/dsh-workloom`. Install DeepSeek Harness first, then add workloom to your profile in either of the following ways.

#### Install with the dsh command

`dsh plugin` forwards its arguments to pnpm inside a profile. Use `add` with an install source. Replace `web` in the commands below with your profile name.

To install from npm:

```sh
dsh plugin --profile web add @workloom-ai/dsh-workloom
```

To install from this repository's Git subdirectory:

```sh
dsh plugin --profile web add github:northwang-lucky/workloom#path:packages/dsh-workloom
```

To uninstall, run `dsh plugin --profile web remove @workloom-ai/dsh-workloom`.

#### Install from the GUI

1. Open **Plugins** in the sidebar, or go to **Settings → Plugin management**.
2. Click **Add plugin**, or use the arrow beside it and choose **Install a third-party plugin**.
3. Enter `@workloom-ai/dsh-workloom`. This is the same spec that follows `dsh plugin add`.
4. Click **Install** and wait for the check and install to finish.
5. Click **Enable now** on the result page to activate the bundle.

### Initialize a project

Run `workloom init` in the project session. It creates or updates the `.workloom/` directory, which holds tasks, standards, and session records.

Then run `workloom-doctor` for a health check. It verifies configuration and injection.

### Walk through your first task

1. Describe what you want in the session. Be as specific as you can.
2. The main session decides whether it warrants a task and recommends. The task is created only after you confirm.
3. Requirements alignment begins. The main session asks in rounds along a design tree, listing all open questions each round. You answer them.
4. Once no grey area remains, the main session presents the PRD for your confirmation. This is the first confirmation.
5. When research is needed, the researcher writes findings to files.
6. The main session drafts the plan, the judger reviews it, and then you confirm the PLAN. This is the second confirmation.
7. After you confirm, the task enters execution. The developer writes code, and the checker designs and runs checks.
8. Once checks pass, the main session commits and archives the task.

Files and artifacts stay under `.workloom/`. The record survives when the session ends.

### Common entry points

- `workloom init`: create or update workloom assets in the project.
- `workloom-doctor`: check configuration and injection health.
- Requirements alignment, config edits, and session wrap-up run through skills. See [Skills you can invoke](#skills-you-can-invoke).

## What workloom is

AI coding has three common problems. Requirements are conveyed in a few sentences and easy to misread. The process scatters across conversation and is hard to look up later. When the work is done, there is no clear basis for judging it.

workloom addresses all three.

- Align before acting. Every decision in the requirements must be settled before implementation starts.
- Keep a record. Requirements, plans, research, and check results are written to files in the project.
- Make checks evidence-based. The checker follows a written list of checks and leaves evidence.

Think of it as a delivery discipline for AI. It defines who does what, and when, and what they hand over.

## Role design

A task is carried out by several roles. There are two kinds: the main session and executor roles.

### The main session

The main session is the coordinator, not the implementer. It does the following.

- Decide whether to create a task and manage task state.
- Align requirements with the user and collect the two content confirmations.
- Dispatch executor roles and receive their results.
- Commit code and archive tasks.

The main session has two boundaries. During implementation it does not write implementation code itself; code comes from the developer. During checking it may fix issues itself, then ask the checker to re-review.

This keeps the doers and the manager apart, so the process stays traceable.

### Six executor roles

| Role | Responsibility |
| --- | --- |
| ui-designer | UI design. Produces design drafts. |
| researcher | Technical research. Writes findings to files and reports only paths plus a one-line summary. |
| judger | Plan review. Audits the plan against the requirements and the real code. |
| developer | Implementation. Writes code and changes files. |
| frontend-developer | Frontend implementation. Touches only frontend UI files. Uses annotated placeholders when a backend interface is not ready. |
| checker | Checking. Designs checks first, then runs them item by item and records evidence. |

There are three reasons for this split.

1. Each role has a single responsibility.
2. Artifacts are written to files; handover uses file paths, not verbal retelling.
3. Roles are dispatched independently, so they can be brought in as needed.

### Effort tiers

Every executor role has an effort tier: low, medium, high, xhigh, or max. It controls how deeply the role reasons. Simple tasks use a lower tier, complex ones a higher tier. You can set it per role in the configuration; see [Configuration](#configuration).

### Recommended model configuration

Roles differ in what they do, so their models and effort tiers should differ too. The table below gives a recommendation per role; set it through `subagent_profiles` in the configuration.

| Role | Recommended model | Recommended effort | Focus |
| --- | --- | --- | --- |
| ui-designer | A flagship multimodal model | xhigh/max | Local design production and visual understanding |
| researcher | An economical flash-class model | medium/high | Exploration and speed |
| judger | A flagship model | xhigh/max | Finding plan flaws and raising plan quality |
| developer | An economical flash-class model | xhigh/max | Executing the plan |
| frontend-developer | An economical flash-class multimodal model | xhigh/max | Executing the plan and understanding visuals |
| checker | A flagship model | xhigh/max | Implementation quality and scenario design |

Three roles use flagship-class models. The ui-designer produces and reviews visual designs, the judger finds flaws in the plan, and the checker judges implementation quality and scenario design; all need stronger reasoning or visual understanding. The other roles use economical flash-class models, keeping their speed for exploration and execution. Frontend work reads mockups or interfaces, so it calls for a multimodal model.

## Role collaboration

Roles do not talk to each other directly. The main session coordinates, and artifacts are handed over through files.

### Who appears when

- Requirements alignment (text only): the main session converges with the user and writes conclusions into the PRD draft.
- Design step (when UI is involved): after text requirements are stable and before PRD confirmation, the ui-designer appears and produces the design draft, manifest, and previews.
- Research phase (optional): the researcher appears.
- Plan review: the judger appears.
- Implementation: the developer appears. For frontend UI work, the frontend-developer joins, each handling its own set of files.
- Checking: the checker appears.

### How artifacts are handed over

- Research findings go under the task's `research/` directory, one file per topic.
- Plan review findings go to `plan-review.md`.
- Check results go to `case-result.md`.
- Design inputs go to `design/authoring/`; the snapshot and manifest go to `design/versions/<revision>/` and `design/manifest.json`. Stable views are materialized by the tool.
- Check items go to v2 `case.md`, with a Design Baseline and a cross-platform runner.

The main session and roles pass only the paths to these files, not the full text.

### Customizing role prompts

You can append your own prompts for the main session and each executor role, to add team conventions, coding preferences, or reminders. The mechanism is three directories plus fixed file names; the content is injected into the matching role under a `## Local directives` section.

#### Three directories

- `$HOME/.workloom/prompts/`: the global layer, applied to every project on this machine.
- `.workloom/prompts/`: the project shared layer, for team-wide conventions, usually committed.
- `.workloom/prompts.local/`: the project local layer, for one machine only, not committed.

The layers stack in that order, with each later layer placed after the earlier ones. A missing directory means no fragments and no behavior at all.

#### File names and targets

Each directory holds Markdown files. The file name decides which role receives the text, and the file body is the full text.

| File name | Target |
| --- | --- |
| `main.md` | The main session |
| `ui-designer.md` | The UI Designer role |
| `researcher.md` | The researcher role |
| `judger.md` | The judger role |
| `developer.md` | The developer role |
| `frontend-developer.md` | The frontend-developer role |
| `checker.md` | The checker role |
| `all.md` | Every target |

`all.md` applies to the main session and every executor role, and within each layer it is placed before that layer's role-specific file.

#### Notes

Empty files, hidden files, and non-`.md` files are skipped. A file name must be one from the table above; a wrong name raises an error listing the valid names instead of failing silently. For example, to add a convention for the developer role, place a `developer.md` in any layer with the text you want to append.

## Workflow

A complete task goes through ten phases. Implementation and checking run in parallel. User confirmations and check results can loop back. The diagram shows the whole path.

```mermaid
graph LR
    A(["Align requirements"]) --> B["Write PRD draft"]
    B --> U{"New design needed?"}
    U -->|"Yes"| V["Dispatch ui-designer"]
    V --> W["Produce design draft, manifest, previews"]
    U -->|"No"| C{"Confirm PRD and design?"}
    W --> C
    C -->|"No"| B
    C -->|"Yes"| D{"Research needed?"}
    D -->|"Yes"| E["Dispatch researcher"]
    E --> F["Report findings"]
    F --> G["Write PLAN"]
    D -->|"No"| G
    G --> H{"User confirms?"}
    H -->|"No"| G
    H -->|"Yes"| I["Dispatch developer"]
    H -->|"Yes"| J["Dispatch checker"]

    subgraph impl["Implementation track"]
        I --> K["Code implementation"]
    end

    subgraph check["Check track"]
        J --> L["Design CASE"]
        L --> M{"Main session approves?"}
        M -->|"No"| J
    end

    K -.-> N["Run CASE"]
    M -->|"Yes"| N
    N --> O{"Checks pass?"}
    O -->|"Yes"| P(["Archive task"])
    O -->|"No"| Q["Main session fixes issues"]
    Q --> N

    classDef terminal fill:#f3e8ff,stroke:#a78bfa,stroke-width:1px
    classDef action fill:#eef2ff,stroke:#818cf8,stroke-width:1px
    classDef decision fill:#fef9c3,stroke:#eab308,stroke-width:1px
    class A,P terminal
    class B,E,F,G,I,J,K,L,N,Q,V,W action
    class C,D,H,M,O,U decision
```

### Phase one: planning

1.0 Create task. You describe what you want. The main session decides whether it warrants a task. When the change is small, low-risk, and settled, it recommends fixing it directly instead. It always asks you before creating a task.

1.1 Align requirements. The main session asks in rounds along a design tree, covering goal, scope, constraints, acceptance, UI and test-first applicability, key decisions, and edge cases. It lists all open questions each round. Conclusions go into `prd.md`. For tasks that need a new visual solution, the mode is confirmed explicitly as required, existing, or none; it is never inferred from the title. Once the text requirements are stable, the ui-designer is dispatched to produce the design. This happens before PRD confirmation, inside Phase 1.1, and is not a separate phase. Once no grey area remains, `manual` asks you to confirm the PRD content and key design preview together (the first human confirmation and a hard gate before implementation); `semi` auto-records the PRD and adds one human design confirmation for design tasks; `auto` records everything automatically.

1.2 Research, optional. When code or technical investigation is needed, the researcher appears and writes findings to `research/`.

1.3 Configure context. The main session fills the relevant standards and research files into `implement.jsonl` and `check.jsonl`. These lists hold only what the current phase actually needs.

1.4 Review and start. The main session drafts `plan.md`, the judger reviews it first, and after handling the findings the main session presents the PLAN for your confirmation. This is the second confirmation. After you confirm, the task enters execution.

### Phase two: execution

Implementation and CASE design run in parallel. Both tracks must be ready before checking starts.

2.1 Implement. The developer writes code. For tasks with frontend UI work, the frontend-developer handles the frontend files and implements against the same design manifest and notes. The main session does not write implementation code itself in this phase.

2.2 Design CASE. The checker reads the requirements, plan, and standards, and writes v2 `case.md`. Every acceptance criterion maps to at least one check item, every changed file to at least one static review item, every design screen to a same-revision visual check, and each target platform names a runner with a selection reason.

2.3 Check. The checker runs `case.md` item by item with the selected runner on the target platform, recording the actual command, exit code, and evidence in v2 `case-result.md`. Desktop opening and visual judgment are reviewed by a human with recorded evidence; the machine checks only non-empty fields, existing evidence files, and exit code 0, and never claims to recognize screenshot source or authenticity. Incremental coverage is measured over changed lines; shortfalls carry per-file reasons for the main session to accept or rework.

2.4 Commit. Once checks pass, the main session commits. Branch merging also happens in the main session.

### Phase three: wrap-up

3.1 Archive. When the task is done, it is archived and the worktree is cleaned up. A container task waits for all subtasks before archiving. A task with a `parent` cannot be archived on its own and `force` cannot bypass this hard guard; it is archived only by archiving the parent, which cascades the whole tree. Mis-created or not-started planning tasks can be permanently removed with `workloom_task_delete`, or in one batch with `workloom_task_batch_delete`: only tasks with no children and no worktree qualify, deletion is permanent with no recycle bin and no recovery, and `force` is not supported.

### Content confirmations and autonomy

The workflow has two fixed content credentials: PRD at 1.1 and PLAN at 1.4. Both must be recorded before work begins; new tasks default to `semi`, while existing tasks keep their recorded value and are never migrated. `manual` leaves both to you; `semi` auto-records both and adds exactly one human confirmation of the design preview for design tasks; `auto` records everything automatically with no human design confirmation. Switching autonomy only affects confirmations that have not happened yet and never rewrites an existing record.

For design tasks the PRD, PLAN and design credentials all carry the current manifest designRevision and append `Design revision: N` to the summary. A visible revision requires re-stamping at the same version; stale credentials cannot pass and force cannot bypass the gate. A `semi` design task follows a fixed order: `workloom_task_align` with `target=design action=review` must be ready, you confirm the design preview, `target=design action=confirm` records a non-empty summary, and a separate `target=prd action=confirm` call auto-records the PRD. The calls stay independent: if the PRD call fails, the design confirmation is kept and the error states that the PRD was not recorded.

### Task splitting

When a task holds three or more independently deliverable pieces, the main session recommends splitting it. It always asks you before splitting. Only after you confirm the split, choose to create the subtasks one by one with `workloom_task_create` or all at once with `workloom_task_batch_create`; each subtask hangs under the main task and runs the full lifecycle. The batch tool validates the whole array before any write: any invalid item fails the entire batch with a `tasks[index]` error and writes nothing, parent tasks must already exist, and the session active task stays unchanged even when every item is a top-level task. The container task does the final acceptance and archiving. A task with a `parent` cannot be archived on its own and `force` cannot bypass the guard; it is archived only through the parent cascade.

### Task metadata maintenance

To change task metadata after creation, call `workloom_task_batch_update` with a non-empty `updates` array. Each item locates a task with `taskPath` and carries at least one of six allowed fields: title, description, priority, assignee, notes, scope. The tool never writes lifecycle fields such as status, stage, autonomy and mode, nor parent-child relations, hooks, confirmations or audit records; an item carrying any of them is rejected.

The whole batch is pre-validated before any write. An invalid value, a missing or duplicate task path, or a path in the read-only archive fails the entire batch and writes nothing, with an `updates[index]` error. Tasks in the read-only archive area are never modified, while planning, in_progress and completed tasks in the active area can be maintained. A title change touches task.json only and does not update the prd.md H1; the active task stays unchanged and no hooks run.

### Customizing workflow guidance

The workflow has two layers. The state machine is fixed: states, steps, and transitions ship with the package and cannot be changed by a project, while the natural-language guidance for each step has shipped defaults that a project can override.

The override file is `.workloom/workflow.override.md`, optional, and placed at the project root. It changes only how a step is done, such as tweaking wording, adding team conventions, or emphasizing a check. It never changes the state machine, so stage order and transitions stay untouched.

Teams can use it to make guidance fit their habits without changing the process structure.

The built-in workflow contract lives at [`packages/core/resources/workflow/workflow.md`](packages/core/resources/workflow/workflow.md). It lists every state, step id, and its default guidance, so compare it before writing an override.

The file is Markdown. Tags and headings decide which part is overridden, and there are two kinds of block.

- A state guidance block wraps its text in a pair of `[workflow-state:name]` tags, overriding the guidance injected for that state. The name must be one of the built-in states: `no_task`, `planning`, `in_progress`, `completed`.
- A step body block starts with `#### step-id original title` followed by the new text, overriding how that step is done. The step id must be a built-in one such as `1.1` or `2.3`; keep the original title.

Write only the blocks you want to change; everything else keeps the shipped content. Using a state name or step id that is not built in raises an error. `[workflow-norms]` is contract-level and cannot be overridden.

Here is an example that changes only the planning guidance and the body of step 2.3.

```markdown
[workflow-state:planning]
Check that every acceptance criterion is decidable before moving on, and ask the user about any doubt.
[/workflow-state:planning]

#### 2.3 Check
Run case.md in order, record the actual action and evidence for each item, and collect coverage separately.
```

### Skills you can invoke

Besides capabilities the workflow loads automatically, you can invoke the following four skills in a session.

| Skill | When to use | What it does |
| --- | --- | --- |
| `workloom-packages-scan` | You want to scan the package structure | Produces packages candidates and worktree setup commands, and detects the language stack. |
| `workloom-config-edit` | You want to change a config field | Edits configuration with the five-step discipline so fields cannot be written wrong. |
| `workloom-finish` | The session is ending | Checks dirty files, archives the task, and separates work commits from bookkeeping commits. |
| `workloom-update-spec` | You want to record a team standard | Maintains entries under `.workloom/spec/`. |

Invoking is simple. Say the trigger phrase, such as "scan packages", "configure config.local.json", or "finish", or name the skill directly.

One note. CASE design, task continuation, and plan migration run through the workflow contract. They have no separate skill.

### Design artifacts

workloom uses OpenPencil to generate design drafts locally. The files live under the task's `design/` directory: an editable `.fig`, a manifest, notes, previews, and design tokens. No cloud service or third-party account is involved.

For manual acceptance, open `design/ui.fig` in the official OpenPencil desktop app. After a user edits and saves in the desktop app, the main session adopts the change as a new revision. Once the task is archived, the archived design draft can still be opened in the desktop app.

## Configuration

workloom configuration spans three layers, each overriding the one before it.

### Three files

- `$HOME/.workloom/config.json`: the global layer, applied to every project on this machine.
- `.workloom/config.json`: the project layer, shared by the team and usually committed.
- `.workloom/config.local.json`: the local layer, for one machine on one project, not committed.

Layers load in this order: global, project, local. Each later layer overrides earlier ones. Each layer can also use a `.js` file, which is a factory function. Keep only one form per layer, json or js.

The global layer accepts only project-independent fields: `subagent_profiles`, `archive_auto_commit`, `prompt_injection`, and `executor`. Putting `packages`, `hooks`, `worktree`, or `coverage` in the global layer raises an error; those fields belong in the project layer.

### Eight fields

Configuration fields use snake_case. The loader converts them to the runtime shape.

| Field | Purpose |
| --- | --- |
| `packages` | Which packages the project has, with paths and worktree setup commands. |
| `worktree` | Worktree toggle, branch naming template, and cleanup mode. |
| `hooks` | Lifecycle hooks at four points: create, start, finish, archive. |
| `subagent_profiles` | Matched by main model; sets model, effort, and failover chain per role. |
| `prompt_injection` | Prompt skip keyword. |
| `executor` | Concurrency cap for executor roles. |
| `archive_auto_commit` | Whether to commit automatically when a task is archived. |
| `coverage` | Coverage threshold and language settings. |

`subagent_profiles` ties directly to role design. It matches by main model and sets the model and effort for each role. The failover chain for model access failures is also configured here.

`coverage.threshold` defaults to 90; checks require incremental coverage to be strictly greater than it. `coverage.languages` sets the report format and generation command per language.

### How to edit configuration

Config edits go through the `workloom-config-edit` skill, in five steps.

1. Read the current state. Read the raw file and the merged config, and identify which layer each field comes from.
2. Propose the change. Show the fields and values as a diff and check them against the whitelist. Reject fields outside it.
3. Wait for your confirmation. If the proposal changes, show it again and confirm again.
4. Back up and write. Change only the agreed fields, keep every other byte intact, and write atomically.
5. Validate with `workloom-doctor`. Restore the backup if anything fails.

One warning here. The loader silently ignores unknown top-level fields, so a typo raises no error. Do not skip the whitelist check in step two.

### Difference from workflow override

`.workloom/workflow.override.md` changes step guidance; see [Customizing workflow guidance](#customizing-workflow-guidance). Configuration manages project and role parameters. Keep the two distinct.



/**
 * surface：两个 adapter（dsh/pi）契约面共享常量（新增抽象，TypeScript）。
 *
 * 设计意图：
 * - 命令/工具名、注册描述、参数描述、错误前缀等「宿主注册面文案」在两个
 *   adapter 中逐字重复，统一收敛到这里，随 core 版本走；
 * - 全部文案英文、逐字提取自下沉前 adapter 现状（不得改写措辞），键名小驼峰；
 *   例外：init 描述以真实行为为准（幂等表述），其余文案保持逐字；
 * - 全部 `as const`：类型即字面量，注册面与 adapter 消费处共享同一文本。
 */


/** 两个 slash 命令名（连字符；DeepSeek Harness 命令名不支持冒号）。
 * continue/finish 已改造为同名 skill（skills/workloom-*），不再注册为命令。 */
export const COMMAND_NAMES = {
  init: 'workloom-init',
  doctor: 'workloom-doctor',
} as const

/** 两个命令的 register 描述文案（两 adapter 现状逐字相同）。 */
export const COMMAND_DESCRIPTIONS = {
  init: 'Initialize the .workloom skeleton (idempotent; missing pieces are filled, existing content is never overwritten)',
  doctor:
    'Run a structured workflow health check (results are handed to the model as JSON)',
} as const

/** 十九个工具名（十六个任务工具 + executor + 步骤详情 + 设计工具，模型可见）。 */
export const TOOL_NAMES = {
  taskCreate: 'workloom_task_create',
  taskBatchCreate: 'workloom_task_batch_create',
  taskBatchUpdate: 'workloom_task_batch_update',
  taskStart: 'workloom_task_start',
  taskCheck: 'workloom_task_check',
  taskComplete: 'workloom_task_complete',
  taskMerge: 'workloom_task_merge',
  taskFinish: 'workloom_task_finish',
  taskArchive: 'workloom_task_archive',
  taskDelete: 'workloom_task_delete',
  taskBatchDelete: 'workloom_task_batch_delete',
  taskList: 'workloom_task_list',
  taskAlign: 'workloom_task_align',
  taskCase: 'workloom_task_case',
  taskPlanReview: 'workloom_task_planreview',
  taskAutonomy: 'workloom_task_autonomy',
  executor: 'workloom_execute',
  step: 'workloom_step',
  design: 'workloom_design',
} as const

/** 全部工具的 register 描述文案（两 adapter 逐字相同）。 */
export const TOOL_DESCRIPTIONS = {
  taskCreate: 'Create a new workloom task in planning state (with prd.md skeleton and jsonl seeds)',
  taskBatchCreate:
    'Create multiple planning tasks in one call from a non-empty tasks array; each item uses the single-create fields and defaults. The entire batch is validated before any write: an invalid field, an unknown field, a duplicate slug or derived path, or a conflict with an existing task fails the whole batch with a tasks[index] error and writes nothing. Parent tasks must already exist before the call. Every item runs the same hooks and skeleton generation as a single create, and the session active task is never changed, not even when all items are top-level tasks',
  taskBatchUpdate:
    'Update metadata fields on multiple tasks in one call from a non-empty updates array; each item takes taskPath plus at least one of six allowed fields (title, description, priority, assignee, notes, scope). The entire batch is pre-validated before any write: an unknown field, an invalid value, a missing or duplicate path, or an archived task fails the whole batch with an updates[index] error and writes nothing. Only declared fields are written; lifecycle, relation, hooks and confirmation fields stay untouched. Tasks in the read-only archive area are never modified, and completed-not-archived tasks only allow metadata maintenance. The title changes task.json only and does not update the prd.md H1; the session active task is never changed',
  taskStart:
    'Move the active task (or the given taskPath) from planning to in_progress (gated on a filled prd.md, recorded PRD and PLAN content confirmations, and effective jsonl records; force bypasses and is recorded)',
  taskCheck:
    'Record the 2.3 check pass credential (summary) into task.json check (required before archiving; force bypasses and is recorded; the optional coverageWaiver records an approved below-threshold exemption with its reason, bound to the RESULT code fingerprint)',
  taskComplete:
    'Mark the task completed without archiving (completed-not-archived: the task stays in place awaiting the parent cascade archive; force bypasses and is recorded)',
  taskMerge:
    'Merge the task branch into the base branch in the main checkout per the worktree.cleanup config mode (merge-* true merge, rebase-* rebase + fast-forward; 2.4 step, main session only, requires a recorded check; refuses keep-branch/manual modes and when the branch content is already merged)',
  taskAlign:
    'Content confirmation for the PRD, the PLAN and the design: target=prd (default), target=plan or target=design (semi design tasks only); action=review returns the current content snapshot with structural issues and the readyToConfirm flag without writing; action=confirm records the confirmation (time + summary, no hashes; atomic, main-session only; the PLAN confirmation requires the PRD confirmation first, and a semi design task requires target=design confirmation before the PRD is auto-recorded)',
  taskCase:
    'CASE review: action=review returns the current case.md snapshot, structural issues, blockers, the readyForExecution flag and the current designSession without writing; the main session reviews the CASE against the PRD, the PLAN and the actual code, then continues the same design session for execution (main-session only, no user approval and no confirmation record)',
  taskPlanReview:
    'Mark the plan review track phase (main-session only): revising enters a revision round after Judger findings (the round counter is recorded); clean records the review as converged with zero findings (required before the PLAN confirmation). The reviewing phase is not marked here — a judger dispatch with purpose plan-review sets it automatically',
  taskFinish: 'Clear the session task pointer for this session (status unchanged)',
  taskArchive:
    'Archive the task (completed + moved to archive/, optional git auto-commit; requires a recorded check unless force is set); a task with a parent cannot be archived directly and force cannot bypass this hard guard — archive the parent task instead to cascade all its children',
  taskDelete:
    'Permanently delete a not-started planning task (taskPath required, relative to .workloom, under tasks/): the task directory and every pointer to it are removed with no recycle bin and no recovery; the task must have no children and no worktree, and force is not supported; deleting a task with a parent also removes its path from the parent children in the same call',
  taskBatchDelete:
    'Permanently delete several not-started planning tasks in one call from a non-empty taskPaths array; every item uses the same rules as workloom_task_delete. The entire batch is pre-validated before any write: duplicate paths, intra-batch parent-child pairs, an invalid path or state, or a worktree fails the whole batch with a tasks[index] error and deletes nothing, leaving parent children and pointers unchanged. Runtime filesystem failures are reported per item in deleted/failures without cross-directory rollback. There is no recycle bin, no recovery and no force',
  taskList: 'List task summaries (optionally filtered by status)',
  taskAutonomy:
    'Set the task autonomy level (manual/semi/auto): manual keeps both PRD and PLAN content confirmations human; semi auto-records the PRD and PLAN confirmations (the PLAN once the plan review track is clean) and requires one human design confirmation for design tasks; auto auto-records both content confirmations and needs no human design confirmation. Auto-recorded confirmations carry an audit trail (source + autonomy snapshot). The switch only affects confirmations that have not happened yet and is logged with a timestamp',
  executor:
    'Dispatch a workloom executor subagent (researcher/developer/frontend-developer/checker/judger/ui-designer) with the task context inlined; the child session stays continuable, so pass continue_executor to follow up in the same session (same role only)',
  step: 'Show the body of one workloom workflow step (e.g. 1.1) from the workflow contract',
  design:
    'Local design lifecycle (create/revise/adopt/export/inspect) over an immutable versioned snapshot; writes are authorized by role, task, stage and session, with a single atomic manifest pointer',
} as const

/**
 * 全部工具的一行速览（宿主注册自定义工具时的 promptSnippet 文案面：缺省时
 * 自定义工具不进入 system prompt 的 Available tools 区，模型「看不到」会拒绝
 * 调用，2026-08-26 真机验证教训）；键集与 TOOL_NAMES 对齐由 surface.test 钉住。
 */
export const TOOL_SNIPPETS = {
  taskCreate:
    'workloom_task_create(title, package, slug?, priority?, description?, parent?, mode?, autonomy?) — create a task',
  taskBatchCreate:
    'workloom_task_batch_create(tasks) — create several tasks after validating the whole batch; active task unchanged',
  taskBatchUpdate:
    'workloom_task_batch_update(updates) — update metadata on several tasks after validating the whole batch; archive read-only, prd.md H1 unchanged',
  taskStart: 'workloom_task_start(taskPath?, force?, reason?) — move the task to in_progress',
  taskCheck:
    'workloom_task_check(summary?, taskPath?, force?, reason?, coverageWaiver?) — record the 2.3 check pass',
  taskComplete:
    'workloom_task_complete(taskPath?, force?, reason?) — mark the task completed without archiving',
  taskMerge:
    'workloom_task_merge(taskPath?) — merge the task branch into the base branch (2.4, per worktree.cleanup mode)',
  taskAlign:
    'workloom_task_align(action, taskPath?, target?, summary?) — review or confirm the PRD/PLAN/design',
  taskCase:
    'workloom_task_case(action, taskPath?) — review the task CASE before continuing the design session',
  taskPlanReview:
    'workloom_task_planreview(phase, taskPath?) — mark the plan review track revising/clean',
  taskFinish: 'workloom_task_finish(taskPath?) — clear the session task pointer',
  taskArchive:
    'workloom_task_archive(taskPath, autoCommit?, force?, reason?) — archive the completed task; a task with a parent cannot be archived directly (force cannot bypass), archive the parent to cascade',
  taskDelete:
    'workloom_task_delete(taskPath) — permanently delete a not-started planning task (no recovery, no force)',
  taskBatchDelete:
    'workloom_task_batch_delete(taskPaths) — permanently delete several not-started planning tasks after validating the whole batch; no recovery, no force',
  taskList: 'workloom_task_list(status?) — list task summaries',
  taskAutonomy:
    'workloom_task_autonomy(taskPath?, autonomy) — switch the task autonomy level (manual/semi/auto)',
  executor:
    'workloom_execute(role, prompt, taskPath?, model?, effort?, title, force?, reason?, continue_executor?, reinject?, purpose?) — dispatch or continue an executor',
  step: 'workloom_step(stepId) — show one workflow step body',
  design:
    'workloom_design(action, taskPath?, baseRevision?, jsx?, designNotes?, sourcePath?, nodeId?) — create/revise/adopt/export/inspect a local design snapshot',
} as const

/** 工具参数描述文案（两 adapter 现状逐字相同；taskPath 有三处变体）。 */
export const PARAM_DESCRIPTIONS = {
  /** 支持活跃任务回退的任务工具（start/check/complete/finish/align）的 taskPath 参数。 */
  taskPath: 'Task directory relative to .workloom; defaults to the active task',
  /** 必填 taskPath 变体（archive）：缺参即报错，不回退活跃任务。 */
  taskPathRequired:
    'Task directory relative to .workloom; required (no session-task fallback)',
  /** executor 工具的 taskPath 参数（措辞多了 of this session）。 */
  taskPathExecutor:
    'Task directory relative to .workloom; defaults to the active task of this session',
  /**
   * batch_delete 的 taskPaths 数组参数（非空、逐项复用单删规则；宿主 schema 无 minItems）。
   */
  taskPaths:
    'Non-empty array of task directory paths relative to .workloom (each starts with tasks/ and is not in tasks/archive/); every item is validated with the same rules as workloom_task_delete before any directory is removed, duplicates and intra-batch parent-child pairs are rejected, and the non-empty check is enforced by core with a tasks[index] error',
  title: 'Task title',
  /**
   * batch_create 的 tasks 数组参数（每项复用单任务字段；整批预校验后才写入，
   * parent 必须已存在，活跃任务不变）。
   */
  tasks:
    'Non-empty array of task creation objects; each item takes the same fields as workloom_task_create (title, package, slug?, priority?, description?, parent?, mode?, autonomy?). The entire array is validated before any write: parent tasks must already exist, and the session active task is never changed',
  /**
   * batch_update 的 updates 数组参数（每项 taskPath 加至少一个资料字段；整批预校验后才写入）。
   */
  updates:
    'Non-empty array of update objects; each item requires taskPath and carries at least one of six allowed metadata fields (title, description, priority, assignee, notes, scope). The entire array is pre-validated before any write: an unknown field, an invalid value, a missing or duplicate path, or an archived task fails the whole batch with an updates[index] error and writes nothing. The session active task is never changed',
  /** batch_update 的 assignee 参数（字符串资料字段，非生命周期字段）。 */
  assignee: 'Optional assignee string to write into task.json (metadata only)',
  /** batch_update 的 notes 参数（字符串资料字段，非生命周期字段）。 */
  notes: 'Optional notes string to write into task.json (metadata only)',
  /** batch_update 的 scope 参数（字符串资料字段，非生命周期字段）。 */
  scope: 'Optional scope string to write into task.json (metadata only)',
  /** create 工具的 package 参数（必填归属，与 worktree 开关无关）。 */
  package:
    'Required package key from the "packages" map in .workloom/config.json (the package this task belongs to)',
  /** create 工具的 slug 参数（目录名的 MM-DD 段由工具生成，调用方不得自带）。 */
  slug:
    'Optional kebab-case slug; derived from title when omitted. Do not include the MM-DD date prefix: the task directory adds it automatically',
  priority: 'Priority: P0/P1/P2/P3; defaults to P2',
  description: 'Optional task description',
  /** create 工具的 parent 参数（父任务相对路径；模型记录子任务时挂载）。 */
  parent:
    'Optional parent task relative path (tasks/<id> or <id>); the task is recorded as its child',
  /** create 工具的 mode 参数（三值：light/standard/parent，缺省 standard）。 */
  mode:
    'Optional task mode: "light" for a lightweight task that the main session implements, self-checks, and commits itself (no executor dispatch, relaxed start/check gates); "standard" (default) for the full workflow with executor dispatch and the CASE track; "parent" for a container task that orchestrates child tasks',
  /** 自治度参数（create 与 workloom_task_autonomy 共用；三值互切，只影响未发生的确认）。 */
  autonomy:
    'Task autonomy level (new tasks default to "semi"): "manual" (both PRD and PLAN content confirmations are human), "semi" (PRD and PLAN confirmations are auto-recorded with an audit trail; design tasks additionally require one human design confirmation via workloom_task_align target=design), or "auto" (all content confirmations are auto-recorded and no human design confirmation is needed); switching only affects confirmations that have not happened yet',
  autoCommit: 'Override the config archive_auto_commit for this archive',
  status: 'Filter: planning/in_progress/completed',
  /** check 工具的 summary 参数（2.2 通过摘要）。 */
  summary: 'Summary of the passed check (what was verified)',
  /** check 工具的覆盖率不达标豁免参数（原因必填，指纹由服务端从 RESULT 读取）。 */
  coverageWaiver:
    'Optional approved below-threshold coverage waiver: an object with a required non-empty reason; the code fingerprint is bound to the RESULT automatically and the waiver is recorded with the check credential',
  /** align 工具的参数：动作（review 只读诊断 / confirm 写入确认记录）。 */
  action:
    'Alignment action: review returns the current PRD/PLAN/design snapshot, structural issues and the readyToConfirm flag without writing; confirm records the content confirmation for the reviewed document',
  /** align 工具的 target 参数（确认对象：PRD 缺省；PLAN 须在 PRD 之后；design 仅 semi 设计任务）。 */
  target:
    'Confirmation target: prd (default) confirms the PRD content; plan confirms the PLAN content and requires the PRD confirmation to be recorded first; design confirms the design preview of a semi design task and must precede the auto-recorded PRD',
  /** align 工具 confirm 的摘要参数（manual 内容确认与 semi 设计确认必填，其余自动路径忽略）。 */
  alignmentSummary:
    'Content confirmation summary of the reviewed PRD or PLAN (coverage, key decisions, and the confirmation result); required for manual content confirmations and for semi design confirmations, ignored on auto-recorded paths',
  /** case 工具的参数：动作（review 只读诊断；主会话复核后直接执行，无确认动作）。 */
  caseAction:
    'CASE action: review returns the current case.md snapshot, structural issues, blockers, readyForExecution and the current designSession without writing; there is no confirm action — the main session reviews the CASE and then continues the design session for execution',
  /** executor 工具的 purpose 参数（checker：CASE 设计/执行轮；judger：plan-review 评审派发）。 */
  executorPurpose:
    'Optional dispatch purpose: checker accepts case-design (keeps the current stage and records the design session) or execution (continues the reviewed design session for actual execution and enters check stage; the checker default); judger accepts plan-review (a PLAN review dispatch: the task planReview phase is automatically set to reviewing). Other roles take no purpose',
  /** planreview 工具的 phase 参数（Owner 手动标记的两个相位）。 */
  planReviewPhase:
    'Plan review track phase to mark: revising enters a revision round after Judger findings (the round counter is recorded); clean records the review as converged with zero findings (the PLAN confirmation requires clean)',
  force: 'Bypass the failing workflow gate(s); every actually bypassed gate is recorded in task.json overrides',
  reason:
    'Required non-empty reason when force is true (recorded per bypassed gate for audit)',
  /** executor 工具的 force 参数（语义：覆盖与配置冲突的 model/effort，reason 必填）。 */
  forceExecutor:
    'Override a conflicting executor model/effort config; requires a non-empty reason (recorded in task.json overrides)',
  /** executor 工具的 reason 参数（force 为 true 时必填）。 */
  reasonExecutor: 'Required non-empty reason when force is true (recorded for audit)',
  /** executor 工具的 title 参数（schema 必填非空；子会话语义标题，前缀由 executor 组装）。 */
  titleExecutor:
    'Required semantic part of the child session title; the executor assembles it as [<RoleLabel>] <title>',
  role: 'Executor role: researcher, developer, frontend-developer, checker, judger, or ui-designer',
  model:
    'Model id for the executor subagent; supports "provider/model" prefix (required for cross-provider dispatch). Falls back to the matching subagent_profiles entry (by main session model; per-role settings live at subagent_profiles[i].roles.<role>), then the parent session model. Passing this overrides the three-tier config resolution (global > project > project-local); pass it only when the user explicitly asks to change the executor model',
  effort:
    'Reasoning effort: low/medium/high/xhigh/max; falls back to the matching subagent_profiles entry (subagent_profiles[i].roles.<role>), then the parent session effort. Passing this overrides the three-tier config resolution (global > project > project-local); pass it only when the user explicitly asks to change the executor effort',
  prompt: 'Task instructions for the executor subagent',
  /** executor 工具的 continue_executor 参数（续用同一 continuable 会话；同角色边界）。 */
  continueExecutor:
    'Reuse the same continuable executor session instead of dispatching a new one: pass "latest" to reuse the most recent same-role dispatch of this task, or pass the recorded childId (session id) of a previous same-role dispatch; cross-role reuse is rejected. A continuation cannot rebind the executor model/effort bound at its original dispatch: to change the model or effort, start a new dispatch instead',
  /** executor 工具的 reinject 参数（续接全量重注入开关；默认关）。 */
  reinjectExecutor:
    'Continue by re-injecting the full task context into the existing session instead of sending only the incremental instruction; off by default, use only when context was lost to compaction',
  stepId: 'Workflow step id, e.g. 1.1 or 2.1',
  /** 设计工具 action（五值条件 schema；与 taskAlign 的 action 区分）。 */
  designAction:
    'Design action: create (baseRevision 0), revise (current positive revision), adopt (0 when no manifest, otherwise current revision), export (current revision), or inspect (baseRevision optional)',
  /** 设计工具 taskPath（与主会话/执行器任务归属比对）。 */
  designTaskPath: 'Task directory relative to .workloom whose design is operated on',
  /** 设计工具 baseRevision（create=0；revise/export=当前正整数；adopt>=0；inspect 可选）。 */
  designBaseRevision:
    'Expected design revision: create requires 0, revise/export require the current positive revision, adopt accepts 0 or the current revision, inspect may omit it',
  /** Design JSX 输入（create/revise 用；也可从 design/authoring/ 读取）。 */
  designJsx: 'Design JSX source for create/revise; omitted values are read from design/authoring/',
  /** 设计说明（designNotes.md 正文）。 */
  designNotes: 'Design notes materialized into design.md',
  /** adopt 来源（主会话专用：.fig 文件或含 manifest/design.md/previews/tokens/assets 的设计包目录）。 */
  designSourcePath: 'Adopt source: a .fig file or a design package directory (main session only)',
  /** inspect 的按需节点查询（reference 快照返回能力错误）。 */
  designNodeId: 'Optional node id for a bounded inspect subtree query; reference-only snapshots reject node queries',
} as const

/** 错误消息前缀（命令/任务工具/executor/步骤工具）。 */
export const ERR_PREFIX = {
  command: 'workloom command',
  taskTool: 'workloom task tool',
  executor: 'workloom executor',
  stepTool: 'workloom step tool',
} as const

/**
 * 模型继承父会话时的展示标签（receipt 主模型位口径唯一单源）：核心导出，
 * adapter 侧轮换池构建等消费方直接复用本常量，禁止自造同值字符串。
 */
export const PARENT_MODEL_LABEL = '<parent session>'

/** executor 子代理无文本输出时的返回提示（运行时文案英文）。 */
export const EMPTY_OUTPUT_TEXT = 'The executor subagent produced no text output.'

/**
 * 续派重绑定拒绝文案（两 adapter 共享常量，消除双份维护）。
 * continue_executor 与 model/effort 同传一律 fail loud——子会话 model/effort 在派发时刻已绑定，
 * sendMessage 无模型重绑接缝，静默丢弃会让回执谎报生效；换模型必须新开派发。
 */
export const CONTINUE_REBIND_REJECT_TEXT =
  'continue_executor cannot be combined with model/effort: the child session keeps the ' +
  'model/effort bound at its original dispatch and sendMessage has no rebinding seam. ' +
  'To change the model or effort, dispatch a new executor without continue_executor.'

/** continue_executor 的 latest 魔法值（两 adapter 共享，取同角色最近一条派发的 childId）。 */
export const CONTINUE_EXECUTOR_LATEST = 'latest'

/**
 * 续用拒绝文案（两 adapter 共享 builder，消除双份维护；与 CONTINUE_REBIND_REJECT_TEXT
 * 同属 continue_executor 拒绝面，逐字一致由共享实现保证）。
 */

/** latest 无同角色记录时的提示文案。 */
export function buildContinueNoDispatchText(role: string): string {
  return (
    `no previous ${role} executor dispatch with a recorded child id was found for this task; ` +
    `dispatch a new executor or pass the exact childId of a previous ${role} dispatch`
  )
}

/** 显式 childId 无派发记录时的提示文案。 */
export function buildContinueNoChildIdText(input: string, role: string): string {
  return (
    `no dispatch record with childId "${input}" was found for this task; ` +
    `pass "${CONTINUE_EXECUTOR_LATEST}" or the childId of a previous ${role} dispatch`
  )
}

/** 跨角色续用的拒绝文案。 */
export function buildCrossRoleReuseRejectText(input: string, matchRole: string, role: string): string {
  return (
    `cross-role reuse rejected: session "${input}" belongs to a ${matchRole} dispatch, ` +
    `but this call is role ${role}; reuse is limited to the same role`
  )
}

/**
 * 命令失败的宿主回执文案（两 adapter 共享）：细节已由 followup/sendUserMessage
 * 注入模型回合转述，宿主只提示「已转交模型」，不再弹红错。
 */
export const COMMAND_FAILURE_ACK =
  'The command failed; the details were handed to the model to explain.'

/**
 * 拼装命令失败的错误转述文本（注入模型回合，运行时文案英文）。
 * 保留原始错误消息，指令要求模型按用户语言说明原因并给出建议操作。
 * @param command 命令名（如 COMMAND_NAMES.init）
 * @param errorText 原始错误消息
 * @returns 注入模型的转述文本
 */
export function buildErrorRelayText(command: string, errorText: string): string {
  return [
    `The \`${command}\` command failed with the following error:`,
    '',
    errorText,
    '',
    "Explain to the user in the user's language: what went wrong and the suggested next action.",
  ].join('\n')
}

/**
 * 拼装命令成功的结果转述文本（注入模型回合，运行时文案英文）。
 * 保留命令结果原文，指令要求模型按用户语言转述结果并建议下一步。
 * @param command 命令名（如 COMMAND_NAMES.init）
 * @param resultText 命令结果原文
 * @returns 注入模型的转述文本
 */
export function buildSuccessRelayText(command: string, resultText: string): string {
  return [
    `The \`${command}\` command succeeded with the following result:`,
    '',
    resultText,
    '',
    "Report to the user in the user's language: what was done and the suggested next steps.",
  ].join('\n')
}

/** archive 工具收尾提示（引导加载 workloom-finish skill 做归档与会话簿记收尾）。 */
export const TASK_ARCHIVE_NOTE =
  'Task archived. When the session ends, load the workloom-finish skill to wrap up (archive plus bookkeeping commit).'

/**
 * create 工具返回的下一步行动指引（Phase 1.1 alignment 入口）：任务创建后自动
 * 进入统一 alignment——加载 workloom-alignment、按 design tree 收敛到开放节点
 * 清空并确认后才允许 start（不再问「是否需要 grilling」）。
 */
export const TASK_CREATE_NOTE =
  'Task created. Next: Phase 1.1 alignment runs automatically — load workloom-alignment and converge the design tree until no open nodes remain, then confirm via workloom_task_align before start.'

/**
 * 轻量任务 create 工具返回的下一步行动指引：直接填轻量 prd 最低三件套并 start，
 * 跳过 Phase 1.1 对齐与双 jsonl（与轻量契约 1.0 同口径）。
 */
export const TASK_CREATE_LIGHT_NOTE =
  'Light task created. Next: fill prd.md to the light minimum (H1 title, Goal, acceptance points) and start with workloom_task_start; skip Phase 1.1 alignment and the context jsonl files — light tasks are executed entirely by the main session.'

/**
 * 注入体积统计（receipt 渲染用）：让主会话每次派发可见喂给子代理的上下文规模，
 * 大任务顶格预算时立即可察觉。
 */
export interface ExecutorInjectionStats {
  /** 注入文本总字节数（KB 显示 = bytes / 1024 一位小数）。 */
  bytes: number
  /** 内联文件块数（artifact 块；jsonl 指针行不计入）。 */
  inlined: number
  /** 内容截断次数（按预算截断的 artifact）。 */
  truncated: number
  /** 索引降级条目数（指针模式恒为 0，结构保留）。 */
  indexed: number
  /** 指针引用条数（jsonl 清单 + research 路径行；>0 时在 receipt 追加渲染）。 */
  pointed?: number
  /** 实际下发 allow 工具数（K；定义时在 receipt 同行追加渲染 `, K tools allowed`）。 */
  toolsAllowed?: number
}

/**
 * 拼装 executor 回执行：生效 model/effort 及各自来源（运行时文案英文）。
 * 字段缺失时显示 `<parent session>` / `<unset>` 与 `(default)` 来源，
 * 使配置未生效一眼可辨。
 * 配置来源细分：sources=config 时按 configConfigSource 渲染
 * `(config: whenMain=<值>)` / `(config: fallback)` / `(config: legacy)`；
 * 调用方未传细分时保持 `(config)`（向后兼容）。
 * effort 段条件渲染：effort/effortSource 均未传时整段省略（调用方未传该维度
 * 时保持 receipt 精简）；任一存在则按原格式渲染（缺失字段仍显示
 * `<unset>`/`(default)`，兼容浅传参），回执渲染与传参方行为不变。
 * 注入统计段条件渲染：injection 传入时同行追加
 * `; injection: <KB>KB, N inlined, T truncated, I indexed`（KB 一位小数）；指针
 * 引用条数 >0 时再追加 `, P pointed`（纯 artifact 注入保持原 4 元组，向后兼容）；
 * 未传时保持原样（向后兼容：不渲染 injection 段）。
 */
export function buildExecutorReceipt(params: {
  model?: string
  modelSource?: 'param' | 'config'
  modelConfigSource?: 'whenMain' | 'fallback' | 'legacy'
  modelWhenMainValue?: string
  effort?: string
  effortSource?: 'param' | 'config'
  effortConfigSource?: 'whenMain' | 'fallback' | 'legacy'
  effortWhenMainValue?: string
  injection?: ExecutorInjectionStats
}): string {
  const modelLabel = params.model ?? PARENT_MODEL_LABEL
  const modelSrc = formatSource(
    params.modelSource,
    params.modelConfigSource,
    params.modelWhenMainValue,
    params.model,
  )
  let receipt = `[workloom executor] model: ${modelLabel}${modelSrc}`
  if (params.effort !== undefined || params.effortSource !== undefined) {
    const effortLabel = params.effort ?? '<unset>'
    const effortSrc = formatSource(
      params.effortSource,
      params.effortConfigSource,
      params.effortWhenMainValue,
      params.effort,
    )
    receipt += `, effort: ${effortLabel}${effortSrc}`
  }
  if (params.injection !== undefined) {
    receipt += renderInjectionSegment(params.injection)
  }
  return receipt
}

/**
 * 拼装续派轮回执（design §8.3，运行时文案英文）：展示子会话 spawn 时刻绑定值。
 * 绑定有值时 model/effort 各标注 `(spawn binding)`（不再回显当前配置解析结果，
 * 杜绝「续派换模型谎报生效」）；旧记录无绑定值时整段显示 `(unrecorded spawn
 * binding)`。effort 仅在绑定记录到值时渲染（与 buildExecutorReceipt 的 effort
 * 条件段同一口径）；injection 段复用同一渲染。供 dsh-workloom 续派轮调用
 * （首派轮无 continuation，不消费）。
 * @param params 绑定数据与注入统计
 * @returns 续派轮回执文本行
 */
export function buildSpawnBindingReceipt(params: {
  /** childId 首次派发记录落盘的绑定值；null = 记录缺绑定（旧记录无字段）。 */
  binding: { model?: string; effort?: string } | null
  injection?: ExecutorInjectionStats
}): string {
  const { binding, injection } = params
  if (binding === null || binding.model === undefined || binding.model === '') {
    // 旧记录无绑定值：标注 unrecorded，不猜测生效模型（无谎报空间）。
    return `[workloom executor] model: (unrecorded spawn binding)${renderInjectionSegment(injection)}`
  }
  let receipt = `[workloom executor] model: ${binding.model} (spawn binding)`
  if (binding.effort !== undefined && binding.effort !== '') {
    receipt += `, effort: ${binding.effort} (spawn binding)`
  }
  return `${receipt}${renderInjectionSegment(injection)}`
}

/**
 * 渲染注入统计段（内部）：同行追加 `; injection: <KB>KB, N inlined, T truncated,
 * I indexed`，指针引用条数 >0 追加 `, P pointed`、allow 工具数存在时追加
 * `, K tools allowed`。injection 未传时返回空串（向后兼容）。
 * @param injection 注入统计（可选）
 * @returns 追加的注入段文本（可为空串）
 */
function renderInjectionSegment(injection: ExecutorInjectionStats | undefined): string {
  if (injection === undefined) return ''
  const { bytes, inlined, truncated, indexed, pointed, toolsAllowed } = injection
  let segment = `; injection: ${(bytes / 1024).toFixed(1)}KB, ${inlined} inlined, ${truncated} truncated, ${indexed} indexed`
  if (pointed !== undefined && pointed > 0) {
    segment += `, ${pointed} pointed`
  }
  if (toolsAllowed !== undefined) {
    segment += `, ${toolsAllowed} tools allowed`
  }
  return segment
}

/**
 * 渲染单字段来源标注：param/default 原样；config 按配置来源细分
 * （whenMain 带匹配值；细分缺失时保持 `(config)` 向后兼容）。
 */
function formatSource(
  source: 'param' | 'config' | undefined,
  configSource: 'whenMain' | 'fallback' | 'legacy' | undefined,
  whenMainValue: string | undefined,
  value: string | undefined,
): string {
  if (source === 'param') return ' (param)'
  if (source === 'config') {
    if (configSource === 'whenMain') {
      return ` (config: whenMain=${whenMainValue ?? value})`
    }
    if (configSource === 'fallback') return ' (config: fallback)'
    if (configSource === 'legacy') return ' (config: legacy)'
    return ' (config)'
  }
  return ' (default)'
}

/** 纯文本块最小形状（工具 output.render 与 canonical 返回值共用）。 */
export interface TextBlockLike {
  type: 'text'
  text: string
}

/**
 * 从 executor 工具 canonical 值投影模型可见文本（纯函数）：后台派发拼 childId +
 * receipt 为可读文本（子代理标识 + 完整 receipt，指引等待完成通知）；提示面取
 * output 首块文本（冲突中断/续用拒绝/容量拒绝等未派发路径；skills 工具的
 * canonical 值同为 output 形状，共用本投影）。
 * @param value canonical 结果
 * @returns 文本块
 */
export function renderOutput(value: unknown): TextBlockLike {
  const result = value as {
    kind?: string
    output?: readonly { text?: string }[]
    childId?: string
    receipt?: string
  }
  if (result.kind === 'background') {
    return { type: 'text', text: renderBackground(result.childId ?? '', result.receipt ?? '') }
  }
  const text = result.output?.[0]?.text ?? ''
  return { type: 'text', text }
}

/**
 * 拼装后台派发的模型可见文本：子代理标识 + 后台语义指引 + receipt（主会话据此
 * 继续其他工作，完成报告由子代理结算通知送达）。
 * @param childId 子代理 durable session id
 * @param receipt 完整 receipt 文本（model/effort + 注入四元组）
 * @returns 后台派发文本
 */
export function renderBackground(childId: string, receipt: string): string {
  return (
    `Dispatched in background; child session: ${childId}. Continue with other work; ` +
    `the completion report arrives via the subagent notice.\n\n${receipt}`
  )
}

/**
 * 渲染结构化对象结果的模型可见文本（任务工具 output.render 共用）：整值 JSON 序列化为单块。
 * @param _args 工具参数（投影不消费）
 * @param value canonical 结果对象
 * @returns 单块 JSON 文本
 */
export function renderTask(_args: unknown, value: unknown): TextBlockLike[] {
  const text = JSON.stringify(value)
  return [{ type: 'text', text }]
}

tasks/12-03-ui-designer-openpencil:mx8hyp5cibibvci0 | 冲突：executor 合同要求动手前读 plan.md，但本任务仍在 planning、任务目录没有 plan.md；按 PRD 指引改用已确认的 prd.md 作为研究框架继续，写入路径解析到 .workloom/tasks/12-03-ui-designer-openpencil/research/workflow-tooling.md，符合 .workloom/ 写入边界。

# UI Designer / OpenPencil 工作流集成面：代码事实

> Scope: `packages/core/src`、`packages/dsh-workloom/src`、`packages/core/resources`、任务 `prd.md`；只读研究，不修改实现。
> Format: `##` 单句结论标题；锚点 `path:line` 相对 workloom 仓库根；关键代码用 fenced 块引用；未验证结论保留并标注。

## 角色值域是五角色单源，新增 ui-designer 必须同时改枚举、映射、schema 与展示名。

| 主题 | 事实（含锚点） |
| --- | --- |
| 角色值域 | `EXECUTOR_ROLES` 冻结五值 researcher/developer/frontend-developer/checker/judger — `packages/core/src/dispatch/executor-roles.ts:22-28` |
| 判定 | `isExecutorRole` 只收五值，写侧收严 — `packages/core/src/dispatch/executor-roles.ts:50-52` |
| 展示名 | `ROLE_LABELS` 是子会话标题与画像标签的单源 — `packages/core/src/dispatch/executor-roles.ts:55-61` |
| 兼容读 | `LEGACY_KIND_TO_ROLE` + `normalizeExecutorRole`/`tryNormalizeExecutorRole`，旧 kind 永久映射 — `packages/core/src/dispatch/executor-roles.ts:64-99` |
| schema | `role` enum 直接取 `Object.values(EXECUTOR_ROLES)` — `packages/dsh-workloom/src/dispatch/executor-schema.ts:24-29` |
| 派发写侧 | `recordExecutorDispatch` 只收新五值，旧 kind 与未知值 fail loud — `packages/core/src/task/dispatch-records.ts:354-363` |
| purpose | 只有 checker 收 case-design/execution、judger 收 plan-review，其他角色带 purpose 即拒 — `packages/core/src/task/dispatch-records.ts:364-382`、`packages/core/src/task/dispatch-records.ts:450-456` |
| 标题 | `buildChildLabel` 缺 `ROLE_LABELS` 键时回退 `workloom-<role>` — `packages/dsh-workloom/src/dispatch/executor-injection.ts:93-108` |
| 描述 | executor 工具描述与 role 参数描述逐字列举五角色 — `packages/core/src/injection/surface.ts:68-69`、`packages/core/src/injection/surface.ts:169` |

```ts
// packages/core/src/dispatch/executor-roles.ts:22-28
export const EXECUTOR_ROLES = Object.freeze({
  RESEARCHER: 'researcher',
  DEVELOPER: 'developer',
  FRONTEND_DEVELOPER: 'frontend-developer',
  CHECKER: 'checker',
  JUDGER: 'judger',
} as const)
```

- 建议（未验证）：新增 `ui-designer` 会同时改变判定集、展示名 enum、schema enum 和派发写侧报错文案；`packages/core/test/executor-roles.test.ts` 与 `packages/core/test/surface.test.ts` 的键集对齐断言需同步。

## workloom_design 工具当前完全不存在，注册面只是既有工具注册模式的空位。

- 全仓 `src` 对 `workloom_design` 零命中；仓库里所有 `design` 命中都指 CASE 的 `designSession` 或历史 design 文档，不是设计工具（verified negative，基于对 `packages` 的全量 grep）。
- 任务工具注册入口是 `registerTaskTools`，逐个 `tools.register({ name, description, parameters, output, isConcurrencySafe, execute })` — `packages/dsh-workloom/src/tooling/tasks.ts:46-286`、`packages/dsh-workloom/src/tooling/tasks.ts:49-78`。
- executor 工具注册入口是 `registerExecutor`，同形状且注册时附带守卫与监听 — `packages/dsh-workloom/src/dispatch/executor.ts:189-209`。
- 工具名、描述、速览文案单源在 core surface，当前登记十四个工具 — `packages/core/src/injection/surface.ts:27-43`、`packages/core/src/injection/surface.ts:45-71`、`packages/core/src/injection/surface.ts:73-103`。
- 参数 schema 的装配范式是纯函数 `buildExecutorSchema`，`additionalProperties: false` — `packages/dsh-workloom/src/dispatch/executor-schema.ts:20-76`。

```ts
// packages/dsh-workloom/src/tooling/tasks.ts:158-175（action enum 的现成范式）
tools.register({
  name: TOOL_NAMES.taskAlign,
  description: TOOL_DESCRIPTIONS.taskAlign,
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['review', 'confirm'], description: PARAM_DESCRIPTIONS.action },
      taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
      target: { type: 'string', enum: ['prd', 'plan'], description: PARAM_DESCRIPTIONS.target },
      summary: { type: 'string', description: PARAM_DESCRIPTIONS.alignmentSummary },
    },
    required: ['action'],
    additionalProperties: false,
  },
  ...
})
```

- 建议（未验证）：五 action 的枚举应新建单源常量，不要复用 `align` 的 `review|confirm`；注册位置与 surface 键集需与 `packages/core/test/surface.test.ts` 的键对齐断言一起改。

## 授权已有三套可复用机制，但没有现成的“角色×action 授权表”。

| 需要校验的维度 | 现有机制与锚点 |
| --- | --- |
| 主会话身份 | `delegationDepthOf(agent) > 0` 硬拒，用于 merge/align/case/planreview — `packages/dsh-workloom/src/tooling/tasks.ts:400-408`、`packages/dsh-workloom/src/tooling/tasks.ts:423-434`、`packages/dsh-workloom/src/tooling/tasks.ts:455-463`、`packages/dsh-workloom/src/tooling/tasks.ts:480-488` |
| 子代理身份 | `scanDispatchRecords` 从非归档任务扫描 childId 与 taskRelPath — `packages/dsh-workloom/src/dispatch/dispatch-scan.ts:43-75` |
| 子代理角色 | `rebuildWriteGuardChildIds` 用 `tryNormalizeExecutorRole(dispatch.kind)` 过滤受限角色 — `packages/dsh-workloom/src/dispatch/executor-guard.ts:64-83` |
| 同角色续接 | `locateContinueChildId`：'latest' 取同角色最近 childId，显式 id 必须存在且角色一致 — `packages/dsh-workloom/src/dispatch/executor-continuation.ts:130-172` |
| 阶段 | `evaluateGuard(key, view, ctx)` 单守卫查询口与 `GUARD_KEYS` 值域 — `packages/core/src/task/state/guards.ts:292-298`、`packages/core/src/task/state/transitions.ts:16-30` |
| 路径 | `resolve(cwd, file_path)` 后必须落在允许域内 — `packages/dsh-workloom/src/dispatch/executor-guard.ts:131-140` |

```ts
// packages/dsh-workloom/src/tooling/tasks.ts:423-434
const agent = exec.agent
if (agent !== undefined) {
  const depth = delegationDepthOf(agent)
  if (depth > 0) {
    throw new Error(
      `${ERR_PREFIX.taskTool}: workloom_task_align can only be called from the main session ` +
        '(the PRD/PLAN content confirmations are user decisions)',
    )
  }
}
```

- 建议（未验证）：`workloom_design` 入口需把 `exec.agent.id` 经 dispatches 反查为 `{kind, taskRelPath}`，再用 `delegationDepthOf === 0` 判定主会话，最后查角色×action 表并以 `task.stage` 做阶段校验；未识别身份必须 fail closed。PRD R19 明确要求入口校验，不能只靠 schema 或提示词。

## UI Designer 默认含 bash，写守卫域目前只到 .workloom/ 而非 design/。

| 事实 | 锚点 |
| --- | --- |
| DSH 原生候选中包含 `bash`，且默认白名单 = 原生候选 ∩ 可见集 | `packages/dsh-workloom/src/dispatch/executor-dispatch.ts:26-42`、`packages/dsh-workloom/src/dispatch/executor-dispatch.ts:65-72` |
| `includes`/`excludes` 支持精确名与 `*` 前缀，`excludes` 在结果上过滤 | `packages/core/src/dispatch/executor-tools.ts:41-81` |
| 配置解析 `tools` 与成员非空字符串校验 | `packages/core/src/workspace/config-subagent.ts:91-93`、`packages/core/src/workspace/config-subagent.ts:161-189`、`packages/core/src/workspace/config.d.ts:92-96` |
| 受限写角色当前只有 researcher 与 judger | `packages/dsh-workloom/src/dispatch/executor-guard.ts:37-41` |
| 守卫只允许落 `<cwd>/.workloom/`，按 cwd 定位项目根 | `packages/dsh-workloom/src/dispatch/executor-guard.ts:103-143` |
| bash 路径绕过被记为已知边界，不根治 | `packages/dsh-workloom/src/dispatch/executor-guard.ts:15` |
| 派发成功登记子会话 id，重启后按任务记录懒重建 | `packages/dsh-workloom/src/dispatch/executor-guard.ts:85-101`、`packages/dsh-workloom/src/dispatch/executor.ts:201-202` |
| 工具面最终收窄由 `agent.ctx.tools.restrict` 施加 | `packages/dsh-workloom/src/dispatch/executor-toolface.ts:95-105` |

```ts
// packages/dsh-workloom/src/dispatch/executor-guard.ts:136-140
const resolved = resolve(cwd, filePath)
const domain = join(cwd, WORKLOOM_DIR)
if (resolved !== domain && !resolved.startsWith(domain + sep)) {
  return `${ERR_PREFIX.executor}: write/edit denied for this workloom executor: ${resolved} is outside the allowed ${domain}/ directory`
}
```

- 建议（未验证）：R20 要求的“无 bash 默认白名单”需要角色级 exclude 或新默认规则，因为 `NATIVE_TOOLS` 给所有角色默认带 bash；`design/` 限定比现有 `.workloom/` 域更窄，现有 `confinedWriteGuard` 会放行整个 `.workloom/`，需扩展域参数或新守卫。编排类与任务类工具不入默认是机制层断根（`packages/core/src/dispatch/executor-tools.ts:5-9`），executor 不能再派发由深度上限保证（`packages/dsh-workloom/src/dispatch/executor.ts:330-332`），这两项无需新增工作。

## Frontend Developer 与 Checker 的 inspect 只走现有 prompt 组装和前端派发守卫。

- 按角色映射的 jsonl 文件表中 frontend-developer 与 checker 各有映射，researcher 无 — `packages/core/src/injection/prompt-compose.ts:60-69`。
- Pointer list 为 plan.md、checker 的 case.md 与两份模板副本、角色 jsonl 生成纯指针行，正文不内联 — `packages/core/src/injection/prompt-compose.ts:229-252`。
- checker 派发入口查询 `case-execution-ready` 与 `ui-dispatch-ready` 两个守卫 — `packages/core/src/injection/prompt-compose.ts:312-331`。
- `guardUiDispatchReady` 要求 prd 的 `## UI Design` 小节有实质内容时必须有 frontend-developer 派发，light 豁免 — `packages/core/src/task/state/guards.ts:158-171`、`packages/core/src/task/state/audit.ts:66-71`。
- frontend-developer 的纪律段以 `## UI Design` 为基线并要求交付七轴 — `packages/dsh-workloom/src/dispatch/discipline-text.ts:185-190`。
- 同角色续接用于“继续原会话”——`locateContinueChildId` 的角色一致性校验可复用 — `packages/dsh-workloom/src/dispatch/executor-continuation.ts:130-172`。
- 建议（未验证）：inspect 是只读 action，可复用上述指针与续接链路；但 PRD R18 要求返回结果不含完整场景树与 base64，现有工具结果投影范式见 `packages/dsh-workloom/src/tooling/tasks.ts:341-345`，需要在设计工具返回面单独裁剪。

## design.jsonl 的注入位已有按角色映射的入口，但 1.1 对齐注入走 skill 而非 buildExecutorPrompt。

- `JSONL_FILES` 当前只映射 developer/checker/frontend-developer/judger，没有 design.jsonl，也没有 researcher — `packages/core/src/injection/prompt-compose.ts:60-69`、`packages/core/src/injection/prompt-compose.ts:245-248`。
- start 守卫只检查 `implement.jsonl` 与 `check.jsonl` 的有效记录 — `packages/core/src/task/state/guards.ts:121-129`、`packages/core/src/task/storage/records.ts:37-43`。
- 1.1 的内容确认由 workloom-alignment skill 驱动：`action=review` 返回快照，`action=confirm` 记录确认，prd 变更需重跑 confirm — `packages/core/resources/skills/workloom-alignment/SKILL.md:75`、`packages/core/resources/skills/workloom-alignment/SKILL.md:78`、`packages/core/resources/skills/workloom-alignment/SKILL.md:82`、`packages/core/resources/skills/workloom-alignment/SKILL.md:94`。
- UI 适用性节点按需读七轴参考，并把结论写入 prd 的 `## UI Design` — `packages/core/resources/skills/workloom-alignment/references/ui-design.md:1-27`。
- 建议（未验证）：design.jsonl 有两处接入点——1.1 的 alignment skill 内容注入，以及 `JSONL_FILES` 为 ui-designer/frontend-developer/checker 增加映射；是否需要给 frontend/checker 映射取决于它们是否要读设计规范，PRD R12/R23 只要求“读同一已确认版本”。

## align/start/case/check/archive 的扩展点都落在既有编排与守卫，不新增平行工具。

| 工具 | 编排实现 | 现有可读/可校验结果 |
| --- | --- | --- |
| align | `executeAlignTask` 与 `reviewAlign`/`confirmPrdAlign`/`confirmPlanAlign` — `packages/core/src/task/doc-review.ts:207-276`、`packages/core/src/task/doc-review.ts:282-310`、`packages/core/src/task/doc-review.ts:316-387` | `AlignReviewResult` 含 `structureIssues`、`confirmBlockers`、`readyToConfirm` — `packages/core/src/task/doc-review.ts:60-76` |
| start | `executeStartTask` → `startTaskInternal` 经 `evaluateTransition` 干跑 — `packages/core/src/task/task-ops.ts:974-994`、`packages/core/src/task/task-ops.ts:400-449` | `start-ready` 守卫检查 prd/plan/双 jsonl — `packages/core/src/task/state/guards.ts:98-132` |
| case | `executeTaskCase` 与 `reviewCase`，review-only — `packages/core/src/task/doc-review.ts:219-250`、`packages/core/src/task/doc-review.ts:407-438` | `CaseReviewResult` 含 `structureIssues`、`blockers`、`readyForExecution`、`designSession` — `packages/core/src/task/doc-review.ts:113-128` |
| check | `executeCheckTask` 先查 `case-outcome-ready`，再用 `check-ready`/`ui-dispatch-ready` — `packages/core/src/task/task-ops.ts:553-605` | `case-outcome-ready` 不可 force — `packages/core/src/task/task-ops.ts:558-565` |
| archive | `executeArchiveTask` 经 `evaluateTransition(..., ARCHIVED, ...)` — `packages/core/src/task/task-ops.ts:1093`、`packages/core/src/task/task-ops.ts:819` | `archive-ready` 要求有 check 凭据 — `packages/core/src/task/state/guards.ts:186-191` |
| 守卫注册表 | `GUARDS` 与 `FORCEABLE_GUARD_GATES` — `packages/core/src/task/state/guards.ts:254-283` | 不在可豁免表内即硬守卫 |

```ts
// packages/core/src/task/doc-review.ts:297-309
return {
  action: 'review',
  target,
  taskRelPath,
  status: task.status,
  prd,
  plan,
  structureIssues,
  confirmBlockers: structureIssues.map((issue) => issue.message),
  readyToConfirm: structureIssues.length === 0,
  alignment: task.alignment,
  planConfirmation: task.planConfirmation,
}
```

- 建议（未验证）：R9 的“设计产物完整性与版本一致性纳入 readyToConfirm”最自然的落点是 `reviewAlign` 里追加结构问题；R21 的版本检查应扩展上述现有守卫键，而不是新增工具。

## 状态机没有 design 阶段，设计活动只能嵌在 aligning 与既有守卫内。

| 限制 | 锚点 |
| --- | --- |
| 主线阶段值域只有 aligning/planning/implementing/checking/completed/orchestrating/integrating/archived，无 design | `packages/core/src/task/state/values.ts:29-42` |
| 三模式迁移表是冻结的唯一事实源，standard 主线为 aligning→planning→implementing→checking→completed→archived | `packages/core/src/task/state/transitions.ts:48-88` |
| 两条并行轨道只有 CASE 与 planReview，各自携带合法边表，轨道值不入主线表 | `packages/core/src/task/state/tracks.ts:21-37`、`packages/core/src/task/state/tracks.ts:57-78` |
| 可 force 豁免的守卫仅 prd-confirmed/plan-confirmed/start-ready/check-ready/ui-dispatch-ready/archive-ready，其余硬拦 | `packages/core/src/task/state/guards.ts:271-283` |
| PRD 明确 1.1 步骤集合与顺序不变，只扩充条件化设计活动 | `.workloom/tasks/12-03-ui-designer-openpencil/prd.md:48` |

- 结论：R10 所述“PLAN 已确认后暂停受影响前端工作、更新 PLAN、重新 Judger 审阅与用户确认”只能复用现有 planReview 轨道的 `revising` 回环和 `plan-confirmed`/`plan-review-clean` 守卫，不能新建设计阶段；CASE 轨道的 `designing` 是 CASE 设计，不是 UI 设计，二者同名但语义不同。
- 建议（未验证）：设计版本一致性若要做成硬守卫，应作为新 GuardKey 加入 `GUARD_KEYS`/`GUARDS`，并明确是否进 `FORCEABLE_GUARD_GATES`；新增主线阶段会破坏三模式迁移表与既有测试。

## 设计版本记录需要新增 task.json 字段，跨 worktree 主任务路径已有单一约定。

| 事实 | 锚点 |
| --- | --- |
| `TaskRecord` 现有字段没有 design 项 | `packages/core/src/task/storage/records.ts:221-269` |
| 版本/确认记录的现成形态是 `passedAt` + `summary` + `source`/`autonomy`，无哈希 | `packages/core/src/task/storage/records.ts:119-144` |
| worktree 纪律段明确：代码读写指向 worktree，任务元数据永远写主仓 `.workloom`，注入相对路径按主仓根解析 | `packages/core/src/injection/prompt-sections.ts:42-46`、`packages/core/src/injection/prompt-sections.ts:128-141` |
| 任务目录绝对定位始终走主仓根 | `packages/core/src/task/case-scope.ts:21-23`（`taskDirectory` = `insideWorkloom(root, taskRelPath)`） |
| 代码侧目录才按 `worktree_path` 解析 | `packages/core/src/task/case-scope.ts:30-34` |
| PRD 明确要求无论执行器是否在 worktree，都用主会话提供的绝对路径读同一份设计产物 | `.workloom/tasks/12-03-ui-designer-openpencil/prd.md:47` |

```ts
// packages/core/src/injection/prompt-sections.ts:42-46
const WORKTREE_DISCIPLINE_LINES = Object.freeze([
  '- All code reads, writes, builds, and tests target this worktree: point bash at it via workdir or absolute paths.',
  '- Task metadata (.workloom content: jsonl, context, research, prd, etc.) is always written to the main repository .workloom; injected relative paths resolve against the main repository root.',
  '- Code commits happen in this worktree on the task branch.',
])
```

- 建议（未验证）：设计版本记录可仿 `TaskAlignmentRecord` 单列新字段；`workloom_design` 的路径参数必须按主仓 `root` 解析并拒绝越出当前任务 `design/`，不能按子会话 cwd 解析。

## CASE/CASE Result 模板版本硬编码为 1，升级必须同时改模板、解析器与项目副本。

| 事实 | 锚点 |
| --- | --- |
| 两份模板 front matter 都是 `version: 1` | `packages/core/resources/templates/case.md:1-4`、`packages/core/resources/templates/case-result.md:1-9` |
| CASE 结构校验硬拒非 1：`CASE version must be 1` | `packages/core/src/task/case-structure.ts:382` |
| RESULT 硬拒非 1：`RESULT version must be 1` | `packages/core/src/task/case-gates.ts:314` |
| 必需小节与字段由 `CASE_STRUCTURE` 冻结定义，C 项字段含 `Evidence`/`Cleanup` | `packages/core/src/task/case-structure.ts:69-85` |
| 模板副本路径 `.workloom/templates/`，两份文件名固定 | `packages/core/src/workspace/case-templates.ts:24-36` |
| 副本按内容比对刷新：缺失新建、一致跳过、不一致原子覆盖 | `packages/core/src/workspace/case-templates.ts:73-117`、`packages/core/src/workspace/case-templates.ts:127-155` |
| 模板正文由 resources-manifest 登记与读取 | `packages/core/src/resources-manifest.ts:29-36`、`packages/core/src/resources-manifest.ts:89-97` |
| `workloom init` 调 `ensureCaseTemplates` 刷新项目副本 | `packages/dsh-workloom/src/tooling/commands.ts:134-148` |
| checker 派发前只读校验副本存在且一致，过期则 fail loud 指引重跑 init | `packages/core/src/injection/prompt-sections.ts:96-117` |
| CASE 模板结构有契约测试钉住章节与字段 | `packages/core/test/contract-asset.test.ts:1096-1142` |

```ts
// packages/core/src/task/case-structure.ts:380-383
const { meta, body } = parseDocument(caseContent, 'case_missing', CASE_MISSING, issues)
if (meta === null) return issues
if (meta.version !== 1) issues.push(issue('version_invalid', 'CASE version must be 1'))
```

- 建议（未验证）：R22 提升模板版本需同步改两份模板 front matter、`case-structure.ts:382`、`case-gates.ts:314`、契约测试与副本刷新流程；否则旧副本会被 `assertCaseTemplatesReady` 判为 outdated 并阻断 checker 派发。

## 跨平台 runner 证据已有 C 项 Evidence 与 RESULT 校验位，但 blocked 不能作为通过结果。

| 事实 | 锚点 |
| --- | --- |
| C 项模板字段含 Preconditions/Steps/Expected/Evidence/Cleanup，Evidence 要求真实可观察产物 | `packages/core/resources/templates/case.md:39-54` |
| RESULT 的 C 项状态占位包含 `blocked`，Evidence 指向 `case-evidence/` | `packages/core/resources/templates/case-result.md:28-39` |
| RESULT 所有 SR/C 项必须为 `passed` 才过门禁 | `packages/core/src/task/case-gates.ts:330-340` |
| `case-evidence/`、`coverage/` 引用文件必须存在于任务目录且不越界 | `packages/core/src/task/case-gates.ts:131-150`、`packages/core/src/task/case-gates.ts:476` |
| Standard Verification 至少一行退出码 0 且所有命令退出 0 | `packages/core/src/task/case-gates.ts:466-471` |
| 门禁按 `worktreeDirectory(root, task)` 取实际运行环境目录 | `packages/core/src/task/case-gates.ts:356`、`packages/core/src/task/case-scope.ts:30-34` |
| Summary 的 runtime 行已预留 `blocked` 计数 | `packages/core/resources/templates/case-result.md:13-18` |

- 结论：R23 的“runner 选择理由、命令、目标、环境”可以落在 C 项 Preconditions/Steps/Evidence 与 RESULT 的 Actions/Observed/Evidence；R24 的 blocked 语义与现有门禁一致——blocked 可记录但进不了 passed 门禁，环境缺失不会被误判为通过。
- 建议（未验证）：若要把 runner 做成机器可校验字段，需要在 `CASE_STRUCTURE.cFields`/RESULT 条目加字段并同步 `inspectCaseStructure`/`evaluateCaseOutcomeGate`，这属于结构升级，需按上一节的版本升级路径处理。

## 核心测试位置集中在 core 与 dsh-workloom 的既有测试文件。

| 边界 | 测试文件与锚点 |
| --- | --- |
| 角色值域与白名单 | `packages/core/test/executor-roles.test.ts`、`packages/core/test/executor-tools.test.ts` |
| executor 派发、schema、白名单、守卫、续接 | `packages/dsh-workloom/test/executor.test.ts`、`packages/dsh-workloom/test/case-executor.test.ts`、`packages/dsh-workloom/test/dispatch-scan.test.ts` |
| prompt 组装（含 jsonl 指针、worktree 段、模板副本守卫） | `packages/core/test/prompt-compose.test.ts:24`、`packages/core/test/prompt-compose.test.ts:690`、`packages/core/test/prompt-compose.test.ts:984-995`、`packages/dsh-workloom/test/inject.test.ts` |
| align review/confirm 与 case review | `packages/core/test/task-ops.test.ts:539-645`、`packages/core/test/task-ops.test.ts:827-945`、`packages/dsh-workloom/test/tasks.test.ts:135`、`packages/dsh-workloom/test/case.test.ts:22` |
| 状态机与守卫 | `packages/core/test/state-machine.test.ts:915`、`packages/core/test/task-store.test.ts:1167` |
| CASE 结构、RESULT 门禁、模板副本 | `packages/core/test/case.test.ts`、`packages/core/test/case-templates.test.ts`、`packages/core/test/contract-asset.test.ts:1096-1142` |
| 工具名/描述/文案键集对齐 | `packages/core/test/surface.test.ts:264`、`packages/core/test/contract-asset.test.ts:329-330` |

- PRD AC109 指定的公共边界（派发与同角色续接、设计 action 授权与适配器接口、align review、start、case、check、executor prompt 组装）在上表都有对应既有测试文件，新增测试应优先落在这些文件而不是新建测试文件。

## 主要风险与开放问题如下，按是否需要用户/主会话决策分组。

| 风险 | 依据 |
| --- | --- |
| 二进制 `.fig` 不可文本 diff，需结构比较与预览辅助 | `.workloom/tasks/12-03-ui-designer-openpencil/prd.md:139` |
| OpenPencil 0.x 接口易变，必须锁版本并跑固定样例 | `.workloom/tasks/12-03-ui-designer-openpencil/prd.md:140`；SDK 行为本身不在本仓库代码中，未验证（unverified） |
| 字体集合差异改变文本布局，需固定资源并报告替换 | `.workloom/tasks/12-03-ui-designer-openpencil/prd.md:141` |
| 内网 npm 镜像缺传递依赖，锁文件与缺包报告是必要条件 | `.workloom/tasks/12-03-ui-designer-openpencil/prd.md:143` |
| bash 绕过写守卫是已知边界，R20 的“防 shell 绕过”不能靠现有 guard | `packages/dsh-workloom/src/dispatch/executor-guard.ts:15` |
| CASE 模板版本双点硬编码，漏改会阻断 checker 派发 | `packages/core/src/task/case-structure.ts:382`、`packages/core/src/task/case-gates.ts:314`、`packages/core/src/injection/prompt-sections.ts:114-116` |
| dist 与 src 同 commit 入库，新增工具与角色需重建产物 | `packages/dsh-workloom/dist/tooling/tasks.js:377`、`packages/core/dist/injection/surface.js:25`（部署纪律见 `AGENTS.md`） |

阻塞项（无法从代码或 PRD 独立确认，需主会话/用户回答）：

1. 本任务没有 `plan.md`，executor 合同要求的“先读 plan artifact”无法满足；当前以 `prd.md` 为框架。确认是否需要在实现前补 plan.md（unverified）。
2. `workloom_design` 应注册为 dsh 插件工具还是别的宿主面，以及它是否要进入 `NATIVE_TOOLS`/`TOOL_NAMES` 单源，代码尚无先例可判（unverified）。
3. “UI Designer 默认无 bash”应落在角色级代码默认排除，还是仅靠用户 `subagent_profiles.tools.excludes` 配置，二者对“默认”语义不同（unverified）。
4. `design/` 写守卫是扩展现有 `confinedWriteGuard` 的域，还是新增独立 ToolGuard；现有 guard 只按 `.workloom/` 判定（unverified）。
5. design.jsonl 是否同时进入 frontend-developer/checker 的 `JSONL_FILES` 映射，PRD 只规定它们读同一设计版本，未规定注入方式（unverified）。
6. 设计版本记录放在 task.json 新字段还是仅 `design/manifest.json`，PRD R7/R22 只规定了 manifest 内容，未规定 task.json 持久化形态（unverified）。

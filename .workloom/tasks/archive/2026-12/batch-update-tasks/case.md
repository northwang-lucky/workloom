---
version: 2
task: tasks/12-09-batch-update-tasks
---

<!-- checker-discipline: how the Checker authors and revises this CASE; re-read before writing or changing any section
- SR/C writing: one entry covers one cohesive slice of one file — Target names a single file path (`<file>#<symbol>` or the whole file), every Check is a decidable yes/no structure, type, naming, behavior, or spec conformance check, and Expected states a decidable code property, never a restatement of requirement intent.
- Traceability: every AC in prd.md is covered by at least one SR or one C row in the Traceability table; an uncovered AC is a CASE defect, and Coverage Exclusions only relax statistics, never the AC mapping.
- Evidence integrity: Evidence cites real observed anchors as `<file>:<line>` instead of restating the Expected text; probe scripts live in `case-evidence/probes/` with only pointers in prose; compute `codeFingerprint` for C5 with the core package's package-relative script `scripts/task-fingerprint.mjs` (under `resources/`, never a repo-absolute path) and record the 64-hex value inside the result's `codeBaseline` front-matter string as `codeFingerprint=<64-hex>`.
- Result discipline: the Standard Verification exit-code cell is bare `0`; both cells of every Exclusions row are backtick-wrapped; Overall coverage lines use the `covered/total (pct%)` form only and count changed executable lines from the task diff, not whole files; use `below_threshold` with per-file reasons plus an approved coverage waiver when the delta is at or under 90%, `not_applicable` with a standalone `- Reason:` line when there are no measurable changed lines; the last section of the result is `## Open issues` and its body is exactly `- none` when clean.
-->

# CASE: 新增批量修改任务工具

## Design Baseline

- Mode: `none`
- Source: `none`
- Revision: `none`
- Manifest: `none`

| Screen | Requirement | Node | Platform | Size | State | Preview |
| --- | --- | --- | --- | --- | --- | --- |
| `—` | `—` | `—` | `—` | `—` | `—` | `—` |

## References

- PRD: `prd.md`
- Implementation: `plan.md`
- Research: `research/batch-update-impact.md`（字段落点与唯一写口、schema 双层校验、路径别名与归档判定坑、副作用面、消费者清单与验证命令）
- Code target: worktree 分支 `workloom/12-09-batch-update-tasks`（worktree `.workloom/.runtime/worktrees/12-09-batch-update-tasks`，base `main`）。下文相对路径均以该 worktree 为根；`<task>` 指主仓库任务目录。
- Source task: `none`（本任务由 semi 调整需求拆分而来，拆分来源 `tasks/archive/2026-12/semi-design-confirmation` 仅作需求溯源，其产物不在本 CASE 复验范围）

## Scope

- Requirements: R1、R2、R3、R4、R5、R6、R7、R8
- Acceptance criteria: AC1、AC2、AC3、AC4、AC5
- Out of scope:
  - 批量或单任务修改 status/stage/mode/autonomy/parent/children/确认记录/hooks 字段（PRD Scope 明确不做，专用工具与状态机管辖）。
  - 单任务资料修改工具（PRD 只交付批量入口）。
  - 既有生命周期状态机、hooks 时机、自治度切换与活跃指针语义改动（只验不回归）。
  - 前端页面或视觉设计产物（PRD Alignment Decisions 明确无 UI）。
  - `packages/core/resources/workflow/workflow.md` 协议资产（plan 未列入；research 的提及仅为可选项，本 CASE 按 plan 口径不验）。
  - 生产 profile 重钉、重装与实例重启（deployment 规范：变更生效不属本 CASE 验证）。
  - `.workloom/` 任务簿记与 git 提交、推送动作（执行器不提交，交付清单由主会话收口）。

## Static Review

### SR1 批量更新编排模块

- Covers: AC1, AC2, AC3
- Target: `packages/core/src/task/batch-update.ts#BatchUpdateEntry,#ExecuteBatchUpdateTasksParams,#ExecuteBatchUpdateTasksResult,#executeBatchUpdateTasks`
- Checks:
  1. `BatchUpdateEntry` 为对象封装：`taskPath: string` 加六个可选资料字段 `title?/description?/priority?/assignee?/notes?/scope?`，全为 `string`；无 `fields` 嵌套层，无其他键。
  2. `ExecuteBatchUpdateTasksResult` 形状为 `{ updated: Array<{ taskRelPath, task: TaskView }>, failures: Array<{ index, message }> }`；`executeBatchUpdateTasks` 返回 `[err, result]` 命名元组，err 在首位。
  3. `updates` 非数组或空数组时返回带 `ERR_PREFIX.taskTool`（`'workloom task tool'`）前缀的英文 err；逐项校验失败统一包装 `updates[index]` 前缀。
  4. 私有 `validateUpdateEntry`：键白名单恰为 taskPath 加六字段，伪造的 `stage`/`alignment`/`children`/`status`/`mode`/`hooks`/`check`/`overrides`/`dispatches`/`parent`/`autonomyLog`/`case` 等任一键即拒；零资料字段、空 title、priority 不在 `Object.values(TaskPriority)`、其余字段非 string 均拒。
  5. 私有 `normalizeActiveTaskPath`：先归一 `./`、重复分隔符与 `..` 别名再判归档，只拒实际 `tasks/archive/` 区域；名称含 `archive` 的普通任务放行；采用 `requireTaskRelPath` 必填语义，绝不回退活跃任务。
  6. 预校验阶段用 `requireTaskRecord` 读取并保留每项完整 TaskRecord；原始 `status` 只许 `planning`/`in_progress`/`completed`（旧 completed 无 stage 亦按活跃处理）；批内归一后 taskPath 重复在任何写入前拒绝。
  7. 写入阶段只在完整记录对象上覆盖声明字段后逐个 `writeTaskRecord`，禁止用六字段另造记录；文件体内无 `runTaskHooks`、`setActiveTask` 及指针写口导入；运行时异常停止后续项并以 `[null, { updated, failures }]` 返回，文案不声称整批回滚。
- Expected: 批量规则单点内聚于新模块；字段白名单、路径归一、整批零写入预校验与诚实的部分失败报告各有代码落点。

### SR2 存储层出口消费

- Covers: AC1
- Target: `packages/core/src/task/storage/index.ts`
- Checks:
  1. `requireTaskRecord`、`writeTaskRecord`、`TaskPriority` 经本索引导出（现已在列，本任务不得移除或改名）。
  2. 本文件保持零实现只做重导出；`batch-update.ts` 经 `from './storage/index.ts'` 消费，task/ 内同级文件不直引 `./storage/read-write.ts` 或 `./records.ts`。
- Expected: 批量更新走存储唯一入口，记录形状与既有读写语义逐字一致。

### SR3 状态层出口消费

- Covers: AC1, AC3
- Target: `packages/core/src/task/state/index.ts`
- Checks:
  1. `isArchivePath`、`toTaskView` 经本索引导出（现已在列，本任务不得移除或改名）。
  2. 本文件保持零实现；`batch-update.ts` 经 `from './state/index.ts'` 消费。
  3. `isArchivePath` 语义不变：只认首段 `tasks` 且次段 `archive`（`packages/core/src/task/state/view.ts:250-253`），本任务不得为批量工具放宽或收紧该判定。
- Expected: 归档判定单一事实源在 state/view.ts，批量工具只做路径归一不改判定。

### SR4 工作区定位越界防护

- Covers: AC3
- Target: `packages/core/src/workspace/locate.js#insideWorkloom`
- Checks:
  1. `insideWorkloom` 对越出 `.workloom` 的解析结果继续抛 `workloom: path escapes .workloom directory`（`packages/core/src/workspace/locate.js:81-88`），本任务不得新增捕获兜底。
  2. 越界路径（如 `tasks/../../etc/passwd`、绝对路径）在预校验阶段即转为带 `updates[index]` 的 err，未进入任何写口。
- Expected: 路径越界 fail loud，零写入。

### SR5 core 批量更新测试

- Covers: AC1, AC2, AC3
- Target: `packages/core/test/batch-update.test.ts`
- Checks:
  1. 字段攻击用例齐备：禁止字段（伪造 `stage`/`alignment`/`children` 至少一例）、空 title、priority 越界、非 string 字段、零资料字段项、空 updates 数组，错误均带 `updates[index]`。
  2. 路径攻击用例齐备：归档路径经 `./`、`//`、`..` 别名拒绝；名称含 `archive` 的普通任务放行；缺失路径拒绝；批内重复 taskPath 拒绝；越界路径拒绝。
  3. 状态边界：活跃区 planning/in_progress/completed（含无 stage 的旧 completed）可改资料；归档区 completed 只读；断言基于写入前后 task.json 全文一致证明零写入。
  4. 完整记录保留：成功更新后未声明字段（status/stage/hooks/check/alignment/planConfirmation/case/overrides/dispatches/parent/children/autonomyLog 及未传资料字段）逐值等于更新前；断言按字段值比较，不按字节相等（归一化新增默认键属既有读时语义）。
  5. 两项成功：updated 顺序与输入一致，每项为 `{ taskRelPath, task }` 且 task 含映射后 status/stage 的 TaskView 形状。
  6. 运行时部分失败：第二项任务目录 chmod 0o555 时，updated 仅含第一项、`failures[0].index === 1`、第一项已写且不回滚；`finally` 恢复 0o755；夹具隔离 HOME/TMPDIR，不泄漏全局配置（范式见 `packages/core/test/task-store.test.ts:1776-1782`）。
- Expected: AC1/AC2/AC3 红绿保护，PRD Edge Cases 逐项落地。

### SR6 core 包入口导出

- Covers: AC1, AC4
- Target: `packages/core/src/index.ts`
- Checks:
  1. 重导出 `executeBatchUpdateTasks` 及 `ExecuteBatchUpdateTasksParams`/`ExecuteBatchUpdateTasksResult`/`BatchUpdateEntry` 类型，落点沿用既有 execute 导出段（现 `packages/core/src/index.ts:313`、`:487-490` 一带）。
- Expected: 插件层经包入口取编排函数与类型，无 `src/...` 深引。

### SR7 注入面四表与计数注释

- Covers: AC4
- Target: `packages/core/src/injection/surface.ts#TOOL_NAMES,#TOOL_DESCRIPTIONS,#TOOL_SNIPPETS,#PARAM_DESCRIPTIONS`
- Checks:
  1. `TOOL_NAMES.taskBatchUpdate` 值为 `'workloom_task_batch_update'`；`:27` 计数注释按新实际数量订正（现「十六个工具名（十三个任务工具…）」→ 十七个/十四个）。
  2. `TOOL_DESCRIPTIONS.taskBatchUpdate` 英文说明写明：六个允许字段点名（title/description/priority/assignee/notes/scope）、整批预校验任一失败零写入、title 不联动 prd.md H1、归档只读。
  3. `TOOL_SNIPPETS.taskBatchUpdate` 为一行签名式速览；四表新键键集互相一致（surface.test 钉住）。
  4. `PARAM_DESCRIPTIONS` 新增 `updates`、`assignee`、`notes`、`scope` 及所需描述（现有键不含这三项，`:116-203` 一带）；全部为英文。
- Expected: 注入面新键齐备、计数准确、说明含四条规则（六字段/零写入/标题不联动/归档只读）。

### SR8 插件工具注册与 schema

- Covers: AC1, AC2, AC4
- Target: `packages/dsh-workloom/src/tooling/tasks.ts#registerTaskTools,#batchUpdateTaskTool`
- Checks:
  1. 新工具注册追加在既有任务工具之后，`registered[0]` 仍为 `workloom_task_create`（`test/tasks.test.ts:389` 消费不破），末位为 taskBatchUpdate。
  2. `parameters`：根层 `type: 'object'`、`required: ['updates']`、`additionalProperties: false`；`updates` 为 `{ type: 'array', items: { type: 'object', properties 只列 taskPath+六字段, required: ['taskPath'], additionalProperties: false } }`；无 `minItems`；priority 枚举取 `Object.values(TaskPriority)` 对应常量，描述取 `PARAM_DESCRIPTIONS`。
  3. `output` 为开放对象（`additionalProperties: true`）加 `renderTask`，`isConcurrencySafe: () => true`。
  4. `execute` 把 `updates` 原样透传 core；`[err, null]` 时 throw err（沿用 `tasks.ts:416-418` 写法），不静默吞错、不丢字段。
  5. `:6` 与 `:42-44` 计数注释按新实际任务工具数订正（含括注计数变体，现为「十三个」）。
- Expected: 插件投影完整、注册顺序不变、错误走抛错通道。

### SR9 core surface 契约测试

- Covers: AC4
- Target: `packages/core/test/surface.test.ts`
- Checks:
  1. 键对齐断言（TOOL_SNIPPETS 与 TOOL_NAMES 键集完全相等，现 `:50-56` 一带）随新键自动覆盖 taskBatchUpdate。
  2. 新增 taskBatchUpdate 单工具契约测试：名称/描述/snippet/参数描述齐全；描述断言含六字段点名、整批预校验零写入、title 不更新 prd.md H1、归档只读。
  3. 计数注释断言（若有）按十七/十四订正。
- Expected: surface 契约钉住新键与四条说明规则。

### SR10 插件任务工具测试

- Covers: AC1, AC2, AC3, AC4
- Target: `packages/dsh-workloom/test/tasks.test.ts`
- Checks:
  1. batch_update schema 断言：items properties 恰为 taskPath+六字段七键、`required` 含 taskPath、items 与顶层 `additionalProperties: false`、无 `minItems`。
  2. 执行断言：批量修改两个任务的合法字段，updated 顺序与输入一致，每项含 taskRelPath/task，仅声明字段变化。
  3. 已有活跃会话下成功批量修改，前后 `resolveActiveTask` 完全一致（取数口径同 `packages/core/test/task-ops.test.ts:1082-1107`）。
  4. 预校验失败（如禁止字段或批内重复路径）返回带索引错误、task.json 零变化、会话指针零变化；`registered[0]` 为 create 的断言（`:389`）保留。
  5. 英文说明关键句断言：六字段、pre-validated batch、title does not update prd.md H1、read-only archive（plan 步骤 3 要求）。
- Expected: 插件行为有红绿保护，AC1 成功路径指针断言落在插件层。

### SR11 README 中文

- Covers: AC4
- Target: `README.md`
- Checks:
  1. 「任务拆分」小节（`:277-279` 一带）之后新增 `### 任务资料维护`：列出六个允许字段、禁止生命周期字段、归档只读、失败零写入、title 只改任务记录不联动 prd.md H1。
- Expected: 中文 README 含资料维护五要素。

### SR12 README 英文

- Covers: AC4
- Target: `README.en.md`
- Checks:
  1. 「Task splitting」小节（`:276-278` 一带）之后新增 `### Task metadata maintenance`，与 SR11 同义，位置对应。
- Expected: 中英文 README 说明一致。

### SR13 CHANGELOG

- Covers: AC4
- Target: `CHANGELOG.md`
- Checks:
  1. 现 `## [Unreleased]`（`:5`）已存在：在其 `### Added` 下新增 `workloom_task_batch_update` 条目；段缺失时才新建段再写入。
  2. `## [1.1.2]`（`:21`）及更早已发布段落零改动。
- Expected: 条目只进 Unreleased，发布段不被触碰。

### SR14 文档契约测试

- Covers: AC4
- Target: `packages/core/test/contract-asset.test.ts`
- Checks:
  1. 读取 README 中英文做正向关键句断言：六字段、禁止生命周期字段、归档只读、失败零写入、title 只改任务记录。
  2. 否定式检查只许完整结构形式（code-style absence-assertions），禁止裸词缺席断言。
- Expected: 文档契约钉住新口径，且断言形态符合规范。

### SR15 标准验证入口

- Covers: AC5
- Target: `package.json`
- Checks:
  1. 根 `lint`/`typecheck`/`build` 脚本保持既有形态（`eslint .`、`pnpm -r typecheck`、`pnpm -r build`）。
- Expected: 标准验证命令入口未漂移。

### SR16 core dist 镜像测试

- Covers: AC5
- Target: `packages/core/test/dist-mirror.test.ts`
- Checks:
  1. src 与 dist `.js` 集合镜像断言为动态推导，新增 `task/batch-update` 产物自动纳入，无排除新模块的硬编码清单。
- Expected: 构建后镜像相等且无已删模块残留。

### SR17 dist dts 锚点测试

- Covers: AC5
- Target: `packages/core/test/dist-dts.test.ts`
- Checks:
  1. 手写 `.d.ts` 锚点与 dist 产物字节相等机制不变；本任务无新增手写锚点，断言集保持不变。
- Expected: dist dts 分发机制不破。

### SR18 插件 dist 镜像测试

- Covers: AC5
- Target: `packages/dsh-workloom/test/dist-mirror.test.ts`
- Checks:
  1. 插件 src 与 dist 文件集合镜像断言为动态推导，覆盖 `tooling/tasks` 产物。
- Expected: 插件镜像相等。

## Runtime Cases

### C1 core 批量更新行为测试

- Covers: AC1, AC2, AC3
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 两个包均为 Node ESM 库，既有测试体系即 `node:test`；本任务无 UI 产物，无需浏览器或视觉 runner。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-update-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 1 已落盘，含新测试文件 `test/batch-update.test.ts`。
- Steps:
  1. `cd packages/core && node --test test/batch-update.test.ts test/task-store.test.ts test/task-ops.test.ts`
- Expected:
  1. 退出码为 0，0 fail；单任务既有用例不回归。
  2. 输出含字段攻击用例（禁止字段/空 title/非法 priority/非 string/零资料字段/空 updates）、路径攻击用例（归档 `./` `//` `..` 别名、archive 名称普通任务放行、缺失路径、批内重复、越界路径）、状态边界（无 stage 旧 completed 可改、归档只读）、写入前后全文一致的零写入断言、两项顺序与 TaskView 断言、运行时部分失败 updated+failures 索引且不回滚断言，全部通过。
- Evidence:
  - `case-evidence/c1-core-batch-update.log`
- Cleanup: `none`

### C2 core surface 与导出测试

- Covers: AC4
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1；surface 契约与包入口导出是纯 Node 断言。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-update-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 2 已落盘（surface 四表、计数注释、包入口导出）。
- Steps:
  1. `cd packages/core && node --test test/surface.test.ts test/batch-update.test.ts`
- Expected:
  1. 退出码为 0，0 fail。
  2. 输出含四表键对齐、taskBatchUpdate 单工具契约（六字段/零写入/标题不联动/归档只读）、计数注释订正断言，全部通过。
- Evidence:
  - `case-evidence/c2-core-surface.log`
- Cleanup: `none`

### C3 插件任务工具测试

- Covers: AC1, AC2, AC3, AC4
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1；插件测试经 dist 加载被编译的 core，天然验证双包联动。
- Target: `packages/dsh-workloom`
- Environment: worktree `workloom/12-09-batch-update-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 2 的插件注册与步骤 3 的英文说明断言已落盘。
- Steps:
  1. `cd packages/dsh-workloom && node --test test/tasks.test.ts`
- Expected:
  1. 退出码为 0，0 fail。
  2. 输出含 batch_update 数组 schema 断言（七键 items、两层 additionalProperties false、无 minItems）、执行成功结果顺序断言、活跃会话指针前后一致断言、预校验失败带索引零写入断言、`registered[0]` 为 create 断言，全部通过。
- Evidence:
  - `case-evidence/c3-plugin-tasks.log`
- Cleanup: `none`

### C4 文档契约测试

- Covers: AC4
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1；contract-asset 直接读 README 与 CHANGELOG 做结构断言。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-update-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 3 的 README 中英文与 CHANGELOG 改动已落盘。
- Steps:
  1. `cd packages/core && node --test test/contract-asset.test.ts test/surface.test.ts`
- Expected:
  1. 退出码为 0，0 fail；中英文 README 关键句与 CHANGELOG Unreleased 条目断言全绿。
- Evidence:
  - `case-evidence/c4-doc-contract.log`
- Cleanup: `none`

### C5 标准全量验证与 dist 同步

- Covers: AC5
- Design screens: `none`
- Runner: `pnpm` 全链 + `ls`/`git` 检查
- Selection reason: AC5 的验证方法就是标准验证命令本身；产物存在性与 diff 范围是文件系统与 git 事实，直接检查即可判定。
- Target: 仓库根
- Environment: worktree `workloom/12-09-batch-update-tasks`
- Preconditions:
  1. 计划步骤 1–3 全部完成，无仍在写入的 executor。
- Steps:
  1. `pnpm -r build`
  2. `pnpm lint`
  3. `pnpm -r typecheck`
  4. `pnpm --dir packages/core test`
  5. `pnpm --dir packages/dsh-workloom test`
  6. `ls packages/core/dist/task/batch-update.js packages/core/dist/task/batch-update.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts`
  7. `git diff --name-only` 与 `git status --porcelain` 核对交付范围（`git diff` 只列已跟踪改动，未跟踪新文件须经 `git status` 补足）
- Expected:
  1. 步骤 1–5 退出码均为 0。
  2. 步骤 6 三个产物均存在。
  3. 步骤 7 的 diff 与 status 只含本任务源码、文档、测试与双包 dist 交付文件。
- Evidence:
  - `case-evidence/c5-standard-verify.log`
  - `case-evidence/c5-dist-artifacts.log`
  - `case-evidence/c5-diff-scope.log`
- Cleanup: `none`

### C6 活跃指针与路径别名探针

- Covers: AC3
- Design screens: `none`
- Runner: Node.js 探针脚本（`node case-evidence/probes/batch-update.probe.mjs`，经 `packages/core/dist` 加载）
- Selection reason: AC3 要求证明别名路径不进写段、活跃指针不被触碰；单测之外再用临时 workloom 根跑端到端探针，直接产出 before/after 指针对比与别名拒绝证据。
- Target: `packages/core`（dist 产物）
- Environment: worktree `workloom/12-09-batch-update-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
- Steps:
  1. 探针在临时目录初始化最小 workloom 根（含 `config.json` packages 声明），创建两个任务并建立会话活跃指针，读 `resolveActiveTask` 记为 before。
  2. 调 `executeBatchUpdateTasks` 修改两个任务的资料字段，读 `resolveActiveTask` 记为 after。
  3. 深比较 before 与 after（current_task 与 last_seen_at 均一致），并断言 updated 长度为 2。
  4. 另起一批：对归档任务经 `./` 别名发起批量修改，断言返回带 `updates[0]` 的 err 且该 task.json 字节不变。
- Expected:
  1. 输出 `POINTER_UNCHANGED`、`RESULTS_OK` 与 `ALIAS_REJECTED_ZERO_WRITE`，退出码 0。
- Evidence:
  - `case-evidence/c6-batch-update-probe.log`
  - `case-evidence/probes/batch-update.probe.mjs`
- Cleanup: 探针脚本内删除临时目录。

## Coverage

- Tool: Node.js ≥ 22 内置 test runner coverage（`--experimental-test-coverage --test-reporter=lcov`）；增量交集用 core 的 `resources/scripts/task-diff-coverage.mjs`（从 core resources 复用单一计算源），口径遵循 `repo/workflow` 的 incremental-coverage：仅统计任务 diff 新增/修改可执行行，删除行不计入，阈值严格大于 90%。
- Instrumentation: 两个包的全量测试套件以 lcov reporter 重跑，产物写入任务目录 `coverage/`；再用 task-diff-coverage.mjs 以 worktree + base `main` 重算变更行与 lcov 的交集。
- Aggregate command:
  ```bash
  MAIN=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
  TASK="$MAIN/.workloom/tasks/12-09-batch-update-tasks"
  WT="$MAIN/.workloom/.runtime/worktrees/12-09-batch-update-tasks"
  mkdir -p "$TASK/coverage"
  cd "$WT/packages/core" && node --test --experimental-test-coverage \
    --test-reporter=lcov --test-reporter-destination="$TASK/coverage/lcov-core.info" \
    'test/*.test.ts' 'resources/skills/workloom-packages-scan/scripts/*.test.ts' 'resources/scripts/*.test.mjs'
  cd "$WT/packages/dsh-workloom" && node --test --experimental-test-coverage \
    --test-reporter=lcov --test-reporter-destination="$TASK/coverage/lcov-dsh.info" \
    'test/*.test.ts'
  cd "$WT" && node packages/core/resources/scripts/task-diff-coverage.mjs "$WT" main \
    "$TASK/coverage/lcov-core.info" "$TASK/coverage/lcov-dsh.info" \
    --exclude 'packages/core/dist/' --exclude 'packages/dsh-workloom/dist/' \
    --out-dir "$TASK/coverage" --check 2>&1 | tee "$TASK/coverage/coverage-check.log"
  ```
- Scope: 任务 diff（base `main` → worktree）中新增与修改的可执行行（TS/JS/MJS）；删除行不计入分母。
- Exclusions:
  - packages/core/dist/: build output; mirrors src, rebuilt in the same commit
  - packages/dsh-workloom/dist/: build output; mirrors src, rebuilt in the same commit
  - README.md: documentation, non-executable
  - README.en.md: documentation, non-executable
  - CHANGELOG.md: documentation, non-executable
  - packages/core/test/: test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C1, C2, C4) passing
  - packages/dsh-workloom/test/: test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C3) passing
  Pattern semantics: a trailing `/` prefix-matches a whole directory subtree, an exact path without globs matches one file, a single `*` is anchored within its own path segment (never crosses `/`), and a `**` segment crosses directory levels (zero or more levels mid-pattern, any remaining path at the tail).
- Raw outputs:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh.info`
  - `coverage/diff-coverage.json`
  - `coverage/coverage-check.log`

## Traceability

| AC | Static review | Runtime cases |
| --- | --- | --- |
| AC1 | SR1, SR2, SR3, SR5, SR6, SR8, SR10 | C1, C3, C6 |
| AC2 | SR1, SR5, SR8, SR10 | C1, C3 |
| AC3 | SR1, SR3, SR4, SR5, SR10 | C1, C3, C6 |
| AC4 | SR6, SR7, SR8, SR9, SR10, SR11, SR12, SR13, SR14 | C2, C3, C4 |
| AC5 | SR15, SR16, SR17, SR18 | C5 |

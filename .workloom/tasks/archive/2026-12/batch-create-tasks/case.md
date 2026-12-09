---
version: 2
task: tasks/12-09-batch-create-tasks
---

<!-- checker-discipline: how the Checker authors and revises this CASE; re-read before writing or changing any section
- SR/C writing: one entry covers one cohesive slice of one file — Target names a single file path (`<file>#<symbol>` or the whole file), every Check is a decidable yes/no structure, type, naming, behavior, or spec conformance check, and Expected states a decidable code property, never a restatement of requirement intent.
- Traceability: every AC in prd.md is covered by at least one SR or one C row in the Traceability table; an uncovered AC is a CASE defect, and Coverage Exclusions only relax statistics, never the AC mapping.
- Evidence integrity: Evidence cites real observed anchors as `<file>:<line>` instead of restating the Expected text; probe scripts live in `case-evidence/probes/` with only pointers in prose; compute `codeFingerprint` for C5 with the core package's package-relative script `scripts/task-fingerprint.mjs` (under `resources/`, never a repo-absolute path) and record the 64-hex value inside the result's `codeBaseline` front-matter string as `codeFingerprint=<64-hex>`.
- Result discipline: the Standard Verification exit-code cell is bare `0`; both cells of every Exclusions row are backtick-wrapped; Overall coverage lines use the `covered/total (pct%)` form only and count changed executable lines from the task diff, not whole files; use `below_threshold` with per-file reasons plus an approved coverage waiver when the delta is at or under 90%, `not_applicable` with a standalone `- Reason:` line when there are no measurable changed lines; the last section of the result is `## Open issues` and its body is exactly `- none` when clean.
-->

# CASE: 新增批量创建任务工具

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
- Research: `research/01-batch-create-impact.md`（校验宿主、指针写口、hooks 时机、宿主 schema 子集与全量消费者清单）
- Code target: worktree 分支 `workloom/12-09-batch-create-tasks`（worktree `.workloom/.runtime/worktrees/12-09-batch-create-tasks`，base `main`）。下文相对路径均以该 worktree 为根；`<task>` 指主仓库任务目录。
- Source task: `none`（本任务由 semi 调整需求拆分而来，拆分来源 `tasks/archive/2026-12/semi-design-confirmation` 仅作需求溯源，其产物不在本 CASE 复验范围）

## Scope

- Requirements: R1、R2、R3、R4、R5、R6、R7
- Acceptance criteria: AC1、AC2、AC3、AC4、AC5
- Out of scope:
  - 批量启动、批量确认、批量归档（PRD Scope 明确不做）。
  - 单任务创建的字段、hooks 与默认 mode 语义改动（只验不回归）。
  - semi 自治度语义与确认状态机改动（前序任务已交付的存量行为）。
  - 前端页面或视觉设计产物（PRD Alignment Decisions 明确无 UI）。
  - workflow 协议版本号、states 列表与步骤集合（asset-version-bump：纯指引文案不升版本）。
  - 生产 profile 重钉、重装与实例重启（deployment 规范：变更生效不属本 CASE 验证）。
  - `.workloom/` 任务簿记与 git 提交、推送动作（执行器不提交，交付清单由主会话收口）。

## Static Review

### SR1 存储层 prepare/write 拆分与批量创建

- Covers: AC1, AC2, AC3
- Target: `packages/core/src/task/storage/create.ts#PrepareTaskCreationParams,#PreparedTaskCreation,#prepareTaskCreation,#writePreparedTask,#createTask`
- Checks:
  1. `PrepareTaskCreationParams` 为对象封装，含 `params`、`now`、`reservedSlugs`、`reservedPaths` 四字段（code-style 入参对象规则）；`PreparedTaskCreation` 返回规范化参数、slug、parentRelPath、taskRelPath、taskDir、task 与 projectRoot。
  2. `prepareTaskCreation` 承载既有全部校验：slug 派生与 `assertValidSlug`、parent 归一与 `validateParent`、priority/mode/autonomy 值域断言、活跃树 slug 唯一、目录冲突、package 成员校验；全部校验完成前无任何写盘调用，reservedSlugs/reservedPaths 登记只发生在本项全部校验通过之后。
  3. 批内冲突守卫存在：reservedSlugs 命中报批内 slug 重复，reservedPaths 命中报批内路径重复；标题派生 slug 与另一项显式 slug 相同走同一 slug 守卫。
  4. `writePreparedTask` 只做建目录、写 task.json/prd.md/三个 jsonl、父任务 children 联动与 after_create hooks；函数体内不消费 contextKey、不出现 `setActiveTask`。
  5. `createTask` 单次取 `now` 并走同一 prepare/write 链；批量函数迁出后本文件不超过 600 行。
- Expected: 单任务与批量创建共用同一校验与写入实现；预校验失败零写入、零 hooks、零指针变化；运行时部分失败如实报告已完成项与失败索引。

### SR2 存储出口重导出

- Covers: AC1
- Target: `packages/core/src/task/storage/index.ts`
- Checks:
  1. `createTasks` 与批量结果类型（`BatchCreateTasksResult` 及失败项类型）经本索引重导出；若插件或编排层消费 prepare/write 符号，同样经本出口。
  2. 本文件保持零实现只做重导出；task/ 外代码与 task/ 内同级文件不直引 `./create.ts`。
- Expected: 批量创建的存储面消费全部经唯一入口，数据布局（task.json 记录形状与五文件骨架）与单任务路径逐字一致。

### SR3 core 批量创建测试

- Covers: AC1, AC2, AC3
- Target: `packages/core/test/batch-create.test.ts`
- Checks:
  1. 用例逐项存在且断言到行为：空批次、非法 package、非法 slug、批内同 slug、派生 slug 撞显式 slug、批内同派生路径、现有目录冲突、非法 parent（parent 指向批内另一项亦拒绝）。
  2. 失败路径断言整批零写入（任务目录数不变）、hooks 计数前后一致、会话指针文件零变化。
  3. 成功路径断言两项按输入顺序创建、骨架字段与 hooks 行为同单任务创建。
  4. 运行时部分失败用例断言返回已完成 results 与带索引 failures、无临时文件残留、无半写入 task.json。
  5. 单任务既有用例不回归（本文件之外的 task-store/task-ops 用例原样通过）。
- Expected: AC1/AC2/AC3 的存储与编排行为有红绿保护，PRD Edge Cases 逐项落地。

### SR4 编排层归一复用

- Covers: AC1, AC2
- Target: `packages/core/src/task/task-ops.ts#normalizeCreateTaskParams,#executeCreateInternal`
- Checks:
  1. `normalizeCreateTaskParams` 显式导出，封装 package 必填校验、mode/autonomy 值域归一与空串参数不下传；`executeCreateInternal` 改为调用它，单任务行为（contextKey 指针绑定、nextStepNote light 分档）不变。
  2. `resolveCreateMode`/`resolveCreateAutonomy` 三值放行、缺省默认值与 fail loud 报错文案不变。
- Expected: 归一逻辑单点同源，单任务入口零漂移，批量入口直引同函数（SR5）。

### SR5 批量编排模块

- Covers: AC1, AC2, AC3
- Target: `packages/core/src/task/batch-create.ts#executeBatchCreateTasks,#ExecuteBatchCreateTasksParams,#ExecuteBatchCreateTasksResult`
- Checks:
  1. 新文件位于 `src/task/` 与 task-ops 同层，经 `./task-ops.ts` 同子包直引 `normalizeCreateTaskParams`，无跨包深引。
  2. `executeBatchCreateTasks(cwd, params)` 签名不含 contextKey；入口先校验 tasks 为非空数组且逐项为对象，失败统一包装 `tasks[index]` 并返回 `[err, null]`。
  3. 逐项归一任一失败即整批返回 `[err, null]`（带索引），不进入写入段；全部归一成功后才调用 `createTasks`。
  4. 结果为 `{ results: Array<{ taskRelPath, task, nextStepNote }>, failures: Array<{ index, message }> }`；nextStepNote 按 mode 复用 `TASK_CREATE_NOTE`/`TASK_CREATE_LIGHT_NOTE` 分档。
  5. 文件内无 `setActiveTask` 调用、不导入会话指针写口。
- Expected: 编排层整批预校验、逐项结果投影、活跃任务零触碰。

### SR6 core 包入口导出

- Covers: AC1, AC4
- Target: `packages/core/src/index.ts`
- Checks:
  1. 导出 `executeBatchCreateTasks` 及 `ExecuteBatchCreateTasksParams`/`ExecuteBatchCreateTasksResult` 类型。
- Expected: 插件层经包入口取编排函数与类型，无 `src/...` 深引。

### SR7 注入面四表与计数注释

- Covers: AC4
- Target: `packages/core/src/injection/surface.ts#TOOL_NAMES,#TOOL_DESCRIPTIONS,#TOOL_SNIPPETS,#PARAM_DESCRIPTIONS`
- Checks:
  1. `TOOL_NAMES.taskBatchCreate` 值为 `'workloom_task_batch_create'`；`:27` 计数注释按新实际数量订正。
  2. `TOOL_DESCRIPTIONS.taskBatchCreate` 英文说明写明：整批预校验、任一失败零写入、parent 必须引用已存在任务、批量创建不改变会话活跃任务。
  3. `TOOL_SNIPPETS.taskBatchCreate` 为一行签名式速览；四表新键键集互相一致（surface.test 钉住）。
  4. `PARAM_DESCRIPTIONS.tasks` 数组参数描述存在；items 字段描述复用现有八字段描述常量。
- Expected: 注入面新键齐备、计数准确、说明含三条规则（预校验/父已存在/指针不变）。

### SR8 插件工具注册与 schema

- Covers: AC1, AC2, AC4
- Target: `packages/dsh-workloom/src/tooling/tasks.ts#registerTaskTools,#batchCreateTaskTool`
- Checks:
  1. 新工具注册追加在既有任务工具之后，`registered[0]` 仍为 `workloom_task_create`（`test/tasks.test.ts:49-56` 消费不破）。
  2. `parameters`：顶层 `type: 'object'`、`required: ['tasks']`、`additionalProperties: false`；`tasks` 为 `{ type: 'array', items: { type: 'object', properties: 八字段复刻, required: ['title','package'], additionalProperties: false } }`；八字段为 title/package/slug/priority/description/parent/mode/autonomy，mode/autonomy 枚举取 `MODES`/`AUTONOMY`，描述取 `PARAM_DESCRIPTIONS`；schema 内无 `minItems`。
  3. `output` 投影与既有任务工具一致（`renderTask`）；`execute` 调 core 编排，`[err, null]` 时把 err 交宿主抛错通道（沿用 `tasks.ts:337-339` 写法），不静默吞错、不丢字段。
  4. `:6` 与 `:42-43` 计数注释按新实际任务工具数订正（含括注计数变体）。
- Expected: 插件投影完整、注册顺序不变、错误走抛错通道。

### SR9 插件任务工具测试

- Covers: AC1, AC2, AC3, AC4
- Target: `packages/dsh-workloom/test/tasks.test.ts`
- Checks:
  1. batch_create schema 断言：八字段存在、枚举与描述常量引用、`required` 含 title/package、items 与顶层 `additionalProperties: false`。
  2. 执行断言：批量创建两个顶层任务成功，results 顺序与输入一致，每项含 taskRelPath/task/nextStepNote。
  3. 已有活跃会话下成功批量创建顶层任务，创建前后 `resolveActiveTask` 完全一致（取数口径同 `packages/core/test/task-ops.test.ts:1082-1107`）。
  4. 预校验失败（如批内重复 slug）返回带索引错误且会话指针零变化；`setupCreateTool` 的 `registered[0]` 断言保留。
- Expected: 插件行为有红绿保护，AC3 成功路径指针断言落在插件层。

### SR10 workflow 契约

- Covers: AC4
- Target: `packages/core/resources/workflow/workflow.md`
- Checks:
  1. `:72-74` 规模拆分段在用户确认拆分后同时给出逐个创建与批量创建（`workloom_task_batch_create`）两种选择，并写明整批预校验、parent 必须已存在、活跃任务不变。
  2. parent 挂载与完整生命周期语义保留；front-matter `version` 与 `WORKFLOW_PROTOCOL_VERSION` 不变（protocol.test 钉住）。
- Expected: 契约允许批量且协议版本不升。

### SR11 README 中文

- Covers: AC4
- Target: `README.md`
- Checks:
  1. 「任务拆分」小节（`:277-279` 一带）新增批量创建说明：用于已确认的子任务集合、整批预校验任一失败零写入、parent 必须已存在、会话活跃任务不变。
- Expected: 中文 README 含批量规则三要素。

### SR12 README 英文

- Covers: AC4
- Target: `README.en.md`
- Checks:
  1. 「Task splitting」小节（`:276-278` 一带）新增与 SR11 同义的英文说明，与中文章节位置对应。
- Expected: 中英文 README 说明一致。

### SR13 CHANGELOG

- Covers: AC4
- Target: `CHANGELOG.md`
- Checks:
  1. 若 `## [Unreleased]` 段已存在（当前 main 已有），在其 `### Added` 下新增 `workloom_task_batch_create` 条目；段缺失时新建段再写入。
  2. `## [1.1.2]` 及更早已发布段落零改动。
- Expected: 条目只进 Unreleased，发布段不被触碰。

### SR14 资源契约测试

- Covers: AC4
- Target: `packages/core/test/contract-asset.test.ts`
- Checks:
  1. 直接读 README 中英文断言批量说明关键词存在。
  2. 旧「只能逐个创建」表述的缺席断言存在。
- Expected: 文档契约钉住新口径、拦住旧表述回潮。

### SR15 子任务契约短语守护

- Covers: AC4
- Target: `packages/core/test/subtask-contract.test.ts`
- Checks:
  1. 既有子任务拆分短语钉住保留（改写 1.4 步文案后不回归）。
  2. 新增 workflow.md 批量表述的钉住断言；states 与步骤集合断言不变。
- Expected: 契约短语守护不破、批量表述被钉住。

### SR16 标准验证入口

- Covers: AC5
- Target: `package.json`
- Checks:
  1. 根 `lint`/`typecheck`/`build` 脚本保持既有形态（`eslint .`、`pnpm -r typecheck`、`pnpm -r build`）。
- Expected: 标准验证命令入口未漂移。

### SR17 core dist 镜像测试

- Covers: AC5
- Target: `packages/core/test/dist-mirror.test.ts`
- Checks:
  1. src 与 dist `.js` 集合镜像断言为动态推导，新增 `task/batch-create` 产物自动纳入，无排除新模块的硬编码清单。
- Expected: 构建后镜像相等且无已删模块残留。

### SR18 dist dts 锚点测试

- Covers: AC5
- Target: `packages/core/test/dist-dts.test.ts`
- Checks:
  1. 手写 `.d.ts` 锚点与 dist 产物字节相等机制不变；本次无新增手写锚点时断言集不变。
- Expected: dist dts 分发机制不破。

### SR19 插件 dist 镜像测试

- Covers: AC5
- Target: `packages/dsh-workloom/test/dist-mirror.test.ts`
- Checks:
  1. 插件 src 与 dist 文件集合镜像断言为动态推导，覆盖 `tooling/tasks` 产物。
- Expected: 插件镜像相等。

### SR20 批量存储编排模块

- Covers: AC1, AC2, AC3
- Target: `packages/core/src/task/storage/create-batch.ts#BatchCreateFailure,#BatchCreateTasksResult,#batchItemError,#createTasks`
- Checks:
  1. `createTasks` 入口只取一次 now 并传给全部 prepare；非空数组校验失败返回带索引错误。
  2. 全部 prepare 成功后才按输入顺序 write；写盘异常记录 `{index,message}` 并停止后续项，不回滚已完成项。
  3. 预校验错误统一包装为 `tasks[index]: <原错误文本>`，保留原错误信息。
  4. 本模块只复用 create.ts 的 prepare/write 与 records 类型，不含会话指针写口。
- Expected: 批量规则在独立模块内聚，create.ts 保持 600 行以内，单任务行为不回归。

## Runtime Cases

### C1 core 存储层批量测试

- Covers: AC1, AC2
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 两个包均为 Node ESM 库，既有测试体系即 `node:test`；本任务无 UI 产物，无需浏览器或视觉 runner。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-create-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 1 已落盘，含新测试文件 `test/batch-create.test.ts`。
- Steps:
  1. `cd packages/core && node --test test/task-store.test.ts test/task-ops.test.ts test/batch-create.test.ts`
- Expected:
  1. 退出码为 0，0 fail；单任务既有用例不回归。
  2. 输出含预校验六类失败用例且错误带 `tasks[index]`、批内冲突用例、零 hooks/零指针/无临时文件断言、运行时 results+失败索引用例，全部通过。
- Evidence:
  - `case-evidence/c1-core-storage.log`
- Cleanup: `none`

### C2 core 编排与 surface 测试

- Covers: AC1, AC3, AC4
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-create-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 2 已落盘（编排模块、surface 四表与计数注释）。
- Steps:
  1. `cd packages/core && node --test test/batch-create.test.ts test/surface.test.ts`
- Expected:
  1. 退出码为 0，0 fail。
  2. 输出含成功路径活跃指针不变断言、归一阶段带索引错误用例、surface 键集/计数/描述契约用例，全部通过。
- Evidence:
  - `case-evidence/c2-core-orchestration.log`
- Cleanup: `none`

### C3 插件任务工具测试

- Covers: AC1, AC2, AC3, AC4
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1；插件测试经 dist 加载被编译的 core，天然验证双包联动。
- Target: `packages/dsh-workloom`
- Environment: worktree `workloom/12-09-batch-create-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 2 的插件注册与步骤 3 的 schema 断言已落盘。
- Steps:
  1. `cd packages/dsh-workloom && node --test test/tasks.test.ts`
- Expected:
  1. 退出码为 0，0 fail。
  2. 输出含 batch_create 完整数组 schema 断言、执行成功结果顺序断言、活跃会话指针前后一致断言、预校验失败零指针断言、`registered[0]` 消费断言，全部通过。
- Evidence:
  - `case-evidence/c3-plugin-tasks.log`
- Cleanup: `none`

### C4 文档契约测试

- Covers: AC4
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-create-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 3 的 workflow、README 中英文、CHANGELOG 改动已落盘。
- Steps:
  1. `cd packages/core && node --test test/contract-asset.test.ts test/subtask-contract.test.ts test/surface.test.ts`
- Expected:
  1. 退出码为 0，0 fail；文档与契约断言全绿。
- Evidence:
  - `case-evidence/c4-doc-contract.log`
- Cleanup: `none`

### C5 标准全量验证与 dist 同步

- Covers: AC5
- Design screens: `none`
- Runner: `pnpm` 全链 + `ls`/`git` 检查
- Selection reason: AC5 的验证方法就是标准验证命令本身；产物存在性与 diff 范围是文件系统与 git 事实，直接检查即可判定。
- Target: 仓库根
- Environment: worktree `workloom/12-09-batch-create-tasks`
- Preconditions:
  1. 计划步骤 1–3 全部完成，无仍在写入的 executor。
- Steps:
  1. `pnpm -r build`
  2. `pnpm lint`
  3. `pnpm -r typecheck`
  4. `pnpm --dir packages/core test`
  5. `pnpm --dir packages/dsh-workloom test`
  6. `ls packages/core/dist/task/batch-create.js packages/core/dist/task/batch-create.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts`
  7. `git diff --name-only` 与 `git status --short` 核对交付范围（`git diff` 只列已跟踪改动，未跟踪新文件须经 `git status` 补足）
- Expected:
  1. 步骤 1–5 退出码均为 0。
  2. 步骤 6 三个产物均存在。
  3. 步骤 7 的 diff 与 status 只含本任务源码、资源、文档、测试与双包 dist 交付文件。
- Evidence:
  - `case-evidence/c5-standard-verify.log`
  - `case-evidence/c5-dist-artifacts.log`
  - `case-evidence/c5-diff-scope.log`
- Cleanup: `none`

### C6 活跃指针探针

- Covers: AC3
- Design screens: `none`
- Runner: Node.js 探针脚本（`node case-evidence/probes/active-pointer.probe.mjs`，经 `packages/core/dist` 加载）
- Selection reason: AC3 要求「读取会话指针并运行断言」；单测之外再用临时 workloom 根跑端到端探针，直接产出 before/after 指针对比证据。
- Target: `packages/core`（dist 产物）
- Environment: worktree `workloom/12-09-batch-create-tasks`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
- Steps:
  1. 探针在临时目录初始化最小 workloom 根（含 `config.json` packages 声明），先用单任务创建建立会话活跃指针，读 `resolveActiveTask` 记为 before。
  2. 调 `executeBatchCreateTasks` 一次创建两个顶层任务，读 `resolveActiveTask` 记为 after。
  3. 深比较 before 与 after（current_task 与 last_seen_at 均一致），并断言 results 长度为 2、两项 taskRelPath 均不同于 before.current_task。
- Expected:
  1. 输出 `POINTER_UNCHANGED` 与 `RESULTS_OK`，退出码 0。
- Evidence:
  - `case-evidence/c6-active-pointer.log`
  - `case-evidence/probes/active-pointer.probe.mjs`
- Cleanup: 探针脚本内删除临时目录。

## Coverage

- Tool: Node.js ≥ 22 内置 test runner coverage（`--experimental-test-coverage --test-reporter=lcov`）；增量交集用 core 的 `resources/scripts/task-diff-coverage.mjs`（从 core dist 复用单一计算源），口径遵循 `repo/workflow` 的 incremental-coverage：仅统计任务 diff 新增/修改可执行行，删除行不计入，阈值严格大于 90%。
- Instrumentation: 两个包的全量测试套件以 lcov reporter 重跑，产物写入任务目录 `coverage/`；再用 task-diff-coverage.mjs 以 worktree + base `main` 重算变更行与 lcov 的交集。
- Aggregate command:
  ```bash
  MAIN=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
  TASK="$MAIN/.workloom/tasks/12-09-batch-create-tasks"
  WT="$MAIN/.workloom/.runtime/worktrees/12-09-batch-create-tasks"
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
  - `packages/core/dist/`: build output; mirrors src, rebuilt in the same commit
  - `packages/dsh-workloom/dist/`: build output; mirrors src, rebuilt in the same commit
  - `packages/core/resources/`: non-executable workflow asset; batch wording guarded by C4 contract tests
  - `README.md`: documentation, non-executable
  - `README.en.md`: documentation, non-executable
  - `CHANGELOG.md`: documentation, non-executable
  - `packages/core/test/`: test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C1, C2, C4) passing
  - `packages/dsh-workloom/test/`: test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C3) passing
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
| AC1 | SR1, SR2, SR4, SR5, SR6, SR8, SR9, SR20 | C1, C2, C3 |
| AC2 | SR1, SR3, SR4, SR5, SR8, SR9, SR20 | C1, C3 |
| AC3 | SR1, SR3, SR5, SR9, SR20 | C2, C3, C6 |
| AC4 | SR6, SR7, SR8, SR9, SR10, SR11, SR12, SR13, SR14, SR15 | C2, C3, C4 |
| AC5 | SR16, SR17, SR18, SR19 | C5 |

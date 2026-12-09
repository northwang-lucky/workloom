---
version: 2
task: tasks/12-09-batch-create-tasks
codeBaseline: worktree 分支 workloom/12-09-batch-create-tasks（未提交工作区，base main@1d978af）；codeFingerprint=bad9a28557c8fbbc09ca71d91e7d1677754e0afe6f8a7450e1410f448a8c7b65
checkSession: 2f9c88e1-0dd2-4a3d-a495-801dfe8b2c74
designRevision: none
status: passed
startedAt: 2026-12-09T23:32:00+08:00
completedAt: 2026-12-09T23:38:00+08:00
---

# CASE Result: 新增批量创建任务工具

## Summary

- Static review: `20/20`
- Runtime cases: `6/6; blocked: 0`
- Coverage: `generated`
- Standard verification: `passed`

## Static Review Results

### SR1 存储层 prepare/write 拆分与批量创建

- Status: `passed`
- Evidence: `packages/core/src/task/storage/create.ts:367-372` `PrepareTaskCreationParams` 四字段（params/now/reservedSlugs/reservedPaths）；`:375-380` `PreparedTaskCreation` 七字段；`:393-473` `prepareTaskCreation` 内全部校验（slug 派生与形态、批内守卫 `:424-429`、值域、parent、活跃树、目录冲突、package 成员）先于任何写盘，预留登记 `:470-471` 在全部校验与记录组装之后；`:481-502` `writePreparedTask` 只做建目录/五文件/children 联动/hooks，无 contextKey 与 setActiveTask；`:510-525` `createTask` 单次取 now 走同一 prepare/write 链；全文 559 行 ≤ 600（批量函数已迁出）。
- Findings: `none`

### SR2 存储出口重导出

- Status: `passed`
- Evidence: `packages/core/src/task/storage/index.ts:23` 重导出 `createTask/formatYearMonth/slugify`；`:24-25` 经 `./create-batch.ts` 重导出 `batchItemError/createTasks` 与 `BatchCreateFailure/BatchCreateTasksResult` 类型；文件保持纯重导出零实现；`batch-create.ts:12` 经本索引消费存储面。
- Findings: `none`

### SR3 core 批量创建测试

- Status: `passed`
- Evidence: `packages/core/test/batch-create.test.ts:56-347` 14 个用例逐项覆盖：空批次 :56、顺序创建+字段一致+不抢指针 :69、非法 package :106、非法 slug :123、批内重复 slug :140、派生撞显式 :157、同派生路径 :174、现有目录冲突 :190、非法 parent :210、零 hooks+指针不变 :227、写盘部分失败不伪报回滚 :250、编排层成功路径 :277、非数组/非对象/额外字段 :304、归一错误带索引 :329；`:10` 经 `storage/index.ts` 消费 `createTask/createTasks`；单任务回归由 C1 的 task-store/task-ops 全绿背书（141 通过）。
- Findings: `none`

### SR4 编排层归一复用

- Status: `passed`
- Evidence: `packages/core/src/task/task-ops.ts:204-229` `normalizeCreateTaskParams` 显式导出，封装 package 必填 :207-212、mode/autonomy 归一 :213-214、空串不下传 :220-227；`executeCreateInternal :244` 改调它，指针绑定 :249-259 与 nextStepNote light 分档 :260-263 语义不变；`resolveCreateMode :273`、`resolveCreateAutonomy :291` 三值与缺省默认值未动。
- Findings: `none`

### SR5 批量编排模块

- Status: `passed`
- Evidence: `packages/core/src/task/batch-create.ts:10-16` 与 task-ops 同层直引 `./task-ops.ts`、`./storage/index.ts`，无跨包深引；`:54-57` `executeBatchCreateTasks(cwd, params)` 无 contextKey；`:60-62` 非空数组校验、`:66-72` 项对象与额外字段校验均带 `tasks[index]`；`:75-78` 归一失败包装后整批 `[err,null]`；`:81` 全部归一后才调 `createTasks`；`:43-46` 结果类型 results/failures；`:88-91` nextStepNote 按 mode 复用 `TASK_CREATE_NOTE/LIGHT_NOTE`；全文无 `setActiveTask`。
- Findings: `none`

### SR6 core 包入口导出

- Status: `passed`
- Evidence: `packages/core/src/index.ts:312-313` 导出 `executeBatchCreateTasks`；`:486-490` 导出 `ExecuteBatchCreateTasksParams/ExecuteBatchCreateTasksResult/ExecuteBatchCreateTaskResult` 类型；插件 `tasks.ts:26` 经 `@workloom-ai/core` 包入口引入。
- Findings: `none`

### SR7 注入面四表与计数注释

- Status: `passed`
- Evidence: `packages/core/src/injection/surface.ts:27` 计数注释订正为「十六个工具名（十三个任务工具 + …）」；`:30` `TOOL_NAMES.taskBatchCreate='workloom_task_batch_create'`；`:50-56` 描述含整批预校验、零写入、parent 必须已存在、活跃任务永不变（含全顶层场景）；`:87-88` snippet 一行速览；`:130-132` `PARAM_DESCRIPTIONS.tasks` 数组描述；四键键集一致由 C2 的 surface.test 全绿背书。
- Findings: `none`

### SR8 插件工具注册与 schema

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/tooling/tasks.ts:288-330` 批量注册块注释声明追加在现有工具之后且为最后一个 register；`:291-327` 顶层 `type:'object'`/`required:['tasks']`/`additionalProperties:false`，`tasks` 为 array 且 items 复刻八字段（mode/autonomy 枚举取 `MODES`/`AUTONOMY` :315-324、描述取 `PARAM_DESCRIPTIONS`），items `required:['title','package']`、`additionalProperties:false`，无 minItems（`:296` 注释说明由 core 校验）；`:328-329` output 与既有任务工具一致；`:397-434` `batchCreateTaskTool` 不组装 contextKey（`:394` 注释），`:430-432` 失败抛 err 不吞错，`:435-441` 投影 results/failures 全字段；`:6`「十三个工具」与 `:43-44`「注册十三个任务管理工具（…/batch_create）」计数订正。`registered[0]` 消费由 C3 全绿背书。
- Findings: `none`

### SR9 插件任务工具测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/tasks.test.ts:404-427` schema 复刻断言（八字段/枚举/描述常量/required/additionalProperties）；`:429-457` 执行成功+results 顺序+活跃指针前后一致（`:433` setActiveTask 建指针、`:451-455` resolveActiveTask 比对）；`:459-476` 预校验失败带索引错误且零写入；`:478-500` 每项 after_create hooks 执行（hook.txt 断言）；`:502-525` 部分失败回执保留已完成项与失败索引；`:527-541` 额外字段不吞；`setupCreateTool` 的 `registered[0]` 断言原样保留（C3 首两个用例通过）。
- Findings: `none`

### SR10 workflow 契约

- Status: `passed`
- Evidence: `packages/core/resources/workflow/workflow.md:74` 规模拆分段写明「Only after the user confirms the split, choose … one by one with `workloom_task_create` or all at once with `workloom_task_batch_create`」，同句含整批预校验、tasks[index] 零写入、parent 必须已存在、活跃任务永不变；parent 挂载与完整生命周期语义保留（同段）；front-matter `version: 25` 与 main 一致未升（protocol.test 在 C4 全绿）。
- Findings: `none`

### SR11 README 中文

- Status: `passed`
- Evidence: `README.md:279` 任务拆分段含批量说明：确认拆分后逐个或 `workloom_task_batch_create` 批量、整批预校验任一项非法零写入并返回带 `tasks[index]` 错误、`parent` 必须已存在、不改变当前活跃任务（含全顶层场景）。
- Findings: `none`

### SR12 README 英文

- Status: `passed`
- Evidence: `README.en.md:278` Task splitting 段与中文同义：one by one or all at once with `workloom_task_batch_create`、validates the whole array、tasks[index] 零写入、parent tasks must already exist、active task stays unchanged even when every item is top-level。
- Findings: `none`

### SR13 CHANGELOG

- Status: `passed`
- Evidence: `CHANGELOG.md:9` 在既有 `## [Unreleased]` 的 `### Added` 下首条新增 `workloom_task_batch_create` 条目（含整批预校验、零写入、tasks[index]、parent 已存在、活跃任务不变）；`git diff CHANGELOG.md` 仅该行新增，`## [1.1.2]` 及更早发布段零改动。
- Findings: `none`

### SR14 资源契约测试

- Status: `passed`
- Evidence: `packages/core/test/contract-asset.test.ts:1336-1360`「契约 1.4 含批量创建入口与整批预校验、活跃任务不变约束」：经 `parseContract` 钉住 workflow 1.4 正文的 batch_create 入口、tasks[index]、parent 已存在、活跃任务不变四个锚点；`:1345-1349` 断言 1.4 正文不得保留旧「只允许逐个创建」结构（`create the subtasks one by one with …, each with 'parent'` 缺席）；`:1350-1353` 直接读 `README.md` 断言「一次用 `workloom_task_batch_create` 批量创建」与「创建过程不会改变当前活跃任务」；`:1354-1359` 直接读 `README.en.md` 断言「all at once with `workloom_task_batch_create`」与「the session active task stays unchanged」。C4 全绿（95 通过）。
- Findings: `none`

### SR15 子任务契约短语守护

- Status: `passed`
- Evidence: `packages/core/test/subtask-contract.test.ts:73-81` 新增「契约原文 1.4 拆分后可选逐个或批量创建」，钉住 only after the user confirms the split、`workloom_task_create` or all at once with `workloom_task_batch_create`、Every subtask runs the full lifecycle、`parent` set to the main task；`:69` 之前既有归档约束等断言原样保留（diff 仅追加新用例）。
- Findings: `none`

### SR16 标准验证入口

- Status: `passed`
- Evidence: 根 `package.json` 不在任务 diff 内，`lint`=`eslint .`、`typecheck`=`pnpm -r typecheck`、`build`=`pnpm -r build` 保持既有形态。
- Findings: `none`

### SR17 core dist 镜像测试

- Status: `passed`
- Evidence: `packages/core/test/dist-mirror.test.ts:22-44` 以 `walk(readdirSync)` 动态推导 src 与 dist `.js` 集合并断言镜像相等，无硬编码文件清单；C5 全量测试 875 通过，新增 `dist/task/batch-create.js` 与 `dist/task/storage/create-batch.js` 自动纳入镜像断言。
- Findings: `none`

### SR18 dist dts 锚点测试

- Status: `passed`
- Evidence: `packages/core/test/dist-dts.test.ts` 不在任务 diff（无改动），手写 `.d.ts` 锚点字节相等机制与断言集不变；C5 全量测试通过。
- Findings: `none`

### SR19 插件 dist 镜像测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/dist-mirror.test.ts:31-49` 同样动态 walk 推导镜像集合，覆盖 `tooling/tasks.js`；C5 全量测试 242 通过。
- Findings: `none`

### SR20 批量存储编排模块

- Status: `passed`
- Evidence: `packages/core/src/task/storage/create-batch.ts:1-16` 模块头声明复用 create.ts 的 prepare/write 与 records 类型，不复制单任务规则；`:35-36` 非空数组校验失败经 `batchItemError(0,…)` 带索引；`:37` 单次取 `now` 传给全部 prepare；`:38-46` 先全量 prepare（失败 `batchItemError(index,…)` 整批终止）；`:47-55` 按输入顺序 write，写盘异常记录 `{index,message}` 并 `break`，不回滚已完成项；`:29-31` `batchItemError` 统一 `tasks[index]:` 前缀且保留原文；全文无 `setActiveTask`/指针写口；模块 68 行高内聚。
- Findings: `none`

## Runtime Results

### C1 core 存储层批量测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/core && node --test test/task-store.test.ts test/task-ops.test.ts test/batch-create.test.ts`
- Exit code: `0`
- Runner: `Node v26.13.1 node --test`
- Target: `packages/core`
- Environment: `workloom/12-09-batch-create-tasks`
- Run report: `case-evidence/c1-core-storage.log`
- Executed at: `2026-12-09T23:33:30+08:00`
- Actions:
  1. 运行 plan 步骤 1 的 Verify 命令。
- Observed: `141/141 通过 0 fail`；日志含空批次/非法 package/非法 slug/批内重复/派生撞显式/同派生路径/目录冲突/非法 parent 八个带 tasks[index] 且零写入用例、零 hooks+指针不变用例、写盘部分失败「返回已完成项索引与失败项索引，不伪报回滚」用例，全部通过；task-store/task-ops 单任务用例零回归。
- Evidence:
  - `case-evidence/c1-core-storage.log`
- Findings: `none`

### C2 core 编排与 surface 测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/core && node --test test/batch-create.test.ts test/surface.test.ts`
- Exit code: `0`
- Runner: `Node v26.13.1 node --test`
- Target: `packages/core`
- Environment: `workloom/12-09-batch-create-tasks`
- Run report: `case-evidence/c2-core-orchestration.log`
- Executed at: `2026-12-09T23:33:50+08:00`
- Actions:
  1. 运行 plan 步骤 2 的 core Verify 命令。
- Observed: `49/49 通过 0 fail`；含成功路径活跃任务不变+行动指引用例、非数组/非对象/额外字段带索引用例、归一阶段 package/mode/autonomy 带索引用例，surface 键集/计数/描述契约全绿。
- Evidence:
  - `case-evidence/c2-core-orchestration.log`
- Findings: `none`

### C3 插件任务工具测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/dsh-workloom && node --test test/tasks.test.ts`
- Exit code: `0`
- Runner: `Node v26.13.1 node --test`
- Target: `packages/dsh-workloom`
- Environment: `workloom/12-09-batch-create-tasks`
- Run report: `case-evidence/c3-plugin-tasks.log`
- Executed at: `2026-12-09T23:34:10+08:00`
- Actions:
  1. 运行 plan 步骤 2/3 的插件 Verify 命令。
- Observed: `21/21 通过 0 fail`；日志含「batch_create 工具注册在现有任务之后，schema 完整复刻数组与八字段」「创建两个顶层任务，活跃任务不变且附下一步指引」「预校验失败抛带 tasks[index] 的错误且零写入」「每项执行 after_create hooks」「部分失败回执保留已完成项与失败项索引」「不吞额外字段」六个批量用例全过，`setupCreateTool` 的 `registered[0]` 消费用例原样通过。
- Evidence:
  - `case-evidence/c3-plugin-tasks.log`
- Findings: `none`

### C4 文档契约测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/core && node --test test/contract-asset.test.ts test/subtask-contract.test.ts test/surface.test.ts`
- Exit code: `0`
- Runner: `Node v26.13.1 node --test`
- Target: `packages/core`
- Environment: `workloom/12-09-batch-create-tasks`
- Run report: `case-evidence/c4-doc-contract.log`
- Executed at: `2026-12-09T23:34:30+08:00`
- Actions:
  1. 运行 plan 步骤 3 的 Verify 命令。
- Observed: `95/95 通过 0 fail`；契约 1.4 批量入口/预校验/活跃任务不变断言、旧结构缺席断言、中英文 README 直接断言、workflow 版本握手与短语守护全绿。
- Evidence:
  - `case-evidence/c4-doc-contract.log`
- Findings: `none`

### C5 标准全量验证与 dist 同步

- Status: `passed`
- Design verification: `none`
- Actual command: `pnpm -r build && pnpm lint && pnpm -r typecheck && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test`，随后 `ls` 三产物与 `git diff/status` 范围核对
- Exit code: `0`
- Runner: `pnpm 全链 + ls/git`
- Target: `仓库根`
- Environment: `workloom/12-09-batch-create-tasks`
- Run report: `case-evidence/c5-standard-verify.log`
- Executed at: `2026-12-09T23:32:30+08:00`
- Actions:
  1. `pnpm -r build` → EXIT=0。
  2. `pnpm lint` → EXIT=0。
  3. `pnpm -r typecheck` → EXIT=0。
  4. `pnpm --dir packages/core test` → `875/875 通过`。
  5. `pnpm --dir packages/dsh-workloom test` → `242/242 通过`。
  6. `ls packages/core/dist/task/batch-create.js packages/core/dist/task/batch-create.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts` 三产物均存在。
  7. `git diff --name-only` + `git ls-files --others --exclude-standard`：31 个已跟踪改动 + 9 个未跟踪文件（含新模块 `src/task/storage/create-batch.ts` 与其 dist 产物），全部属本任务源码/资源/文档/测试/双包 dist 交付集，无任务外文件。
- Observed: 全链退出码均 0；dist 产物齐备；交付范围干净。
- Evidence:
  - `case-evidence/c5-standard-verify.log`
  - `case-evidence/c5-dist-artifacts.log`
  - `case-evidence/c5-diff-scope.log`
- Findings: `none`

### C6 活跃指针探针

- Status: `passed`
- Design verification: `none`
- Actual command: `node <task>/case-evidence/probes/active-pointer.probe.mjs <worktree>`
- Exit code: `0`
- Runner: `Node v26.13.1 探针脚本（经 packages/core/dist 加载）`
- Target: `packages/core`（dist 产物）
- Environment: `workloom/12-09-batch-create-tasks`
- Run report: `case-evidence/c6-active-pointer.log`
- Executed at: `2026-12-09T23:35:00+08:00`
- Actions:
  1. 临时 workloom 根（HOME 隔离）下单任务创建 `probe-base` 建立活跃指针，读指针文件字节与 `resolveActiveTask` 记为 before。
  2. `executeBatchCreateTasks` 创建 `probe-alpha`、`probe-beta` 两个顶层任务。
  3. 复读取 after，深比较并断言 results 长度与 nextStepNote。
- Observed: 输出 `POINTER_UNCHANGED`、`RESULTS_OK`，`before=tasks/12-09-probe-base`，两项新任务路径均不同于 before；探针 finally 内清理临时目录，退出码 0。
- Evidence:
  - `case-evidence/c6-active-pointer.log`
  - `case-evidence/probes/active-pointer.probe.mjs`
- Findings: `none`

## Coverage

- Status: `generated`
- Tool: `Node v26.13.1 --experimental-test-coverage --test-reporter=lcov` + core 官方 `resources/scripts/task-diff-coverage.mjs`
- Command: `node packages/core/resources/scripts/task-diff-coverage.mjs <worktree> - coverage/lcov-core.info coverage/lcov-dsh.info --exclude <CASE Exclusions 8 条> --out-dir coverage --check`（baseRef 取 `-`：分支无新提交，实现全部为未提交/未跟踪改动，按 incremental-coverage 口径用两点 diff + 未跟踪文件；CASE 聚合命令中 `main` 的 merge-base 语义在本工作区等价为空 diff）
- Overall lines: `380/384 (99.0%)`
- Raw reports:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh.info`
  - `coverage/diff-coverage.json`
  - `coverage/coverage-check.log`

### Changed Files

| File | Changed lines covered/Total | Line coverage | Uncovered changed lines | Details |
| --- | --- | --- | --- | --- |
| `packages/core/src/index.ts` | 9/9 | 100% | — | `coverage/diff-coverage.json` |
| `packages/core/src/injection/surface.ts` | 12/12 | 100% | — | 同上 |
| `packages/core/src/task/batch-create.ts` | 96/98 | 98.0% | 83-84 | 同上 |
| `packages/core/src/task/storage/create-batch.ts` | 68/68 | 100% | — | 同上 |
| `packages/core/src/task/storage/create.ts` | 79/81 | 97.5% | 428-429 | 同上 |
| `packages/core/src/task/storage/index.ts` | 2/2 | 100% | — | 同上 |
| `packages/core/src/task/task-ops.ts` | 28/28 | 100% | — | 同上 |
| `packages/dsh-workloom/src/tooling/tasks.ts` | 86/86 | 100% | — | 同上 |

### Below Threshold

- none

### Not Applicable

- none

### Exclusions

| Path | Reason |
| --- | --- |
| `packages/core/dist/` | `build output; mirrors src, rebuilt in the same commit` |
| `packages/dsh-workloom/dist/` | `build output; mirrors src, rebuilt in the same commit` |
| `packages/core/resources/` | `non-executable workflow asset; batch wording guarded by C4 contract tests` |
| `README.md` | `documentation, non-executable` |
| `README.en.md` | `documentation, non-executable` |
| `CHANGELOG.md` | `documentation, non-executable` |
| `packages/core/test/` | `test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C1, C2, C4) passing` |
| `packages/dsh-workloom/test/` | `test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C3) passing` |

### Collection Failure

`none`

## Standard Verification

| Command | Exit code | Evidence |
| --- | --- | --- |
| `pnpm -r build` | 0 | `case-evidence/c5-standard-verify.log` |
| `pnpm lint` | 0 | `case-evidence/c5-standard-verify.log` |
| `pnpm -r typecheck` | 0 | `case-evidence/c5-standard-verify.log` |
| `pnpm --dir packages/core test` | 0 | `case-evidence/c5-standard-verify.log`（875 通过） |
| `pnpm --dir packages/dsh-workloom test` | 0 | `case-evidence/c5-standard-verify.log`（242 通过） |
| `ls packages/core/dist/task/batch-create.js packages/core/dist/task/batch-create.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts` | 0 | `case-evidence/c5-dist-artifacts.log` |
| `git diff --name-only` + `git ls-files --others --exclude-standard` | 0 | `case-evidence/c5-diff-scope.log`（范围干净） |

The exit-code cell is bare 0; guards, fail counts, and commit state go in the Evidence column.

## Resolved Findings

- `packages/core/test/contract-asset.test.ts:1336` [P2] SR14 检查 1/2 未落地（缺 README 中英文直接断言与旧结构缺席断言）— fixed: 主会话在 contract-asset.test.ts 新增 1.4 旧结构缺席断言（`:1345-1349`）与中英文 README 直接断言（`:1350-1359`），本检查轮复核通过并全绿。
- `packages/core/src/task/storage/create.ts:9` [P2] 结构拆分后文件头注释仍写「createTasks 固定一个 now…」，描述已迁往 create-batch.ts 的逻辑 — fixed: 本检查轮将 bullet 改为指向 create-batch.ts（行为零变化），559 行 ≤ 600。

## Open issues

- none

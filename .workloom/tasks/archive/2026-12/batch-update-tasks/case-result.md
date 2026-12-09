---
version: 2
task: tasks/12-09-batch-update-tasks
codeBaseline: worktree workloom/12-09-batch-update-tasks @ 84f3a31 with uncommitted task changes; codeFingerprint=29abb3ef0132e5c4bb12d9ced4264db7cea24bf5069725a11f5e182f97d83a36
checkSession: e3456f6c-cd5a-4c4e-8ce6-719a6a43260e
designRevision: none
status: passed
startedAt: 2026-12-09T23:40:00+08:00
completedAt: 2026-12-09T23:56:34+08:00
---

# CASE Result: 新增批量修改任务工具

## Summary

- Static review: `18/18 passed`
- Runtime cases: `6/6 passed; blocked: 0`
- Coverage: `generated`
- Standard verification: `passed`

## Static Review Results

### SR1 批量更新编排模块

- Status: `passed`
- Evidence: `packages/core/src/task/batch-update.ts:36-44` BatchUpdateEntry 恰为 taskPath+六可选 string 字段；`:52-55` 结果形状 `{updated:[{taskRelPath,task:TaskView}],failures:[{index,message}]}`；`:161-168` 空/非数组 updates 抛 `ERR_PREFIX.taskTool` 前缀错；`:111-115` 键白名单拒绝未知键，`:122-136` title 非空、priority 取 `Object.values(TaskPriority)`（`:29`）、其余 string、零资料字段拒；`:81-96` normalizeActiveTaskPath 经 insideWorkloom 归一 `./`/`//`/`..` 后再判 `isArchivePath`；`:139-142` requireTaskRecord 读完整记录、原始 status 门禁；`:175-183` 批内重复在任何写入前拒；`:190-192` 在完整记录上 `{...record,...patch}` 覆盖后 writeTaskRecord 并 toTaskView；`:193-196` 运行时失败收 failures 带索引返回部分结果，文案无回滚声称；导入表 `:12-21` 无 runTaskHooks/setActiveTask。
- Findings: `none`

### SR2 存储层出口消费

- Status: `passed`
- Evidence: `git diff --name-only` 不含 storage/index.ts（零改动）；该文件已导出 `requireTaskRecord`/`writeTaskRecord`/`TaskPriority`；`batch-update.ts:17` 经 `from './storage/index.ts'` 消费。
- Findings: `none`

### SR3 状态层出口消费

- Status: `passed`
- Evidence: `git diff --name-only` 不含 state/index.ts；该文件已导出 `isArchivePath`/`toTaskView`；`batch-update.ts:16` 经入口消费；`packages/core/src/task/state/view.ts:250-256` isArchivePath 语义未动（首段 tasks 次段 archive）。
- Findings: `none`

### SR4 工作区定位越界防护

- Status: `passed`
- Evidence: `git diff --name-only` 不含 locate.js；`batch-update.ts:85-88` 依赖 insideWorkloom 抛错归一，无捕获兜底；C1 用例 `tasks/../../etc/passwd` 与 `/etc/passwd` 均带 `updates[1]` 拒绝且零写入（`test/batch-update.test.ts:224-243`）。
- Findings: `none`

### SR5 core 批量更新测试

- Status: `passed`
- Evidence: `packages/core/test/batch-update.test.ts:128-173` 字段攻击（禁止 status/stage/children/autonomy、空项、空/空白 title、P9 priority、非 string）带 `updates[index]`；`:175-222` 路径攻击（`./`、`//`、`..` 别名拒绝，archive 名称普通任务放行，批内重复含别名 `updates[1]: duplicate`）；`:245-258` 无 stage 旧 completed 可改；全文一致零写入断言贯穿；`:88-126` 两项顺序+TaskView+未声明字段逐值保留+指针文件字节不变；`:260-286` chmod 0o555 部分失败 updated 仅首项、`failures[0].index===1`、首项不回滚、finally 恢复 0o755；`:16-18` HOME/TMPDIR 隔离。
- Findings: `none`

### SR6 core 包入口导出

- Status: `passed`
- Evidence: `git diff packages/core/src/index.ts`：`:315` 新增 `executeBatchUpdateTasks` 导出，`:495-499` 新增 `BatchUpdateEntry`/`ExecuteBatchUpdateTasksParams`/`ExecuteBatchUpdateTasksResult` 类型导出。
- Findings: `none`

### SR7 注入面四表与计数注释

- Status: `passed`
- Evidence: `git diff packages/core/src/injection/surface.ts`：`taskBatchUpdate='workloom_task_batch_update'`；`:27` 计数注释订正为「十七个工具名（十四个任务工具…）」；描述含 six allowed fields 点名、pre-validated zero-write、`title ... does not update the prd.md H1`、`read-only archive`；snippet 一行式；PARAM_DESCRIPTIONS 新增 `updates`/`assignee`/`notes`/`scope` 全英文。
- Findings: `none`

### SR8 插件工具注册与 schema

- Status: `passed`
- Evidence: `git diff packages/dsh-workloom/src/tooling/tasks.ts`：注册追加于 registerTaskTools 末尾（`:332-367`）；根 required `['updates']`、两层 `additionalProperties:false`、items 恰 taskPath+六字段、无 minItems；`output` 开放对象+renderTask+`isConcurrencySafe:()=>true`；`batchUpdateTaskTool`（`:684-694`）透传 updates、err 非空 throw；`:6` 与 `:43-44` 计数注释订正为「十四个」；无主会话守卫（与 create/autonomy 一致）。
- Findings: `none`

### SR9 core surface 契约测试

- Status: `passed`
- Evidence: `git diff packages/core/test/surface.test.ts`：新增 taskBatchUpdate 契约测试（`:67-86`），断言名称、描述四关键句（six allowed fields/pre-validated/prd.md H1/read-only）、snippet、`updates`/`taskPathRequired`/六字段描述在位；键对齐测试未改动且 C2 全绿，新键自动纳入。
- Findings: `none`

### SR10 插件任务工具测试

- Status: `passed`
- Evidence: `git diff packages/dsh-workloom/test/tasks.test.ts`：schema 断言齐备（`:459-496` 七键排序、required taskPath、两层 additionalProperties false、无 minItems、描述引用 PARAM_DESCRIPTIONS）；执行断言（`:498-538`）两项按序写回——`updated[0]/updated[1]` 顺序、TaskView 字段、notes/scope 落盘、`setActiveTask`+`resolveActiveTask` 前后一致（`dsh_batch_update_test` 会话）、伪造 stage 被 core 拒（`updates[0]: unknown field`）且 task.json 前后 deepEqual；英文关键句断言（`:475-478`）。
- Findings: `none`

### SR11 README 中文

- Status: `passed`
- Evidence: `git diff README.md`：`### 任务资料维护` 紧随「任务拆分」；含六字段、生命周期/关系/hooks/确认/审计字段禁写、整批预校验零写入带 `updates[index]`、归档区只读与活跃三态可维护、title 只改任务记录不同步 prd.md H1、不改活跃任务不触发 hooks。
- Findings: `none`

### SR12 README 英文

- Status: `passed`
- Evidence: `git diff README.en.md`：`### Task metadata maintenance` 位置对应；six allowed fields、lifecycle fields、read-only archive、writes nothing、`task.json only ... does not update the prd.md H1`、active task stays unchanged。
- Findings: `none`

### SR13 CHANGELOG

- Status: `passed`
- Evidence: `git diff CHANGELOG.md`：条目入既有 `## [Unreleased]`→`### Added`（六字段、禁止生命周期字段、整批零写入带 `updates[index]`、归档只读、title 不联动 H1）；`## [1.1.2]` 及更早段落零改动。
- Findings: `none`

### SR14 文档契约测试

- Status: `passed`
- Evidence: `git diff packages/core/test/contract-asset.test.ts`：新增双语 README 小节+六字段+工具名+生命周期限制+归档只读+零写入+title 只改任务记录的正向断言，CHANGELOG Unreleased/Added 结构正则；无裸词缺席断言，符合 code-style absence-assertions。
- Findings: `none`

### SR15 标准验证入口

- Status: `passed`
- Evidence: 根 package.json 不在 diff 中；`grep scripts` 得 `build: pnpm -r build`、`typecheck: pnpm -r typecheck`、`lint: eslint .`。
- Findings: `none`

### SR16 core dist 镜像测试

- Status: `passed`
- Evidence: 文件不在 diff（零改动）；`readdirSync` 动态镜像（`:24`）；C5 全量 core 测试绿，新产物 `dist/task/batch-update.js/.d.ts` 自动纳入。
- Findings: `none`

### SR17 dist dts 锚点测试

- Status: `passed`
- Evidence: 文件不在 diff；手写锚点机制未变，本任务无新增手写锚点；构建期 copy-domain-dts 输出「已分发 7 个」且 dist-dts 测试随 C5 全绿。
- Findings: `none`

### SR18 插件 dist 镜像测试

- Status: `passed`
- Evidence: 文件不在 diff；动态镜像；C5 插件全量测试绿覆盖 tooling/tasks 产物。
- Findings: `none`

## Runtime Results

### C1 core 批量更新行为测试

- Status: `passed`
- Design verification: `none（无设计稿）`
- Actual command: `cd packages/core && node --test test/batch-update.test.ts test/task-store.test.ts test/task-ops.test.ts`
- Exit code: `0`
- Runner: Node.js node --test（v26.13.1）
- Target: `packages/core`
- Environment: worktree `workloom/12-09-batch-update-tasks` @ 84f3a31（未提交任务改动）
- Run report: `case-evidence/c1-core-batch-update.log`
- Executed at: `2026-12-09T23:54:30+08:00`
- Actions:
  1. 构建后运行 core 行为、存储、编排三套件。
- Observed: 135 pass / 0 fail；八条批量用例全绿，覆盖完整记录写回（未声明字段逐值保留）、归档 `./`/`//`/`..` 别名拒绝、archive 名称普通任务放行、旧 completed 无 stage 可改、批内重复带 `updates[1]`、越界路径、运行时部分失败 `failures[0].index===1` 且首项不回滚。
- Evidence:
  - `case-evidence/c1-core-batch-update.log`
- Findings: `none`

### C2 core surface 与导出测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/core && node --test test/surface.test.ts test/batch-update.test.ts`
- Exit code: `0`
- Runner: Node.js node --test（v26.13.1）
- Target: `packages/core`
- Environment: 同 C1
- Run report: `case-evidence/c2-core-surface.log`
- Executed at: `2026-12-09T23:54:40+08:00`
- Actions:
  1. 运行 surface 契约与批量更新套件。
- Observed: 44 pass / 0 fail；taskBatchUpdate 名称/描述四关键句/snippet/参数描述断言与键对齐全绿。
- Evidence:
  - `case-evidence/c2-core-surface.log`
- Findings: `none`

### C3 插件任务工具测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/dsh-workloom && node --test test/tasks.test.ts`
- Exit code: `0`
- Runner: Node.js node --test（v26.13.1）
- Target: `packages/dsh-workloom`
- Environment: 同 C1
- Run report: `case-evidence/c3-plugin-tasks.log`
- Executed at: `2026-12-09T23:54:00+08:00`
- Actions:
  1. 运行插件任务工具套件。
- Observed: 23 pass / 0 fail；batch_update schema 七键/两层 additionalProperties false/无 minItems、两项按序写回 TaskView、活跃任务前后一致（`dsh_batch_update_test` 会话）、伪造 stage 由 core 拒绝且零写入、`registered[0]` 为 create 断言全绿。
- Evidence:
  - `case-evidence/c3-plugin-tasks.log`
- Findings: `none`

### C4 文档契约测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/core && node --test test/contract-asset.test.ts test/surface.test.ts`
- Exit code: `0`
- Runner: Node.js node --test（v26.13.1）
- Target: `packages/core`
- Environment: 同 C1
- Run report: `case-evidence/c4-doc-contract.log`
- Executed at: `2026-12-09T23:54:50+08:00`
- Actions:
  1. 运行文档契约与 surface 套件。
- Observed: 90 pass / 0 fail；双语 README 五要素与 CHANGELOG Unreleased/Added 结构断言全绿。
- Evidence:
  - `case-evidence/c4-doc-contract.log`
- Findings: `none`

### C5 标准全量验证与 dist 同步

- Status: `passed`
- Design verification: `none`
- Actual command: `pnpm -r build && pnpm lint && pnpm -r typecheck && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test && ls <artifacts> && git diff/status 核对`
- Exit code: `0`
- Runner: pnpm 9.15.9 + ls/git
- Target: 仓库根
- Environment: 同 C1
- Run report: `case-evidence/c5-standard-verify.log`
- Executed at: `2026-12-09T23:55:00+08:00`
- Actions:
  1. 依次跑 build、lint、typecheck、双包全量测试。
  2. ls 三个 dist 产物。
  3. git diff --name-only 与 git status --porcelain 核对范围。
- Observed: 五命令全退出码 0；`dist/task/batch-update.js`、`dist/task/batch-update.d.ts`、`dist/tooling/tasks.d.ts` 均存在；diff/status 只含本任务源码、文档、测试与双包 dist 文件，无任务外改动。
- Evidence:
  - `case-evidence/c5-standard-verify.log`
  - `case-evidence/c5-dist-artifacts.log`
  - `case-evidence/c5-diff-scope.log`
- Findings: `none`

### C6 活跃指针与路径别名探针

- Status: `passed`
- Design verification: `none`
- Actual command: `node case-evidence/probes/batch-update.probe.mjs`
- Exit code: `0`
- Runner: Node.js 探针（v26.13.1，经 packages/core/dist 加载）
- Target: `packages/core`（dist 产物）
- Environment: 同 C1
- Run report: `case-evidence/c6-batch-update-probe.log`
- Executed at: `2026-12-09T23:54:55+08:00`
- Actions:
  1. 临时根建两个任务并建立会话指针，记录 before。
  2. 经 dist 调 executeBatchUpdateTasks 批量修改，记录 after 并断言结果顺序。
  3. 对归档任务 `./` 别名发起批量修改。
- Observed: 输出 `RESULTS_OK`、`POINTER_UNCHANGED`、`ALIAS_REJECTED_ZERO_WRITE`；before/after 指针深比较一致，updated 顺序与输入一致，别名批返回 `updates[0]` 错误且归档 task.json 字节不变。
- Evidence:
  - `case-evidence/c6-batch-update-probe.log`
  - `case-evidence/probes/batch-update.probe.mjs`
- Findings: `none`

## Coverage

- Status: `generated`
- Tool: Node.js v26.13.1 内置 test runner coverage（--experimental-test-coverage --test-reporter=lcov）+ core `resources/scripts/task-diff-coverage.mjs`
- Command: `node packages/core/resources/scripts/task-diff-coverage.mjs "$WT" - coverage/lcov-core.info coverage/lcov-dsh.info --exclude 'packages/core/dist/' --exclude 'packages/dsh-workloom/dist/' --out-dir <task>/coverage --check`（实现以未提交改动交付于 worktree，`git merge-base main HEAD == HEAD == 84f3a31`，baseRef 用 `-` 按两点+未跟踪口径，内容等同于对 base main 的任务 diff）
- Overall lines: `273/283 (96.5%)`
- Raw reports:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh.info`
  - `coverage/diff-coverage.json`
  - `coverage/coverage-check.log`

### Changed Files

| File | Changed lines covered/Total | Line coverage | Uncovered changed lines | Details |
| --- | --- | --- | --- | --- |
| `packages/core/src/task/batch-update.ts` | 192/202 | 95.0% | 83-84, 90-91, 108-109, 141-142, 171-172 | `coverage/diff-coverage.json` |
| `packages/core/src/index.ts` | 9/9 | 100% | `-` | `coverage/diff-coverage.json` |
| `packages/core/src/injection/surface.ts` | 17/17 | 100% | `-` | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/tooling/tasks.ts` | 55/55 | 100% | `-` | `coverage/diff-coverage.json` |

### Below Threshold

- none（总增量 96.5% > 90%，逐文件均高于 90%；batch-update.ts 未覆盖行 83-84/90-91/108-109/141-142/171-172 均为防御性错误分支，如空 taskPath 文案、item 非对象、status 非活跃值、未找到 .workloom 根）

### Not Applicable

- none

### Exclusions

| Path | Reason |
| --- | --- |
| `packages/core/dist/` | `build output; mirrors src, rebuilt in the same commit` |
| `packages/dsh-workloom/dist/` | `build output; mirrors src, rebuilt in the same commit` |
| `README.md` | `documentation, non-executable` |
| `README.en.md` | `documentation, non-executable` |
| `CHANGELOG.md` | `documentation, non-executable` |
| `packages/core/test/` | `test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C1, C2, C4) passing` |
| `packages/dsh-workloom/test/` | `test entry files are not instrumented by the node:test lcov reporter; correctness is enforced by the suites themselves (C3) passing` |

### Collection Failure

- none（首轮以 `main` 为 base 因改动未提交得 0/0，改用 `-` 工作树口径后正常产出；`coverage/coverage-check.log` 记录 Pass: yes）

## Standard Verification

| Command | Exit code | Evidence |
| --- | --- | --- |
| `pnpm -r build` | 0 | `case-evidence/c5-standard-verify.log`（BUILD_EXIT=0） |
| `pnpm lint` | 0 | `case-evidence/c5-standard-verify.log`（LINT_EXIT=0） |
| `pnpm -r typecheck` | 0 | `case-evidence/c5-standard-verify.log`（TYPECHECK_EXIT=0） |
| `pnpm --dir packages/core test` | 0 | `case-evidence/c5-standard-verify.log`（CORE_TEST_EXIT=0） |
| `pnpm --dir packages/dsh-workloom test` | 0 | `case-evidence/c5-standard-verify.log`（DSH_TEST_EXIT=0） |
| `ls packages/core/dist/task/batch-update.js packages/core/dist/task/batch-update.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts` | 0 | `case-evidence/c5-dist-artifacts.log` |
| `git diff --name-only && git status --porcelain` | 0 | `case-evidence/c5-diff-scope.log`（只含本任务交付文件） |

## Resolved Findings

- `packages/dsh-workloom/test/tasks.test.ts:498` [P2] batch_update 插件层断言弱于 CASE 设计（成功路径仅单项、无活跃指针前后一致断言）— fixed: 实现方改为两项按序写回断言（updated[0]/updated[1] 顺序、TaskView 字段、notes/scope 落盘）、新增 `setActiveTask`+`resolveActiveTask` 前后一致断言（`dsh_batch_update_test` 会话），保留伪造 stage 拒绝与零写入断言；复核 C3 23/23 通过，SR10 转 passed。

## Open issues

- none

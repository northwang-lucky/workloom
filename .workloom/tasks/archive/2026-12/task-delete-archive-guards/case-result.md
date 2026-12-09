---
version: 2
task: tasks/12-09-task-delete-archive-guards
codeBaseline: workloom/12-09-task-delete-archive-guards @ 6659646a2f06c764965fe2bff93631382394cccd + 未提交当前交付 diff（两点 diff + 未跟踪口径）; codeFingerprint=23b9303b662f3abe457596361855da67b97cda2b8a9b9cd93c7838d6fe5ff70e
checkSession: a64571e1-394e-4fa4-be7b-bfb33c960f85
designRevision: none
status: passed
startedAt: 2026-12-09T16:26:56Z
completedAt: 2026-12-09T16:34:06Z
---

# CASE Result: 新增任务删除工具与归档约束

## Summary

- Static review: `22/22`
- Runtime cases: `10/10; blocked: 0`
- Coverage: `generated`
- Standard verification: `passed`

## Static Review Results

### SR1 物理目录删除出口

- Status: `passed`
- Evidence: `packages/core/src/task/storage/delete.ts:19-20` 导出同步 `removeTaskDirectory`，`rmSync(insideWorkloom(root, taskRelPath), { recursive: true, force: false })`；文件内无 git 调用（`grep -n git storage/delete.ts` 零命中）。归档区/白名单校验在编排层 `packages/core/src/task/delete.ts:120`（`requireTaskWhitelist`）与 `:21`（`isArchivePath` 导入），缺失目录由 `force: false` 的 rmSync fail loud。C2 探针端到端验证归档区/越界/不存在路径全部拒绝且零副作用。
- Findings: `none`

### SR2 删除编排主模块

- Status: `passed`
- Evidence: 类型与函数齐备：`delete.ts:74`（DeletePlan）、`:174`（buildDeletePlans）、`:339`（executeDeleteTask）、`:358`（executeBatchDeleteTasks）；路径白名单 `:120`、去重 `:198`、批内父子冲突 `:220`（先于逐项判定，注释 `:215-216`）、`gitWorktreeList` 预校验 `:181`；写盘阶段 `applyDeletes`（`:269`）为同步函数，单次父写回 `:296-297`、指针清理 `:306`、`directoryDeleted` 两种取值 `:289`/`:314`、未执行项 `:325`（NOT_ATTEMPTED）。单删复用批量：`executeDeleteTask` 包装同一 buildDeletePlans（`:339-345`）。
- Findings: `none`

### SR3 存储层出口收敛

- Status: `passed`
- Evidence: `packages/core/src/task/storage/index.ts:25` 重导出 `removeTaskDirectory`；`grep -rn "removeTaskDirectory" packages/core/src` 命中仅为 delete.ts 定义、storage/index.ts 重导出与 task/delete.ts 消费，无旁路。
- Findings: `none`

### SR4 迁移表挂接归档硬守卫

- Status: `passed`
- Evidence: `packages/core/src/task/state/transitions.ts:31`（GUARD_KEYS 新增键）；`to: STAGES.ARCHIVED` 边恰 13 条（grep 计数），逐条含 `parent-archive-forbidden`（如 `:71-75`）；非归档边零命中（C5 探针断言）。状态机骨架测试 `packages/core/test/state-machine.test.ts:556` 钉住 13 边全挂。
- Findings: `none`

### SR5 归档硬守卫实现

- Status: `passed`
- Evidence: `packages/core/src/task/state/guards.ts:256-261`（`guardParentArchiveForbidden`，parent 非空拒绝并提示级联）、`:360`（GUARDS 注册）；`FORCEABLE_GUARD_GATES`（`:368` 起）不含该键（grep 零命中）。C5 探针直验 `parent: null` 放行、理由含 `cannot be archived directly` 与 `cascade`。
- Findings: `none`

### SR6 core 包入口导出

- Status: `passed`
- Evidence: `packages/core/src/index.ts:319` 值导出两个执行函数；`:320-324` 类型导出三类型（`export type` 形态，`verbatimModuleSyntax` 下无值/类型混导）；既有导出清单未变（diff 仅追加）。
- Findings: `none`

### SR7 surface 四表与工具计数

- Status: `passed`
- Evidence: `packages/core/src/injection/surface.ts:38-39`（TOOL_NAMES 新增两键）、`:74-77`（DESCRIPTIONS）、`:116-119`（SNIPPETS）、`:143`（PARAM_DESCRIPTIONS.taskPaths）；`:27` 计数注释“十九个工具名（十六个任务工具…）”与实测 19/16 一致；三键集相等由 `packages/core/test/surface.test.ts:89-108` 钉住；文案无回收站/恢复/force 删除暗示（surface 测试断言 + C8 grep）。
- Findings: `none`

### SR8 插件任务工具注册

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/tooling/tasks.ts:46` 注释“十六个任务管理工具”与实测 16 一致；`:387`/`:408` 两工具 execute 接线；`:743`/`:759` `deleteTaskTool`/`batchDeleteTaskTool` 实现（err 非空即 throw，成功返回 core 同形结果）；schema 断言见 `packages/dsh-workloom/test/tasks.test.ts:683-727`（required、无 force/reason/minItems、根 additionalProperties=false、isConcurrencySafe 为真、registered[0]=create）。
- Findings: `none`

### SR9 删除编排测试

- Status: `passed`
- Evidence: `packages/core/test/task-delete.test.ts` 共 18 个用例，覆盖 plan 步骤 1 全矩阵：空数组、缺失/越界/归档/绝对/反斜杠/裸 ID 路径、in_progress/completed/archived、含子、worktree 字段命中、git 路径/分支命中、branch-only 放行、git 查询失败、父缺失、引用异常、两种父子顺序、重复路径、合法批量、兄弟子同批单次写回、指针精确清理、运行时 `directoryDeleted`/`not attempted`（`:343`）；零写入断言逐项检查目录/父记录/指针。
- Findings: `none`

### SR10 状态机迁移表钉住测试

- Status: `passed`
- Evidence: `packages/core/test/state-machine.test.ts:162-165`（守卫键都在 GUARD_KEYS）、`:556-568`（13 条归档边全挂新守卫且非归档边不受影响）、`:591`（force 不能绕过，错误含 `parent-archive-forbidden`）；C5 套件 exit 0。
- Findings: `none`

### SR11 task-ops 归档测试与级联夹具迁移

- Status: `passed`
- Evidence: `packages/core/test/task-ops.test.ts:23-25` 从 storage 入口引入 `archiveRelPathOf`/`moveTaskToArchive`/`writeTaskRecordToDir`；`:1263` 级联用例改用物理夹具（childB 预归档后随父级联跳过）；`:1221` git 不可用 skip 口径；aligning 子任务零移动与 completed-not-archived 断言在 C5 套件内通过。
- Findings: `none`

### SR12 surface 契约测试

- Status: `passed`
- Evidence: `packages/core/test/surface.test.ts:89-97`（taskDelete 四表 + snippet 无 force 参数）、`:99-108`（taskBatchDelete 四表 + taskPaths 参数排除归档区）、archive 文案断言含级联与 force 不可绕过；C8 套件 102/102 通过。
- Findings: `none`

### SR13 插件工具测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/tasks.test.ts:683`（schema）、`:706`（执行透传 + 异常不吞）、`:727`（运行时部分失败回执同形）；C7 套件 46/46 通过且探针断言 registered[0]=create、注册总数 16。
- Findings: `none`

### SR14 流程资产契约测试

- Status: `passed`
- Evidence: `packages/core/test/contract-asset.test.ts:180-189`（1.4 与 norms 登记两个删除工具）、`:1388-1391`（parent 约束完整结构断言）；workflow.md front-matter `version: 25` 未变（SR17 证据），步骤集合与顺序未变。
- Findings: `none`

### SR15 子任务协议契约测试

- Status: `passed`
- Evidence: `packages/core/test/subtask-contract.test.ts:87`（`A task with a parent cannot be archived on its own`）、`:89`（契约登记批量删除工具）；既有 1.4 门禁断言（`:52-82`）全部保留。
- Findings: `none`

### SR16 finish 技能契约测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/skills.test.ts:240-257`（finish 资产可解析 + 归档步骤含子任务硬守卫与父级联说明）；C8 套件 20/20 通过。
- Findings: `none`

### SR17 标准流程运行资源

- Status: `passed`
- Evidence: `packages/core/resources/workflow/workflow.md:74`（1.4 英文删除限制 + 子任务级联禁令）、`:128`（3.1 finish 归档段）、`:171`（norms 段）；front-matter `version: 25`（文件头 `:1-2`）与 states 列表未变；contract-asset 测试 green。
- Findings: `none`

### SR18 轻量流程运行资源

- Status: `passed`
- Evidence: `packages/core/resources/workflow/workflow-light.md:43`（3.1 同步删除限制与级联禁令）；front-matter `version: 1`（文件头）未变，步骤集合未变。
- Findings: `none`

### SR19 finish 技能资源

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-finish/SKILL.md:14`（归档步骤：parent 非空拒绝、force 不可绕过、级联整树；删除非归档、永久、无回收站）；路由五步结构未变。
- Findings: `none`

### SR20 中文 README

- Status: `passed`
- Evidence: `README.md:269`（第三阶段：级联禁令 + 两工具永久删除、无回收站/恢复/force、无子任务/无 worktree 限制）、`:279`（任务拆分段级联口径）；C8 grep 命中。
- Findings: `none`

### SR21 英文 README

- Status: `passed`
- Evidence: `README.en.md:268`（3.1 Archive 对应英文段：`cannot be archived on its own`、`force cannot bypass this hard guard`、`permanently removed`、`no recycle bin and no recovery`、`force is not supported`）、`:278`（拆分对应段）；与中文版逐句对应。
- Findings: `none`

### SR22 变更记录

- Status: `passed`
- Evidence: `CHANGELOG.md:5` 新建 `## [Unreleased]` 位于首个已发布条目（`:24` `## [1.1.2]`）之前，`:7-9` Added 记录两删除工具与归档硬守卫；`packages/core/package.json` 与 `packages/dsh-workloom/package.json` 的 `version` 均为 `1.1.2` 未变。
- Findings: `none`

## Runtime Results

### C1 单删合法未开始任务与指针清理

- Status: `passed`
- Design verification: `N/A（Mode none，无设计面）`
- Actual command: `cd $WT/packages/core && node --test test/task-delete.test.ts test/active-task.test.ts test/task-store.test.ts`；`node case-evidence/probes/c1-single-delete.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Target: `workloom core（Node 运行时）`
- Environment: `macOS 本机，Node v26.13.1，临时 HOME/TMPDIR 隔离的 git 仓库夹具`
- Run report: `case-evidence/c1-single-delete.txt`
- Executed at: `2026-12-09T16:26:56Z`
- Actions:
  1. 运行 core 三组测试。
  2. 探针建临时项目（任务 A/B，三条指针两条指 A），先删 A 再删 B。
- Observed: 测试退出码 0；删 A 后目录消失、两条指 A 指针清除、B 与指 B 指针不变、返回 `deleted:[{index:0,taskPath:A}]`；删 B 后 B 消失且无指针残留。
- Evidence:
  - `case-evidence/c1-single-delete.txt`
- Findings: `none`

### C2 删除拒绝条件矩阵与整批零写入

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/core && node --test test/task-delete.test.ts`；`node case-evidence/probes/c2-reject-matrix.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Run report: `case-evidence/c2-reject-matrix.txt`
- Executed at: `2026-12-09T16:27:59Z`
- Actions:
  1. 全量删除测试。
  2. 探针逐例拒绝：in_progress/completed/归档区/含子/worktree_path/缺失/空串/裸 ID/绝对/反斜杠/.. 片段/tasks/archive 第二段；批量 `[合法, in_progress]`。
- Observed: 每例拒绝且错误以 `workloom task tool:` 前缀、目录保持存在；批量拒绝含 `taskPaths[1]`，两目录俱在、父记录未变、指针未变。
- Evidence:
  - `case-evidence/c2-reject-matrix.txt`
- Findings: `none`

### C3 父子引用一致性

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/core && node --test test/task-delete.test.ts`；`node case-evidence/probes/c3-parent-child.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Run report: `case-evidence/c3-parent-child.txt`
- Executed at: `2026-12-09T16:28:00Z`
- Actions:
  1. 全量删除测试。
  2. 探针四场景：删 C1 看父 children；删孤儿；破坏父引用后删 C2；新夹具同批删两兄弟。
- Observed: 删 C1 后父 children 仅余 C2；孤儿与引用异常均拒绝且目录仍在；同批删除后父 children 一次清空、两目录消失、deleted 按输入索引。
- Evidence:
  - `case-evidence/c3-parent-child.txt`
- Findings: `none`

### C4 批量编排：批内冲突、顺序无关与部分失败回执

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/core && node --test --test-name-pattern='运行期|runtime|not attempted|directoryDeleted' test/task-delete.test.ts`；`node case-evidence/probes/c4-batch.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Run report: `case-evidence/c4-batch.txt`
- Executed at: `2026-12-09T16:28:01Z`
- Actions:
  1. 运行运行时失败用例（命中 `task-delete.test.ts:343`：目录已删父写回失败时 `directoryDeleted=true`、后续项 `not attempted`）。
  2. 探针：重复路径、`[父,子]` 与 `[子,父]`、三任务合法批量。
- Observed: 运行时用例 1/1 通过；重复路径写入前拒绝；两顺序冲突错误除 `taskPaths[N]` 标签外一致且点名同一父子路径对，零删除零父写；合法批量 `deleted` 按输入索引升序、`failures` 为空。
- Evidence:
  - `case-evidence/c4-batch.txt`
- Findings: `none`

### C5 归档硬守卫：13 条归档边、force 与级联

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/core && node --test test/state-machine.test.ts test/task-ops.test.ts test/subtask-contract.test.ts`；`node case-evidence/probes/c5-archive-guard.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Run report: `case-evidence/c5-archive-guard.txt`
- Executed at: `2026-12-09T16:29:05Z`
- Actions:
  1. 三组状态机/编排/契约测试。
  2. 探针枚举归档边、直验守卫、`FORCEABLE_GUARD_GATES` 排查、物理夹具 `evaluateTransition` 干跑（force: true）。
- Observed: 三套件 exit 0；归档边恰 13 条全挂守卫、非归档边不挂；parent 非空拒绝且理由含 `cannot be archived directly`/`cascade`，parent 为空放行；force 物理夹具干跑被拒、目录未移动、父 children 未变。
- Evidence:
  - `case-evidence/c5-archive-guard.txt`
- Findings: `none`

### C6 worktree 判据：拒绝、branch-only 放行与 fail loud

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/core && node --test test/task-delete.test.ts`；`node case-evidence/probes/c6-worktree.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）`
- Target: `workloom core（Node 运行时，临时 git 仓库）`
- Environment: `同 C1`
- Run report: `case-evidence/c6-worktree.txt`
- Executed at: `2026-12-09T16:29:14Z`
- Actions:
  1. 全量删除测试（含 gitWorktreeList 报错 fail loud 用例）。
  2. 探针：worktree_path 非空、git 注册路径命中任务目录、注册分支命中记录 branch、branch-only 删除后核对分支与注册 worktree 仍在。
- Observed: 三类拒绝且提示生命周期清理；branch-only 删除成功、`keep-me`/`orphan-branch` 分支与注册 worktree 均未被触碰；返回 `deleted` 恰含一项。
- Evidence:
  - `case-evidence/c6-worktree.txt`
- Findings: `none`

### C7 插件工具注册、schema 与执行投影

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/dsh-workloom && node --test test/tasks.test.ts test/skills.test.ts`；`node case-evidence/probes/c7-plugin-tools.mjs $WT`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）`
- Target: `@workloom-ai/dsh-workloom 插件（Node 运行时）`
- Environment: `同 C1（core dist 已构建，@workloom-ai/core 解析到 dist）`
- Run report: `case-evidence/c7-plugin-tools.txt`
- Executed at: `2026-12-09T16:29:15Z`
- Actions:
  1. 插件 46 个用例（schema/执行/部分失败/skills）。
  2. 探针捕获 16 个注册定义并逐项断言。
- Observed: 46/46 pass；注册总数 16、registered[0]=create；两工具 schema（required/additionalProperties/items/无 minItems/force/reason）、output 开放对象带 `renderTask` 渲染器、`isConcurrencySafe()===true`；archive 文案含 `force cannot bypass` 与 `cascade`。
- Evidence:
  - `case-evidence/c7-plugin-tools.txt`
- Findings: `none`

### C8 文档与 surface 文案契约

- Status: `passed`
- Design verification: `N/A`
- Actual command: `cd $WT/packages/core && node --test test/surface.test.ts test/contract-asset.test.ts test/subtask-contract.test.ts`；`cd $WT/packages/dsh-workloom && node --test test/skills.test.ts`；grep 对照 README/CHANGELOG/资源
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1）+ grep`
- Target: `core 资源与双 README、CHANGELOG`
- Environment: `同 C1`
- Run report: `case-evidence/c8-docs-contract.txt`
- Executed at: `2026-12-09T16:29:15Z`
- Actions:
  1. core 102 用例 + dsh 20 用例。
  2. grep README 双语、CHANGELOG Unreleased、资源否定措辞。
- Observed: 102/102、20/20 pass；README.md:269/279 与 README.en.md:268/278 双语对应；CHANGELOG `## [Unreleased]` 在首个已发布条目前且记录两工具与硬守卫；资源文本无回收站/恢复类误导措辞。
- Evidence:
  - `case-evidence/c8-docs-contract.txt`
- Findings: `none`

### C9 增量覆盖率采集

- Status: `passed`
- Design verification: `N/A`
- Actual command: 双包 `node --experimental-test-coverage --test-reporter=lcov --test …` 后接 `node packages/core/resources/scripts/task-diff-coverage.mjs $WT - lcov-core.info lcov-dsh-workloom.info --out-dir <task>/coverage --check --exclude …`
- Exit code: `0`
- Runner: `node --test（Node.js v26.13.1 内置覆盖率）+ core 官方 task-diff-coverage.mjs`
- Target: `workloom core + dsh-workloom`
- Environment: `同 C1`
- Run report: `case-evidence/c9-coverage.txt`
- Executed at: `2026-12-09T16:29:15Z`
- Actions:
  1. 双包覆盖率套件产出两份原始 LCOV。
  2. 官方脚本按两点 diff + 未跟踪口径（baseRef `-`，实现未提交的授权口径）重算交集并 `--check`。
- Observed: 双套件 exit 0；Overall `505/522 (96.7%)`，`Threshold: 90%`、`Pass: yes`；五个原始文件齐全（changed-lines.json、lcov-core.info、lcov-dsh-workloom.info、diff-coverage.json、check.log）。
- Evidence:
  - `case-evidence/c9-coverage.txt` 与 `coverage/` 五个原始文件
- Findings: `none`

### C10 标准验证与 dist 同步

- Status: `passed`
- Design verification: `N/A`
- Actual command: `pnpm -r build` → `pnpm lint` → `pnpm -r typecheck` → `pnpm --dir packages/core test` → `pnpm --dir packages/dsh-workloom test` → ls dist 产物 → dist-mirror/dist-dts → git 变更集核对
- Exit code: `0`
- Runner: `pnpm + node --test`
- Target: `整仓（worktree）`
- Environment: `同 C1`
- Run report: `case-evidence/c10-standard-verification.txt`
- Executed at: `2026-12-09T16:29:15Z`
- Actions:
  1. 按序跑五条标准命令。
  2. ls 四个新 dist 产物；双包 dist-mirror 与 core dist-dts。
  3. `git status --short` 与 `git diff --name-only main...HEAD` 核对变更集。
- Observed: 8 个检查点全部 exit 0；core 910/910、dsh 248/248；四个 dist 产物存在；变更集只含本任务交付文件（22 个 SR 目标文件 + 对应 dist 产物）。
- Evidence:
  - `case-evidence/c10-standard-verification.txt`
- Findings: `none`

## Coverage

- Status: `generated`
- Tool: `Node.js v26.13.1 内置覆盖率 + core 官方 scripts/task-diff-coverage.mjs`
- Command: `node packages/core/resources/scripts/task-diff-coverage.mjs $WT - coverage/lcov-core.info coverage/lcov-dsh-workloom.info --out-dir <task>/coverage --check --exclude …`（两点 diff + 未跟踪口径，实现未提交，经主会话授权）
- Overall lines: `505/522 (96.7%)`
- Raw reports:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh-workloom.info`
  - `coverage/diff-coverage.json`
  - `coverage/check.log`

### Changed Files

| File | Changed lines covered/Total | Line coverage | Uncovered changed lines | Details |
| --- | --- | --- | --- | --- |
| `packages/core/src/index.ts` | 8/8 | 100% | - | `coverage/diff-coverage.json` |
| `packages/core/src/injection/surface.ts` | 18/18 | 100% | - | `coverage/diff-coverage.json` |
| `packages/core/src/task/delete.ts` | 354/369 | 95.9% | 201-202, 214-215, 285-293, 300-301 | `coverage/diff-coverage.json` |
| `packages/core/src/task/state/guards.ts` | 12/12 | 100% | - | `coverage/diff-coverage.json` |
| `packages/core/src/task/state/transitions.ts` | 16/16 | 100% | - | `coverage/diff-coverage.json` |
| `packages/core/src/task/storage/delete.ts` | 21/21 | 100% | - | `coverage/diff-coverage.json` |
| `packages/core/src/task/storage/index.ts` | 2/2 | 100% | - | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/tooling/tasks.ts` | 74/76 | 97.4% | 765-766 | `coverage/diff-coverage.json` |

未覆盖行为防御性错误分支：delete.ts 201-202/214-215 为预校验期目录缺失与记录不可读兜底，285-293/300-301 为运行期 rmSync 失败与父重读失败兜底（运行时用例覆盖父写回失败路径）；tasks.ts 765-766 为批量工具 err 映射 throw 分支。总体 96.7% 严格大于 90% 阈值，无需 waiver。

### Exclusions

| Path | Reason |
| --- | --- |
| `packages/core/dist/` | `build output mirroring src, rebuilt in the same commit and verified by dist-mirror and dist-dts tests` |
| `packages/dsh-workloom/dist/` | `build output mirroring src, rebuilt in the same commit and verified by dist-mirror tests` |
| `packages/core/test/` | `test code exercised by its own assertions and standard verification` |
| `packages/dsh-workloom/test/` | `test code exercised by its own assertions and standard verification` |
| `packages/core/resources/` | `workflow and skill text assets with no executable lines, pinned by contract-asset and skills tests` |
| `README.md` | `documentation with no executable lines, checked by SR20 and C8` |
| `README.en.md` | `documentation with no executable lines, checked by SR21 and C8` |
| `CHANGELOG.md` | `documentation with no executable lines, checked by SR22 and C8` |

### Collection Failure

`none`

## Standard Verification

| Command | Exit code | Evidence |
| --- | --- | --- |
| `pnpm -r build` | 0 | `case-evidence/c10-standard-verification.txt`（build-exit=0） |
| `pnpm lint` | 0 | 同文件（lint-exit=0） |
| `pnpm -r typecheck` | 0 | 同文件（typecheck-exit=0） |
| `pnpm --dir packages/core test` | 0 | 同文件（910/910，core-test-exit=0） |
| `pnpm --dir packages/dsh-workloom test` | 0 | 同文件（248/248，dsh-test-exit=0） |
| `ls dist/task/delete.js dist/task/delete.d.ts dist/task/storage/delete.js dist/task/storage/delete.d.ts` | 0 | 同文件（ls-exit=0，四产物存在） |
| `node --test test/dist-mirror.test.ts test/dist-dts.test.ts`（core） | 0 | 同文件（core-dist-exit=0） |
| `node --test test/dist-mirror.test.ts`（dsh-workloom） | 0 | 同文件（dsh-dist-exit=0） |

The exit-code cell is bare 0; guards, fail counts, and commit state go in the Evidence column.

## Resolved Findings

- none

## Open issues

- none


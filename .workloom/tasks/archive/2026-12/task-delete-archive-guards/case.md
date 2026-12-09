---
version: 2
task: tasks/12-09-task-delete-archive-guards
---

<!-- checker-discipline: how the Checker authors and revises this CASE; re-read before writing or changing any section
- SR/C writing: one entry covers one cohesive slice of one file — Target names a single file path (`<file>#<symbol>` or the whole file), every Check is a decidable yes/no structure, type, naming, behavior, or spec conformance check, and Expected states a decidable code property, never a restatement of requirement intent.
- Traceability: every AC in prd.md is covered by at least one SR or one C row in the Traceability table; an uncovered AC is a CASE defect, and Coverage Exclusions only relax statistics, never the AC mapping.
- Evidence integrity: Evidence cites real observed anchors as `<file>:<line>` instead of restating the Expected text; probe scripts live in `case-evidence/probes/` with only pointers in prose; compute `codeFingerprint` for C5 with the core package's package-relative script `scripts/task-fingerprint.mjs` (under `resources/`, never a repo-absolute path) and record the 64-hex value inside the result's `codeBaseline` front-matter string as `codeFingerprint=<64-hex>`.
- Result discipline: the Standard Verification exit-code cell is bare `0`; both cells of every Exclusions row are backtick-wrapped; Overall coverage lines use the `covered/total (pct%)` form only and count changed executable lines from the task diff, not whole files; use `below_threshold` with per-file reasons plus an approved coverage waiver when the delta is at or under 90%, `not_applicable` with a standalone `- Reason:` line when there are no measurable changed lines; the last section of the result is `## Open issues` and its body is exactly `- none` when clean.
-->

# CASE: 新增任务删除工具与归档约束

## Design Baseline

- Mode: `none`
- Source: `none`
- Revision: `none`
- Manifest: `none`

| Screen | Requirement | Node | Platform | Size | State | Preview |
| --- | --- | --- | --- | --- | --- | --- |
| `N/A` | `本任务为 core 逻辑与插件工具变更，无 UI 设计面` | `N/A` | `N/A` | `N/A` | `N/A` | `N/A` |

## References

- PRD: `prd.md`
- Implementation: `plan.md`（5 个实施步骤；Target/Procedure 行号锚点以任务分支最终 commit 为准）
- Code target: worktree `.workloom/.runtime/worktrees/12-09-task-delete-archive-guards`（分支 `workloom/12-09-task-delete-archive-guards`，base `main`）。下文相对路径以该 worktree 为根；`<task>` 指主检出任务目录 `.workloom/tasks/12-09-task-delete-archive-guards`（本文件所在），可用 `$(cd "$(git -C <worktree> rev-parse --git-common-dir)/.." && pwd)/.workloom/tasks/12-09-task-delete-archive-guards` 解析。
- Source task: `none`
- Check session: `a64571e1-394e-4fa4-be7b-bfb33c960f85`（本 CASE 设计与执行共用的 durable childId，`case-result.md` front-matter 的 `checkSession` 必须填此值）。

## Scope

- Requirements: `R1, R2, R3, R4, R5, R6, R7, R8`
- Acceptance criteria: `AC1, AC2, AC3, AC4, AC5, AC6, AC7`
- Out of scope:
  - `删除 Git 分支或 worktree；归档区与其他非 tasks/ 目录的删除入口（PRD Scope 明令不做）。`
  - `force 删除、回收站、恢复能力（PRD Scope 明令不提供）。`
  - `前端 UI 与 design 流程（PRD Alignment Decisions）；根 package.json 脚本不改，仅作为验证入口。`
  - `生产 profile 重钉、宿主重启与部署动作（deployment 规范；本 CASE 只核对源码与 dist 同 commit 同步）。`
  - `workloom_case 结构校验器自身的版本规则：本任务无 design manifest，Design Baseline 按 Mode none 声明。`

## Static Review

### SR1 物理目录删除出口

- Covers: `AC1, AC2`
- Target: `packages/core/src/task/storage/delete.ts#removeTaskDirectory`
- Checks:
  1. 导出同步函数 `removeTaskDirectory`，入参为项目根与规范 taskRelPath，内部经 `insideWorkloom` 解析后仅对解析结果 `rmSync`，不做任何 git 调用。
  2. 解析结果越出 `.workloom` 或命中 `tasks/archive/` 时抛错，错误消息含 `ERR_PREFIX` 前缀；函数体内无 `gitWorktreeList`、无分支删除调用。
  3. 删除前用 `existsSync` 确认目录存在，不存在则抛可判定错误，不产生半删除状态。
- Expected: 对合法 `tasks/` 路径执行后目录不存在；对越界、归档、不存在路径一律抛错且文件系统无任何改动；单测可直接以临时根驱动。

### SR2 删除编排主模块

- Covers: `AC1, AC2, AC3, AC5`
- Target: `packages/core/src/task/delete.ts#whole-file`
- Checks:
  1. 导出 `DeletePlan`、`ExecuteDeleteTaskParams`、`ExecuteBatchDeleteTaskParams`、`ExecuteBatchDeleteTasksResult` 四个类型（`export type`），以及 `buildDeletePlans`、`executeDeleteTask`、`executeBatchDeleteTasks`；单删函数复用批量内部实现，两者条件与错误文案一致。
  2. 路径白名单：`split(/[\\/]+/)` 后首段必须 `tasks`、第二段不得 `archive`、任一段不得为 `.`/`..`；拒绝反斜杠、绝对路径与裸 ID；目录存在性用 `existsSync(insideWorkloom(...))` 确认。
  3. 批量预校验顺序为：空数组拒绝 → 批级去重（Set）→ 批内父子冲突（`plan.parent === other.taskRelPath` 双向比对，与数组顺序无关）→ 逐项状态校验（原始 `status === planning`、兼容读 `stage` 为 aligning/planning、`children` 为空、父引用完整）。
  4. worktree 判据在预校验阶段完成：`record.worktree_path` 非空即拒绝；`gitWorktreeList` 返回 err 时带项目索引拒绝（fail loud）；注册路径或分支命中拒绝；仅 branch 非空但无注册 worktree 时放行。
  5. 全部 `await` 集中在预校验阶段；目录删除、父写回、指针清理阶段函数体内无 `await`，门禁与受保护动作之间无间隙。
  6. 写盘阶段：同父多个子任务同批删除时重新读取父记录一次，过滤本批实际删除的全部子路径后只写回一次；指针只对实际删除成功的项调用 `clearPointersToTask` 清理。
  7. 结果形状：`[err, result]`；`result.deleted` 含 `{index, taskPath}`，`result.failures` 含 `{index, taskPath, reason, directoryDeleted}`；运行期失败停止后续项，未执行项 `reason` 标为 `not attempted`；目录已删但父写回或指针清理失败时 `directoryDeleted=true`。
  8. 预校验失败返回英文 `err`（批量错误带 `taskPaths[index]`，单删错误带 `taskPath` 与 `ERR_PREFIX.taskTool` 前缀），且零删除、零父写、零指针变化。
- Expected: 任意预校验拒绝路径下任务目录、父 `task.json` 与会话指针字节不变；合法批量后 `deleted` 按输入索引升序、`err` 为 `null`；两种父子输入顺序返回同一冲突错误。

### SR3 存储层出口收敛

- Covers: `AC1`
- Target: `packages/core/src/task/storage/index.ts#whole-file`
- Checks:
  1. 重导出 `removeTaskDirectory`，存储桶保持唯一物理删除入口。
  2. 既有导出（读取、创建、列举、归档移动）签名与名称不变，仅新增删除出口。
- Expected: `grep "removeTaskDirectory" packages/core/src` 的命中仅为 delete.ts 定义、storage/index.ts 重导出与 task/delete.ts 消费；无旁路物理删除入口。

### SR4 迁移表挂接归档硬守卫

- Covers: `AC4`
- Target: `packages/core/src/task/state/transitions.ts#TRANSITIONS`
- Checks:
  1. `GUARD_KEYS` 新增 `parent-archive-forbidden` 键。
  2. 全部 13 条 `to: STAGES.ARCHIVED` 边都挂该守卫；非归档边不挂；迁移表条目数仍为 25。
- Expected: 对迁移表逐边枚举，`to` 为 archived 的边守卫数组都含 `parent-archive-forbidden`，其他边不含；`GUARD_KEYS` 键集与 `GUARDS` 注册表键集一致。

### SR5 归档硬守卫实现

- Covers: `AC4`
- Target: `packages/core/src/task/state/guards.ts#guardParentArchiveForbidden`
- Checks:
  1. `guardParentArchiveForbidden` 实现为 `view.parent === null` 放行，否则拒绝且拒绝理由提示经父任务级联归档。
  2. `GUARDS` 注册表包含该键到函数的映射。
  3. `FORCEABLE_GUARD_GATES` 不包含该键，即 force 无法豁免。
- Expected: 父非空任务从任何阶段直接归档都被拒，force 与否结果相同，拒绝先于 worktree 清理与目录移动发生。

### SR6 core 包入口导出

- Covers: `AC1, AC5`
- Target: `packages/core/src/index.ts#whole-file`
- Checks:
  1. 值导出新增 `executeDeleteTask`、`executeBatchDeleteTasks`，追加在既有 task-ops 导出之后。
  2. 类型导出新增 `ExecuteDeleteTaskParams`、`ExecuteBatchDeleteTaskParams`、`ExecuteBatchDeleteTasksResult`，与 task/delete.ts 声明同名同形。
  3. `verbatimModuleSyntax` 下类型导出全部走 `export type`，无类型被当值导出。
- Expected: 插件与测试仅从包入口即可解析全部新符号；`tsc --noEmit` 通过；既有导出清单不变。

### SR7 surface 四表与工具计数

- Covers: `AC6`
- Target: `packages/core/src/injection/surface.ts#whole-file`
- Checks:
  1. `TOOL_NAMES` 新增 `taskDelete: 'workloom_task_delete'` 与 `taskBatchDelete: 'workloom_task_batch_delete'`。
  2. `TOOL_DESCRIPTIONS` 与 `TOOL_SNIPPETS` 同步新增两条，并改写 `taskArchive`：明确子任务只能随父级联归档、force 不能绕过；两条删除工具文案明确仅未开始任务、永久删除、无回收站与恢复。
  3. `PARAM_DESCRIPTIONS` 新增 `taskPaths` 条目，说明非空数组、逐项应用单删规则、拒绝重复路径。
  4. `:27` 一带计数注释的数字与实际工具名数量一致。
  5. 三张键集（`TOOL_NAMES`/`TOOL_DESCRIPTIONS`/`TOOL_SNIPPETS`）完全一致。
- Expected: surface 测试全绿；文案无任何暗示回收站、恢复或 force 删除的措辞；否定断言在测试中使用完整结构形式。

### SR8 插件任务工具注册

- Covers: `AC1, AC2, AC5, AC6`
- Target: `packages/dsh-workloom/src/tooling/tasks.ts#registerTaskTools`
- Checks:
  1. 新增 `deleteTaskTool` 与 `batchDeleteTaskTool` 注册项，追加在既有注册之后（`registered[0]` 仍为 create）。
  2. 单删 schema `required: ['taskPath']`；批量 `required: ['taskPaths']`、`items: { type: 'string' }`，根 `additionalProperties: false`；两 schema 均不写 `minItems`、`force`、`reason`。
  3. 两工具 `output` 为开放对象并引用 `renderTask`；`isConcurrencySafe: true`。
  4. 执行函数从 args 取 `cwd` 与 `contextKey` 透传 core，`err` 非空即 `throw`，否则原样返回 `deleted`/`failures`。
  5. `:6` 与 `:42` 一带计数注释数字与实际注册数量一致。
- Expected: 插件测试捕获的注册定义与 surface 常量一致；archive 工具描述不再暗示可 force 归档子任务。

### SR9 删除编排测试

- Covers: `AC1, AC2, AC3, AC5`
- Target: `packages/core/test/task-delete.test.ts#whole-file`
- Checks:
  1. 覆盖 plan 步骤 1 Procedure 列出的全部场景：空批次、缺失路径、`tasks/archive/` 路径、越界片段、绝对路径、反斜杠、裸 ID、`in_progress`/`completed`/`archived`、含子任务、`worktree_path` 非空、git 注册路径命中、分支命中、branch-only 放行、`gitWorktreeList` 报错、父缺失、父 `children` 引用异常、父子两种顺序、重复路径、合法批量、兄弟子任务同批单次写回、指针精确清理、运行期 `deleted`/`failures`/`directoryDeleted` 与未执行项。
  2. 零写入断言逐一检查目录存在性、父 `task.json` 字节与会话指针文件，而非只检查返回错误。
  3. 文本缺席断言使用完整结构（完整路径或完整句），不用裸词。
- Expected: `node --test test/task-delete.test.ts` 退出码 0；测试名与上述场景一一对应。

### SR10 状态机迁移表钉住测试

- Covers: `AC4`
- Target: `packages/core/test/state-machine.test.ts#whole-file`
- Checks:
  1. 迁移表骨架测试钉住 25 条边与守卫键都在 `GUARD_KEYS` 内。
  2. 新增断言钉住 `parent-archive-forbidden` 挂在全部 13 条归档边。
  3. 沿用既有硬守卫测试范式（force 不能绕过硬守卫）覆盖新守卫。
- Expected: 任一归档边漏挂、守卫可 force 时测试失败；`node --test test/state-machine.test.ts` 退出码 0。

### SR11 task-ops 归档测试与级联夹具迁移

- Covers: `AC4`
- Target: `packages/core/test/task-ops.test.ts#whole-file`
- Checks:
  1. 旧“已归档子跳过”场景的夹具不再调用子任务归档入口，改为从 `packages/core/src/task/storage/index.ts` 引入 `moveTaskToArchive`、`writeTaskRecordToDir`、`archiveRelPathOf`，用 `archiveRelPathOf(childB.name, now)` 计算目标并写入已归档记录。
  2. 保留后续“按名跳过”与“按名回退”断言不变。
  3. 新增断言：aligning 阶段子任务带 parent 直接归档（force 与否）零移动；completed 未归档子任务不阻塞父级联；父级联归档整树仍通过子任务入口以外的路径完成。
- Expected: `node --test test/task-ops.test.ts` 退出码 0；测试全文不再出现对新禁令禁止的直接子任务归档调用。

### SR12 surface 契约测试

- Covers: `AC6`
- Target: `packages/core/test/surface.test.ts#whole-file`
- Checks:
  1. 键集相等断言覆盖两个新工具键，且 `TOOL_SNIPPETS` 与 `TOOL_NAMES` 完全一致。
  2. 新断言钉住 `taskDelete`/`taskBatchDelete` 描述与速览含永久删除、仅未开始任务、无恢复语义。
  3. 新断言钉住 `taskArchive` 描述与速览含子任务只能随父级联、force 不可绕过。
  4. `PARAM_DESCRIPTIONS.taskPaths` 存在且文案与非空数组、拒绝重复路径语义一致。
- Expected: `node --test test/surface.test.ts` 退出码 0；所有否定断言使用完整结构形式。

### SR13 插件工具测试

- Covers: `AC1, AC2, AC5, AC6`
- Target: `packages/dsh-workloom/test/tasks.test.ts#whole-file`
- Checks:
  1. `makeCtx` 捕获的注册数组包含两个新工具，且 `registered[0]` 仍为 create。
  2. schema 断言：单删 `required` 恰为 `['taskPath']`；批量恰为 `['taskPaths']`；根 `additionalProperties: false`；无 `minItems`/`force`/`reason` 键。
  3. 执行断言：成功时返回与 core 同形的 `deleted`/`failures`；core 返回 `err` 时工具抛出该错误；部分失败回执逐项带索引。
  4. archive 工具描述断言不再暗示 force 可归档子任务。
- Expected: `cd packages/dsh-workloom && node --test test/tasks.test.ts` 退出码 0。

### SR14 流程资产契约测试

- Covers: `AC6`
- Target: `packages/core/test/contract-asset.test.ts#whole-file`
- Checks:
  1. 契约断言更新到 workflow.md 与 workflow-light.md 的删除/归档限制新句，且为完整结构断言。
  2. 既有步骤集合、顺序与 front-matter `version` 断言不变（guidance 文本新增不要求版本号变化）。
- Expected: `node --test test/contract-asset.test.ts` 退出码 0；`workflow.md` 与 `WORKFLOW_PROTOCOL_VERSION` 版本号保持原值。

### SR15 子任务协议契约测试

- Covers: `AC4, AC6`
- Target: `packages/core/test/subtask-contract.test.ts#whole-file`
- Checks:
  1. 新增文档短语断言钉住“子任务不得直接归档，只能随父级联”进入运行资源。
  2. 新增短语断言钉住删除限制（仅未开始、永久、父含子不删）进入对应资源。
  3. 既有门禁短语断言全部保留，未因新增文本而删除。
- Expected: `node --test test/subtask-contract.test.ts` 退出码 0；断言用词为完整句子或完整路径。

### SR16 finish 技能契约测试

- Covers: `AC6`
- Target: `packages/dsh-workloom/test/skills.test.ts#whole-file`
- Checks:
  1. `workloom-finish` SKILL.md 的归档步骤断言更新为子任务级联口径。
  2. 新增删除限制短语断言与资源正文一致。
  3. 技能清单与 `resources-manifest` 条目数不变。
- Expected: `cd packages/dsh-workloom && node --test test/skills.test.ts` 退出码 0。

### SR17 标准流程运行资源

- Covers: `AC6`
- Target: `packages/core/resources/workflow/workflow.md#whole-file`
- Checks:
  1. 1.4 与 3.1 及 norms 用英文说明删除限制：仅未开始 planning 任务可永久删除、无回收站与恢复、无 force 删除、父任务含子任务时不删、带 worktree 任务先完成生命周期清理。
  2. 归档门禁说明含“parent 非空任务必须经父级联归档，force 不可绕过”。
  3. front-matter `version`、`states` 列表与 `####` 步骤集合、顺序不变。
- Expected: 英文文本与 surface 文案语义一致；protocol 版本与握手测试无需变更即通过。

### SR18 轻量流程运行资源

- Covers: `AC6`
- Target: `packages/core/resources/workflow/workflow-light.md#whole-file`
- Checks:
  1. 3.1 同步删除限制与子任务归档禁令的英文说明。
  2. front-matter `version` 与步骤集合不变。
- Expected: 轻量流程契约测试无需改动即通过；文本仅 guidance 级新增。

### SR19 finish 技能资源

- Covers: `AC6`
- Target: `packages/core/resources/skills/workloom-finish/SKILL.md#whole-file`
- Checks:
  1. 归档步骤写明子任务只能随父级联归档，直接归档带 parent 任务会被拒绝且 force 无效。
  2. 删除步骤写明两个删除工具的适用条件与永久不可恢复性质。
  3. 路由与阶段结构不变。
- Expected: 技能正文与 surface、workflow 文案一致；`skills.test.ts` 断言命中。

### SR20 中文 README

- Covers: `AC6`
- Target: `README.md#whole-file`
- Checks:
  1. 第三阶段补删除说明：误建或未开始的 planning 任务可永久删除，不提供回收站、恢复或 force；已开始、已完成、已归档与含子任务的父任务不删。
  2. 任务拆分段补“带 parent 的子任务不单独归档，只能随父级联，force 不能绕过”。
  3. 所有新增句子为中文，工具名保留英文原名。
- Expected: 中文段落与 README.en.md 对应段落语义一一对应，无遗漏、无矛盾。

### SR21 英文 README

- Covers: `AC6`
- Target: `README.en.md#whole-file`
- Checks:
  1. 与 SR20 相同位置新增对应英文段落，表述符合英文母语习惯。
  2. 与中文段落语义一致，包括否定范围（no recycle bin、no recovery、no force）。
- Expected: 双语文本在删除与归档限制上逐句对应；不再有旧版“仅 3.1 归档一句”的缺口。

### SR22 变更记录

- Covers: `AC6`
- Target: `CHANGELOG.md#whole-file`
- Checks:
  1. 在 H1 与说明之后、首个已发布版本条目之前新增 `## [Unreleased]` 与 `### Added`。
  2. Added 条目记录两个删除工具、永久删除不可恢复、带 parent 任务归档硬守卫（force 不可绕过）。
  3. 不新建版本号、不修改两个包的 `package.json` 版本。
- Expected: CHANGELOG 头部结构为 H1、说明、`## [Unreleased]`、既有版本条目；`grep '"version"' packages/*/package.json` 保持 1.1.2。

## Runtime Cases

所有运行用例在主检出根执行；`WT` 指向 worktree `.workloom/.runtime/worktrees/12-09-task-delete-archive-guards`，`<task>` 指向任务目录。探针脚本位于 `<task>/case-evidence/probes/`，Steps 仅引用指针。每个用例前置 `pnpm -r build` 已完成（见 C10 的构建顺序），core 测试直接 import src，插件测试 import 插件 src；探针参数形状以 core 导出的 `ExecuteDeleteTaskParams`/`ExecuteBatchDeleteTasksResult` 声明为准，执行轮先核对声明再运行。

### C1 单删合法未开始任务与指针清理

- Covers: `AC1`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `core 与 dsh-workloom 的测试均为 node --test，直接 import src，与 plan Verify 命令一致`
- Target: `workloom core（Node 运行时）`
- Environment: `macOS 本机，Node v26.13.1，临时 HOME/TMPDIR 隔离的 git 仓库夹具`
- Preconditions:
  1. 步骤 1 与步骤 3 代码完成，`pnpm -r build` 已运行，dist 与 src 同步。
  2. 探针 `<task>/case-evidence/probes/c1-single-delete.mjs` 存在；它以临时目录建 git 仓库与 `.workloom` 项目，物理写入两个 planning 任务目录与三条会话指针（两条指向任务 A、一条指向任务 B），任务 A 为当前活跃任务。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/task-delete.test.ts test/active-task.test.ts test/task-store.test.ts`。
  2. 运行 `node "<task>/case-evidence/probes/c1-single-delete.mjs" "$WT"`：先删除指向 A 的当前活跃任务，记录返回 `[err, result]`；再删除 B 并记录。
- Expected:
  1. 测试命令退出码 0。
  2. 删除 A 后：A 目录不存在；两条指向 A 的指针文件消失；`err` 为 `null`；删除当前活跃任务后活跃指针清除。
  3. 删除 B 后：B 目录不存在；未指向 B 的其他任务与指针保持字节不变。
- Evidence:
  - `case-evidence/c1-single-delete.txt`
- Cleanup: 探针自行删除临时目录；无残留

### C2 删除拒绝条件矩阵与整批零写入

- Covers: `AC2`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `同 C1`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Preconditions:
  1. 探针 `<task>/case-evidence/probes/c2-reject-matrix.mjs` 存在；夹具含 `in_progress`、`completed`、`archived`（物理归档目录）、含子任务、带 `worktree_path` 的任务各一，以及缺失路径、`tasks/archive/` 路径、绝对路径、反斜杠路径、`..` 片段、裸 ID、空字符串各一例。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/task-delete.test.ts`。
  2. 运行 `node "<task>/case-evidence/probes/c2-reject-matrix.mjs" "$WT"`，对每例调用 `executeDeleteTask` 并记录错误；再构造 `[合法任务, in_progress 任务]` 批量调用 `executeBatchDeleteTasks`。
- Expected:
  1. 每个非法单删返回英文 `err` 且带 `ERR_PREFIX.taskTool` 前缀，对应目录、父记录、指针全部保持原状。
  2. 批量含任一非法项时：两个任务目录都存在，父 `task.json` 未变，所有指针未变，错误携带失败项索引。
- Evidence:
  - `case-evidence/c2-reject-matrix.txt`
- Cleanup: 探针自行删除临时目录

### C3 父子引用一致性

- Covers: `AC3`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `同 C1`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Preconditions:
  1. 探针 `<task>/case-evidence/probes/c3-parent-child.mjs` 存在；夹具含父任务 P 与两个 planning 子任务 C1、C2（P 的 `children` 含两条完整 relPath）。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/task-delete.test.ts`。
  2. 运行探针：删除 C1 后读取 P 的 `task.json`；删除 `parent` 指向不存在路径的孤儿任务；手工破坏 P 的 `children` 引用后删除 C2；最后同批删除剩余子任务。
- Expected:
  1. 删除 C1 后 P 的 `children` 不再含 C1 路径，C2 项保留，全程仅一次父写回。
  2. 孤儿任务删除失败且目录仍在；引用异常时删除失败且子任务目录仍在。
  3. 同批删除剩余子任务后父 `children` 被一次性清空。
- Evidence:
  - `case-evidence/c3-parent-child.txt`
- Cleanup: 探针自行删除临时目录

### C4 批量编排：批内冲突、顺序无关与部分失败回执

- Covers: `AC5`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `同 C1`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Preconditions:
  1. 探针 `<task>/case-evidence/probes/c4-batch.mjs` 存在；夹具含父任务、两个 planning 子任务与三个独立 planning 任务。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/task-delete.test.ts`，重点记录运行期失败用例的 `deleted`/`failures`/`directoryDeleted`/`not attempted` 断言输出。
  2. 运行探针：重复路径批量；`[父, 子]` 与 `[子, 父]` 两种顺序的批内父子批量；三任务合法批量。
- Expected:
  1. 重复路径在写入前拒绝，全部目录保持存在。
  2. 两种顺序都返回同一批内依赖冲突（错误文本除失败项索引标签外一致，并点名同一父子路径对），零删除、零父写、零指针变化，与数组顺序无关。
  3. 合法批量 `err` 为 `null`，`deleted` 按输入索引升序且含 `index` 与 `taskPath`。
- Evidence:
  - `case-evidence/c4-batch.txt`
- Cleanup: 探针自行删除临时目录

### C5 归档硬守卫：13 条归档边、force 与级联

- Covers: `AC4`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `同 C1`
- Target: `workloom core（Node 运行时）`
- Environment: `同 C1`
- Preconditions:
  1. 探针 `<task>/case-evidence/probes/c5-archive-guard.mjs` 存在；直接消费状态机模块（`TRANSITIONS`、`GUARDS`、`FORCEABLE_GUARD_GATES`、`STAGES`）。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/state-machine.test.ts test/task-ops.test.ts test/subtask-contract.test.ts`。
  2. 运行探针：枚举迁移表全部 `to === STAGES.ARCHIVED` 的边并断言恰为 13 条且都挂 `parent-archive-forbidden`、非归档边不挂；以 `parent` 非空视图求值该守卫并核对拒绝理由；以 `parent: null` 求值对照放行；断言 `FORCEABLE_GUARD_GATES` 不含该键；最后用物理夹具（父任务 + aligning 子任务）以 `force: true` 调 `evaluateTransition` 干跑归档，核对拒绝与目录未动。
- Expected:
  1. 三条测试命令退出码 0。
  2. 13 条归档边全部挂守卫；`parent` 非空时拒绝且理由含 `cannot be archived directly` 与级联提示，`parent: null` 放行；`FORCEABLE_GUARD_GATES` 不含该键；物理夹具干跑归档被拒且任务目录未移动、父 `children` 未变。
  3. 顶层任务与父级联的正常归档路径由步骤 1 的 task-ops 测试覆盖并保持绿色。
- Evidence:
  - `case-evidence/c5-archive-guard.txt`
- Cleanup: 探针自行删除临时目录

### C6 worktree 判据：拒绝、branch-only 放行与 fail loud

- Covers: `AC2`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `同 C1`
- Target: `workloom core（Node 运行时，临时 git 仓库）`
- Environment: `同 C1`
- Preconditions:
  1. 探针 `<task>/case-evidence/probes/c6-worktree.mjs` 存在；临时 git 仓库含一次空提交、`keep-me` 分支与一个 `git worktree add` 注册的 worktree。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/task-delete.test.ts`，记录 `gitWorktreeList` 报错用例（fail loud 带索引）断言。
  2. 运行探针：删除 `worktree_path` 非空的任务；删除记录分支命中注册 worktree 分支的任务；删除 branch-only 任务并随后检查 `git branch --list`。
- Expected:
  1. 前两类删除被拒绝，错误提示先完成生命周期清理。
  2. branch-only 任务删除成功，其 Git 分支仍然存在；探针全程未删除任何分支或 worktree。
- Evidence:
  - `case-evidence/c6-worktree.txt`
- Cleanup: 探针自行删除临时目录并移除注册 worktree

### C7 插件工具注册、schema 与执行投影

- Covers: `AC1, AC2, AC5, AC6`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）`
- Selection reason: `插件测试同为 node --test；注册捕获与 schema 断言在包内完成`
- Target: `@workloom-ai/dsh-workloom 插件（Node 运行时）`
- Environment: `同 C1`
- Preconditions:
  1. 探针 `<task>/case-evidence/probes/c7-plugin-tools.mjs` 存在；以 stub ctx 捕获 `registerTaskTools` 注册定义。
- Steps:
  1. 运行 `cd $WT/packages/dsh-workloom && node --test test/tasks.test.ts test/skills.test.ts`。
  2. 运行探针：打印两个新工具的注册定义，逐一断言 schema、required、additionalProperties、output 与 `isConcurrencySafe`；统计注册总数与第一个注册项。
- Expected:
  1. 测试命令退出码 0。
  2. `workloom_task_delete`/`workloom_task_batch_delete` schema 符合 SR8；注册总数为 16（十四个既有任务工具加两个删除工具）且 `registered[0]` 为 create；archive 描述不含可 force 归档子任务的暗示。
- Evidence:
  - `case-evidence/c7-plugin-tools.txt`
- Cleanup: 无

### C8 文档与 surface 文案契约

- Covers: `AC6`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置 runner）与 grep 对照`
- Selection reason: `契约由包测试钉住，跨文件一致性用 grep 对照最快`
- Target: `core 资源与双 README、CHANGELOG`
- Environment: `同 C1`
- Preconditions:
  1. 步骤 3、4 文档全部落盘。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/surface.test.ts test/contract-asset.test.ts test/subtask-contract.test.ts`，再运行 `cd $WT/packages/dsh-workloom && node --test test/skills.test.ts`。
  2. 对照 `grep -n "workloom_task_delete\|workloom_task_batch_delete" $WT/README.md $WT/README.en.md` 与 `grep -n "Unreleased" $WT/CHANGELOG.md`。
  3. 对照 `sed -n '1,12p' $WT/CHANGELOG.md` 确认 Unreleased 位于首个已发布条目前。
- Expected:
  1. 四条测试命令退出码 0。
  2. 双 README 都含两个删除工具的限制说明与中英文对应段落；CHANGELOG 头部为 H1、说明、`## [Unreleased]`、既有版本条目。
  3. surface 与资源文本无任何暗示回收站、恢复或 force 删除的措辞。
- Evidence:
  - `case-evidence/c8-docs-contract.txt`
- Cleanup: 无

### C9 增量覆盖率采集

- Covers: `AC7`
- Design screens: `N/A`
- Runner: `node --test（Node.js v26.13.1 内置覆盖率）`
- Selection reason: `双包均 node --test，内置 --experimental-test-coverage 输出 LCOV，与模板工具链一致`
- Target: `workloom core + dsh-workloom`
- Environment: `同 C1`
- Preconditions:
  1. C1–C8 全部通过；代码进入最终状态；`pnpm -r build` 已运行（task-diff-coverage.mjs 从 core dist 复用计算源）。
- Steps:
  1. 按 Coverage 小节聚合命令依次生成两份原始 LCOV 与 `coverage/changed-lines.json`、`coverage/diff-coverage.json`，命令输出与测试诊断进入 `coverage/check.log`。
  2. 读取 `coverage/diff-coverage.json` 与 `coverage/check.log`，核对 Scope 声明的每个 src 文件都有逐文件统计，被排除路径未进入分母，阈值判定行存在。
- Expected:
  1. 五个原始文件存在且非空；`changed-lines.json` 与 `diff-coverage.json` 由 core 官方脚本产出，分母来自 `main...HEAD` 任务 diff 的新增与修改可执行行，不含删除行。
  2. 总体行覆盖率为 `covered/total (pct%)` 形式且 `--check` 输出 `Pass: yes`（默认阈值 90%，严格大于）；任一文件未覆盖行在 `diff-coverage.json` 中给出区间。
- Evidence:
  - `case-evidence/c9-coverage.txt` 与 `coverage/` 五个原始文件
- Cleanup: 无

### C10 标准验证与 dist 同步

- Covers: `AC7`
- Design screens: `N/A`
- Runner: `pnpm（v9 系）+ node --test`
- Selection reason: `仓库标准验证入口为根 package.json 脚本`
- Target: `整仓（worktree）`
- Environment: `同 C1`
- Preconditions:
  1. C1–C9 完成；所有 CASE 修复已停止。
- Steps:
  1. 在 `$WT` 根依次运行 `pnpm -r build`、`pnpm lint`、`pnpm -r typecheck`、`pnpm --dir packages/core test`、`pnpm --dir packages/dsh-workloom test`。
  2. 运行 `ls $WT/packages/core/dist/task/delete.js $WT/packages/core/dist/task/delete.d.ts $WT/packages/core/dist/task/storage/delete.js $WT/packages/core/dist/task/storage/delete.d.ts`。
  3. 运行 `cd $WT/packages/core && node --test test/dist-mirror.test.ts test/dist-dts.test.ts` 与 `cd $WT/packages/dsh-workloom && node --test test/dist-mirror.test.ts`。
  4. 运行 `git -C $WT status --short` 与 `git -C $WT diff --name-only main...HEAD`，核对变更集只含本任务交付文件。
- Expected:
  1. 五条命令全部退出码 0，顺序为 build → lint → typecheck → 双包测试，与 plan 步骤 5 一致。
  2. 四个 dist 产物存在；dist-mirror 双向差集为空；`git status`/`git diff` 只含 plan 五个步骤声明的任务文件。
- Evidence:
  - `case-evidence/c10-standard-verification.txt`
- Cleanup: 无

## Coverage

- Tool: `Node.js v26.13.1 内置覆盖率（--experimental-test-coverage --test-reporter=lcov）+ core 官方 scripts/task-diff-coverage.mjs`
- Instrumentation: `双包全部 node --test 用例在覆盖率模式下输出两份原始 LCOV；core 官方 task-diff-coverage.mjs 从 dist 复用单一计算源，机械重算任务 diff（main...HEAD merge-base 口径）变更行与 LCOV 的交集，按 CASE Exclusions 规则排除构建产物等分母噪声，并以 --check 按 worktree coverage.threshold 给出 pass/fail。`
- Aggregate command:
  ```bash
  REPO=/Users/bytedance/Documents/workbench/github/workloom
  WT="$REPO/.workloom/.runtime/worktrees/12-09-task-delete-archive-guards"
  TASK="$REPO/.workloom/tasks/12-09-task-delete-archive-guards"
  mkdir -p "$TASK/coverage"
  (cd "$WT/packages/core" && node --experimental-test-coverage --test-reporter=lcov --test 'test/*.test.ts' 'resources/skills/workloom-packages-scan/scripts/*.test.ts' 'resources/scripts/*.test.mjs') > "$TASK/coverage/lcov-core.info" 2>> "$TASK/coverage/check.log"
  (cd "$WT/packages/dsh-workloom" && node --experimental-test-coverage --test-reporter=lcov --test 'test/*.test.ts') > "$TASK/coverage/lcov-dsh-workloom.info" 2>> "$TASK/coverage/check.log"
  node "$WT/packages/core/resources/scripts/task-diff-coverage.mjs" "$WT" main \
    "$TASK/coverage/lcov-core.info" "$TASK/coverage/lcov-dsh-workloom.info" \
    --out-dir "$TASK/coverage" --check \
    --exclude 'packages/core/dist/' --exclude 'packages/dsh-workloom/dist/' \
    --exclude 'packages/core/test/' --exclude 'packages/dsh-workloom/test/' \
    --exclude 'packages/core/resources/' \
    --exclude 'README.md' --exclude 'README.en.md' --exclude 'CHANGELOG.md' \
    | tee -a "$TASK/coverage/check.log"
  ```
- Scope:
  - `packages/core/src/task/delete.ts`
  - `packages/core/src/task/storage/delete.ts`
  - `packages/core/src/task/storage/index.ts`
  - `packages/core/src/task/state/transitions.ts`
  - `packages/core/src/task/state/guards.ts`
  - `packages/core/src/index.ts`
  - `packages/core/src/injection/surface.ts`
  - `packages/dsh-workloom/src/tooling/tasks.ts`
- Exclusions:
  - `packages/core/dist/`: build output mirroring src, rebuilt in the same commit and verified by dist-mirror and dist-dts tests
  - `packages/dsh-workloom/dist/`: build output mirroring src, rebuilt in the same commit and verified by dist-mirror tests
  - `packages/core/test/`: test code exercised by its own assertions and standard verification
  - `packages/dsh-workloom/test/`: test code exercised by its own assertions and standard verification
  - `packages/core/resources/`: workflow and skill text assets with no executable lines, pinned by contract-asset and skills tests
  - `README.md`: documentation with no executable lines, checked by SR20 and C8
  - `README.en.md`: documentation with no executable lines, checked by SR21 and C8
  - `CHANGELOG.md`: documentation with no executable lines, checked by SR22 and C8
- Pattern semantics: a trailing `/` prefix-matches a whole directory subtree, an exact path without globs matches one file, a single `*` is anchored within its own path segment (never crosses `/`), and a `**` segment crosses directory levels (zero or more levels mid-pattern, any remaining path at the tail).
- Raw outputs:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh-workloom.info`
  - `coverage/diff-coverage.json`
  - `coverage/check.log`

## Traceability

| AC | Static review | Runtime cases |
| --- | --- | --- |
| AC1 | SR1, SR2, SR3, SR6, SR9 | C1, C7 |
| AC2 | SR1, SR2, SR9 | C2, C6, C7 |
| AC3 | SR2, SR9 | C3 |
| AC4 | SR4, SR5, SR11, SR15 | C5 |
| AC5 | SR2, SR6, SR8, SR9, SR13 | C4, C7 |
| AC6 | SR7, SR12, SR14, SR15, SR16, SR17, SR18, SR19, SR20, SR21, SR22 | C7, C8 |
| AC7 | SR1, SR2, SR4, SR5, SR8 | C9, C10 |




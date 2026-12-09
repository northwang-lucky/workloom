# 任务删除工具与归档约束实施计划

## Design decisions

- 删除编排放入新 `task/delete.ts`，物理目录删除放入 `storage/delete.ts`。单删复用批量内部实现，确保条件与错误一致。
- taskPath 只接受相对 `.workloom` 的规范 `tasks/` 路径。首段必须 tasks，第二段不得 archive；拒绝裸 ID、绝对路径、反斜杠、`.`、`..` 和不存在目录。父 children 与会话指针都用同一规范路径精确匹配。
- 可删条件同时要求原始 status=planning、兼容读 stage 为 aligning/planning、无 children、无关联 worktree。branch-only 可删目录并保留分支；worktree_path 非空或 git 注册路径/分支命中时拒绝。gitWorktreeList 查询错误一律 fail loud。
- 批量先检查重复路径和批内父子关系，再逐项检查状态。父子关系按 `plan.parent === other.taskRelPath` 判定，两种输入顺序返回同一批内冲突。所有异步读取集中在预校验阶段，目录删除、父写回和指针清理阶段不再插入 await。
- 同父多个子任务同批删除时，写盘阶段重新读取父记录，一次过滤本批实际删除的全部子路径后写回一次，避免快照覆盖。预校验失败零删除、零父写、零指针变化。
- 编排返回 `[Error|null, ExecuteBatchDeleteTasksResult|null]`。结果含 `deleted: Array<{index, taskPath}>` 和 `failures: Array<{index, taskPath, reason, directoryDeleted}>`。运行时失败停止后续项；未执行项进入 failures，reason 标为 not attempted。目录已删但父写回或指针清理失败时 directoryDeleted=true，不伪报完整成功或回滚。
- 删除权限沿用 archive，不新增主会话限制。schema 不提供 force/reason；不使用宿主不支持的 minItems，非空由 core 校验。
- 归档新增 `parent-archive-forbidden` 硬守卫，挂全部 13 条归档边，不加入 force 白名单。父级联不调用子任务归档入口。
- CHANGELOG 在已发布版本前新建 `## [Unreleased]` 和 `### Added`，不新建版本号、不改包版本。

## Steps

#### 步骤 1 实现单删与批量删除编排

- Covers: AC1, AC2, AC3, AC5
- Target: 新文件 `packages/core/src/task/storage/delete.ts` 的 `removeTaskDirectory`；新文件 `packages/core/src/task/delete.ts` 的 `DeletePlan`、`ExecuteDeleteTaskParams`、`ExecuteBatchDeleteTaskParams`、`ExecuteBatchDeleteTasksResult`、`buildDeletePlans`、`executeDeleteTask`、`executeBatchDeleteTasks`；`packages/core/src/task/storage/index.ts` 的物理删除出口；新文件 `packages/core/test/task-delete.test.ts`。
- Edit:
  ```text
  Input: requireTaskRelPath、insideWorkloom、isArchivePath、TaskRecord、toTaskView、writeTaskRecord、clearPointersToTask、gitWorktreeList。
  Output: 单删和批量删除共用计划与结果形状；合法删除同步维护父 children 和目标指针；所有运行错误如实归因。
  Preconditions: PRD 已确认，调研报告已列入 implement/check 上下文。
  Procedure: 空数组直接拒绝；先规范校验 tasks 路径并用 existsSync(insideWorkloom(...)) 确认目录存在；批级去重和父子冲突先于逐项 children 检查；逐项检查原始 planning、stage aligning/planning、无 children、父引用完整；gitWorktreeList err 带索引拒绝，path/branch 命中拒绝，branch-only 放行；全部 await 结束后同步执行删除、按父重读并一次过滤实际删除子路径、写回一次、清成功项指针；单删复用同一实现。测试覆盖空批次、缺失/越界/归档路径、in_progress/completed/archived、含子、worktree、git 查询失败、branch-only、父缺失/引用异常、两种父子顺序、重复路径、合法批量、兄弟子同批、指针精确清理、运行时 deleted/failures/directoryDeleted 与未执行项。
  Failure: 批量预校验错误带 taskPaths[index]，单删错误带 taskPath 与 ERR_PREFIX.taskTool 前缀，两者均返回英文 err 且零副作用；运行时结果 err=null，deleted/failures 反映真实状态，后续未执行项 reason=not attempted；不得删除 Git 分支或归档区。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/task-delete.test.ts test/active-task.test.ts test/task-store.test.ts`，预期退出码 0。

#### 步骤 2 增加子任务归档硬守卫并迁移旧夹具

- Covers: AC4
- Target: `packages/core/src/task/state/transitions.ts` 的 `GUARD_KEYS`、`TRANSITIONS`；`packages/core/src/task/state/guards.ts` 的 `guardParentArchiveForbidden`、`GUARDS`；`packages/core/test/state-machine.test.ts` 的迁移表与硬守卫测试；`packages/core/test/task-ops.test.ts:1226-1308` 的父级联夹具和 archive 测试。
- Edit:
  ```text
  Input: 全部 13 条 to=archived 边、TaskView.parent、evaluateTransition force 分流、只读 FORCEABLE_GUARD_GATES 和父级联实现。
  Output: parent 非空任务从任何阶段直接归档都被拒，force 无效；旧“已归档子跳过”场景改用物理夹具，不再调用新禁令禁止的入口。
  Preconditions: 无新增运行时依赖。
  Procedure: 新增 parent-archive-forbidden 与 guardParentArchiveForbidden；parent===null 放行，否则提示父级联；加入全部归档边且不加入 force 白名单；把 task-ops.test.ts:1254-1263 的直接 archive childB 改为物理夹具：从 ../src/task/storage/index.ts 引入 moveTaskToArchive、writeTaskRecordToDir、archiveRelPathOf，用 archiveRelPathOf(childB.name, now) 计算目标并写入已归档记录，保留后续跳过与按名回退断言；测试覆盖全边、force、aligning 子任务零移动、completed-not-archived 和父级联。
  Failure: 任一归档边漏挂、守卫可 force 或旧夹具仍直接归档子任务时测试失败；拒绝先于 worktree 清理和目录移动。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/state-machine.test.ts test/task-ops.test.ts test/subtask-contract.test.ts`，预期退出码 0。

#### 步骤 3 注册 core 与插件删除工具并更新 archive 说明

- Covers: AC1, AC2, AC5, AC6
- Target: `packages/core/src/index.ts` 导出 `executeDeleteTask`、`executeBatchDeleteTasks` 及三个参数/结果类型；`packages/core/src/injection/surface.ts` 的 `TOOL_NAMES`、`TOOL_DESCRIPTIONS.taskDelete/taskBatchDelete/taskArchive`、`TOOL_SNIPPETS.taskDelete/taskBatchDelete/taskArchive`、`PARAM_DESCRIPTIONS.taskPaths` 与 `:27` 计数注释；`packages/dsh-workloom/src/tooling/tasks.ts` 的 `registerTaskTools`、`deleteTaskTool`、`batchDeleteTaskTool` 与 `:6,42` 计数注释；`packages/core/test/surface.test.ts`；`packages/dsh-workloom/test/tasks.test.ts`。
- Edit:
  ```text
  Input: 步骤 1 编排、archive 注册范式和 surface 四表。
  Output: 两个删除工具可用；archive 描述/snippet 明确子任务只能随父级联且 force 不可绕过；插件结果与 core 同形。
  Preconditions: 步骤 1 和步骤 2 测试通过。
  Procedure: core 导出函数与类型；surface 增加删除工具并更新 taskArchive；插件单删 required=[taskPath]，批量 required=[taskPaths]、items=string，根 additionalProperties=false，不写 minItems/force/reason；output 用开放对象+renderTask，isConcurrencySafe=true；执行时透传参数，err 非空 throw，否则返回相同 deleted/failures；新工具追加在现有注册后，保持 registered[0]=create；计数注释按实际数量订正；surface/插件测试覆盖新句、schema、执行与部分失败回执。
  Failure: 任一 surface 键缺失、archive 仍暗示 force 可归档子任务、参数回退活跃任务或插件吞 err 时测试失败；core 始终重新校验。
  ```
- Verify: 先运行 `pnpm --dir packages/core build`，再运行 `node --test packages/core/test/surface.test.ts packages/core/test/task-delete.test.ts` 和 `cd packages/dsh-workloom && node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 4 同步归档指引和中英文文档

- Covers: AC6
- Target: `packages/core/resources/workflow/workflow.md` 的 1.4、3.1 与 norms；`workflow-light.md` 的 3.1；`workloom-finish/SKILL.md` 的归档步骤；`README.md` 的第三阶段和任务拆分段；`README.en.md` 的对应段；`CHANGELOG.md:5` 的首个已发布条目前（H1 与说明之后）新建 Unreleased；`packages/core/test/contract-asset.test.ts`、`packages/core/test/subtask-contract.test.ts`、`packages/dsh-workloom/test/skills.test.ts`。
- Edit:
  ```text
  Input: 研究报告列出的归档、任务拆分、finish 与 README 消费者。
  Output: 运行资源全部用英文说明删除/归档限制；README.md 中文与 README.en.md 英文同步；CHANGELOG 记录两个删除工具、永久不可恢复和子任务归档硬守卫。
  Preconditions: 步骤 3 行为已固定，core dist 已重建。
  Procedure: 更新标准/轻量 workflow 与 finish；README 补未开始永久删除、无恢复/force、父含子不删和子任务父级联归档；contract/subtask/skills 测试钉住新句并保留原门禁；否定断言使用完整结构，不做裸词缺席；不改 states、步骤集合或协议版本。
  Failure: 任一资源仍暗示子任务可 force 归档，或删除被描述为归档/可恢复时，完整结构契约断言失败。
  ```
- Verify: 先运行 `pnpm --dir packages/core build`，再运行 `node --test packages/core/test/contract-asset.test.ts packages/core/test/subtask-contract.test.ts packages/core/test/surface.test.ts` 和 `cd packages/dsh-workloom && node --test test/tasks.test.ts test/skills.test.ts`，预期均以退出码 0 结束。

#### 步骤 5 全量验证并同步构建产物

- Covers: AC7
- Target: 根 `package.json` 的 lint/typecheck/build 脚本；`packages/core/test/dist-mirror.test.ts`、`packages/core/test/dist-dts.test.ts`、`packages/dsh-workloom/test/dist-mirror.test.ts`；两个包的 dist 生成目录。
- Edit:
  ```text
  Input: 步骤 1 至步骤 4 的全部改动。
  Output: task/delete 与 storage/delete 的 js/d.ts 存在；双包 dist 镜像一致；标准验证通过；dist 与源码进入同一交付清单，由主会话提交。
  Preconditions: 定向测试全部通过，无仍在写入的 executor。
  Procedure: 每次 src 改动后先 pnpm -r build，再运行 lint、typecheck 和双包全量测试；ls 检查新产物，dist-mirror 检查双向差集；git status --short 与 git diff --name-only 共同核对只含本任务文件。
  Failure: 任一命令非零、产物缺失/残留或任务外改动即停止交付。
  ```
- Verify: 根目录执行 `pnpm -r build && pnpm lint && pnpm -r typecheck && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test && ls packages/core/dist/task/delete.js packages/core/dist/task/delete.d.ts packages/core/dist/task/storage/delete.js packages/core/dist/task/storage/delete.d.ts`，预期退出码 0；`git status --short` 与 `git diff --name-only` 预期只含本任务交付文件。

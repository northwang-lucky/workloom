# 批量修改任务工具实施计划

## Design decisions

- `updates` 每项采用平铺结构：`taskPath` 加六个可选资料字段。至少提供一个资料字段；空资料项与任何额外字段都在 core 拒绝。
- 新增独立 `task/batch-update.ts`。路径先规范化再判归档和去重；只拒绝实际 `tasks/archive/` 区域，不误伤名称含 archive 的普通任务。`normalizeActiveTaskPath` 与 `validateUpdateEntry` 均为模块私有，测试只经公开入口覆盖。
- 活跃区中的 planning、in_progress、completed 原始状态都可修改资料。旧 completed 记录即使缺 stage 也按活跃路径处理；真正位于归档区的任务始终只读。
- 预校验阶段保留每项完整 TaskRecord，写入时只在该完整对象上覆盖声明字段，禁止用六字段另造记录。归一化新增默认键沿用既有读时语义，验收按字段值不变判断。
- 预校验失败整批零写入。运行时异常以 `[null, { updated, failures }]` 返回，不承诺跨文件回滚。updated 每项为 `{ taskRelPath, task: TaskView }`，failures 含 index/message。
- 权限与 create/autonomy 一致，不新增主会话限制。工具不调用 hooks 或活跃指针写口；title 只改 task.json，不同步 prd.md H1。新增运行资源与错误文案全部使用英文。

## Steps

#### 步骤 1 实现受限批量更新与整批预校验

- Covers: AC1, AC2, AC3
- Target: 新文件 `packages/core/src/task/batch-update.ts` 的 `BatchUpdateEntry`、`ExecuteBatchUpdateTasksParams`、`ExecuteBatchUpdateTasksResult`、`executeBatchUpdateTasks`、私有 `normalizeActiveTaskPath`、私有 `validateUpdateEntry`；`packages/core/src/task/storage/index.ts` 的 `requireTaskRecord`、`writeTaskRecord`、`TaskPriority` 入口；`packages/core/src/task/state/index.ts` 的 `isArchivePath`、`toTaskView` 入口；`packages/core/src/workspace/locate.js` 的 `insideWorkloom`；新文件 `packages/core/test/batch-update.test.ts`。
- Edit:
  ```text
  Input: TaskRecord 六字段、Object.values(TaskPriority)、insideWorkloom、isArchivePath、toTaskView 和原子写口。
  Output: executeBatchUpdateTasks 返回 [Error|null, ExecuteBatchUpdateTasksResult|null]；结果含按输入顺序的 updated 与运行时 failures；预校验 err 带 updates[index]。
  Preconditions: PRD 已确认，调研报告已列入 implement/check 上下文。
  Procedure: updates 必须是非空数组，否则返回 ERR_PREFIX.taskTool 前缀错误；逐项执行白名单、至少一个资料字段、title 非空、priority 枚举和字符串校验；规范化路径后排除实际归档区并检测重复；requireTaskRecord 读取并保留每项完整记录，原始 status 只许 planning/in_progress/completed；全部通过后在该完整对象上覆盖声明字段并逐个 writeTaskRecord，再经 toTaskView 生成 updated；运行失败停止后续项并返回 [null,{updated,failures}]。测试覆盖归档 ./、//、.. 别名拒绝、archive 名称普通任务放行、无 stage 的活跃 completed 可改、空 updates/空资料项/禁止字段、预校验前后全文一致；两项中第二项目录只读时 updated 仅第一项、failures index=1、第一项保留且不回滚；新测试设置隔离 HOME/TMPDIR，权限夹具在 finally 恢复 0o755，避免泄漏全局配置和临时目录权限。
  Failure: 任一预校验问题在首次写入前返回带 updates[index] 的英文 err；归档别名、重复路径和生命周期字段不得进入写段；运行时错误用英文且不得伪报回滚。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/batch-update.test.ts test/task-store.test.ts test/task-ops.test.ts`，预期退出码 0。

#### 步骤 2 注册 core 与插件工具契约

- Covers: AC1, AC2, AC4
- Target: `packages/core/src/index.ts` 的批量更新导出；`packages/core/src/injection/surface.ts` 的 `TOOL_NAMES`、`TOOL_DESCRIPTIONS`、`TOOL_SNIPPETS`、`PARAM_DESCRIPTIONS` 与 `:27` 计数注释；`packages/dsh-workloom/src/tooling/tasks.ts` 的 `registerTaskTools`、`batchUpdateTaskTool` 与 `:6,42` 计数注释；`packages/core/test/surface.test.ts`；`packages/dsh-workloom/test/tasks.test.ts`。
- Edit:
  ```text
  Input: 步骤 1 公开入口、surface 四表、插件 create schema 和 output/render 注册范式。
  Output: workloom_task_batch_update 可用；core 导出函数和参数/结果类型；surface 四表与数量注释同步；插件注册不破坏既有 create 顺序。
  Preconditions: 步骤 1 测试通过。
  Procedure: TOOL_NAMES/TOOL_DESCRIPTIONS/TOOL_SNIPPETS 各加 taskBatchUpdate；PARAM_DESCRIPTIONS 增加 updates、assignee、notes、scope 及所需描述；英文说明包含 six allowed fields、pre-validated batch、title does not update prd.md H1、read-only archive；插件根 required=[updates]，元素 required=[taskPath]，items.properties 只列 taskPath+六字段，两层 additionalProperties=false；注册包含 output.schema 开放对象、render=renderTask、isConcurrencySafe=()=>true；新工具追加在现有任务工具之后，保持 registered[0]=create；执行函数透传 updates，err 非空时 throw err，否则返回结果。
  Failure: schema 只作提示，core 不得依赖它；任一表缺键、snippet 不齐、注册顺序挤占 create 或插件吞 err/字段时测试失败。
  ```
- Verify: 先在仓库根运行 `pnpm --dir packages/core build`，再运行 `node --test packages/core/test/surface.test.ts packages/core/test/batch-update.test.ts` 和 `cd packages/dsh-workloom && node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 3 同步中英文说明和变更记录

- Covers: AC4
- Target: `README.md:277-279` 的任务拆分之后新增 `### 任务资料维护`；`README.en.md:276-278` 的 Task splitting 之后新增 `### Task metadata maintenance`；`CHANGELOG.md:3` 说明之后的既有 `## [Unreleased]` / `### Added` 下新增条目，段缺失时才在首个已发布版本前新建；`packages/core/test/contract-asset.test.ts`、`packages/dsh-workloom/test/tasks.test.ts` 的文档与英文描述断言。
- Edit:
  ```text
  Input: PRD 的六字段、活跃区状态边界、整批预校验和 title/PRD 不联动决定；PRD 明确要求本任务更新 CHANGELOG。
  Output: 中文 README 与英文 README 各新增同义小节；CHANGELOG 记录批量修改工具；测试机械检查正向关键句。
  Preconditions: 步骤 2 行为已固定，core dist 已重建。
  Procedure: 两份 README 列出六字段、禁止生命周期字段、归档只读、失败零写入和 title 只改任务记录；CHANGELOG 不修改已发布 1.1.2 内容；contract-asset 读取两份 README 做分语言正向断言；插件测试按英文关键句核对描述。否定式检查只许完整结构，不做裸词缺席。
  Failure: 任一语言缺少字段限制、归档边界或失败语义时，文档契约测试失败。
  ```
- Verify: 先运行 `pnpm --dir packages/core build`，再运行 `node --test packages/core/test/contract-asset.test.ts packages/core/test/surface.test.ts` 和 `cd packages/dsh-workloom && node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 4 全量验证并同步构建产物

- Covers: AC5
- Target: 根 `package.json` 的 lint/typecheck/build 脚本；`packages/core/test/dist-mirror.test.ts`、`packages/core/test/dist-dts.test.ts`、`packages/dsh-workloom/test/dist-mirror.test.ts`；两个包的 dist 生成目录。
- Edit:
  ```text
  Input: 步骤 1 至步骤 3 的全部改动。
  Output: 新 batch-update 的 js/d.ts 进入 core dist，双包镜像相等，所有标准验证通过；dist 与源码进入同一交付清单，由主会话提交。
  Preconditions: 定向测试全部通过，无仍在写入的 executor。
  Procedure: 每次 src 改动后先 pnpm -r build，再运行 lint、typecheck 和双包全量测试；用 ls 检查新 js/d.ts，用 dist-mirror 检查双向差集；git status --porcelain 与 git diff --name-only 共同核对新文件和修改文件，只允许本任务文件。
  Failure: 任一命令非零、产物缺失/残留或任务外改动即停止交付。
  ```
- Verify: 根目录执行 `pnpm -r build && pnpm lint && pnpm -r typecheck && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test && ls packages/core/dist/task/batch-update.js packages/core/dist/task/batch-update.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts`，预期退出码 0；`git status --porcelain` 与 `git diff --name-only` 预期只含本任务交付文件。

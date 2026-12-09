# 批量创建任务工具实施计划

## Design decisions

- 将单任务创建拆成“解析并校验”与“写入已校验计划”两段。单任务和批量创建共用 `prepareTaskCreation` / `writePreparedTask`，批量不得复制 slug、parent、package 或值域规则。
- `createTasks` 只取一次 `now`，通过 `PrepareTaskCreationParams` 对象传给每项 prepare。目录、taskRelPath、预留路径和 createdAt 都从同一 now 派生。预留 slug/路径集合在首次写入前发现批内冲突。parent 必须引用调用前已存在的任务，不支持批内互为父子。
- 批量编排直接走存储层，不调用 `setActiveTask`，顶层任务也不改变活跃任务。权限与单任务创建一致，不新增主会话限制。
- 所有归一和预校验失败统一包装为 `tasks[index]: <原错误>`，返回 `[err, null]`，不写目录、不执行 hooks、不改指针。插件把 err 交宿主抛错通道。运行时写入异常返回已完成 results 与带索引 failures，不伪报回滚；单任务入口仍把失败作为错误。
- 不设置批次数量上限。schema 只使用宿主子集内的 type/properties/required/items/enum/additionalProperties 和 description 注解，不用 minItems；非空数组与项类型由 core 强制校验。

## Steps

#### 步骤 1 抽取单任务创建计划并实现批量存储

- Covers: AC1, AC2, AC3
- Target: `packages/core/src/task/storage/create.ts` 的 `PrepareTaskCreationParams`、`PreparedTaskCreation`、`prepareTaskCreation`、`writePreparedTask`、`createTask`；新文件 `packages/core/src/task/storage/create-batch.ts` 的 `BatchCreateFailure`、`BatchCreateTasksResult`、`batchItemError`、`createTasks`；`packages/core/src/task/storage/index.ts` 的存储出口；新文件 `packages/core/test/batch-create.test.ts`。
- Edit:
  ```text
  Input: createTaskInternal:377-460 当前的 slug/parent/now/值域/目录/package 校验、记录组装、写文件、父子联动和 hooks。
  Output: 单任务与批量共用校验和写入；createTasks 先形成全部计划，再按输入顺序执行；固定 now 和预留集合让跨零点批内冲突也可判定。
  Preconditions: PRD 已确认，调研报告已列入 implement/check 上下文。
  Procedure: createTasks 入口只取一次 now；prepareTaskCreation 接收包含 params、now、reservedSlugs、reservedPaths 的对象，复用现有全部校验并返回规范参数、slug、parentRelPath、taskRelPath、taskDir、task；单任务 createTask 也取一次 now 并走同一 prepare；writePreparedTask 只负责目录、骨架、父 children 和 hooks；createTasks 全部 prepare 成功后才逐项 write，运行时失败记录 index/message 并停止后续项；测试逐项覆盖空批次、非法 package、非法 slug、批内同 slug、派生 slug 撞显式 slug、同派生路径、现有目录、非法 parent、零 hooks、零指针变化、无临时文件、运行时 results+失败 index。
  Failure: 任一预校验失败返回带 tasks[index] 的 err，零写入、零 hooks、零指针变化；createTasks 不含任何会话指针写口；运行时不回滚已完成项，不留半写入 task.json。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/task-store.test.ts test/task-ops.test.ts test/batch-create.test.ts`，预期退出码 0，单任务既有测试不回归。

#### 步骤 2 增加 core 批量编排和插件工具

- Covers: AC1, AC2, AC3, AC4
- Target: `packages/core/src/task/task-ops.ts` 的 `normalizeCreateTaskParams`、`executeCreateInternal`、`resolveCreateMode`、`resolveCreateAutonomy`；新文件 `packages/core/src/task/batch-create.ts` 的 `executeBatchCreateTasks`、`ExecuteBatchCreateTasksParams`、`ExecuteBatchCreateTasksResult`；`packages/core/src/index.ts` 的公共导出；`packages/core/src/injection/surface.ts` 的四张表与 `:27` 计数注释；`packages/dsh-workloom/src/tooling/tasks.ts` 的 `registerTaskTools`、`batchCreateTaskTool`、`:6,42` 计数注释；`packages/dsh-workloom/test/tasks.test.ts` 的 schema、执行与 `setupCreateTool` 测试。
- Edit:
  ```text
  Input: executeCreateInternal 的参数归一和 nextStepNote；createTasks；surface 四表；create schema 八字段；test/tasks.test.ts:49-56 的 registered[0] 消费者。
  Output: workloom_task_batch_create 可用；executeBatchCreateTasks(cwd, params) 不含 contextKey；结果为 { results: Array<{taskRelPath, task, nextStepNote}>, failures: Array<{index, message}> }；既有 create 注册顺序不变。
  Preconditions: 步骤 1 测试通过。
  Procedure: task-ops.ts 导出 normalizeCreateTaskParams 供 batch-create.ts 同子包直引，executeCreateInternal 也复用；批量入口先检查非空数组和项对象，再逐项归一，任一错误包装 tasks[index] 并返回 [err,null]；全部归一后才调 createTasks，按 mode 复用 TASK_CREATE_NOTE/TASK_CREATE_LIGHT_NOTE；core index 导出函数和参数/结果类型；surface 新键写明整批预校验、parent 已存在、活跃任务不变；插件新注册追加在现有任务工具之后，保持 registered[0]=create；items 为 object，properties 复刻 title/package/slug/priority/description/parent/mode/autonomy 八字段，复用 PARAM_DESCRIPTIONS、MODES、AUTONOMY，required=[title,package]，additionalProperties=false，顶层 required=[tasks]；计数注释按新实际数量订正；测试增加已有活跃会话成功创建两个顶层任务前后 resolveActiveTask 完全一致，并保留失败零指针、schema、hooks、部分失败回执断言。
  Failure: 归一/项类型/额外字段错误均保留 tasks[index]，插件抛 err 且不吞字段；预校验失败不得进入写入段；新工具不得插在 create 前。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/batch-create.test.ts test/surface.test.ts`，再在 `packages/dsh-workloom` 运行 `node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 3 同步工作流和中英文文档

- Covers: AC4
- Target: `packages/core/resources/workflow/workflow.md:72` 的规模拆分段；`README.md`、`README.en.md` 的任务拆分段；`CHANGELOG.md:1-13` 的新 Unreleased 段；`packages/core/test/contract-asset.test.ts`、`packages/core/test/subtask-contract.test.ts`、`packages/dsh-workloom/test/tasks.test.ts` 的文档/schema 断言。
- Edit:
  ```text
  Input: 研究报告中的 workflow、README、CHANGELOG、计数措辞和逐字 pin 消费者清单。
  Output: 文档说明批量创建用于已确认子任务集合、整批预校验、parent 必须已存在和活跃任务不变；CHANGELOG 新建 Unreleased Added。
  Preconditions: 步骤 2 的工具行为与 schema 已固定。
  Procedure: workflow 只允许在用户确认拆分后选择逐个或批量创建，保留 parent 与完整生命周期语义；中英文 README 增加相同说明；在 CHANGELOG 已发布 1.1.2 前新建 ## [Unreleased] + ### Added，只加本工具条目；contract/subtask 测试钉住新入口且保留原约束；插件测试检查描述和完整数组 schema；不调整 states、步骤集合或协议版本。
  Failure: 旧“只能逐个创建”表述残留、任一文档缺少失败/指针规则或条目写入已发布版本时，契约测试失败。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/contract-asset.test.ts test/subtask-contract.test.ts test/surface.test.ts`，再在 `packages/dsh-workloom` 运行 `node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 4 全量验证并同步构建产物

- Covers: AC5
- Target: 根 `package.json` 的 lint/typecheck/build 脚本；`packages/core/test/dist-mirror.test.ts`、`packages/core/test/dist-dts.test.ts`、`packages/dsh-workloom/test/dist-mirror.test.ts`；两个包的 dist 生成目录。
- Edit:
  ```text
  Input: 步骤 1 至步骤 3 的全部源码、资源、文档和测试改动。
  Output: 双包 dist 与 src 镜像一致，batch-create 的 js/d.ts 与插件 tasks.d.ts 存在；dist 和源码进入同一交付清单，由主会话提交，执行器不提交。
  Preconditions: 定向测试全部通过，无仍在写入的 executor。
  Procedure: 运行 pnpm lint、pnpm -r typecheck、pnpm -r build 和双包全量测试；用 ls 检查生成 js/d.ts，用 dist-mirror 检查双向差集；git diff --name-only 只允许本任务源码、资源、文档、测试和双包 dist。
  Failure: 任一命令非零、产物缺失/残留或 diff 出现任务外文件即停止交付。
  ```
- Verify: 根目录执行 `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test && ls packages/core/dist/task/batch-create.js packages/core/dist/task/batch-create.d.ts packages/dsh-workloom/dist/tooling/tasks.d.ts`，预期退出码 0；`git diff --name-only` 预期只含本任务交付文件。

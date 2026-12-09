# 新增批量创建任务工具

## Context

当前只有 `workloom_task_create` 单任务创建工具。需要一次准备多个任务时，调用方必须重复调用，并逐条处理参数错误。多个顶层任务连续创建还会反复切换会话活跃任务，干扰当前工作现场。本任务提供可预测的批量创建能力。

## Goal

新增 `workloom_task_batch_create`，让调用方用一组单任务创建参数一次创建多个 planning 任务。工具在写入前完成整批校验，任一输入非法时不创建任何任务。成功后返回全部任务结果，并保持当前会话的活跃任务不变。

## Scope

- 在 core 增加批量创建编排与必要的预校验复用机制。
- 在 dsh-workloom 注册工具、schema、描述和结果投影。
- 覆盖空批次、非法参数、批内重复、现有任务冲突、父子任务和活跃任务保护测试。
- 更新相关工具说明、README、CHANGELOG、测试和 dist。
- 不增加批量启动、批量确认或批量归档能力。
- 不改变单任务创建的字段、hooks 和默认模式语义。

## Assumptions, Constraints and Dependencies

- 批次必须是非空数组，每项复用 `ExecuteCreateTaskParams` 的字段与默认值。
- 整批预校验只保证执行前输入均合法；运行时的文件系统异常按实际结果报告，不承诺跨目录事务回滚。
- 每项创建仍执行现有单任务 hooks 和任务骨架生成逻辑。
- 任务自治度为 `semi`，但当前实现环境若尚未加载新 semi 语义，以实际工具版本为准，不改变本任务已确认的需求。

## Requirements

- R1：注册 `workloom_task_batch_create`，接收非空 `tasks` 数组，每项支持单任务创建已有的 title、package、slug、priority、description、parent、mode、autonomy 字段。
- R2：执行前校验全部项目，包括字段合法性、package/parent 存在性、slug 合法性、批内 slug 或派生路径冲突，以及与现有任务目录冲突。
- R3：任一项目预校验失败时，整批零写入，不创建任务、不执行 hooks、不改变活跃任务，并返回包含项目索引的可判定错误。
- R4：全部校验通过后按输入顺序创建任务，每项复用单任务创建行为并返回 `taskRelPath`、task 和下一步指引。
- R5：批量创建不得改变任何会话原有活跃任务，包括全部项目为顶层任务时。
- R6：工具描述、schema、README 中英文和运行时指引必须准确说明批量参数、整批预校验和活跃任务不变规则。
- R7：相关测试、lint、typecheck、构建和 dist 同步必须完成。

## Acceptance Criteria

- AC1（覆盖 R1、R4）：传入两个合法顶层任务后，两项均按输入顺序创建，骨架、字段和 hooks 行为与单独创建一致。验证方法：运行 core 批量创建测试和插件工具执行测试。
- AC2（覆盖 R2、R3）：分别传入空批次、非法 package、非法 slug、批内重复 slug、现有目录冲突和非法 parent，均返回带项目索引的错误，任务目录和 hooks 计数保持原样。验证方法：运行预校验失败测试。
- AC3（覆盖 R5）：在已有活跃任务的会话中批量创建顶层任务，创建前后活跃任务指针完全一致。验证方法：读取会话指针并运行断言。
- AC4（覆盖 R6）：工具 schema 包含全部单任务字段，说明包含整批预校验和活跃任务不变规则，README 中英文一致。验证方法：运行 surface、插件 schema 与文档契约测试。
- AC5（覆盖 R7）：全部标准验证通过且构建产物同步。验证方法：执行 `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 和双包测试，均以退出码 0 结束。

## Edge Cases and Failure Paths

- 空数组、非数组和非对象项目直接拒绝。
- title 派生 slug 与另一项显式 slug 冲突时，同样按批内冲突拒绝。
- 子任务项目不抢活跃任务；顶层项目也不得抢活跃任务。
- 运行时创建中途发生 I/O 错误时，返回已完成项目和失败项目索引；不得伪报整批回滚。
- 任一失败不得产生临时文件残留或半写入 task.json。

## Risks and Open Questions

- 无未决问题。主要风险是单任务创建的内部校验与批量预校验形成两套规则；实现时应复用同一校验机制，并用批内冲突测试补足单任务入口未覆盖的场景。

## Alignment Decisions

- 采用整批预校验，任一输入失败则零写入；运行时 I/O 异常不做不可靠的跨目录回滚。
- 批量创建保持当前活跃任务，避免输入顺序改变用户工作现场。
- 每项复用单任务创建参数与 hooks，避免批量入口形成另一套任务格式。
- 本任务不涉及前端 UI，不需要 UI Design 小节或 test-first 特殊流程。

## References

- `packages/core/src/task/task-ops.ts`：单任务创建编排与会话指针规则。
- `packages/core/src/task/storage/create.ts`：创建参数、slug、父任务和目录校验。
- `packages/dsh-workloom/src/tooling/tasks.ts`：工具注册与 schema 投影。
- `.workloom/spec/repo/code-style/index.md`：编码、消费者红绿清单和验证规范。
- `.workloom/spec/repo/deployment/index.md`：dist 同步规范。

## Notes

本任务由 semi 调整需求拆分而来，独立交付，不修改 semi 确认状态机。

# 新增批量修改任务工具

## Context

当前任务资料只能在创建时设置，后续缺少通用修改入口，更没有批量修改能力。若直接开放 task.json 全字段写入，会绕过状态机、自治度切换留痕和确认记录规则。本任务需要为资料维护提供受限的批量修改工具。

## Goal

新增 `workloom_task_batch_update`，按任务路径批量修改允许的资料字段。工具在写入前校验整个批次，任一项目失败时不修改任何任务。生命周期和关系字段继续由专用工具与状态机管理。

## Scope

- 在 core 增加受限资料字段更新、批量编排和整批预校验。
- 在 dsh-workloom 注册工具、schema、描述和结果投影。
- 覆盖允许字段、禁止字段、重复任务、缺失任务、归档任务和零写入测试。
- 更新工具说明、README 中英文、CHANGELOG、测试和 dist。
- 不提供单任务修改工具，不支持批量修改状态、阶段、自治度、模式、父子关系或确认记录。

## Assumptions, Constraints and Dependencies

- 批次为非空数组，每项包含 `taskPath` 和至少一个待修改资料字段。
- 允许字段固定为 title、description、priority、assignee、notes、scope。
- 活跃区中的 planning、in_progress 和 completed-not-archived 任务可以修改资料；归档目录保持只读。
- 整批预校验保证输入错误零写入；运行时文件系统异常按实际写入结果报告，不承诺跨文件事务回滚。
- 修改资料不改变任务名称、slug、路径、活跃指针或任何工作流凭据。

## Requirements

- R1：注册 `workloom_task_batch_update`，接收非空 `updates` 数组，每项以 `taskPath` 定位任务并携带至少一个允许字段。
- R2：仅允许 title、description、priority、assignee、notes、scope；出现其他字段时必须拒绝整个项目。
- R3：title 必须为非空字符串，priority 必须为 P0/P1/P2/P3，其余允许字段必须为字符串；所有字段沿用现有任务记录语义。
- R4：执行前校验全部任务存在、位于活跃区、路径合法且批次内不重复；任一失败时整批零写入并返回项目索引和原因。
- R5：校验通过后只修改声明字段，未传字段及所有生命周期、关系、hooks、确认和审计字段保持不变。
- R6：成功后按输入顺序返回更新后的任务视图；不得改变活跃任务或触发 start/archive/autonomy hooks。
- R7：工具说明、schema、README 中英文与测试必须一致表达允许字段和整批预校验规则。
- R8：相关测试、lint、typecheck、构建和 dist 同步必须完成。

## Acceptance Criteria

- AC1（覆盖 R1、R5、R6）：批量修改两个任务的合法资料字段后，仅声明字段变化，返回顺序与输入一致，其他记录和活跃指针不变。验证方法：运行 core 与插件批量修改执行测试。
- AC2（覆盖 R2、R3）：传入禁止字段、空 title、非法 priority、非字符串字段或未提供任何资料字段时，返回明确错误且所有 task.json 不变。验证方法：运行字段校验参数化测试。
- AC3（覆盖 R4）：批次中包含缺失路径、归档任务、越界路径或重复 taskPath 时，整批零写入且错误带项目索引。验证方法：运行整批预校验测试并比较修改前文件内容。
- AC4（覆盖 R7）：工具 schema 拒绝额外字段，说明和 README 中英文准确列出六个允许字段及生命周期限制。验证方法：运行 surface、插件 schema 与文档契约测试。
- AC5（覆盖 R8）：全部标准验证通过且构建产物同步。验证方法：执行 `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 和双包测试，均以退出码 0 结束。

## Edge Cases and Failure Paths

- 同一任务在批次中出现两次时直接拒绝，不依赖数组合并顺序。
- 只修改资料字段，即使调用方伪造 `stage`、`alignment` 或 `children` 也必须拒绝。
- 规范归档区路径不得通过 `./`、重复分隔符或 `..` 别名绕过；普通任务名称包含 `archive` 字样不受影响。
- 运行时写入中途失败时，返回已修改与失败项目；不得伪报整批回滚。
- completed-not-archived 任务只允许资料维护，不得借此重新启动或改变完成状态。

## Risks and Open Questions

- 无未决问题。主要风险是额外字段被薄适配层静默吞掉；core 和 schema 两层都必须执行允许字段校验，并用伪造生命周期字段测试证明拒绝。

## Alignment Decisions

- 批量修改只开放六个资料字段，生命周期字段继续走专用状态机入口。
- 采用整批预校验，任何输入问题都在首次写入前报告。
- 归档任务保持只读；completed-not-archived 仅允许资料维护。
- 本任务不涉及前端 UI，不需要 UI Design 小节或 test-first 特殊流程。

## References

- `packages/core/src/task/storage/records.ts`：任务字段与优先级类型。
- `packages/core/src/task/storage/read-write.ts`：任务记录读取和原子写入。
- `packages/core/src/task/task-ops.ts`：任务路径解析与生命周期边界。
- `packages/dsh-workloom/src/tooling/tasks.ts`：工具注册与 schema 投影。
- `.workloom/spec/repo/domain-module/index.md`：历史字段和写回边界。

## Notes

本任务由 semi 调整需求拆分而来，独立交付，不改变现有任务状态机。

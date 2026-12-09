# 新增任务删除工具与归档约束

## Context

当前可以通过归档保留已完成任务，但没有删除误建或未开始任务的入口。同时，通用归档入口仍可能直接归档带 parent 的子任务，绕过父任务级联归档和最终验收。本任务补齐受限删除能力，并封住子任务单独归档路径。

## Goal

新增 `workloom_task_delete` 与 `workloom_task_batch_delete`，只允许永久删除尚未开始的 planning 任务。删除后清理相关会话指针，并保持父子引用一致。归档工具新增硬校验，任何带 parent 的任务都不得直接归档，`force` 也不能绕过。

## Scope

- 在 core 增加单删、批量删除、删除条件校验、父任务子引用清理和会话指针清理。
- 在归档状态机或等价硬门禁中增加 parent 非空拒绝规则。
- 在 dsh-workloom 注册两个删除工具及其 schema、描述和结果投影。
- 更新归档工具说明、README 中英文、CHANGELOG、测试和 dist。
- 不提供 `force` 删除，不支持删除 in_progress、completed 或 archived 任务。
- 不删除 Git 分支或 worktree；存在关联 worktree 的异常任务拒绝删除并提示先完成生命周期清理。

## Assumptions, Constraints and Dependencies

- “未开始”指任务 status 为 planning，且主线 stage 为 aligning 或 planning。
- 含未删除子任务的父任务拒绝删除；删除带 parent 的未开始子任务时，同一操作中从父任务 children 移除对应路径。
- 批量删除采用整批预校验，任一项目失败时不删除任何任务、不修改父任务或会话指针。
- 运行时文件系统异常按实际结果报告，不承诺目录删除后的跨项目回滚。
- 删除只处理 `.workloom` 内经过路径安全校验的任务目录，归档区和其他目录不可作为目标。

## Requirements

- R1：注册 `workloom_task_delete`，接收显式 taskPath，只删除满足未开始条件且不含子任务、无关联 worktree 的任务。
- R2：注册 `workloom_task_batch_delete`，接收非空 taskPaths 数组，逐项应用与单删完全相同的规则，并拒绝重复路径。
- R3：删除带 parent 的合法子任务时，必须同步移除父任务 children 中的对应项；父任务不存在或引用异常时拒绝删除。
- R4：删除成功后清理所有指向该任务的会话活跃指针；未指向该任务的会话保持不变。
- R5：批量删除必须先校验全部路径、状态、父子关系、批内依赖和 worktree 条件；任一失败时整批零删除、零父任务修改、零指针变化，并返回项目索引。
- R6：归档任务时，只要当前任务 parent 非空就必须拒绝；该规则不可被 force 绕过，并提示通过父任务级联归档。
- R7：删除和归档工具说明、schema、README 中英文必须准确说明限制，不暗示支持回收站或恢复。
- R8：相关测试、lint、typecheck、构建和 dist 同步必须完成。

## Acceptance Criteria

- AC1（覆盖 R1、R4）：删除合法未开始任务后，任务目录消失，所有指向它的会话指针清除，其他任务和指针不变。验证方法：运行 core 单删与指针测试、插件工具执行测试。
- AC2（覆盖 R1、R2、R5）：分别删除 in_progress、completed、archived、含子任务、带 worktree、缺失或越界路径时均拒绝；批量中包含任一非法项时全部目录保持存在。验证方法：运行删除条件参数化测试和批量零写入测试。
- AC3（覆盖 R3）：删除合法子任务后，父任务 children 不再包含该路径；父任务缺失或引用异常时删除失败且子任务目录仍在。验证方法：运行父子引用一致性测试。
- AC4（覆盖 R6）：对 parent 非空任务调用归档，无论 force 与否都失败且目录未移动；普通父容器和顶层任务仍按既有规则归档。验证方法：运行 archive 状态机与 task-ops 测试。
- AC5（覆盖 R2、R5）：合法批量删除按输入返回结果，重复路径和批内父子同时删除等冲突在写入前拒绝。验证方法：运行批量删除编排测试。
- AC6（覆盖 R7）：两个删除工具和 archive 的说明与 README 中英文一致表达状态限制、永久删除和子任务归档禁令。验证方法：运行 surface、插件 schema 与文档契约测试。
- AC7（覆盖 R8）：全部标准验证通过且构建产物同步。验证方法：执行 `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 和双包测试，均以退出码 0 结束。

## Edge Cases and Failure Paths

- 空路径、空批次、重复路径、绝对路径和包含越界片段的路径必须拒绝。
- 批量同时包含父子任务时直接报告批内依赖冲突，不根据数组顺序决定是否成功。
- 删除当前活跃任务时清除指针；删除其他任务不得改变当前工作现场。
- 子任务直接归档在 aligning 阶段也必须拒绝，force 只保留其他既有可豁免门禁。
- 运行时删除中途失败时，报告已删除和未删除项目，不伪报恢复或整批回滚。

## Risks and Open Questions

- 无未决问题。删除涉及永久数据损失，必须通过路径白名单、状态限制、批内冲突预校验和目录仍存在断言降低风险。

## Alignment Decisions

- 删除仅允许未开始任务，不提供 force；需要保留或处理其他状态时继续使用现有生命周期工具。
- 子任务不得直接归档，只能随父任务级联归档，确保父任务完成最终验收。
- 批量操作先整批预校验；运行中异常如实报告，不承诺无法可靠实现的跨目录回滚。
- 删除合法子任务时同步维护父任务 children，避免产生悬空引用。
- 本任务不涉及前端 UI，不需要 UI Design 小节或 test-first 特殊流程。

## References

- `packages/core/src/task/storage/list-archive.ts`：任务列举和归档物理移动。
- `packages/core/src/task/state/pointers.ts`：活跃任务指针清理能力。
- `packages/core/src/task/task-ops.ts`：归档编排与 force 门禁。
- `packages/core/src/task/state/transitions.ts`：归档边与硬守卫挂载点。
- `packages/dsh-workloom/src/tooling/tasks.ts`：工具注册与 schema 投影。

## Notes

本任务由 semi 调整需求拆分而来，独立交付。删除工具和归档约束共享任务生命周期完整性检查，放在同一任务中验收。

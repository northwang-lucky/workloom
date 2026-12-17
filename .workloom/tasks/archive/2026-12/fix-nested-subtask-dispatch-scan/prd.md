# 修复嵌套子任务派发记录扫描

## Context

`scanDispatchRecords` 只扫描 `.workloom/tasks/` 下的顶层任务。真实项目包含 `tasks/<parent>/subtasks/<child>/task.json` 形式的嵌套子任务，子任务派发的 executor 无法通过 `childId` 反查到任务与角色。

T16 的 UI Designer 因此返回 `DESIGN_UNKNOWN_IDENTITY`，正式设计快照无法生成。问题位于 workloom 的派发记录扫描，与 OpenPencil 渲染无关。

## Goal

派发记录扫描覆盖顶层任务和任意层级子任务，并继续排除归档目录。嵌套子任务的 UI Designer 能正确解析身份，`workloom_design create` 可以进入正式快照生成流程。

## Scope

范围内：

- 修改 `packages/dsh-workloom/src/dispatch/dispatch-scan.ts` 的目录遍历。
- 保持顶层任务扫描、归档排除、坏 JSON 跳过和非对象记录跳过行为。
- 补充派发扫描与设计工具身份解析的回归测试。
- 按仓库规范重建并提交 `packages/dsh-workloom/dist/`。

范围外：

- 不修改 `workloom_design` 的角色权限表。
- 不允许主会话执行 `create`。
- 不修改 OpenPencil SDK、设计服务或 T16 设计内容。
- 不调整任务归档结构。

## Assumptions, Constraints and Dependencies

- 任务目录统一位于 `.workloom/tasks/`，子任务位于父任务的 `subtasks/` 下。
- `archive/` 目录及其内容继续排除。
- 扫描结果保持确定性顺序，不读取运行时缓存或私有目录。
- 修改 TypeScript 后必须通过 eslint、typecheck、测试和构建。

## Requirements

- R1: `scanDispatchRecords` 必须递归发现顶层任务和 `subtasks/` 下的嵌套任务派发记录。
- R2: 扫描必须继续排除 `archive/`，并保留坏 JSON、缺失字段和非对象条目的跳过行为。
- R3: `resolveDesignCaller` 必须能通过真实扫描结果解析嵌套子任务的 UI Designer 身份。
- R4: 修复不得改变 `workloom_design` 的权限边界，主会话仍不能执行 `create`。

## Acceptance Criteria

- AC1: （R1、R2）运行 `packages/dsh-workloom` 的派发扫描测试，预期同时发现顶层任务与嵌套子任务记录，归档目录记录仍被排除。
- AC2: （R3）运行设计工具测试，预期嵌套子任务的 UI Designer 使用真实扫描结果时解析为正确角色、任务路径和阶段，不再返回 `DESIGN_UNKNOWN_IDENTITY`。
- AC3: （R4）运行设计工具权限测试，预期主会话执行 `create` 仍被拒绝。
- AC4: （R1 至 R4）运行 `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 和 `packages/dsh-workloom` 全量测试，预期全部通过，且 `dist/` 与源码同步。

## Edge Cases and Failure Paths

- 嵌套子任务没有 `task.json` 时跳过，不阻塞其他任务。
- 嵌套子任务的 `task.json` 损坏时跳过，并保留明确隔离。
- `subtasks/` 不存在时保持当前顶层任务行为。
- 归档目录位于任意层级时都排除。
- 同一 `childId` 出现在多个任务时保持现有查找语义，不引入新的优先级规则。

## Risks and Open Questions

没有未决需求问题。

主要风险是递归扫描扩大后误读运行时目录。扫描从 `.workloom/tasks/` 开始，只进入任务目录和 `subtasks/`，并跳过 `archive/`，可控制该风险。

## Alignment Decisions

- 采用 `light` 任务，由主会话直接实现、自测和提交。
- 修复共享扫描器，不在设计工具中为子任务添加特殊分支。
- 保留 fail-closed 身份校验和现有角色权限。

## References

- `packages/dsh-workloom/src/dispatch/dispatch-scan.ts`
- `packages/dsh-workloom/src/tooling/design-caller.ts`
- `packages/dsh-workloom/test/dispatch-scan.test.ts`
- `packages/dsh-workloom/test/design.test.ts`
- `.workloom/spec/repo/code-style/index.md`
- `.workloom/spec/repo/deployment/index.md`

## Notes

修复后需要重建 `dist/`。生产 profile 的更新与实例重启按仓库部署规范执行，本任务不主动推送或重启。

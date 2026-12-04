# 修复归档在 rebase 合并后改动行重算为空的边界

## Context

workloom 的任务流程是先合并任务分支（2.4），再归档（3.1）。本仓库的 worktree 清理采用 rebase 模式，合并后 main 与任务分支指向同一个提交。

归档时，`evaluateCaseOutcomeGate` 会重新计算本次改动的代码行。它按 `base_branch...HEAD` 的分支差集计算。合并后两个分支已一致，差集算出来是空的。但 CASE 执行时已经把真实的改动行存进了 `coverage/changed-lines.json`，并与 RESULT 的覆盖率核对通过。归档时重算出的空集合与 RESULT 记录不一致，硬守卫因此拒绝归档，且该守卫不可 force。

这导致：在 rebase 模式下，凡是带覆盖率数据的任务，按正常顺序合并后就无法归档。

## Goal

归档核验的改动行优先读取 CASE 执行时已存入 `coverage/changed-lines.json` 的真实数据；该文件缺失或损坏时再回退到按 git 差集现场重算。修复后，rebase 模式下已合并、CASE 已通过的任务可以正常归档。

## Scope

In scope:

- `evaluateCaseOutcomeGate` 的改动行来源调整为「优先读已存 changed-lines.json，缺失或损坏回退现场重算」。
- 补充针对 rebase 合并后归档场景的测试。

Non-goals:

- 不改变 CASE 执行阶段改动行的计算方式与写入时机。
- 不调整合并、覆盖率阈值、豁免等其他逻辑。

## Assumptions, Constraints and Dependencies

- `coverage/changed-lines.json` 是 CASE 执行时已写入的真实改动行快照，归档时任务目录尚未移动，可读。
- 该文件只在 CASE 实际收集了覆盖率时存在；未收集的任务按现状回退现场重算。

## Requirements

- R1: 归档核验计算改动行时，若任务的 `coverage/changed-lines.json` 存在且可解析，使用该数据，不再按 git 差集现场重算。
- R2: 该文件缺失、损坏或为空时，回退到按 git 差集现场重算的现路径，行为与修复前一致。
- R3: 修复不得改变 CASE 执行阶段改动行的计算与写入逻辑。

## Acceptance Criteria

- AC1（覆盖 R1）: 构造一个带覆盖率、已 rebase 合并的任务，归档核验读取已存 changed-lines.json，与 RESULT 一致时归档通过。验证方法：新增针对该场景的测试并运行通过。
- AC2（覆盖 R2）: changed-lines.json 缺失或损坏时，归档核验回退现场重算，结果与修复前一致。验证方法：对应测试通过。
- AC3（覆盖 R3）: 未合并、有正常改动行的任务归档行为不变。验证方法：既有 CASE 与归档相关测试全部通过。

## Edge Cases and Failure Paths

- changed-lines.json 存在但 JSON 损坏：回退现场重算，不抛裸异常。
- changed-lines.json 存在但内容为空集合：视为「 CASE 阶段无改动行」，按该数据核验。

## Risks and Open Questions

- 无未决问题。修复点单一，边界已在上游任务实证。

## Alignment Decisions

- 改动行优先读已存快照而非现场重算：归档发生在合并之后，git 差集基准已变化，已存快照是唯一稳定的真实来源。

## References

- 触发任务：`tasks/12-03-ui-designer-openpencil` 归档时报 `case-outcome-ready` 拒绝，main 与任务分支同指向 2979daf，三点差集为空。
- 相关代码：`packages/core/src/task/case-gates.ts`（`evaluateCaseOutcomeGate` 改动行来源）、`packages/core/src/task/case-scope.ts`（`listCaseChangedLines`）。

## Notes

- 本任务为 light 模式，由主会话实现并自查。

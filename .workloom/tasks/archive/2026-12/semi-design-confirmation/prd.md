# 调整 semi 模式确认范围

## Context

当前 `semi` 模式仍要求用户确认 PRD，只会自动记录 PLAN 确认。设计任务则把 PRD 正文和设计预览合并为同一次人工确认，因此无法表达“PRD 自动记录，但设计稿仍由用户确认”。本次调整需要明确区分文档内容确认与视觉设计确认，减少非 UI 任务的人工打断，同时保留 UI 任务的设计把关。

## Goal

将 `semi` 模式的 PRD 与 PLAN 内容确认都纳入自动记录范围。非 UI 任务不再要求人工内容确认；涉及设计稿的 UI 任务只保留设计稿人工确认，设计确认通过后再自动记录 PRD，PLAN 仍在评审清洁后自动记录。设计确认及其版本必须具备可审计记录，并继续约束后续实现和检查使用同一设计版本。新建任务未显式指定自治度时默认使用 `semi`，已有任务保持原设置。

## Scope

- 修改 core 中 PRD/PLAN 确认迁移、设计稿确认记录与相关阶段守卫。
- 将新建任务未传或传入空串 autonomy 时的默认值从 `manual` 改为 `semi`；显式值保持不变，已有任务不迁移。
- 修改工具描述、会话注入、工作流和对齐 skill，使执行指引符合新的 `semi` 语义与默认值。
- 更新 doctor 对确认记录完整性的判断，覆盖自动 PRD 和独立设计确认。
- 更新 core 与 dsh-workloom 的相关测试，并重建需要入库的构建产物。
- 同步 README 中英文说明及必要的变更说明。
- 不改变 `manual` 的人工 PRD/PLAN 确认语义，不改变 `auto` 的全自动语义。
- 不改变 PRD/PLAN 的结构校验、Judger 评审清洁门禁、CASE、覆盖率和提交流程。
- 不新增前端页面或视觉设计，不调整 UI Designer 的设计产物格式。

## Assumptions, Constraints and Dependencies

- “UI 任务”以 PRD 的 `UI Design` 声明为准；`required` 与 `existing` 都涉及设计稿，`none` 或无该小节均不需要人工设计确认。
- 用户已确认：设计稿人工确认完成后，系统再自动记录 PRD；PLAN 在评审清洁后自动记录。
- 自治度切换只影响尚未发生的确认，已有确认记录保持原样。
- 所有自动确认继续记录 `source: auto` 和自治度快照，人工设计确认记录 `source: user`。
- 遵守仓库现有 TypeScript、测试、构建和 `dist` 同提交规范，不引入新的运行时依赖。

## Requirements

- R1：`semi` 任务的 PRD 内容确认必须自动记录，不再要求人工确认摘要；自动记录前仍须通过现有 PRD 内容和设计产物结构校验。
- R2：`semi` 任务的 PLAN 内容确认继续在 Judger 评审清洁后自动记录，行为保持现有实现。
- R3：`semi` 非设计任务从 PRD 到 PLAN 不产生人工内容确认环节。
- R4：`semi` 的 `required` 或 `existing` 设计任务必须等待用户确认当前设计稿；只有设计确认完成后，才能自动记录 PRD 并继续后续阶段。
- R5：设计稿人工确认必须独立于自动 PRD/PLAN 凭据留下可审计记录，至少包含确认时间、非空摘要、`source: user`、自治度快照和设计版本。
- R6：设计稿发生可见版本变化后，旧设计确认不得放行新版本；用户重新确认当前版本后，系统刷新相关确认记录，后续实现与检查继续绑定同一版本。
- R7：`manual` 与 `auto` 的既有确认语义保持不变，自治度切换不得重写已经发生的确认。
- R8：工具 schema 描述、注入指引、工作流、对齐 skill 和 README 必须一致说明新的三档自治度与设计确认规则。
- R9：doctor 必须按新规则检查确认记录，不再把缺少人工 PRD 的 `semi` 任务判为异常，并能识别自动记录缺少审计快照及设计确认版本不一致。
- R10：相关核心测试、插件测试、lint、typecheck 和构建必须全部通过，需要入库的 `dist` 与源码在同次改动中更新。
- R11：新建任务未传 autonomy 或传入空串时必须落为 `semi`；显式 `manual`、`semi`、`auto` 仍按传入值落盘，已有任务的 autonomy 与 autonomyLog 不得被默认值调整改写。

## Acceptance Criteria

- AC1（覆盖 R1、R3）：`semi` 非设计任务无需人工摘要即可记录 PRD，记录含 `source: auto`、`autonomy: semi`，阶段从 aligning 正常推进。验证方法：运行 core 状态机与 doc-review 相关测试。
- AC2（覆盖 R2、R7）：`semi` PLAN 仍在评审清洁后自动记录，`manual` 和 `auto` 的既有语义不回归。验证方法：运行 PRD/PLAN 确认测试。
- AC3（覆盖 R4、R5）：`semi` 的 `required` 与 `existing` 任务在用户确认设计前不能完成 PRD 自动记录；确认后产生独立人工设计记录和自动 PRD 记录，二者绑定当前设计版本。验证方法：运行设计任务确认测试。
- AC4（覆盖 R6）：设计版本变化会使旧设计确认失效，重新确认当前版本后才允许后续阶段和检查继续。验证方法：运行设计版本守卫测试。
- AC5（覆盖 R7）：切换只影响未发生的确认，已有 PRD、PLAN 和设计确认记录不被重写。验证方法：运行自治度切换测试。
- AC6（覆盖 R8）：所有对外说明均不再描述“semi 的 PRD 保持人工”，且明确唯一人工项是设计任务的设计稿确认。验证方法：运行注入、工具 schema 与资源测试，并检查 README 中英文。
- AC7（覆盖 R9）：缺少人工 PRD 的 `semi` 任务不再告警，自动确认审计快照和设计确认版本异常仍会被报告。验证方法：运行 doctor 测试。
- AC8（覆盖 R10）：标准验证全部通过，且构建产物无遗漏。验证方法：执行 `pnpm lint`、`pnpm -r typecheck`、两个包的测试和 `pnpm -r build`，命令均以退出码 0 结束。
- AC9（覆盖 R11）：缺省和空串 autonomy 的新任务均为 `semi`，显式三值不变，已有任务及其 autonomyLog 不变。验证方法：运行 core create/executeCreateTask、插件 create schema/execute 和旧记录兼容测试。

## Edge Cases and Failure Paths

- `semi` 非设计任务调用 PRD confirm 时无需摘要；系统忽略人工摘要入参并写入标准自动摘要。
- 设计任务缺少设计稿、设计确认或有效版本时，PRD 自动确认必须失败且零写入，并返回可操作错误。
- 设计确认失败不得顺带写入 PRD 凭据；PLAN 评审未清洁时不得自动记录 PLAN。
- 设计稿改版后，旧设计确认、旧 PRD/PLAN 设计版本不得放行新的实现或检查基线。
- 从其他自治度切到 `semi` 时，已存在的人工或自动确认保持原记录，后续未发生确认按 `semi` 执行。
- 历史任务中缺少新设计确认字段时，读取与诊断逻辑必须给出明确处理规则，不得导致 task.json 无法解析。
- 默认自治度调整只作用于新建任务；旧任务缺省 autonomy 时仍按既有兼容读解释为 manual，不得在读取时改成 semi。

## Risks and Open Questions

- 无未决问题。主要风险是设计确认与 PRD 自动凭据拆分后，多个守卫和文档仍沿用旧的合并确认语义；通过全量消费者检索、状态机测试和文档一致性检查控制。

## Alignment Decisions

- `semi` 同时自动记录 PRD 与 PLAN，而非只把 PLAN 自动化；这是用户明确要求的模式定义调整。
- 设计任务采用“先人工确认设计稿，再自动记录 PRD”的顺序，避免自动 PRD 绕过视觉把关。
- 设计确认单独留痕，不复用自动 PRD 凭据表示人工设计确认，确保来源与版本均可审计。
- `required` 与 `existing` 都属于涉及设计稿的任务；`none` 和无 UI Design 声明的任务不增加人工确认。
- `manual` 与 `auto` 保持原义，避免本次调整扩大为整个自治度体系的重定义。
- 新建任务默认使用 `semi`，让新默认与减少人工打断的目标一致；显式自治度优先，历史记录继续按原兼容规则读取。
- 本任务不涉及前端界面呈现，因此无需新增 `UI Design` 小节；测试采用现有测试体系补强，不要求额外引入 test-first 流程。

## References

- `packages/core/src/task/state/confirm.ts`：PRD/PLAN 确认迁移与自动记录来源。
- `packages/core/src/task/doc-review.ts`：确认前置校验、摘要要求与设计版本写入。
- `packages/core/src/task/state/guards.ts`：设计版本和阶段守卫。
- `packages/core/src/workspace/doctor-check-rules.ts`：确认记录完整性诊断。
- `packages/core/resources/skills/workloom-alignment/SKILL.md`：自治度及确认指引。
- `packages/core/resources/workflow/workflow.md`：固定工作流与设计确认说明。

## Notes

本任务只修改工作流产品行为及其说明，不直接产生任何业务 UI。实施时需要检索 `semi`、两道内容确认、设计稿合并确认和 `designRevision` 的全部消费者，避免只修改状态机而遗留相反指引。

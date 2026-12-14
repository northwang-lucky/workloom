# 适配 DSH 0.3 工具注册表接口

## Context

DSH v0.3.0-rc.1 移除了 `ctx.tools.schemas()`。当前 `dsh-workloom` 在 executor 派发与子代理工具面收窄中仍调用该 API，目标版本类型检查失败，已提交的 `dist/` 也包含旧调用。插件需要适配新接口，同时保留当前 DSH 0.2 环境的可用性。

## Goal

插件在 DSH 0.2.2-rc.5 与 DSH 0.3.0-rc.1 的默认 native 工具模式下均可加载、注册工具并完成 executor 工具面收窄；类型检查、测试与构建通过，`dist/` 与源码一致。

## Scope

- 新增工具可见性兼容层，统一 0.2 的 `schemas()` 与 0.3 的 `getAll()`。
- 更新 executor 与子代理工具面收窄调用点及注释。
- 同步 fork 续用错误文案、原生工具清单和相关测试。
- 更新 DSH、Cordis、Schemastery 开发依赖与版本声明，更新锁文件。
- 重建并提交 `dist/`。

不在本次范围：

- PTC 工具模式适配。
- core 包行为变更。
- push、profile 更新与实例重启。

## Assumptions, Constraints and Dependencies

- 默认使用 DSH native 工具根注册表。
- 同时支持 DSH 0.2 与 0.3，避免当前环境升级前失效。
- `dist/` 随源码同提交维护。
- 不主动 push，不重启实例。

## Requirements

- R1：提供统一工具可见性读取函数，在 0.3 调用 `getAll(agent)`，在 0.2 回退调用 `schemas(agent)`。
- R2：executor 派发与子代理工具面收窄均使用 R1 的兼容函数。
- R3：fork 续用失败转译同时识别 0.2 与 0.3 的错误文案。
- R4：原生工具清单移除 `view_image`，加入 `apply_patch`，并同步 UI Designer 默认清单。
- R5：开发依赖对齐 DSH 0.3.0-rc.1、Cordis 4.2.0、Schemastery 3.20.0，版本声明覆盖 0.2 与 0.3。
- R6：测试覆盖新旧 API 选择、新旧 fork 错误文案和新工具清单。
- R7：源码、测试、锁文件与 `dist/` 保持一致。

## Acceptance Criteria

- AC1（R1、R2）：`pnpm -r typecheck` 通过，且源码中不再直接调用 `ctx.tools.schemas()` 或 `agent.ctx.tools.schemas()`。
- AC2（R1、R6）：新增测试证明 0.3 环境优先调用 `getAll()`，0.2 环境回退调用 `schemas()`。
- AC3（R3、R6）：三种 fork 错误文案均返回引导提示，其他错误原样透传。
- AC4（R4、R6）：原生工具清单包含 `apply_patch` 且不包含 `view_image`，相关测试通过。
- AC5（R5）：`pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 通过。
- AC6（R6、R7）：`pnpm --filter @workloom-ai/dsh-workloom test` 与 `pnpm --filter @workloom-ai/core test` 通过，dist 镜像测试通过。
- AC7（R7）：`git diff` 显示 `dist/` 已随源码重建，且没有无关文件变更。

## Edge Cases and Failure Paths

- 0.3 环境没有 `getAll()` 时视为不符合目标版本，测试应失败。
- 0.2 环境没有 `schemas()` 时视为不符合当前版本，测试应失败。
- 可见工具为空时继续由现有白名单校验拒绝派发。
- 非 fork 的 `sendMessage` 错误不得被转译。
- PTC 模式不在本次范围，默认 native 模式为验收环境。

## Risks and Open Questions

- 尚未在完整 DSH 0.3 profile 中启动验证；本次以目标 npm 包类型检查、测试和真实 ToolsService 运行验证为准。
- PTC 模式需要后续单独评估。
- 当前 peer 范围可接受 0.3.0-rc.1，但会拒绝 0.3.0 正式版；本次同步扩展版本范围。

## Alignment Decisions

- 采用兼容层同时支持 DSH 0.2 与 0.3，不直接删除旧 API 回退。
- PTC 模式明确排除，避免扩大本次改动范围。
- 只完成本地提交，不 push、不更新 profile、不重启实例。

## References

- DSH v0.3.0-rc.1 release：https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1
- 工具注册表升级指南：https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/docs/upgrade-guide/v0.2.3-alpha.2/tool-registry-roots/guide.zh.md
- 插件兼容性检查：https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/packages/boot/app-boot/src/plugin-compatibility.ts
- 相关源码：`packages/dsh-workloom/src/dispatch/executor.ts`、`executor-toolface.ts`、`executor-receipt.ts`、`executor-dispatch.ts`

## Notes

无。

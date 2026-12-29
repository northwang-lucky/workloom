# 跟进 DSH 0.4.0-rc.1 兼容性

## Goal

让 dsh-workloom 以 DSH 0.4.0-rc.1 为开发验证基线，并声明支持 DSH 0.4 系列。

- 将 `MessageSourceMap` 的模块声明迁移到 `@deepseek-ai/dsh-llm/types`，保持 `createUserMessage` 导入和运行时行为不变。
- 将八个 DSH 开发依赖升级到 `0.4.0-rc.1`，Cordis 升级到 `4.3.0`，Schemastery 升级到 `3.21.0`。
- 将 `engines.dsh` 和八个 DSH peer 依赖的上限调整为 `<0.5.0`，同步更新 `pnpm-lock.yaml`。
- 重建并提交 `packages/dsh-workloom/dist/`，确保源码与产物一致。
- `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 和 dsh-workloom 的 254 个测试全部通过。
- core 全量测试按 main 基线对照；双方均出现的临时目录 `ENOTEMPTY` 清理故障只记录，不在本任务修复。用户已确认按此兼容范围验收。
- 不修改 core 业务行为，不 push，不更新 profile，不重启 DSH 实例。

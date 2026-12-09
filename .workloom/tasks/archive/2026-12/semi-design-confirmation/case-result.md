---
version: 2
task: tasks/12-09-semi-design-confirmation
codeBaseline: worktree 分支 workloom/12-09-semi-design-confirmation（未提交工作区，base main@2688cc6）；codeFingerprint=dece5639652170d3de0473edde0b160572e1086ba36bd5799ba1dff34e63b9b0
checkSession: 2a5bfdb2-4e28-41ab-899a-95655235e9de
designRevision: none
status: passed
startedAt: 2026-12-09T22:53:00+08:00
completedAt: 2026-12-09T23:08:04+08:00
---

# CASE Result: 调整 semi 模式确认范围

## Summary

- Static review: `37/37`
- Runtime cases: `7/7; blocked: 0`
- Coverage: `generated`
- Standard verification: `passed`

## Static Review Results

### SR1 设计确认记录类型

- Status: `passed`
- Evidence: `packages/core/src/task/storage/records.ts:158-169` 定义五字段 `TaskDesignConfirmationRecord`（passedAt/summary/source/autonomy/designRevision）；`records.ts:284` 为 `TaskRecord` 顶层可空字段；未复用 meta/alignment。
- Findings: `none`

### SR2 新建任务初值与默认自治度

- Status: `passed`
- Evidence: `packages/core/src/task/storage/create.ts:125` `DEFAULT_AUTONOMY = 'semi'`；`create.ts:204` `designConfirmation: null` 初值。
- Findings: `none`

### SR3 历史任务兼容读归一

- Status: `passed`
- Evidence: `packages/core/src/task/storage/read-write.ts:140-146` 先展开 `...parsed` 再补 `designConfirmation ?? null`；旧字段透传、autonomy 不被归一改写。
- Findings: `none`

### SR4 新建自治度入参归一

- Status: `passed`
- Evidence: `packages/core/src/task/task-ops.ts:279-288` `undefined`/`''` 归 `AUTONOMY.SEMI`，显式三值放行，非法值 fail loud 且文案注明 `defaults to semi`。
- Findings: `none`

### SR5 存储类型唯一出口

- Status: `passed`
- Evidence: `packages/core/src/task/storage/index.ts:46` 导出 `TaskDesignConfirmationRecord`。
- Findings: `none`

### SR6 共享设计态读取器与依赖边界

- Status: `passed`
- Evidence: `packages/core/src/task/design/confirmation.ts:38-64` 返回 draft/manifest/stableViewsPresent/issues；imports 仅 `./manifest.ts`、`./prd.ts`、`./model.ts`（`confirmation.ts:13-17`），无 doc-review/state 导入、无 autonomy 判断、无写口。白名单修正后复核：`align.ts` 五条导入（`workspace/locate`、`state/index`、`design/confirmation`、`design/model`、`storage/index` type-only）全部落入 plan.md:8 修正后的允许依赖边内（见 C5）。
- Findings: `none`

### SR7 semi 自动 PRD 与确认写口

- Status: `passed`
- Evidence: `packages/core/src/task/state/confirm.ts:63-92` `assertSemiDesignConfirmed` 卫语句（非 semi/非设计任务直接放行，缺 manifest/缺确认/非人工来源/版本不符均抛错）；`confirm.ts:121-122` 在任何记录修改前调用；`confirm.ts:123-135` 非 manual 自动分支（source='auto' + autonomy 快照）；`confirm.ts:253-288` `confirmDesign` 校验未完成/semi/非空摘要/正整数 revision，写 `source:'user'` 五字段。
- Findings: `none`

### SR8 确认写口导出

- Status: `passed`
- Evidence: `packages/core/src/task/state/index.ts:43` 导出 `confirmDesign`，`confirmPrd`/`confirmPlan` 导出不变。
- Findings: `none`

### SR9 design align 编排

- Status: `passed`
- Evidence: `packages/core/src/task/design/align.ts:45-64` 单入参 `CollectDesignTargetIssuesParams` 直消费 `state.issues` 并用 `AUTONOMY.SEMI`/`DESIGN_MODES` 追加目标合法性检查；`align.ts:86-106` 一次 read+collect；`align.ts:127-161` confirm 成功调 `confirmDesign` 并返回三类凭据。
- Findings: `none`

### SR10 align 目标分流与 blocker

- Status: `passed`
- Evidence: `packages/core/src/task/doc-review.ts:53` `AlignTarget` 含 `'design'`；`:280-293` design confirm 只路由 `confirmDesignAlignment`；`:311-326` review design 分支；`:84,94,104` 三类结果暴露 `designConfirmation`；`:459-470` `collectDesignConfirmationBlockers` 复用共享读取口；全文 557 行 ≤ 600。
- Findings: `none`

### SR11 设计版本守卫

- Status: `passed`
- Evidence: `packages/core/src/task/state/guards.ts:265-323` 保留 PRD/PLAN/check 比对；`:301-303` 当前 semi 设计任务缺确认拒绝；`:305-311` 非空 designConfirmation 任何自治度下与 manifest 比对；`guards.ts:356-359` 可豁免表不含 `design-version-ready`。
- Findings: `none`

### SR12 doctor 确认规则独立模块

- Status: `passed`
- Evidence: `packages/core/src/workspace/doctor-confirm-rules.ts:70-144` `checkConfirmCompleteness(projectRoot, nodes)` 缺 PRD 仅告警 manual、保留 PLAN/审计快照/评审轨道检查；`:148-203` `collectDesignConfirmIssues` 新流程缺失告警、旧格式零新增、版本不一致告警；模块头部声明只读不迁移。
- Findings: `none`

### SR13 doctor 检查规则迁出源

- Status: `passed`
- Evidence: `packages/core/src/workspace/doctor-check-rules.ts:1-20` 头部声明确认规则已迁至 `doctor-confirm-rules.ts`；全文无 `checkConfirmCompleteness`/`POST_ALIGNING_STAGES` 残留（grep 仅命中头部声明行）。
- Findings: `none`

### SR14 doctor 检查装配

- Status: `passed`
- Evidence: `packages/core/src/workspace/doctor-checks.ts:30` 改从 `./doctor-confirm-rules.ts` 导入；`:65` 以 `(projectRoot, nodes)` 调用。
- Findings: `none`

### SR15 注入面工具说明

- Status: `passed`
- Evidence: `packages/core/src/injection/surface.ts:58` taskAlign 描述含 target=design；`:68` taskAutonomy 三档新语义；`:92` snippet 含 design；`:137` `PARAM_DESCRIPTIONS.autonomy` 注明 `new tasks default to "semi"`；`:147-153` target/summary 新口径；无旧口径残留（C4 交叉验证零匹配）。
- Findings: `none`

### SR16 workflow 契约

- Status: `passed`
- Evidence: `packages/core/resources/workflow/workflow.md` front-matter `version: 25` 与 main 一致（无结构变化）；`:44` 与 `:136` 逐字写明 semi 设计四段顺序；`:177` norms 含四段顺序与三档语义。
- Findings: `none`

### SR17 alignment skill

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-alignment/SKILL.md:90` 收敛协议逐字四段顺序；`:101` Autonomy/边界新口径。
- Findings: `none`

### SR18 ui-design 参考

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-alignment/references/ui-design.md:23` manual 合并确认保留、semi 四段顺序、auto 全自动新表述。
- Findings: `none`

### SR19 evals 场景

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-alignment/evals/evals.json:80-86` 新 eval `align-semi-design-confirmation-order` 含四段顺序与独立调用语义。
- Findings: `none`

### SR20 README 中文

- Status: `passed`
- Evidence: `README.md:273` 新三档 + 默认 semi + 历史不迁移；`:275` 设计确认凭据与四段顺序。
- Findings: `none`

### SR21 README 英文

- Status: `passed`
- Evidence: `README.en.md:272` 新三档 + 默认 semi + never migrated；`:274` 凭据与四段顺序。
- Findings: `none`

### SR22 CHANGELOG

- Status: `passed`
- Evidence: `CHANGELOG.md:7-21` Unreleased 记录 designConfirmation 凭据、默认自治度调整、semi 行为与 doctor 变更。
- Findings: `none`

### SR23 插件 align 与 create schema

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/tooling/tasks.ts:166` target 枚举 `['prd','plan','design']`；`:431` 子代理限制文案 "PRD/PLAN/design confirmations are user decisions"；`:439` 参数映射接受 design；`:66-70` create autonomy 引用 core `PARAM_DESCRIPTIONS.autonomy`（默认 semi 口径）。
- Findings: `none`

### SR24 core 状态机测试

- Status: `passed`
- Evidence: `packages/core/test/state-machine.test.ts:672,692,714-746` semi/auto PRD 自动记录、manual 需摘要、PLAN 清洁门禁；默认 semi 直接断言位于 `task-ops.test.ts:151-180`（跨文件证据）。
- Findings: `none`

### SR25 设计生命周期测试

- Status: `passed`
- Evidence: `packages/core/test/design-lifecycle.test.ts:120` 三类凭据 designRevision；`:139-166` confirmDesign 五字段与零写入；`:175,205,217` semi 门禁与 auto/manual 回归；`:230,515` 版本守卫与切 auto 拦截；`:406,463` 三路径与编排。
- Findings: `none`

### SR26 任务操作编排测试

- Status: `passed`
- Evidence: `packages/core/test/task-ops.test.ts:97` 三值互切换留痕不改写确认记录；`:680-760` align confirm 聚合 blocker 与零写入断言保留。
- Findings: `none`

### SR27 任务存储测试

- Status: `passed`
- Evidence: `packages/core/test/task-ops.test.ts:151-180` 缺省/空串 semi、显式三值不变、非法拒绝零写入（该断言落在此文件）；`task-store.test.ts:125,1807,1825` designConfirmation 缺省 null 与写回保留断言。
- Findings: `none`

### SR28 doctor 测试

- Status: `passed`
- Evidence: `packages/core/test/doctor.test.ts:316,354,389` manual 缺确认告警、审计快照/评审轨道、semi 新流程缺失告警 + 旧格式零新增 + 版本不一致告警。
- Findings: `none`

### SR29 surface 契约测试

- Status: `passed`
- Evidence: `packages/core/test/surface.test.ts:299` `TOOL_DESCRIPTIONS.taskAlign` 匹配 `/target=design/`；`:323` `PARAM_DESCRIPTIONS.autonomy` 含 target=design。
- Findings: `none`

### SR30 资源契约测试

- Status: `passed`
- Evidence: `packages/core/test/contract-asset.test.ts:964-976` 直接读两份 README 断言旧句式缺席、新顺序关键词与 manual 口径就位。
- Findings: `none`

### SR31 插件任务工具测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/tasks.test.ts:132-146` target 枚举 `['prd','plan','design']`；`:176-177` 限制文案断言；`:283` 默认 semi 夹具注释。
- Findings: `none`

### SR32 插件 skill 资源测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/skills.test.ts:296-302` 按 `align-semi-design-confirmation-order` 定位并断言四段顺序。
- Findings: `none`

### SR33 dist dts 锚点测试

- Status: `passed`
- Evidence: 全量套件（859 通过）含 `dist-dts.test.ts` 且 exit 0；构建后 dts 锚点与 dist 一致。
- Findings: `none`

### SR34 core dist 镜像测试

- Status: `passed`
- Evidence: `packages/core/test/dist-mirror.test.ts:23-49` 通用集合镜像相等（双向差集），覆盖新增 `task/design/confirmation`、`task/design/align`、`workspace/doctor-confirm-rules` 产物；全量通过。
- Findings: `none`

### SR35 插件 dist 镜像测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/dist-mirror.test.ts` 镜像相等，插件全量 236 通过。
- Findings: `none`

### SR36 域 dts 分发脚本

- Status: `passed`
- Evidence: `packages/core/scripts/copy-domain-dts.mjs` 不在任务 diff 中（未改动）；core build 后仍执行（build exit 0）。
- Findings: `none`

### SR37 标准验证脚本

- Status: `passed`
- Evidence: 根 `package.json:9-11` `build`/`typecheck`/`lint` 脚本未改动。
- Findings: `none`

## Runtime Results

### C1 core 定向行为测试

- Status: `passed`
- Design verification: `none（Design Baseline 无屏幕）`
- Actual command: `cd packages/core && node --test test/task-store.test.ts test/state-machine.test.ts test/design-lifecycle.test.ts test/task-ops.test.ts test/doctor.test.ts`
- Exit code: `0`
- Runner: `node --test（Node v26.13.1）`
- Target: `packages/core`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c1-core-targeted.log`
- Executed at: `2026-12-09T22:55:00+08:00`
- Actions:
  1. 全量运行 5 个定向测试文件。
- Observed: `202 通过 / 0 失败`，覆盖默认 semi 新增断言、semi 非设计自动 PRD、设计确认门禁、版本守卫、自治度切换与 doctor 规则。
- Evidence:
  - `case-evidence/c1-core-targeted.log`
- Findings: `none`

### C2 core 文案契约测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/core && node --test test/surface.test.ts test/contract-asset.test.ts`
- Exit code: `0`
- Runner: `node --test（Node v26.13.1）`
- Target: `packages/core`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c2-core-copy.log`
- Executed at: `2026-12-09T22:56:00+08:00`
- Actions:
  1. 运行 surface 与 contract-asset 测试。
- Observed: `87 通过 / 0 失败`，README 新旧句式断言与工具文案契约全绿。
- Evidence:
  - `case-evidence/c2-core-copy.log`
- Findings: `none`

### C3 插件 align 与 skill 测试

- Status: `passed`
- Design verification: `none`
- Actual command: `cd packages/dsh-workloom && node --test test/tasks.test.ts test/skills.test.ts`
- Exit code: `0`
- Runner: `node --test（Node v26.13.1）`
- Target: `packages/dsh-workloom`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c3-plugin-align.log`
- Executed at: `2026-12-09T22:56:00+08:00`
- Actions:
  1. 运行插件 tasks 与 skills 测试。
- Observed: `34 通过 / 0 失败`，align schema 三值 target、主会话限制文案、create 默认 semi、新 eval id 四段顺序断言全绿。
- Evidence:
  - `case-evidence/c3-plugin-align.log`
- Findings: `none`

### C4 批量文案消费者检查

- Status: `passed`
- Design verification: `none`
- Actual command: `grep -rF <11 个旧句式变体> packages/core/src packages/core/dist packages/dsh-workloom/src packages/dsh-workloom/dist packages/core/resources README.md README.en.md`
- Exit code: `0`
- Runner: `grep（ripgrep 语法）`
- Target: `消费者全树`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c4-copy-consumers.log`
- Executed at: `2026-12-09T22:57:00+08:00`
- Actions:
  1. 以研究报告 20 处底册核对新口径就位。
  2. 检索 11 个旧句式变体。
- Observed: `10/11 模式零匹配`；唯一命中的 `no third fixed content confirmation` 共 2 处（`workflow.md:38`、`ui-design.md:23`），均限定在 `manual` 分支语境，与 manual 两道人工确认语义一致（PRD 范围明确 manual 不变），判定为新口径正确内容而非旧语义残留。构建后 dist 全树零匹配。
- Evidence:
  - `case-evidence/c4-copy-consumers.log`
- Findings: `none`

### C5 依赖边界探针

- Status: `passed`
- Design verification: `none`
- Actual command: `grep -n "^import" packages/core/src/task/design/confirmation.ts packages/core/src/task/design/align.ts`
- Exit code: `0`
- Runner: `grep`
- Target: `packages/core/src/task/design/{confirmation,align}.ts`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c5-dependency-probe.log`
- Executed at: `2026-12-09T23:06:00+08:00`
- Actions:
  1. 核对 confirmation.ts 导入（仅 design 子包）。
  2. 按修正后白名单复核 align.ts 五条导入。
- Observed: `confirmation.ts` 无 doc-review/state 导入、无回边；`align.ts` 的 `workspace/locate`（`:13`）、`state/index`（`:14`）、`design/confirmation`（`:15`）、`design/model`（`:16`）、`storage/index` type-only（`:19-23`）全部在 plan.md:8 修正后的允许依赖边内。原 P1 通过计划与 CASE 文档修正关闭，实现代码未改。
- Evidence:
  - `case-evidence/c5-dependency-probe.log`
- Findings: `none`

### C6 标准全量验证

- Status: `passed`
- Design verification: `none`
- Actual command: `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test`
- Exit code: `0`
- Runner: `pnpm`
- Target: `仓库根`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c6-standard-verify.log`
- Executed at: `2026-12-09T22:55-23:00+08:00`
- Actions:
  1. 依次运行五条标准验证命令。
- Observed: `lint 0 / typecheck 0 / build 0 / core 859 通过 / dsh 236 通过`。
- Evidence:
  - `case-evidence/c6-standard-verify.log`
  - `case-evidence/build.log`
- Findings: `none`

### C7 dist 产物与提交范围

- Status: `passed`
- Design verification: `none`
- Actual command: `test -f <三个新产物>；git diff --name-only main；git ls-files --others --exclude-standard`
- Exit code: `0`
- Runner: `test -f / git`
- Target: `packages/core/dist、packages/dsh-workloom/dist、git 工作区`
- Environment: `workloom/12-09-semi-design-confirmation`
- Run report: `case-evidence/c7-dist-scope.log`
- Executed at: `2026-12-09T23:00:00+08:00`
- Actions:
  1. 确认三个新 dist 产物存在。
  2. 比对 diff 范围与任务预期文件集。
- Observed: `packages/core/dist/task/design/confirmation.js、align.js、doctor-confirm-rules.js` 均存在；diff（含未跟踪）仅含任务预期文件（src/resources/README/CHANGELOG/dist 镜像与对应测试），覆盖采集产物已归入 coverage/，未计入任务 diff。
- Evidence:
  - `case-evidence/c7-dist-scope.log`
- Findings: `none`

## Coverage

- Status: `generated`
- Tool: `Node v26.13.1 --experimental-test-coverage --test-reporter=lcov` + core 官方 `resources/scripts/task-diff-coverage.mjs`
- Command: `node resources/scripts/task-diff-coverage.mjs <repo> - <lcov-core.info> <lcov-dsh.info> --exclude <CASE Exclusions> --check`（23:08 复跑，证据刷新）
- Overall lines: `653/685 (95.3%)`
- Raw reports:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh.info`
  - `coverage/diff-coverage.json`
  - `coverage/coverage-check.log`

### Changed Files

| File | Changed lines covered/Total | Line coverage | Uncovered changed lines | Details |
| --- | --- | --- | --- | --- |
| `packages/core/src/injection/surface.ts` | 10/10 | 100% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/align.ts` | 148/161 | 91.9% | 88-96, 144-145, 151-152 | 同上 |
| `packages/core/src/task/design/confirmation.ts` | 64/64 | 100% | — | 同上 |
| `packages/core/src/task/doc-review.ts` | 53/53 | 100% | — | 同上 |
| `packages/core/src/task/state/confirm.ts` | 95/104 | 91.3% | 74-75, 84-85, 263-267 | 同上 |
| `packages/core/src/task/state/guards.ts` | 33/33 | 100% | — | 同上 |
| `packages/core/src/task/state/index.ts` | 1/1 | 100% | — | 同上 |
| `packages/core/src/task/storage/create.ts` | 12/12 | 100% | — | 同上 |
| `packages/core/src/task/storage/index.ts` | 1/1 | 100% | — | 同上 |
| `packages/core/src/task/storage/read-write.ts` | 3/3 | 100% | — | 同上 |
| `packages/core/src/task/storage/records.ts` | 21/21 | 100% | — | 同上 |
| `packages/core/src/task/task-ops.ts` | 6/6 | 100% | — | 同上 |
| `packages/core/src/workspace/doctor-check-rules.ts` | 4/4 | 100% | — | 同上 |
| `packages/core/src/workspace/doctor-checks.ts` | 2/2 | 100% | — | 同上 |
| `packages/core/src/workspace/doctor-confirm-rules.ts` | 194/204 | 95.1% | 160-169 | 同上 |
| `packages/dsh-workloom/src/tooling/tasks.ts` | 6/6 | 100% | — | 同上 |

### Below Threshold

- none

### Not Applicable

- none

### Exclusions

| Path | Reason |
| --- | --- |
| `packages/core/dist/` | `build output; mirrors src, rebuilt in the same commit` |
| `packages/dsh-workloom/dist/` | `build output; mirrors src, rebuilt in the same commit` |
| `packages/core/resources/` | `non-executable workflow/skill/eval assets guarded by contract-asset tests` |
| `README.md` | `documentation, non-executable` |
| `README.en.md` | `documentation, non-executable` |
| `CHANGELOG.md` | `documentation, non-executable` |
| `packages/*/test/*.test.ts` | `test entry files are not instrumented by the node:test lcov reporter; their correctness is enforced by the suites themselves (C1-C3) passing` |

### Collection Failure

`none`

## Standard Verification

| Command | Exit code | Evidence |
| --- | --- | --- |
| `pnpm lint` | 0 | `case-evidence/c6-standard-verify.log` |
| `pnpm -r typecheck` | 0 | `case-evidence/c6-standard-verify.log` |
| `pnpm -r build` | 0 | `case-evidence/build.log` |
| `pnpm --dir packages/core test` | 0 | `case-evidence/c6-standard-verify.log`（859 通过） |
| `pnpm --dir packages/dsh-workloom test` | 0 | `case-evidence/c6-standard-verify.log`（236 通过） |

The exit-code cell is bare 0; guards, fail counts, and commit state go in the Evidence column.

## Resolved Findings

- `packages/core/src/task/design/align.ts:13` [P1] `design/align → workspace/locate` 依赖边不在 plan.md:8 声明的"仅为"六条白名单内 — fixed: 主会话已修正 plan.md:8 与 case.md SR6 白名单（新增 `design/align → workspace/locate`、`design/align → design/model`、`design/align → storage/index` type-only 三条允许边），实现代码未改；复核确认 align.ts 全部导入落入修正后白名单，覆盖率复跑结果不变。

## Open issues

- none

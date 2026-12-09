---
version: 2
task: tasks/12-09-semi-design-confirmation
---

<!-- checker-discipline: how the Checker authors and revises this CASE; re-read before writing or changing any section
- SR/C writing: one entry covers one cohesive slice of one file — Target names a single file path (`<file>#<symbol>` or the whole file), every Check is a decidable yes/no structure, type, naming, behavior, or spec conformance check, and Expected states a decidable code property, never a restatement of requirement intent.
- Traceability: every AC in prd.md is covered by at least one SR or one C row in the Traceability table; an uncovered AC is a CASE defect, and Coverage Exclusions only relax statistics, never the AC mapping.
- Evidence integrity: Evidence cites real observed anchors as `<file>:<line>` instead of restating the Expected text; probe scripts live in `case-evidence/probes/` with only pointers in prose; compute `codeFingerprint` for C5 with the core package's package-relative script `scripts/task-fingerprint.mjs` (under `resources/`, never a repo-absolute path) and record the 64-hex value inside the result's `codeBaseline` front-matter string as `codeFingerprint=<64-hex>`.
- Result discipline: the Standard Verification exit-code cell is bare `0`; both cells of every Exclusions row are backtick-wrapped; Overall coverage lines use the `covered/total (pct%)` form only and count changed executable lines from the task diff, not whole files; use `below_threshold` with per-file reasons plus an approved coverage waiver when the delta is at or under 90%, `not_applicable` with a standalone `- Reason:` line when there are no measurable changed lines; the last section of the result is `## Open issues` and its body is exactly `- none` when clean.
-->

# CASE: 调整 semi 模式确认范围

## Design Baseline

- Mode: `none`
- Source: `none`
- Revision: `none`
- Manifest: `none`

| Screen | Requirement | Node | Platform | Size | State | Preview |
| --- | --- | --- | --- | --- | --- | --- |
| `—` | `—` | `—` | `—` | `—` | `—` | `—` |

## References

- PRD: `prd.md`
- Implementation: `plan.md`（含主会话已确认并转入 PRD 的 R11/AC9：新建任务 `autonomy` 缺省或空串默认 `semi`；以计划复审后的修订版为准）
- Research: `research/01-semi-design-confirmation-impact.md`（20 处文案消费者底册）
- Code target: worktree 分支 `workloom/12-09-semi-design-confirmation`（base `main`）
- Source task: `none`

## Scope

- Requirements: R1–R11（R11 为新增默认自治度需求：新建任务未传或空串 `autonomy` 默认 `semi`，显式 `manual`/`auto` 不变，已有任务记录不迁移）
- Acceptance criteria: AC1–AC9
- Out of scope:
  - `manual`/`auto` 既有确认语义的行为改动（仅验证不回归）。
  - PRD/PLAN 结构校验、Judger 评审清洁门禁、CASE、覆盖率与提交流程。
  - 前端页面或视觉设计产物、UI Designer 设计产物格式。
  - 工作流资源版本与 `WORKFLOW_PROTOCOL_VERSION`（本次无结构变化，应保持不变）。
  - 历史任务自治度迁移（R11 明确不迁移）。

## Static Review

### SR1 设计确认记录类型

- Covers: AC3, AC5
- Target: `packages/core/src/task/storage/records.ts#TaskDesignConfirmationRecord`
- Checks:
  1. 新增 `TaskDesignConfirmationRecord`，含 `passedAt`、`summary`、`source`、`autonomy`、`designRevision` 五字段，形状与 `TaskAlignmentRecord`/`TaskPlanConfirmationRecord` 同形。
  2. `source` 取 `'user' | 'auto'`，`designRevision` 为正整数。
  3. `TaskRecord` 顶层新增 `designConfirmation: TaskDesignConfirmationRecord | null`。
- Expected: 类型层存在五字段同形记录且 `TaskRecord` 含可空顶层字段；未复用 `meta` 或 `alignment` 承载设计确认。

### SR2 新建任务初值与默认自治度

- Covers: AC5, AC9
- Target: `packages/core/src/task/storage/create.ts#buildTaskRecord`
- Checks:
  1. 新任务 `designConfirmation` 初值为 `null`，写法与 `alignment`/`planConfirmation` 一致。
  2. `DEFAULT_AUTONOMY` 由 `'manual'` 改为 `'semi'`，`buildTaskRecord` 缺省落 `semi`。
- Expected: 新建记录同时满足 `designConfirmation: null` 与 `autonomy: 'semi'`（入参未给时）。

### SR3 历史任务兼容读归一

- Covers: AC5, AC7, AC9
- Target: `packages/core/src/task/storage/read-write.ts#normalizeTaskRecord`
- Checks:
  1. 归一只为缺失的 `designConfirmation` 补 `null` 默认，旧字段原样透传、不改写。
  2. 旧记录缺 `designConfirmation` 时读取不抛错。
  3. 历史记录已有 `autonomy`（含旧默认 `manual`）不被归一改写、不迁移为 `semi`。
- Expected: 历史 task.json 解析成功且读为 null；自治度字段保持原值。

### SR4 新建自治度入参归一

- Covers: AC9
- Target: `packages/core/src/task/task-ops.ts#resolveCreateAutonomy`
- Checks:
  1. `undefined` 与 `''` 归一为 `AUTONOMY.SEMI`。
  2. 显式 `manual`/`semi`/`auto` 原样放行。
  3. 其余取值 fail loud，错误文案注明默认值改为 `semi`。
- Expected: 缺省/空串路径落 `semi`，显式三值不变，非法值仍抛可判定错误。

### SR5 存储类型唯一出口

- Covers: AC3
- Target: `packages/core/src/task/storage/index.ts`
- Checks:
  1. `TaskDesignConfirmationRecord` 经 storage 索引导出。
- Expected: 外部不直接从 `records.ts` 引入新类型。

### SR6 共享设计态读取器与依赖边界

- Covers: AC3, AC4
- Target: `packages/core/src/task/design/confirmation.ts#readDesignConfirmationState`
- Checks:
  1. 返回 `draft`、`manifest`、`stableViewsPresent`、`issues` 聚合状态（`DesignConfirmationState`）。
  2. 文件只做设计态读取，不导入 `doc-review` 或 `state` 任何模块，无 autonomy 判断，无写口。
  3. 不新增任何回边依赖。
- Expected: `confirmation.ts` 无 `doc-review`/`state` 导入；`align.ts` 仅允许 `state/index`、`design/confirmation`、`design/model`、`storage/index`（type-only）与 `workspace/locate` 依赖；`doc-review → design/align`、`doc-review → design/confirmation`、`state/confirm → design/confirmation`、`state/guards → design/confirmation` 四条外部允许边成立。

### SR7 semi 自动 PRD 与确认写口

- Covers: AC1, AC2, AC3
- Target: `packages/core/src/task/state/confirm.ts#confirmDesign,#confirmPrd,#assertSemiDesignConfirmed`
- Checks:
  1. `confirmPrd` 自动条件改为非 manual：semi/auto 自动摘要、`source: 'auto'`、写 `autonomy` 快照；manual 仍需非空 summary。
  2. `confirmDesign` 校验任务未完成、`autonomy=semi`、非空摘要、正整数 revision，只写 `source: 'user'` 的 `designConfirmation`。
  3. `confirmPrd` 写记录前调用 `assertSemiDesignConfirmed`；该卫语句同时要求 `view.autonomy === AUTONOMY.SEMI` 且共享设计态为 required/existing 才校验，通过后才比对 manifest 版本与 `designConfirmation` 版本/人工来源，否则直接放行。
  4. 校验失败抛错且零写入；force 不可绕过。
- Expected: semi 非设计 `confirmPrd` 无需摘要落 auto 凭据；semi required/existing 缺设计确认时 `confirmPrd` 抛错且 `designConfirmation`/`alignment` 均未写入。

### SR8 确认写口导出

- Covers: AC3
- Target: `packages/core/src/task/state/index.ts`
- Checks:
  1. 导出 `confirmDesign`；`confirmPrd`/`confirmPlan` 导出不变。
- Expected: `state/index.ts` 导出含 `confirmDesign`。

### SR9 design align 编排

- Covers: AC3
- Target: `packages/core/src/task/design/align.ts#collectDesignTargetIssues,#reviewDesignAlignment,#confirmDesignAlignment`
- Checks:
  1. `collectDesignTargetIssues` 入参为单个对象（含共享状态与当前 autonomy），直接消费 `state.issues`，用 `AUTONOMY.SEMI` 常量追加 `autonomy=semi` 与目标合法性检查，不重算产物或版本。
  2. 每次 align 调用内 review/confirm 只执行一次 read + collect 并共享同份聚合结果。
  3. `confirmDesignAlignment` 成功时调用 `confirmDesign`，返回 `target=design`、`designConfirmation`、当前 `alignment`/`planConfirmation`。
- Expected: 编排结果含三类凭据；依赖边满足 SR6 白名单。

### SR10 align 目标分流与 blocker

- Covers: AC1, AC3
- Target: `packages/core/src/task/doc-review.ts#executeAlignInternal,#collectDesignConfirmationBlockers`
- Checks:
  1. `AlignTarget` 含 `'design'`；design confirm 只路由 `confirmDesignAlignment`，不调用 `confirmPrdAlign`。
  2. review 与三类 confirm 结果（`AlignReviewResult`、`PrdConfirmResult`、`PlanConfirmResult`、`DesignConfirmResult`）均暴露 `designConfirmation`。
  3. `collectDesignConfirmationBlockers` 复用共享设计态。
  4. 文件不超过 600 行。
- Expected: `target=design` 路径独立；`doc-review.ts` 行数 ≤ 600。

### SR11 设计版本守卫

- Covers: AC4
- Target: `packages/core/src/task/state/guards.ts#guardDesignVersionReady`
- Checks:
  1. 保留 PRD/PLAN/check 版本比对。
  2. 当前 semi 设计任务要求 `designConfirmation` 存在。
  3. 已有 `designConfirmation`（任何自治度下）无条件与 manifest 比对版本。
- Expected: semi 确认后切 auto 仍拦截改版；守卫不在 `FORCEABLE_GUARD_GATES` 内，force 无效。

### SR12 doctor 确认规则独立模块

- Covers: AC7
- Target: `packages/core/src/workspace/doctor-confirm-rules.ts#POST_ALIGNING_STAGES,#checkConfirmCompleteness`
- Checks:
  1. `POST_ALIGNING_STAGES` 与 `checkConfirmCompleteness` 迁入新模块，函数接收 `projectRoot`。
  2. 缺 PRD 告警仅保留 manual；semi 不再因缺人工 PRD 事后告警。
  3. 新流程标记（`alignment.source=auto` 且 `alignment.autonomy=semi`）存在但 `designConfirmation` 缺失时告警；旧格式 null 字段零新增告警。
  4. 非空 `designConfirmation` 与 manifest 版本不一致时告警。
  5. 保留审计快照检查与评审轨道矛盾态检查；不自动修复、不迁移。
- Expected: 新模块存在，规则收窄为新口径，且对历史任务只读。

### SR13 doctor 检查规则迁出源

- Covers: AC7
- Target: `packages/core/src/workspace/doctor-check-rules.ts`
- Checks:
  1. `POST_ALIGNING_STAGES` 与 `checkConfirmCompleteness` 已迁出至 `doctor-confirm-rules.ts`，本文件不再包含确认完整性规则。
  2. 文件头部注释中"manual/semi 过了对齐期必须有 PRD 确认记录"的旧口径已更新或移除。
  3. 其余 doctor 检查规则保持保留。
- Expected: 确认规则唯一事实源为 `doctor-confirm-rules.ts`。

### SR14 doctor 检查装配

- Covers: AC7
- Target: `packages/core/src/workspace/doctor-checks.ts#collectChecks`
- Checks:
  1. `collectChecks` 改接新模块的 `checkConfirmCompleteness`。
- Expected: 装配切换后 doctor 检查路径不变。

### SR15 注入面工具说明

- Covers: AC6, AC9
- Target: `packages/core/src/injection/surface.ts#TOOL_DESCRIPTIONS,#TOOL_SNIPPETS,#PARAM_DESCRIPTIONS`
- Checks:
  1. `taskAutonomy` 描述改为 semi 自动记录 PRD/PLAN。
  2. `taskAlign` 描述/snippet 含 `target=design` 三分支；`summary` 描述改为"manual 内容确认及 semi 设计确认必填，其余自动路径忽略"。
  3. `taskCreate` 与 `PARAM_DESCRIPTIONS.autonomy` 注明缺省/空串默认 `semi`，显式三值不变。
  4. 不再出现"semi 的 PRD 保持人工"旧口径及"defaults to manual"旧默认值表述。
- Expected: surface 文案同时满足新三档语义与 AC9 默认值。

### SR16 workflow 契约

- Covers: AC6, AC8
- Target: `packages/core/resources/workflow/workflow.md`
- Checks:
  1. 1.1/1.4、planning 面包屑、norms 的 Autonomy/内容确认条目按新三档改写。
  2. 1.1 与 SKILL 收敛协议逐字写明 semi 设计四段顺序：`target=design action=review` 就绪 → 用户确认设计稿 → `target=design action=confirm` 带非空摘要 → 独立 `target=prd action=confirm` 自动记录。
  3. front-matter `version` 未变（无 states/步骤集结构变化）。
- Expected: 旧"两道固定确认/合并确认"表述消失；版本号不变。

### SR17 alignment skill

- Covers: AC6
- Target: `packages/core/resources/skills/workloom-alignment/SKILL.md`
- Checks:
  1. 收敛协议、Autonomy、Boundaries、Completion criteria 与新语义一致。
  2. semi 设计四段顺序逐字写明。
- Expected: 旧 semi 口径消失。

### SR18 ui-design 参考

- Covers: AC6
- Target: `packages/core/resources/skills/workloom-alignment/references/ui-design.md`
- Checks:
  1. 设计确认段改为"设计稿人工确认 + 自动 PRD"新表述。
- Expected: 不再写"PRD 正文与设计预览同一次确认"。

### SR19 evals 场景

- Covers: AC6
- Target: `packages/core/resources/skills/workloom-alignment/evals/evals.json`
- Checks:
  1. 固定收敛场景更新。
  2. 新增含完整调用顺序的 semi 设计分支（新 eval id）。
- Expected: 新 eval id 可被 `skills.test.ts` 定位并断言四段顺序。

### SR20 README 中文

- Covers: AC6
- Target: `README.md`
- Checks:
  1. 计划与确认说明改为新三档。
  2. 设计任务凭据说明含 `designConfirmation`。
- Expected: 旧句式（semi 只自动 PLAN）在中文 README 消失。

### SR21 README 英文

- Covers: AC6
- Target: `README.en.md`
- Checks:
  1. 计划与确认说明改为新三档。
  2. 设计任务凭据说明含 `designConfirmation`。
- Expected: 旧句式（semi auto-records the PLAN only）在英文 README 消失。

### SR22 CHANGELOG

- Covers: AC6
- Target: `CHANGELOG.md`
- Checks:
  1. Unreleased 记录本次行为、`designConfirmation` 新凭据与默认自治度调整。
- Expected: 有条目且只记本次变更。

### SR23 插件 align 与 create schema

- Covers: AC3, AC6, AC9
- Target: `packages/dsh-workloom/src/tooling/tasks.ts`
- Checks:
  1. align schema `target` 枚举为 `prd`/`plan`/`design` 三值；参数映射接受 `design`。
  2. 子代理限制文案改为"PRD/PLAN/design 均由用户决定"。
  3. create schema `autonomy` 参数描述注明缺省默认 `semi`。
- Expected: 插件投影三值 target、新文案与 AC9 默认值说明。

### SR24 core 状态机测试

- Covers: AC1, AC2, AC9
- Target: `packages/core/test/state-machine.test.ts`
- Checks:
  1. semi 非设计 PRD 确认自动记录（`source: 'auto'`、`autonomy: 'semi'`）且无需摘要。
  2. light 豁免、manual 仍需摘要、PLAN 评审清洁门禁断言保留。
  3. 新建缺省 autonomy 任务按 semi 推进的断言存在。
- Expected: AC1/AC2/AC9 行为在状态机测试层有红绿保护。

### SR25 设计生命周期测试

- Covers: AC3, AC4
- Target: `packages/core/test/design-lifecycle.test.ts`
- Checks:
  1. required/existing/none 三路径探针保留并更新。
  2. 三类凭据字段集（含 `designConfirmation` 五字段）断言存在。
  3. 版本守卫：改版拒绝、重新确认放行、semi 确认后切 auto 仍拦截。
  4. auto 设计任务无需设计确认、manual 设计任务只需摘要两条回归存在。
- Expected: AC3/AC4 行为在设计生命周期测试层有红绿保护。

### SR26 任务操作编排测试

- Covers: AC3, AC5
- Target: `packages/core/test/task-ops.test.ts`
- Checks:
  1. align 编排：design 调用零 PRD 写入、PRD 失败不回滚设计凭据、两次调用成功同版凭据、两次调用间改版时 PRD 版本不符拒绝。
  2. 自治度切换三值互切不改写既有确认记录。
- Expected: AC3/AC5 行为在任务操作测试层有红绿保护。

### SR27 任务存储测试

- Covers: AC5, AC9
- Target: `packages/core/test/task-store.test.ts`
- Checks:
  1. 新建任务缺省/空串 autonomy 落 `semi`、显式三值不变的断言存在。
  2. PRD/PLAN/designConfirmation 三类凭据字段集断言存在（含设计确认五字段）。
  3. start 门禁样本含三类凭据键集合。
- Expected: AC5/AC9 行为在任务存储测试层有红绿保护。

### SR28 doctor 测试

- Covers: AC7
- Target: `packages/core/test/doctor.test.ts`
- Checks:
  1. 旧格式任务零新增告警。
  2. 新流程 semi 自动 PRD 存在但设计确认缺失时告警。
  3. 设计确认版本与 manifest 不一致告警。
  4. semi 自动 PRD 无误报；审计快照缺失仍告警。
- Expected: AC7 行为在 doctor 测试层有红绿保护。

### SR29 surface 契约测试

- Covers: AC6
- Target: `packages/core/test/surface.test.ts`
- Checks:
  1. taskAlign 工具名称/描述/snippet/参数描述契约指向新语义（含 `target=design` 与 summary 新规则）。
- Expected: AC6 在 surface 测试层有红绿保护。

### SR30 资源契约测试

- Covers: AC6
- Target: `packages/core/test/contract-asset.test.ts`
- Checks:
  1. 直接读取 `README.md`/`README.en.md` 断言旧句式缺席、新关键词存在。
  2. workflow norms/planning 断言与两次人工确认旧断言更新。
- Expected: AC6 在资源契约测试层有红绿保护。

### SR31 插件任务工具测试

- Covers: AC3, AC6, AC9
- Target: `packages/dsh-workloom/test/tasks.test.ts`
- Checks:
  1. align schema 含 `design` 枚举与主会话限制文案断言。
  2. create schema autonomy 描述断言含默认 `semi`。
- Expected: AC3/AC6/AC9 在插件任务工具测试层有红绿保护。

### SR32 插件 skill 资源测试

- Covers: AC6
- Target: `packages/dsh-workloom/test/skills.test.ts`
- Checks:
  1. 按新 eval id 找到 semi 设计分支并断言四段顺序。
- Expected: AC6 在插件 skill 测试层有红绿保护。

### SR33 dist dts 锚点测试

- Covers: AC8
- Target: `packages/core/test/dist-dts.test.ts`
- Checks:
  1. 手写 `.d.ts` 锚点与 dist 产物字节相等的断言覆盖本次新增/修改的 src 模块。
- Expected: 构建后分发一致。

### SR34 core dist 镜像测试

- Covers: AC8
- Target: `packages/core/test/dist-mirror.test.ts`
- Checks:
  1. src 源文件集合与 dist `.js` 集合镜像相等，含 `task/design/confirmation`、`task/design/align`、`workspace/doctor-confirm-rules` 产物。
- Expected: 镜像相等且无已删模块残留。

### SR35 插件 dist 镜像测试

- Covers: AC8
- Target: `packages/dsh-workloom/test/dist-mirror.test.ts`
- Checks:
  1. 插件 src 与 dist 文件集合镜像相等。
- Expected: 插件镜像相等。

### SR36 域 dts 分发脚本

- Covers: AC8
- Target: `packages/core/scripts/copy-domain-dts.mjs`
- Checks:
  1. core build 后仍执行该脚本，脚本内容未被破坏。
- Expected: dist 手写 dts 锚点分发机制不变。

### SR37 标准验证脚本

- Covers: AC8
- Target: `package.json`
- Checks:
  1. 根 `lint`/`typecheck`/`build` 脚本保持既有形态。
- Expected: 标准验证命令入口未漂移。

## Runtime Cases

### C1 core 定向行为测试

- Covers: AC1, AC2, AC3, AC4, AC5, AC7, AC9
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 两个包均为 Node ESM 库，既有测试体系即 `node:test`；本任务无 UI 产物，无需浏览器或视觉 runner。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 任务实现已按计划步骤 1–6 完成并落盘。
- Steps:
  1. `cd packages/core && node --test test/task-store.test.ts test/state-machine.test.ts test/design-lifecycle.test.ts test/task-ops.test.ts test/doctor.test.ts`
- Expected:
  1. 命令退出码为 0。
- Evidence:
  - `case-evidence/c1-core-targeted.log`
- Cleanup: `none`

### C2 core 文案契约测试

- Covers: AC6
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1。
- Target: `packages/core`
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 5 的文案与资源改动已落盘。
- Steps:
  1. `cd packages/core && node --test test/surface.test.ts test/contract-asset.test.ts`
- Expected:
  1. 命令退出码为 0。
- Evidence:
  - `case-evidence/c2-core-copy.log`
- Cleanup: `none`

### C3 插件 align 与 skill 测试

- Covers: AC3, AC6, AC9
- Design screens: `none`
- Runner: Node.js `node --test`（Node ≥ 22，本机 v26.13.1）
- Selection reason: 同 C1。
- Target: `packages/dsh-workloom`
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 插件 schema 与 skill 资源改动已落盘。
- Steps:
  1. `cd packages/dsh-workloom && node --test test/tasks.test.ts test/skills.test.ts`
- Expected:
  1. 命令退出码为 0。
- Evidence:
  - `case-evidence/c3-plugin-align.log`
- Cleanup: `none`

### C4 批量文案消费者检查

- Covers: AC6, AC9
- Design screens: `none`
- Runner: `grep`（ripgrep 语法）批量检索
- Selection reason: 文案消费者为静态文本，批量 grep 是对"全部消费者无遗漏"最直接的判定手段；呼应 code-style 的 red-green-expectations（覆盖同一枚举的全部措辞变体）。
- Target: `packages/core/src`、`packages/core/dist`、`packages/dsh-workloom/src`、`packages/dsh-workloom/dist`、`packages/core/resources`、`README.md`、`README.en.md`
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
  2. 计划步骤 5 完成，步骤 6 已重建 dist。
- Steps:
  1. 以研究报告 20 处消费者清单为底册，逐处核对新口径就位。
  2. 检索旧句式变体并预期零匹配：`the PRD confirmation stays human`、`semi keeps the PRD confirmation human`、`semi auto-records the PLAN only`、`semi auto-records the PLAN confirmation`、`defaults to manual`、`只自动记录 PLAN`、`第二道固定内容确认`、`second and last fixed content confirmation`、`no third fixed content confirmation`、`confirms the PRD content and the key design preview in the same confirmation`、`两道固定确认`。
- Expected:
  1. 全部旧句式在上述目录零匹配。
  2. 20 处消费者均呈现新口径。
- Evidence:
  - `case-evidence/c4-copy-consumers.log`
- Cleanup: `none`

### C5 依赖边界探针

- Covers: AC3
- Design screens: `none`
- Runner: `grep` 导入探针
- Selection reason: 依赖边界是静态结构约束，grep 导入语句即可判定，无需运行行为。
- Target: `packages/core/src/task/design/confirmation.ts`、`packages/core/src/task/design/align.ts`
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. `pnpm -r build` has run first, so both package dist trees mirror src before any runtime case executes (build ordering precedes every step).
- Steps:
  1. 检索 `confirmation.ts` 的全部 import，确认不含 `doc-review` 与 `state` 模块。
  2. 检索 `align.ts` 的全部 import，确认仅为 `state/index`、`design/confirmation`、`design/model`、`storage/index`（type-only）与 `workspace/locate`，且无回边。
- Expected:
  1. 完整依赖白名单成立，无越界导入。
- Evidence:
  - `case-evidence/c5-dependency-probe.log`
- Cleanup: `none`

### C6 标准全量验证

- Covers: AC8
- Design screens: `none`
- Runner: `pnpm`（lint / typecheck / build / test 全链）
- Selection reason: AC8 的验证方法就是标准验证命令本身；链路顺序由计划步骤 6 固定。
- Target: 仓库根
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. 计划步骤 1–5 全部完成，无仍在写入的 executor。
- Steps:
  1. `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test`
- Expected:
  1. 链路各命令退出码均为 0。
- Evidence:
  - `case-evidence/c6-standard-verify.log`
- Cleanup: `none`

### C7 dist 产物与提交范围

- Covers: AC8
- Design screens: `none`
- Runner: `test -f` / `git diff` 检查
- Selection reason: 构建产物存在性与 diff 范围是文件系统与 git 事实，直接检查即可判定。
- Target: `packages/core/dist`、`packages/dsh-workloom/dist`、git 工作区
- Environment: worktree `workloom/12-09-semi-design-confirmation`
- Preconditions:
  1. C6 已完成，`dist` 已重建。
- Steps:
  1. 确认 `packages/core/dist/task/design/confirmation.js`、`packages/core/dist/task/design/align.js`、`packages/core/dist/workspace/doctor-confirm-rules.js` 存在。
  2. `git diff --name-only main...HEAD`（含未提交改动清单）比对任务预期文件集，确认无任务外改动。
- Expected:
  1. 三个新产物存在。
  2. diff 仅含任务预期改动。
- Evidence:
  - `case-evidence/c7-dist-scope.log`
- Cleanup: `none`

## Coverage

- Tool: Node.js ≥ 22 内置 test runner coverage（`--experimental-test-coverage --test-reporter=lcov`），与 `LANGUAGE_DEFAULTS` 的 typescript/javascript 默认一致。
- Instrumentation: 两个包的全量测试套件以 lcov reporter 重跑，产出按文件合并；再按 `repo/workflow` 的 incremental-coverage 规则以 `main...HEAD`（merge-base 语义）重算任务 diff 新增/修改可执行行的行覆盖，阈值严格大于 90%。
- Aggregate command:
  ```bash
  cd packages/core && node --test --experimental-test-coverage --test-reporter=lcov --test-reporter-destination=coverage/lcov.info 'test/*.test.ts' 'resources/skills/workloom-packages-scan/scripts/*.test.ts' 'resources/scripts/*.test.mjs'
  cd packages/dsh-workloom && node --test --experimental-test-coverage --test-reporter=lcov --test-reporter-destination=coverage/lcov.info 'test/*.test.ts'
  ```
- Scope: 任务 diff（`main...HEAD`）中新增与修改的可执行行（TS/JS/MJS）；删除行不计入分母。
- Exclusions:
  - `packages/core/dist/`: build output; mirrors src, rebuilt in the same commit
  - `packages/dsh-workloom/dist/`: build output; mirrors src, rebuilt in the same commit
  - `packages/core/resources/`: non-executable workflow/skill/eval assets guarded by contract-asset tests
  - `README.md`: documentation, non-executable
  - `README.en.md`: documentation, non-executable
  - `CHANGELOG.md`: documentation, non-executable
  - `packages/*/test/*.test.ts`: test entry files are not instrumented by the node:test lcov reporter; their correctness is enforced by the suites themselves (C1-C3) passing
  Pattern semantics: a trailing `/` prefix-matches a whole directory subtree, an exact path without globs matches one file, a single `*` is anchored within its own path segment (never crosses `/`), and a `**` segment crosses directory levels (zero or more levels mid-pattern, any remaining path at the tail).
- Raw outputs:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh.info`
  - `coverage/diff-coverage.json`
  - `coverage/coverage-check.log`

## Traceability

| AC | Static review | Runtime cases |
| --- | --- | --- |
| AC1 | SR7, SR10, SR15, SR24 | C1 |
| AC2 | SR7, SR24 | C1 |
| AC3 | SR1, SR5, SR6, SR7, SR8, SR9, SR10, SR23, SR25, SR26, SR31 | C1, C3, C5 |
| AC4 | SR6, SR11, SR25 | C1 |
| AC5 | SR1, SR2, SR3, SR26, SR27 | C1 |
| AC6 | SR15, SR16, SR17, SR18, SR19, SR20, SR21, SR22, SR23, SR29, SR30, SR31, SR32 | C2, C3, C4 |
| AC7 | SR3, SR12, SR13, SR14, SR28 | C1 |
| AC8 | SR16, SR33, SR34, SR35, SR36, SR37 | C6, C7 |
| AC9 | SR2, SR3, SR4, SR15, SR23, SR24, SR27, SR31 | C1, C3, C4 |

tasks/12-03-ui-designer-openpencil:mx8ishaak4j80pp8 — 冲突声明：Executor contract（动手前读 PRD Requirements/Acceptance Criteria、四维度逐项审阅、仅写 `plan-review.md`、不改 plan/prd/任何代码、按轮追加、P0/P1/P2 分级、无用户通道）覆盖并优先于任务提示中的「重点压力检查清单」口径；本轮按契约执行，先声明一次，后文不再重复。

## 第 1 轮审阅（2026-12-04，agent-8 / Judger）

- 审阅对象：`.workloom/tasks/12-03-ui-designer-openpencil/plan.md`（170 行，11 个步骤，Design decisions 14 条）。
- 基线：同目录 `prd.md` 的 Requirements（R1–R24）与 Acceptance Criteria（AC1–AC13）、Alignment Decisions、Edge Cases。
- 方法：逐维度核对（Conformance / Fidelity / Feasibility / Quality）；所有结论以真实代码文件与可执行命令为准，未引用「实现后代码」。研究材料仅在需要时按需读取（三份 research + 相关 spec 索引，均为定向范围）。
- 本轮只新增本文件；plan.md、prd.md、所有 `packages/`/README 文件均未改动。

### 核验结论速览

| 维度 | 结论 |
| --- | --- |
| Conformance | 11 个步骤的 Edit 均含 Input / Output / Preconditions / Procedure / Failure 五字段且顺序正确；但 AC4/AC11 无 Verify 关闭，若干 Verify 不是可执行命令（P2）。 |
| Fidelity | Covers 行覆盖 AC1–AC13 全部；R1–R24 编号齐全（顺序非升序但无缺号），每条 AC 都有验证方法，PRD 无格式缺口。但 AC4/AC10 的桌面/遥测验证被延后或无可验证对象，F-09/P2-01 记录。 |
| Feasibility | 所列真实源码符号、测试文件、`node --test` / `mise exec node@22` / `pnpm -r test` / 各包 typecheck·build 脚本全部存在且可运行；无「实现后代码」。但 6 个执行/验收回环存在硬冲突或不可无歧义实现（F-01～F-08）。 |
| Quality | 与研究实测结论、concurrency/layering/dependency/language/deployment 规范存在未采纳的更优方案或未声明约束（F-04、F-09、P2-03/04）。 |

**优先处理的 P0/P1（会导致执行失败或验收失真）**：F-01、F-02、F-03、F-04、F-05、F-06、F-07、F-08、F-09。

### 已核验为真实的锚点（节选，证明未凭空断言）

- `executor-roles.ts`：`EXECUTOR_ROLES` 五值冻结、`ROLE_LABELS`、`LEGACY_KIND_TO_ROLE`、`isExecutorRole`、`normalizeExecutorRole`、`tryNormalizeExecutorRole` 均存在；`LEGACY_KINDS` 五值。
- `local-prompts.ts:36,62` `LOCAL_FRAGMENT_TARGETS` / `TARGET_BY_FILE`；`session-context.ts:449,470` 「五角色各一行（顺序 = EXECUTOR_ROLES）」；`migrate-config.mjs:173` `allowed: researcher/developer/frontend-developer/checker/judger`。
- `surface.ts:28,46,78,106` `TOOL_NAMES`(14) / `TOOL_DESCRIPTIONS` / `TOOL_SNIPPETS` / `PARAM_DESCRIPTIONS`；`surface.ts:69,169` 逐字列五角色；`index.ts` 公共导出面存在。
- `records.ts:37,221,249,264` `FILE_NAMES`(4) / `TaskRecord`（无 design 字段）/ `case.designSession` / `planReview?`；`create.ts:156,230,375` `buildTaskRecord` / `LOG_SEEDS`(仅 implement/check) / `createTaskInternal`；`read-write.ts:112,183` `normalizeTaskRecord` / `writeTaskRecord`。
- `doc-review.ts:282,316,354,407` `reviewAlign` / `confirmPrdAlign` / `confirmPlanAlign` / `reviewCase`；`AlignReviewResult.readyToConfirm`(:73)、`CaseReviewResult.designSession`(:121)；`doc-review.ts:8`「不完整的草稿照样可读，就绪与否由 readyToConfirm 表达」。
- `guards.ts:105,164,255,276,292` `guardStartReady` / `guardUiDispatchReady` / `GUARDS` / `FORCEABLE_GUARD_GATES`（不含 `case-outcome-ready`）/ `evaluateGuard`。
- `case-structure.ts:69,374,382` `CASE_STRUCTURE` / `inspectCaseStructure` / `CASE version must be 1`；`case-gates.ts:113,158,283,314,320,338` `evaluateCaseExecutionGate` / `sessionChainReaches` / `evaluateCaseOutcomeGate`（开头 `if (task.case?.required !== true) return []`）/ `RESULT version must be 1` / `item.status !== 'passed'` 拒 blocked。
- `tracks.ts:31-37,89` `PLAN_REVIEW_EDGES`（none→reviewing / reviewing→revising / reviewing→clean / revising→reviewing，`clean` 无出边）与 `recordPlanReview`；`values.ts:58` `REVISING='revising'`。
- `executor-dispatch.ts:26,65` `NATIVE_TOOLS`(15) / `buildAllowFilter(visibleNames, toolsConfig)`；`executor-tools.ts:41` `buildAllowList`（基集=`nativeTools ∩ visible`，`excludes` 静默过滤、插件工具默认不入）；`executor.ts:321-323` 调用点；`executor-guard.ts:38,111-143` `WRITE_GUARDED_ROLES=[researcher,judger]` 与 `.workloom/` 域；`executor-toolface.ts:95-104` `applyToolface`。
- `dispatch-scan.ts:43` `scanDispatchRecords`（返回 `taskRelPath` + `dispatch`，无 stage）；`tasks.ts:14,402` `delegationDepthOf`；`executor-continuation.ts:130` `locateContinueChildId`；`plugin.ts:118,121` `registerExecutor` / `registerTaskTools`。
- `prompt-compose.ts:62,209` `JSONL_FILES` / `buildInternal`；`resources-manifest.ts:54` `SKILL_ENTRIES`；`prd-structure.ts:660` `inspectPlanDoc`（无 Design revision 概念）。
- 命令实测：`node -v`=v26.13.1；`mise exec node@22 -- node -v`=v22.23.5；`cd packages/core && node --test test/executor-roles.test.ts`=pass 8/fail 0；core 与 dsh-workloom 均有 `test`/`typecheck`/`build` 脚本，root 有 `lint`/`typecheck`/`build`，`pnpm -r test` 可解析到两个包。Step 1/7/8/9 列出的既有测试文件全部存在。

---

### F-01 — P1 — `required` 首次 create 前无正整数 revision；草稿解析与确认就绪被混用

- **维度**：Fidelity + Feasibility（对应主会话自查疑点 1）。
- **Plan 锚点**：步骤 2 `Edit.Procedure`（「从 UI Design 小节读取 Design mode/source/revision，required 必须 source=design/ui.fig 且有正整数 revision」）、`Edit.Failure`（「required 缺产物字段…均返回稳定 issue code」）；Design decisions #6（「PRD 的 Design mode/source/revision 是需求与确认依据」）、#9（「只有 create/revise/adopt 增加 revision」）；步骤 4 `Edit.Procedure`；步骤 8 `Edit.Output`（「同一套 design issues 同时驱动 readyToConfirm、confirm、start、frontend/check dispatch 与 archive 前置验证」）、`Edit.Procedure`（「start/PLAN confirm 再比对 plan.md 的 Design revision」）。
- **证据与冲突**：`required` 的 `.fig` 与首个 revision 只能由 `create`（步骤 4）产生，而 `create` 绑定「发起 UI Designer 的 designSession」，该会话按 R8 只能在「PRD 的 UI 要求稳定后」派发。于是步骤 2 在 1.1 草稿解析阶段就要求 PRD `## UI Design` 里存在 `source=design/ui.fig` 与正整数 `revision`，与「revision 仅由 create 产生」构成先后死结。计划没有任何步骤定义**谁来把 `Design revision` 写进 prd.md 与 plan.md**：步骤 8 要「比对 plan.md 的 Design revision」，但 Target 未含 `prd-structure.ts` / `inspectPlanDoc`（已核验其无该字段）或 plan 模板字段；步骤 7 Target 也未列 plan.md 结构。同时步骤 8 把 `readyToConfirm`（`doc-review.ts:8` 明确草稿可读、就绪由 readyToConfirm 表达）、`confirm`、`start`、派发、`archive` 全部接到**同一套** `collectDesignIssues`，未区分「草稿声明只需 mode/source/reason」与「确认就绪需要完整产物 + revision」。结果是 AC5 的五类夹具（设计缺失 / 产物不完整 / 版本不一致 / 需求未稳定 / 完整）无法判定 revision 何时为正整数，`readyToConfirm` 的 false→true 迁移不可执行，AC2/AC5/AC6 会被扭曲。
- **修正建议**：把校验拆成两个函数并写进 Target——草稿解析（仅 mode/source/reason，允许 revision 缺省）与确认就绪（完整产物 + revision）；明确 revision 的写入者与时机（建议 `create` 把 revision=1 写回 PRD `## UI Design`，planner 在 plan.md 记录同一 revision，二者均纳入 `inspectPrdStructure` / `inspectPlanDoc` 与 Step 7/8 Target）；在步骤 4 补一条 `草稿 → create → review/confirm` 的 bootstrap 测试，断言 `readyToConfirm` 在前为 false 且带具体原因、在后为 true；明确「pre-create 草稿仍可读」沿用 `doc-review.ts:8` 语义。

### F-02 — P1 — `existing` 没有 import/adopt 路径，却被迫产出统一 manifest/previews 供 frontend/checker inspect

- **维度**：Fidelity + Feasibility（对应主会话自查疑点 2）。
- **Plan 锚点**：Design decisions #12（「只有设计模式为 required/existing 的任务强制 v2、设计版本映射和运行证据」）；步骤 7 `Edit.Procedure`（「为 required/existing 的 frontend/checker 注入 manifest/design.md/revision」）；步骤 8 `Edit.Procedure`（`collectDesignIssues` 聚合 `source/manifest/design.md/previews/tokens/assets、revision 和 designSession`）、`Edit.Preconditions`（「普通无 UI 任务不增加 issue」，即 `existing` 会增加 issue）；步骤 4/5（五种 action 与 R19 权限表）；步骤 9。
- **证据与冲突**：AC2 明确「只有 required 触发设计活动，existing、none 和小修改任务沿用相应现有流程」；R19 权限表中 `create/revise/export` 仅 UI Designer、`adopt` 仅主会话，且 R14 / Edge Cases 把 `adopt` 限定为「用户直接编辑 .fig 造成的版本变化」，PRD Non-goals 又排除「Figma 导入或往返兼容性」，五种 action 中没有 `import`。而「已有设计来源」（R3）完全可能不是 `.fig`（截图、设计文档、外部稿），`inspect`（基于 graph 的局部节点查询）对它根本不可用。但计划同时要求 `existing`：强制 CASE v2 + 设计版本映射（#12）、注入 `design/manifest.json` / `design.md` / revision（步骤 7）、通过 `collectDesignIssues` 纳入 readyToConfirm/start/archive（步骤 8）、CASE 每 screen 覆盖（步骤 9）。没有任何步骤、动作或角色能产出这些产物；按字面执行，`existing` 任务必然卡在就绪校验（AC2 被破坏），或实现者自行豁免使 #12/步骤 7/8/9 形同虚设（AC8/AC13 失真）。
- **修正建议**：二选一并写清楚。A. 为 `existing` 定义明确的 intake 步骤与产物生成者（把已有来源导入 `design/`，或由主会话生成只读 manifest/previews/tokens，并声明来源格式约束与 `inspect` 可用性边界），同时补 `existing` 夹具与对应 Target。B. 明确豁免：`existing` 不进 #12、不进步骤 7 的 manifest 注入、不进步骤 8 的 `collectDesignIssues`、不进步骤 9 的 v2 强制，并写明 frontend/checker 此时读外部来源路径而非 `inspect`。两种方案都要给 AC2 的四类任务夹具一个可判定结果。

### F-03 — P1 — 失效回环的写口与 `planReview` 合法边冲突，`clean → revising` 不可达

- **维度**：Feasibility + Fidelity（对应「设计 revision 与 PRD/PLAN/check 失效是否形成可执行回环」）。
- **Plan 锚点**：Design decisions #5（「可见修改会使既有 PRD/PLAN/check 凭据失效，由现有确认与检查守卫阻止继续使用旧版本」）；步骤 4 `Edit.Procedure`（「可见 revise/adopt 使 alignment/planConfirmation/check 失效并令 planReview=revising」）；步骤 8 `Edit.Procedure`。
- **证据与冲突**：`tracks.ts:31-37` 的 `PLAN_REVIEW_EDGES` 只有 `none→reviewing`、`reviewing→revising`、`reviewing→clean`、`revising→reviewing`，**`clean` 没有任何出边**；`recordPlanReview`(`tracks.ts:89-112`) 对非法边抛错；唯一调用者 `executePlanReviewMark`(`doc-review.ts:168-186`) 只收 `revising|clean`。PLAN 确认后 `planReview.phase === 'clean'`（`guards.ts:90-91` `guardPlanReviewClean` 放行），因此步骤 4 的「令 planReview=revising」在 R10 / AC6 最重要的「PLAN 已确认后的可见修改」分支上按现有写口必然抛错，失效回环从最关键的入口断开。另外 `records.ts:173` 与 `surface.ts:61` 声称「judger plan-review 派发成功自动置 reviewing」，但 `dispatch-records.ts` 全文无 `planReview` 写入（grep 零命中），`reviewing` 没有可达写口；「使 alignment/planConfirmation/check 失效」也需要新增清空写口（现有只有 `confirmPrd`/`confirmPlan` 写入，无清空 API），且 `autonomy=auto/semi` 会自动重记确认（`doc-review.ts:334-336,373-375`、`confirm.ts:156`），步骤 4 未说明如何抑制。
- **修正建议**：明确失效写口（经 `writeTaskRecord` 直接把 `alignment`/`planConfirmation`/`check`/`planReview` 置空，或新增并命名 `invalidateDesignCredentials` 符号纳入步骤 4 Target）；为 `clean→reviewing→revising` 补齐合法边或定义两步重入（Judger `purpose: plan-review` 派发 → `reviewing` → `workloom_task_planreview(revising)`），并把自动置 `reviewing` 的缺口一并处理；说明 `autonomy` 自动确认的处理；把 AC6 的「PLAN 已确认后修改」写成具体 green 测试，而不是只在步骤 4 Verify 写「版本单调递增」。

### F-04 — P1 — staging/历史快照/task.json 多文件提交没有跨文件原子原语，「保留最近完整设计」不可证明

- **维度**：Feasibility + Quality（对应「多文件提交能否真正保留最近完整设计」）。
- **Plan 锚点**：Design decisions #9（「单任务写锁 + staging 完整生成与校验 + 历史快照 + 原子提交/失败回滚」）；步骤 4 `Edit.Output/Procedure/Failure`（「在 staging 完成全部图、预览、tokens、assets 和 manifest 后保留旧版快照，再原子替换当前文件并写 task.json.design」「任一 staging/提交步骤失败即清理临时文件并恢复最近完整版本」）；步骤 5 `Edit.Procedure`（「inspect 可并发，其他 action 走串行写」）；步骤 8/10。
- **证据与冲突**：研究 `openpencil-sdk.md:24,153` 的 `writeFileAtomic` 是**单文件**原语（临时文件 + rename，失败只保护单个旧文件）。一次提交包含 `ui.fig` + `manifest.json` + `design.md` + 多张 PNG + tokens + assets + `task.json.design` 多个文件，不存在跨文件原子操作；步骤 4 用「原子替换当前文件」（单数）描述多文件，未定义提交协议（版本目录 + 单一指针原子切换 / 提交日志）。历史快照也没有落点：步骤 2/3/4 的 Target 从未命名 `design/history/` 或 `design/versions/`，步骤 8 的 `collectDesignIssues` 只看当前文件，步骤 10 却要求「从归档路径 inspect 并检查所有引用」——「恢复最近完整版本」读不到一个已定义的完整快照。并发上，`.workloom/spec/repo/code-style/concurrency.md:5` 要求「锁检查与被保护动作之间不得有 await 间隙」，但 staging 全程异步（动态 import、渲染、PNG 导出），步骤 4 的「同步锁/写队列」未说明如何在 await 链上保持互斥、`baseRevision` 校验与提交是否在同一临界区；`concurrency.md:7` 要求异步时序/进程存活性必须真机验证项，步骤 4/11 均没有。结果是 R11「必须保留最近一份完整设计」、AC7「失败零部分状态」、AC11 归档可读都无法由计划内的测试证明。
- **修正建议**：定义单一提交指针（如 `design/versions/<rev>/` 完整目录 + 一次原子写 `manifest`/pointer，`task.json.design` 作为最后提交的指针），并写明历史快照目录与格式；明确锁/队列实现、`baseRevision` 校验与提交同临界区、失败恢复读取上一完整快照的路径；把「中途失败 / 崩溃后恢复到最近完整版本」写成步骤 4 Verify 的具体测试；按 `concurrency.md:7` 在步骤 11 补真机并发/进程存活验证项。

### F-05 — P1 — `designSession` 与 `case.designSession` 同名冲突，「fallback 链」未定义，Step 5 授权链缺环

- **维度**：Feasibility + Fidelity（对应「designSession 与 fallback 的权限链」）。
- **Plan 锚点**：Design decisions #6（「task.json.design 只保存运行状态 {provider, revision, designSession, manifestPath, updatedAt}」）；步骤 4 `Edit.Procedure`（「create 绑定发起 UI Designer 的 designSession，revise 只接受该会话或其 fallback 链」）；步骤 5 `Edit.Procedure/Failure`（授权元组 `{root, taskRelPath, role, childId, stage}` 与 fail closed 列表）。
- **证据与冲突**：`case.designSession` 已存在于 `records.ts:249-253`，语义是 **CASE 设计轮的 childId**，被 `case-gates.ts:120,320` 与 `doc-review.ts:121,433` 消费；`sessionChainReaches`(`case-gates.ts:158-170`) 沿 `DispatchRecord.fallbackOf`（`records.ts:211`，**模型失败转移链**）判定。计划复用同名 `design.designSession` 却未声明二者区分。「fallback 链」在代码中没有对应概念：R10 的「继续原 UI Designer 会话」实际由 `locateContinueChildId`(`executor-continuation.ts:130-172`，`latest` 或显式 childId 的同角色校验) 保证，与 `fallbackOf` 无关。步骤 5 的授权元组不含 `designSession`/续接链，Failure 也未列会话校验；R19 要求「入口按调用者身份、角色、任务、路径、阶段校验」，但「只接受该会话」只落在步骤 4 服务层，未落到 adapter 边界与重启后的冷恢复（`executor-toolface.ts:48-60`、`executor-guard.ts:64-83` 都靠 `dispatches` 重建身份）。`adopt` 之后 designSession 归属也未定义。
- **修正建议**：给新字段改名（如 `design.ownerSession`）或显式声明与 `case.designSession` 无关；把「fallback 链」替换为 `locateContinueChildId` 的同角色续接语义并写明，或删除该词；把会话/childId 连续性校验加入步骤 5 授权元组、R19 权限表逐单元格测试与冷恢复路径（含 DSH 重启后从 `dispatches` 重建）；补一条 `adopt` 后 UI Designer 能否继续 `revise` 的测试。

### F-06 — P1 — 角色默认工具策略的「必需能力」校验可能破坏旧五角色

- **维度**：Fidelity + Feasibility（对应「角色默认工具策略是否破坏旧角色」）。
- **Plan 锚点**：Design decisions #8（「Frontend Developer 与 Checker 默认补入只读设计工具；用户显式 excludes 掉必需工具时派发 fail loud」）；步骤 6 `Edit.Output/Procedure/Failure/Preconditions`（「为 frontend/checker 默认追加设计工具」「允许为空或缺 workloom_design 时拒绝派发」「其他角色现有工具面不变」「NATIVE_TOOLS 原 15 名保持不变」）。
- **证据与冲突**：`buildAllowFilter(visibleNames, toolsConfig)`(`executor-dispatch.ts:65-72`) 无 role 入参；`buildAllowList`(`executor-tools.ts:41-81`) 基集恒为 `NATIVE_TOOLS`(15)，插件工具（含 `workloom_design`）默认不入、须经 `includes` 补入（`executor-tools.ts:9-10`），`excludes` 在结果上**静默过滤、不 fail loud**；`assertAllowListNonEmpty` 只判空。步骤 6 要「为 ui-designer 选择仅 8 个工具的基集并追加设计工具」又要求 `NATIVE_TOOLS` 保持 15，必然要引入 role→基集映射与 `includes` 注入，但 Target/Procedure 未命名该符号，也未说明 `workloom_design` 如何进入 `visibleNames`（`executor.ts:321` 取自主会话 `ctx.tools.schemas(parent)`）。更关键：`Failure` 的「缺 workloom_design 时拒绝派发」**未限定范围**；而 R20 只给 UI Designer 设计工具、R19 只给 frontend/checker `inspect`，researcher/developer/judger 按设计不应获得 `workloom_design`。若按字面全局拒绝，三类旧角色派发全部失败，直接违反 AC1「既有五角色行为保持不变」，且与同句「其他角色现有工具面不变」自相矛盾。decision #8 的「fail loud」也需要新增「结果集缺必需项即报错」的断言符号，Target 未列。
- **修正建议**：把「必需能力/workloom_design 缺失即拒绝」限定为设计模式且仅限 UI Designer（frontend/checker 按模式获得 `inspect`），并写明旧五角色在**所有非设计任务**的 `toolsAllow` 快照不变、补回归测试；命名 role→基集映射符号与 `includes` 注入点，说明 `visibleNames` 交集；把「必需项断言」函数写进步骤 6 Target 与 Verify。

### F-07 — P1 — CASE v1 兼容与模板升 v2 的存量副本冲突未定义，`case.required` early-return 会跳过 v2 强制

- **维度**：Feasibility + Fidelity（对应「CASE v1 兼容是否可无歧义实现」，前半）。
- **Plan 锚点**：Design decisions #12（「CASE/RESULT 模板升级为 v2，同时保留 v1 只读兼容」「只有设计模式为 required/existing 的任务强制 v2」）；步骤 9 `Edit.Procedure`（「模板升 version 2；解析器按 meta.version 分支，v1 走旧结构，v2 增加条件字段」「模板副本仍由现有 init 内容比对刷新」）、`Edit.Failure`（「设计任务使用 v1…均不能 ready/passed」）、`Edit.Preconditions`（「v1 fixture 原样保留」）。
- **证据与冲突**：`case-structure.ts:382` 与 `case-gates.ts:314` 硬拒 `meta.version !== 1`（两处都在 Target 内，需改）。研究 `workflow-tooling.md:199-221` 给出：模板副本按内容比对刷新（`case-templates.ts:73-117`），`assertCaseTemplatesReady`(`prompt-sections.ts:96-117`) 在副本过期时 fail loud 阻断 checker 派发并指引重跑 `workloom init`。步骤 9 只说「仍由现有 init 内容比对刷新」，未处理**已初始化项目的 v1 副本在升 v2 后被判 outdated** 的迁移路径与测试，也未区分「存量任务 v1 数据文件（只读兼容）」与「模板副本 v2（必须刷新）」两类对象。更关键：`evaluateCaseOutcomeGate`(`case-gates.ts:283-289`) 开头 `if (task.case?.required !== true) return []`，`case.required` 是 **CASE 是否启用**（start 时置位），不是设计模式；#12 的「按设计模式强制 v2」必须改这个 early-return，步骤 9 Procedure 完全未提及，照字面实现会让 v2 强制在 `case.required=false` 的任务上被整段跳过。
- **修正建议**：明确 v1 数据文件只读兼容 + v2 模板副本升级迁移（`workloom init` 时机、过期副本 fail loud 测试）；把 `case-gates.ts` 的 `case.required` early-return 改为按设计模式判定并写进步骤 9 Procedure/Target；补「v1 非设计样例通过」与「v1 设计任务被拒」两类测试，并把 `case-templates.test.ts` 的副本刷新用例纳入 Verify 的具体断言。

### F-08 — P1 — v2 跨平台证据的字段结构与「证据真实性」判定不可无歧义实现

- **维度**：Fidelity + Feasibility（对应「v2 跨平台证据是否可无歧义实现」，后半）。
- **Plan 锚点**：Design decisions #12（「runner、target、environment 是开放字符串，由 Checker 选择、主会话复核，工具不推断平台」）；步骤 9 `Edit.Output`（「v2 Design Baseline、Design screens、Runner/Selection reason/Target/Environment，以及 RESULT designRevision、Design verification 和实际运行证据」）、`Edit.Procedure`（「v2 增加条件字段」「RESULT 必须重述实际 runner/environment/command/exit code 和 case-evidence 路径；工具不强制 browser」）、`Edit.Failure`（「证据指向 design preview、证据缺失/为空、版本不一致或 blocked 均不能 ready/passed」）、`Edit.Verify`（「四类平台 v2 样例按实际证据判定」）。
- **证据与冲突**：`CASE_STRUCTURE`(`case-structure.ts:69-85`) 冻结 6 个 caseSections / 6 个 cFields / 7 个 resultSections，`inspectCaseStructure` 按固定清单校验；`evaluateCaseOutcomeGate`(`case-gates.ts:283-349`) 只解析固定 RESULT 段与 `resultItems` 状态。步骤 9 要新增多个小节/字段，却未给出字段名、所在小节、必填/可选、以及 `parseItems`/`resultItems`/`sectionMap` 的解析改动点；「开放字符串不维护白名单」与「runner/理由/环境为空不能 passed」只定义了非空校验，没有定义 CASE→RESULT 的 `designRevision` 与 `task.design.revision`/`manifest.revision` 的**唯一比对来源**。「证据指向 design preview…不能 passed」无法由工具判定：`case-gates.ts:145` 只校验 `case-evidence/`/`coverage/` 引用存在且不越界，把预览图拷进 `case-evidence/` 即可绕过；R24 与 `workflow-tooling.md:236` 自己也承认内容真实性「仍依赖 Checker 真实执行、主会话复核」。把这句写成机器门禁会让实现者写出无法成立的断言，AC13 的四平台夹具与 blocked 路径因此失真（blocked 本身由 `case-gates.ts:338-340` `item.status !== 'passed'` 已保证，这点一致）。
- **修正建议**：列全 v2 新增字段键、所在段、必填性与 `CASE_STRUCTURE`/解析器改动点；写明 `designRevision` 的唯一比对来源与版本不一致的判定；把「证据来自实际运行环境」明确拆成「机器：路径域/非空/退出码/运行报告」+「人工：Checker 与主会话复核截图内容」，工具不承诺鉴别截图内容；blocked 复用现有 `item.status !== 'passed'`；四平台夹具只断言结构/路径/退出码，不假装验证了真实设备运行。

### F-09 — P1 — 固定样例字体与「组件实例位于画板内」与已验证研究结论冲突，AC3/AC9/AC10 验收方法不可执行

- **维度**：Quality + Feasibility（对应「所有验证命令与测试锚点是否真实」）。
- **Plan 锚点**：Design decisions #11（「优先使用 OpenPencil v0.17.0 上游未修改的 NotoSansCJK-Test.otf 与 OFL，文本限定在其字符集内，英文使用 bundled Inter；不使用研究目录中改名字体作为产品测试依赖」）、#14；步骤 3 `Edit.Input/Procedure/Failure`、`Edit.Verify`（「组件实例位于画板内、空状态、中英文、PNG 魔数、tokens、id 读回稳定、缺字负样本和零网络全部通过」）；步骤 10 `Edit.Procedure`（fixture 说明含「字体来源、字符限制、Node 22 复现」）；步骤 11 `Edit.Procedure/Verify`。
- **证据与冲突**：`openpencil-fixture.md:31` 实测上游 `NotoSansCJK-Test.otf` 仅 30 字符 `' OPceilnp·かなカナ世中你好文日本界繁語體녕세안요하'`，结论是「不足以覆盖 `设计系统概览` 等样例文本，故只作许可证与格式先例，**不作本方案主字体**」；研究为此专门生成并验证了 19KB 的 `WF-Fixture-Sans.ttf`（67 字符）+ `WF-Fixture-Sans-OFL.txt`，跑通 AC3/AC9/AC10。decision #11 反而排除这份已验证、已按 OFL 改名规避保留字体名的子集，改用被证明不足的 30 字符字体，却没给出「30 字符集如何同时满足 AC3 的中英文/组件/空状态样例文本与缺字负样本」的逐字映射。步骤 3 Verify 的「组件实例位于画板内」正是 `openpencil-fixture.md:142 未决项 #4`：研究里「组件/实例节点当前挂在页面层而非导出的 PNG 画板内…若 AC3 要求实例出现在预览 PNG 中，需把实例放进画板（unverified：未确认验收口径）」。AC10 验证方法要求「无 openpencil 的 PATH 和**关闭遥测**的环境」+「本地网络记录器观察零请求」，但 `openpencil-sdk.md:206` 全仓无 SDK 级遥测（无可关对象），步骤 3/11 未记录该事实，Verify 也未定义零网络的观测方式（研究用 hook `fetch`/`http`/`https` 的 `networkRequests`）。此外 `openpencil-sdk.md:62` 明确要求把「公开 registry（内部镜像缺 `whaticon`）」写进实施说明，步骤 3 只说「锁 0.17.0 并更新锁文件」。
- **修正建议**：采用研究已验证的 `WF-Fixture-Sans.ttf` + OFL + `fixture-verify.mjs`/`fixture-negative-check.mjs` 并提交到 `packages/core/test/fixtures/design/`（步骤 3 Target 本就规划该目录），或给出 30 字符集与新样例文本的逐字映射及 AC3 各维度仍成立的证明；明确「组件实例位于画板内」的验收口径并补把实例放进画板的脚本；在步骤 3 Verify 写明网络记录器命令、PATH 检查与「SDK 无遥测开关、桌面遥测属 AC4 人工项」的事实；在步骤 3/10 补公开 registry 与锁文件的实施说明。

---

### P2（措辞 / 引用不完整，低优先级汇总）

- **P2-01 [Conformance]** 步骤 4 `Covers: …AC4…`、步骤 10/11 `Covers: …AC11…`，但 AC4/AC11 的验证方法（PRD：OpenPencil 桌面应用打开/编辑 `.fig`）没有任何步骤的 Verify 命令关闭；decision #14 与步骤 10 `Failure` 只把它延后为 pending/blocked。建议在步骤 4/10 的 Covers 或 Verify 明确「AC4 交付时未关闭、由人工项承接」，避免 Covers 行被误读为已覆盖。
- **P2-02 [Conformance]** 部分 Verify 不是可执行命令：步骤 1「再在 dsh-workloom 跑 executor 角色 label 用例」、步骤 10「并人工对照两份 README」、步骤 11「随后由 Checker 执行完整 CASE 与 AC4 人工项」。建议给出具体 `node --test`/`pnpm` 命令，或显式标为人工验收项并写清归属。
- **P2-03 [Quality]** 步骤 7 要写 `packages/core/resources/workflow/workflow.md`、两个 SKILL.md、`references/ui-design.md`，但 Edit 未声明这些 core resources 必须用英文（`.workloom/spec/repo/language/index.md`：core/resources 与运行时注入文本为英文，`.workloom/tasks/` 下的开发者文档为中文）；步骤 10 的 README/README.en.md 对照也未说明分工。建议写进 Preconditions。
- **P2-04 [Quality]** decision #7 把 `@open-pencil/core@0.17.0` 放进 core，未对照 `.workloom/spec/repo/architecture/layering.md`（runtime 无关逻辑归 core、根层只留 index.ts + resources-manifest.ts）与 `dependency.md`（core 不得依赖 runtime 包）确认第三方 SDK 落点，也未说明 tsc 构建后动态 `import('@open-pencil/core/io')` 与 CanvasKit WASM 在 `dist/`/`pnpm -r build` 下的解析（`openpencil-sdk.md:71,79` 与 `workflow-tooling.md` 阻塞项 #2 均要求计划确认）。建议在 decision/步骤 3 补一句落点确认与 dist 镜像检查覆盖范围（步骤 11 已有 dist 镜像检查，方向正确）。
- **P2-05 [Conformance]** R18 要求「修改操作必须校验 baseRevision」，decision #9 把 baseRevision 归入步骤 4；但步骤 5 的授权元组/条件 schema/失败测试只列「缺少 baseRevision…fail closed」，未说明 `export`/`inspect` 是否需要 baseRevision，以及 `adopt`（用户直接编辑 `.fig`）的 baseRevision 来源。建议在步骤 5 明确五个 action 各自的 baseRevision 必填性。

### Fidelity 覆盖矩阵（结论：Covers 行层面完整，无 PRD 格式缺口）

- AC1→步骤 1/6/10；AC2→2/7；AC3→3/4；AC4→4；AC5→8；AC6→4/8；AC7→4/8；AC8→7/8；AC9→3；AC10→3/11；AC11→8/10/11；AC12→5/6；AC13→9。13 条全覆盖。
- R1–R24 全部存在（排列为 R1–R11、R18–R21、R12–R14、R22–R24、R15–R17，顺序非升序但无缺号）；AC1–AC13 每条都有「验证方法」。PRD 无「缺 R/AC 编号或缺验证方法」的格式缺口。
- 保留意见：AC4/AC10 中「桌面应用/关闭遥测」的验证方法本身不可执行或无可验证对象，已分别记入 F-09 与 P2-01，不另计为 PRD 格式缺口。

### 开放问题 / 阻塞项

- 本轮无「无法从代码或 PRD 独立确认、必须交用户回答」的阻塞项：所有 plan 锚点均已读真实文件核验，所有 Verify 命令均已实测可运行；两个主会话自查疑点已分别落为 F-01、F-02 并给出修正建议。
- 研究材料中标注为 unverified 的项（AC4 桌面编辑读回、组件实例进画板、`WF-Fixture-Sans` 的 OFL 法律审查、CI 的 fontTools 可用性）已作为 F-09 / P2-01 的证据引用，未当作已知事实，也未被本审阅当作阻塞项。
- 本会话无 LSP 工具可用，故以「读取真实文件 + grep 定位符号 + 实测命令」替代；结论均以行号锚点支撑。

---

tasks/12-03-ui-designer-openpencil:mx8ishaak4j80pp8 — 第 2 轮复审（修订后 plan.md，173 行 / 11 步 / 17 条 decisions）；冲突声明见第 1 轮首行，按契约不重复。仅追加本段，未改动 plan.md、prd.md 与任何代码。

## 第 2 轮复审（2026-12-04，agent-8 / Judger）

- 基线不变：prd.md 的 R1–R24 / AC1–AC13 / Alignment Decisions；本轮先读修订 plan.md，再定向核验新增锚点（`executor.test.ts` 的 label 测试名、`executor.ts` 的 planReview 自动置位、`guards.ts:89-96`、`case-gates.ts` 版本/early-return、`dispatch-records.ts`）。
- 结论：**F-01、F-03、F-04、F-05、F-06、F-07、F-08、F-09 与 P2-01～P2-05 已处置；F-02 仅部分处置**（新引入 baseRevision 规则冲突，见 N-03）。**新增 2 个回环（主会话指定核查）均确认成立**（N-01、N-02）。

### 第 1 轮发现逐项处置结论

| 编号 | 结论 | 依据（修订后 plan.md） |
| --- | --- | --- |
| F-01 | 已处置 | #5 草稿/确认两阶段、Step 2「revision 在 create/adopt 前允许缺省」+ `parseConfirmationRevision`、Step 8「pre-create false → create 后主会话写 1 → true」、#6/#11 明确 manifest 为唯一指针且 PRD/PLAN revision 由主会话写入。bootstrap 顺序自洽。 |
| F-02 | **部分处置** | #10 用主会话 `adopt` 做 existing/fig/reference intake、Step 4/5 有对应测试，路径已给出；但 #9/#10/Step 5 的 baseRevision 规则互相矛盾，见 N-03。 |
| F-03 | 已处置 | #11/Step 8 新增 `clean→revising` 合法边并写入 Step 8 Target 的 `tracks.ts PLAN_REVIEW_EDGES`，Step 8 Failure 明确禁止两步路径与清空凭据写口；`revising→reviewing` 由 `executor.ts:559-575` 的 judger 派发自动置位承接（见「重要更正」）。 |
| F-04 | 已处置 | #7 不可变 `design/versions/<rev>/` + 顶层 manifest 单指针提交、#8 首 await 前入队且队列内重读 baseRevision、Step 4 `store-crash-child.mjs` 崩溃点夹具与 Verify、Step 11 真机并发/恢复证据，覆盖 `concurrency.md:5,7`。 |
| F-05 | 已处置 | #6 `ownerSession` 明确「与 case.designSession 无关」，`task.json.dispatches` 承担 fallbackOf 审计；Step 4 `session.ts`、Step 5 `ownerSession/fallbackOf` 与冷恢复测试、`caller {role,childId,taskRelPath,stage}`；Step 5 Failure 固定 adopt 后 revise 行为。 |
| F-06 | 已处置 | #13「非设计任务旧五角色 toolsAllow 快照不变」「fail loud 只限设计场景」、Step 6 `ROLE_NATIVE_TOOLS/ROLE_DEFAULT_INCLUDES/assertRequiredTools` 已命名、Failure 明确 researcher/developer/judger 与非设计 frontend/checker 不被拒绝、Verify 断言基线一致。 |
| F-07 | 已处置 | Step 9「required/existing 即使 case.required=false 也先计算设计/v2 issues，再决定是否进入原 early-return」；#16/Step 9 明确「v1 项目模板副本由 init 升 v2」并写「副本 outdated 测试」。 |
| F-08 | 已处置 | Step 9 Output 逐项列出 v2 字段（Design Baseline / Design screens / Runner / Selection reason / Target / Environment / RESULT designRevision / Design verification / Actual command / Exit code / Run report）；#16 与 Step 9 Failure 明确「机器只校验非空/退出码/evidence 文件，不承诺识别截图来源，Checker 与主会话复核」。 |
| F-09 | 已处置 | #14 采用 `WF-Fixture-Sans.ttf`+OFL+字符表+验证脚本直接提交、CI 不依赖 fontTools；#15 hook `fetch/http/https`、PATH 无 openpencil、SDK 无遥测归 AC4 人工；Step 3 Preconditions 固定公开 registry；Step 10 fixture README 与 Step 11 dist/WASM 检查。 |
| P2-01 | 已处置 | #17 明列 AC4/AC11 为 2.3 人工项、Step 4 Preconditions「AC4 此处只交付 SDK 前置，不标绿」、Step 10 Preconditions/Failure「不写成已通过、C 项保持 pending/blocked」。 |
| P2-02 | 已处置 | Step 1 Verify 改为 `cd ../dsh-workloom && node --test --test-name-pattern='label 组装' test/executor.test.ts`（已核验 `executor.test.ts:764,826,869` 存在同名用例）；Step 10 用 `git diff --check`；Step 11 为完整命令链。 |
| P2-03 | 已处置 | Step 7 标题/Preconditions「core resources 与运行注入文本全部英文」；Step 10「README.md 中文、README.en.md 英文」。 |
| P2-04 | 已处置 | #12 明确 core `task/design/` 落点符合分层、动态 import、从 dist 解析子路径与 CanvasKit WASM；Step 11 Procedure/Verify 落实现。 |
| P2-05 | 已处置 | #9「create=0，revise/adopt/export=当前正整数，inspect 可省略、提供时仅作期望值校验」；Step 5 schema 同步。（但与 #10 冲突，见 N-03。） |

### 仍存在的具体问题

- **N-01 [P0] — 保留旧确认凭据 + 仅比对文档 revision，可绕过确认刷新，直接违反 R9/R10/AC6（主会话核查点 1）**
  - Plan 锚点：#11「无需清空既有确认凭据」「旧 PRD/PLAN/CASE/RESULT 与 manifest 的 revision 不一致会阻止 start、frontend/check dispatch 和 archive」；Step 8 Procedure「旧凭据保留但 stale version 全部拒绝；manual/semi/auto 仍按原确认规则」；Step 8 Target。
  - 证据：`TaskAlignmentRecord`(`records.ts:123-132`)、`TaskPlanConfirmationRecord`(`records.ts:135-144`)、`TaskCheckRecord`(`records.ts:113-117`) 均**只含 passedAt/summary/source/autonomy，无 design revision 字段**；`guardPrdConfirmed` 仅判 `view.alignment !== null`、`guardPlanConfirmed` 仅判 `view.planConfirmation !== null`、`guardArchiveReady` 仅判 `view.check !== null`（`guards.ts:74,83,188`），三者都不绑定设计版本。而 #11 规定 PRD/PLAN 的 `Design revision` 是**主会话写入的纯文本**。于是正常流程即为：可见 revise → manifest=rev2 → 主会话把 PRD/PLAN 改成 rev2（本是规定动作）→ 文档 stale 检查通过 → `alignment`/`planConfirmation`/`check` 仍是 rev1 的旧记录且非空 → start/archive 放行。PLAN 侧尚有 #11 的 `clean→revising` 迫使重审，**PRD 确认与 check 凭据完全没有等价约束**；Step 8 Procedure 还写明「若 planConfirmation 非空」才进入返工，PLAN 未确认时连 planReview 都不动。R10「PRD 确认后的可见修改必须刷新 PRD 与设计确认」、R9「用户在同一次确认中接受 PRD、关键设计预览和设计版本」、AC6「确认刷新」无法成立。
  - 修正建议：让每个确认摘要携带并比对 design revision——给 `TaskAlignmentRecord`/`TaskPlanConfirmationRecord`/`TaskCheckRecord` 增加 `designRevision`（旧记录缺省视为无设计，不改历史），在 `confirmPrd`/`confirmPlan`（`confirm.ts`）、check 与 `doc-review.ts` 写入时从 manifest 取值盖章，并在 `guardPrdConfirmed`/`guardPlanConfirmed`/`guardArchiveReady`/`case-outcome-ready` 及 frontend/check dispatch 门禁中比对 `record.designRevision === manifest.revision`，不符即拒绝。这样主会话改文档文本无法伪造凭据。相应把 `records.ts`、`confirm.ts`、`doc-review.ts`、`read-write.ts`(归一) 纳入 Step 8 Target，并补「旧凭据 revision 落后于 manifest 时 start/archive/派发全拒」的测试；#11「无需清空既有确认凭据」应改为「凭据须绑定 revision」。

- **N-02 [P1] — UI Designer 的 write/edit 可直改 stable views，绕过不可变快照事务与失效回环（主会话核查点 2）**
  - Plan 锚点：#7「最后物化 design/ui.fig、design.md、previews/、tokens/、assets/ 等稳定视图」；#8「顶层 stable views 用于人工编辑和交接；外部修改只有经主会话 adopt 才进入新快照」；Step 6 Procedure「guard 按 dispatch taskRelPath 限主任务 design/」、Failure「相对/绝对/.. 越界写入拒绝」；Step 6 Target `executor-guard.ts`。
  - 证据：Step 6 的守卫域是整个 `design/`，**未排除** `ui.fig`/`design.md`/`previews/`/`tokens/`/`assets/`/`manifest.json`/`versions/`；而 R2/R20 明确允许 UI Designer 在 `design/` 内用受限 write/edit。于是一次普通 `edit design/design.md` 或 `write design/previews/x.png` 即可改变交付内容，却不经过 `workloom_design` 事务、不校验 baseRevision、不产生新快照、不触发 #11/Step 8 的 revision 失效（失效只挂在「可见 revise/adopt」服务事件上）。后果与 F-04 相反：`inspect` 读快照（#7）返回旧内容，frontend/checker 读 stable views（Step 7 注入 `manifest/design.md/revision`）得到新内容，AC8 同版失效；R6「派生产物必须能从同一设计版本重新生成」被破坏；下一次 `export` 还会按 #7 从快照覆盖这些直改（Step 4 Failure「同版 export 修复」），形成静默回滚。
  - 修正建议：把 UI Designer 的 write/edit 域收窄为**仅 authoring/intake 输入**（如 `design/authoring/` 或 `design/source/` 下的 Design JSX 与生成脚本），并显式拒绝 write/edit 到 stable views、`manifest.json`、`versions/`；规定 `ui.fig`/`design.md`/`previews/`/`tokens/`、`assets/`/`manifest.json`/`versions/` **只能由 `workloom_design` 物化**（`create/revise/adopt/export`），用户桌面侧改动统一走主会话 `adopt(sourcePath)`。在 Step 6 的 guard 与 Verify 增加「直改 stable views / versions / manifest 被拒」与「直改不触发版本递增即被 Step 8 门禁拦下」的测试；#8「stable views 用于人工编辑」应限定为「用户在桌面应用中的带外编辑」，而非 UI Designer 的 write/edit 工具。

- **N-03 [P1] — initial `existing` intake 的 baseRevision=0 与 adopt schema 冲突，F-02 的解法按字面无法执行**
  - Plan 锚点：#9「baseRevision 规则固定：create=0，revise/adopt/export=当前正整数」；#10「初始 intake baseRevision=0；后续 intake 使用当前 revision」；Step 5 Procedure「schema 固定 create=0、revise/adopt/export 正整数、inspect 可选 baseRevision」。
  - 证据：initial existing intake 走的是 `adopt`（#10「由主会话用 adopt 做 intake」），但 Step 5 的 schema 要求 adopt 的 baseRevision 为**正整数**，#9 同口径；而 #10 要求初始为 0。二者无一处给出例外分支，因此第一次 existing/fig/reference intake 会在工具入口被 `错误 baseRevision…fail closed`（Step 5 Failure）拒绝，`existing` 路径整体不可达，AC2/AC13 的 existing 夹具失真。同时 #9 说 adopt「增加 revision」，#10 说初始 intake 从 0 起，语义也需明确是 0→1。
  - 修正建议：在 #9/#10/Step 5 统一口径——把「首次 intake」定义为 create 同类的 0 基（例如 `adopt` 在 manifest 不存在时允许 baseRevision=0 并产出 revision=1，manifest 已存在时要求当前正整数），或为 existing intake 单列 `kind=intake` 的 baseRevision 规则；在 Step 5 schema 与 Step 4/5 测试中补「首次 existing adopt(baseRevision=0) 成功、后续 adopt(0) 被拒」两格，消除「正整数」与「初始 0」的直接矛盾。

- **N-04 [P2] — 「组件实例必须嵌在导出画板内」把研究未决项升格为硬断言**
  - Plan 锚点：#14、Step 3 Procedure「调整脚本使组件实例嵌入导出画板」、Step 3 Verify「实例入画板」。
  - 证据：`openpencil-fixture.md:142 未决项 #4` 明确「组件/实例节点当前挂在页面层而非导出的 PNG 画板内…若 AC3 要求实例出现在预览 PNG 中，需把实例放进画板（unverified：未确认验收口径）」；AC3 只要求样例「包含…组件」，未要求实例在预览 PNG 中可见。计划把未验证能力写成 Verify 的硬断言，且未给出已验证的 SDK 调用链，可能出现 Step 3 Verify 无法通过而 AC3 口径本身并不需要它。
  - 修正建议：先确认验收口径——若只需组件存在，回退到研究已验证的「`.fig` 图结构断言 COMPONENT/INSTANCE 节点」；若确需入画板，在 Step 3 补一条已实测的构图脚本与对应断言，并把该结论标为已验证而非沿用未决项。

- **N-05 [P2] — v1 项目模板副本升 v2 的存量迁移路径仍不完整**
  - Plan 锚点：#16「项目模板副本仍由 workloom init 内容比对刷新」、Step 9 Preconditions「v1 项目模板副本由 init 升 v2」、Step 9 Verify「副本 init 可刷新」；Step 9 Target 未含 `commands.ts` 与 `prompt-sections.ts`。
  - 证据：`assertCaseTemplatesReady`(`prompt-sections.ts:96-117`) 在副本过期时 fail loud 阻断 checker 派发并指引重跑 init；`ensureCaseTemplates` 由 `commands.ts:134-148` 的 `workloom init` 调用。计划只写了「副本 outdated 测试」与「init 可刷新」，未写明**已初始化项目升级后由谁、在何时触发 init**，也未把这两个文件纳入 Step 9 Target。存量项目在插件升级后可能直接被拦在 checker 派发之外。
  - 修正建议：在 Step 9 明确存量项目的升级迁移责任与触发点（安装/升级提示或首次派发前的自动刷新），把 `commands.ts`/`prompt-sections.ts` 纳入 Target，并在 Verify 覆盖「v1 副本 → 升级 → init → v2 副本 → checker 可派发」的连续路径。

### 重要更正（第 1 轮 F-03 的一处证据错误）

- 第 1 轮称「`reviewing` 自动置位无代码」，该结论**有误**：本轮核验 `packages/dsh-workloom/src/dispatch/executor.ts:559-575` 确有实现——judger + `purpose=plan-review` 派发成功后调用 `recordPlanReview(root, taskRelPath, PLAN_REVIEW_PHASES.REVIEWING)`，并在 `phase===CLEAN` 时只 WARNING 不动轨道（`executor.ts:561,567-571`）。因此修订计划新增 `clean→revising` 边后，`revising→reviewing`（judger 派发）→ `workloom_task_planreview(clean)` 的返工回环是可达的，F-03 的处置成立；第 1 轮据此提出的「补 reviewing 写口」不再需要。此更正不改变 N-01 的结论（凭据绑定缺失与 planReview 轨道无关）。

### 本轮核验锚点 / 开放问题

- 定向核验：`executor.test.ts:764,826,869` 确有 `label 组装` 用例（Step 1 Verify 的 `--test-name-pattern` 有效）；`guards.ts:89-96` `guardPlanReviewClean` 要求 `CLEAN`；`state-machine.test.ts:768-776` 钉住 `none→clean` 拒绝与 `reviewing→revising→reviewing` 回环（新增 `clean→revising` 边需同步该组测试，Step 8 Target 未列 `state-machine.test.ts`，并入 N-05 同类的「测试锚点遗漏」提醒）；`case-gates.ts:289,314` 仍为 `case.required` early-return 与 `RESULT version must be 1`（Step 9 已声明修改）。
- 本轮无必须上交用户的阻塞项；两个主会话核查点均已给出明确结论（N-01：是，可绕过；N-02：是，可绕过）与修正建议。除上述 N-01～N-05 外，第 1 轮其余发现视为已处置，不再展开。

---

tasks/12-03-ui-designer-openpencil:mx8ishaak4j80pp8 — 第 3 轮复审（当前 plan.md，173 行 / 11 步 / 17 条 decisions）；冲突声明见第 1 轮首行，按契约不重复。仅追加本段，未改动 plan.md、prd.md 与任何代码。

## 第 3 轮复审（2026-12-04，agent-8 / Judger）

- 定向核验的真实锚点：`confirm.ts:25,57,134`（`ConfirmEntryInput`/`confirmPrd`/`confirmPlan`）；`task-ops.ts:497,517,559,604`（`checkTask`、写凭据前先查 `case-outcome-ready`、`record.check = credential`）；`guards.ts:186-190,255-283`（`guardArchiveReady`、`GUARDS`、`FORCEABLE_GUARD_GATES` 含 `prd-confirmed/plan-confirmed/start-ready/archive-ready`）；`transitions.ts:63-72`（`start` 边守卫仅 `prd-confirmed/plan-confirmed/start-ready`，归档边含硬守卫 `case-outcome-ready`）；`migrate.ts:137-179`（`hard = blocked.filter(!forceable)`，`force:true` 可豁免全部可 force 守卫）；`view.ts:46`（`TaskView` 透传 `check/alignment/planConfirmation`，故三类 record 加可选字段无需改 `view.ts`）；`records.ts:113-144`（三类凭据现状无 revision 字段）；`guards.ts:161-170` 与 `prompt-compose.ts:322-331`（`ui-dispatch-ready`/`assertCheckDispatchGuards` 只用于 checker 派发与 checking 迁移边）；`executor.ts:563-575`（judger 自动置 `reviewing` 确实存在）；`prompt-sections.ts:102,111-115`（`assertCaseTemplatesReady` 的 outdated 提示）；`commands.ts:141`（`ensureCaseTemplates`）；`state-machine.test.ts:629-653,768-776`（planReview 回环断言）；`executor.test.ts:764,826,869`（Step 1 Verify 的 `label 组装` 用例）。
- 总结：**N-02、N-03、N-04、N-05 已处置；N-01 仅部分处置（2 处残留）。本轮 1 个 P1 + 1 个 P2，无新的 P0。**

### N-01～N-05 逐项处置结论

| 编号 | 结论 | 依据 |
| --- | --- | --- |
| N-01 | **部分处置** | 三类凭据可选 `designRevision` 的写入链已完整锚定：#11 + Step 8 Target 列出 `records.ts`/`read-write.ts`/`confirm.ts`（`ConfirmEntryInput/confirmPrd/confirmPlan`）/`doc-review.ts`/`task-ops.ts` 的 check 写口，Procedure 写明 confirm/check 盖章并追加 `Design revision: N`、guard 比对、`auto/semi` 重新盖章，Failure 覆盖旧 PRD/PLAN/check 凭据。这确实关闭了「主会话只改 PRD/PLAN 文本」的静默绕过（typed 字段不可由改文档伪造）。但**所有比对点都落在可 force 守卫**、且 **frontend 派发缺少门锚**，见 R3-01、R3-02。 |
| N-02 | 已处置 | #8「stable views 与 versions/manifest 只能由 `workloom_design` 物化；UI Designer 的 write/edit 仅可写 `design/authoring/`」；Step 4 Procedure「create/revise 从 action 输入及 `design/authoring/` 读取…稳定文件只由服务写入」；Step 6 Procedure「guard 把 UI Designer write/edit 限到主任务 `design/authoring/`」+ Failure「直改 ui.fig/design.md/previews/tokens/assets/manifest/versions…均拒绝」；Step 7 OpenPencil skill 与 Step 10 文档同步。写域与物化链自洽。 |
| N-03 | 已处置 | #9「adopt 在 manifest 不存在时允许 0 并提交 revision=1，manifest 已存在时要求当前正整数」；#10「初始 intake baseRevision=0；后续 intake 使用当前 revision」；Step 5 Procedure「schema adopt 为 >=0 整数，core policy 再按 manifest 是否存在限定 adopt=0 或当前正整数」；Step 4 Procedure「首次 existing adopt(0)→1、后续 adopt(0) 拒绝」。上一轮的「正整数 vs 初始 0」矛盾已消除，#9/#10/Step 5 三处口径一致。 |
| N-04 | 已处置 | #14「组件验收只要求 `.fig` 图结构含真实 COMPONENT/INSTANCE 及正确 componentId，不把实例进入预览画板作为 AC3 条件」；Step 3 Output/Procedure/Verify 全部改为「含真实组件/实例结构」「断言 COMPONENT/INSTANCE 类型与 componentId」，已删除「实例入画板」硬断言，回到研究 `fixture-verify.mjs:47-51` 已验证口径。 |
| N-05 | 已处置 | Step 8 Target 明确「更新 `state-machine.test.ts`、`task-store.test.ts`」（对应 `state-machine.test.ts:768-776` 的 `PLAN_REVIEW_EDGES` 回环断言）；Step 9 Target 补入 `prompt-sections.ts` 的副本就绪守卫与 `commands.ts` 的 init 刷新调用；Step 9 Procedure「存量项目升级后首次 Checker 派发由 `assertCaseTemplatesReady` 拒绝并提示主会话运行 `workloom init`，`commands.ts` 内容比对刷新 v2 后再派发，不做隐式迁移」；Step 9 Verify「v1 副本→init→v2→Checker 可派发连续路径通过」；Step 10 Procedure 写明升级后按提示运行 init。两个锚点均为真实符号。 |

### 仍存在的问题

- **R3-01 [P1] — N-01 的 typed 比对全部落在可 force 守卫里，`workloom_task_start(force)` / `archive(force)` 仍可绕过；Step 8 Failure「均拒绝」按字面不成立**
  - Plan 锚点：#11「旧凭据的 typed revision 与 manifest 不一致会阻止 start、frontend/check dispatch 和 archive，主会话只改文档无法绕过重新确认」；Step 8 Procedure「`guardPrdConfirmed`/`guardPlanConfirmed`/`guardArchiveReady`…均要求 `designRevision===manifest.revision`」；Step 8 Failure「旧 PRD 凭据、旧 PLAN 凭据、旧 check 凭据…均拒绝；…`case-outcome` 设计错误不可 force」。
  - 证据：`guards.ts:276-283` 的 `FORCEABLE_GUARD_GATES` 含 `prd-confirmed`/`plan-confirmed`/`start-ready`/`archive-ready`（以及 `check-ready`/`ui-dispatch-ready`），`migrate.ts:153-179` 明确 `hard = blocked.filter(item => !item.forceable)`，只剩可 force 守卫且 `force:true` 带 reason 时放行并逐项留痕。`transitions.ts:64` 的 `start`（planning→implementing）守卫恰为 `prd-confirmed/plan-confirmed/start-ready`，三者全可 force，且该边**没有** `case-outcome-ready` 之类的硬守卫。因此只要把 typed 比对塞进这三个 guard，`workloom_task_start(force:true, reason)` 就绕过整个 N-01 修复，前端可在 rev1 凭据 / rev2 manifest 下启动实现（违反 AC6「确认刷新」、AC8「版本不一致时前端不得启动」、R10「PLAN 已确认时还必须暂停受影响的前端工作」）。Step 8 Failure 只声明「`case-outcome` 设计错误不可 force」，恰好漏掉这三个 guard；Step 8 Verify 也只写「旧 rev1 凭据在 manifest rev2 时全拒」，未列 force 路径测试。
  - 缓解事实（故为 P1 而非 P0）：`case-outcome-ready` 是硬守卫且挂在 implementing→checking、checking→completed 与全部归档边（`transitions.ts:65-72`），Step 9 又让设计任务在 `case.required=false` 时也算设计/v2 issues，因此被 force 启动的陈旧任务最终仍无法 check/归档；残留风险集中在「本应暂停的前端实现仍被启动」这一段。
  - 修正建议：二选一并写进 Step 8 Failure/Verify——A. 新增一个不可 force 的 `GuardKey`（仿 `case-outcome-ready`）承载 `designRevision` 一致性，挂到 start/归档边，不复用可 force 的三个 guard；B. 明确声明 `force:true + reason` 就是 R10 所允许的「用户决定」路径，并把「force 留痕后仍要求同版重新盖章」或「force 放行被 CASE 硬守卫兜住」写成显式测试。两者都需补 `start(force)`/`archive(force)` 与 `auto/semi force` 的测试格。

- **R3-02 [P2] — Step 8 声称「frontend/check dispatch 均要求 designRevision===manifest.revision」，但 frontend 派发没有对应门锚，Step 8 Target 也未列派发入口**
  - Plan 锚点：Step 8 Output「start/frontend/check/archive 同时比对文档与 typed credential revision」、Procedure「frontend/check dispatch 均要求 `designRevision===manifest.revision`」；Step 8 Target（`design/prd.ts`、`records.ts`/`read-write.ts`、`confirm.ts`、`doc-review.ts`、`task-ops.ts`、`guards.ts`/`tracks.ts`、`service.ts`、测试）。
  - 证据：`ui-dispatch-ready`/`assertCheckDispatchGuards` 的真实查询点只有 checker 派发入口与 checking 迁移边（`guards.ts:161-170`、`prompt-compose.ts:322-331`、`prompt-sections.ts:73`）；`ui-dispatch-ready` 的语义是「UI 任务须已有 frontend-developer 派发」，不是「frontend 派发须版本一致」；dsh 派发入口 `executor.ts:288` 只查 `light-dispatch`。因此当前没有任何 frontend 派发守卫可供 Step 8 扩展，而 Step 8 Target 未列 `packages/dsh-workloom/src/dispatch/executor.ts` 或 `prompt-compose.ts`。若实现者只在 `guards.ts` 改 `guardUiDispatchReady`，被拦的是 checker 派发，AC8 的「前端不得启动」在实现阶段的设计返工窗口仍无门。
  - 修正建议：在 Step 8 Target/Procedure 点名 frontend 派发的实际门位（新增一个 `design-dispatch-ready` 守卫并在 `executor.ts` 的 frontend 角色派发处查询，或写明由 `start` 门禁 + `case-outcome-ready` 硬守卫覆盖前端启动），并补一条「implementing 阶段可见 revise 后 frontend 派发被拒」的测试。

### 本轮未发现项 / 收尾

- 除 R3-01、R3-02 外，未发现本轮修订引入的其他 P0/P1：bootstrap 顺序（#5/Step 2/Step 8）、`clean→revising` 新边与 `revising→reviewing` 承接（`executor.ts:563-575`）、`ownerSession` 与 `case.designSession` 区分、不可变快照单指针提交与崩溃恢复、非设计旧五角色快照、v2 机器/人工证据边界、WF 固定样例、init 迁移与 `state-machine.test.ts` 锚点均已自洽且锚点真实。
- Step 9 Verify 新加的 `packages/dsh-workloom/test/case.test.ts` 与 `case-executor.test.ts` 经第 1 轮文件清单核验确实存在。
- **非 zero findings**：本轮仍有 1 个 P1（R3-01）与 1 个 P2（R3-02），均为 N-01 的残留，不是新范围；无必须上交用户的阻塞项。

---

tasks/12-03-ui-designer-openpencil:mx8ishaak4j80pp8 — 第 4 轮复审（当前 plan.md，173 行 / 11 步 / 17 条 decisions；用户已明确允许突破三轮上限继续审阅）；冲突声明见第 1 轮首行，按契约不重复。仅追加本段，未改动 plan.md、prd.md 与任何代码。

## 第 4 轮复审（2026-12-04，agent-8 / Judger）

- 结论：**R3-01 与 R3-02 均已处置；本轮 zero findings（无新增 P0/P1，无残留的具体问题）。**
- 本轮只做定向核验，未扩大检查范围：读修订后的 decision #11 与 Step 8（Target/Procedure/Failure/Verify），逐一对照真实代码中的守卫键注册、force 判定、start 查表、三类凭据写口、prompt-compose 的三条派发缝、以及 Step 8 Target 各文件/测试是否真实存在。

### R3-01 处置结论：已闭环

- **不可 force 的硬守卫成立**：`transitions.ts:16-33` 的 `GUARD_KEYS` 是冻结数组且 `GuardKey` 由其派生，`guards.ts:255` 的 `GUARDS` 是 `Readonly<Record<GuardKey, GuardFn>>`——新增键必须同时补函数与键，Step 8 Target 正是点名「`guards.ts` 新增 `guardDesignVersionReady`、`transitions.ts` 新增硬守卫键及 start/archive 挂载」。`guards.ts:276-283` 的 `FORCEABLE_GUARD_GATES` 是 `Partial<Record<GuardKey, GateValue>>`，新键不入表即硬守卫；`migrate.ts:143` `forceable: FORCEABLE_GUARD_GATES[key] !== undefined`、`:153` `hard = blocked.filter(!forceable)`、`:155-162` 在 `hard.length>0` 时无条件返回 `hard guards cannot be bypassed with force`。`task-ops.ts:400-449` 的 `startTaskInternal` 在 `:419` 用 `evaluateTransition(..., IMPLEMENTING, forceOpts)` 干跑、`:447` 再经 `migrateTask` 查表，两条路径都过这段 hard 判定。因此 `workloom_task_start(force:true)` 确实无法再绕过，decision #11 与 Step 8 Procedure「不进入 FORCEABLE_GUARD_GATES、挂到 standard start 与相关 archive 边」与 `transitions.ts:64`（`PLANNING→IMPLEMENTING`）、`:66-72`（归档边含 `archive-ready/case-outcome-ready`）一致。
- **三类 typed designRevision 凭据写入/比对闭环**：`records.ts:113-144` 三个 record 现状无 revision 字段；写入口 `confirm.ts:57,86-91`（alignment）、`:134,177-182`（planConfirmation）与 `task-ops.ts:567-571` 的 credential（`:579` `patch:{check}` 首检、`:604` `record.check=credential` 复查/light/parent，两处共用同一对象），`doc-review.ts:316,354` 的 confirmPrdAlign/confirmPlanAlign 调用窄写口；`read-write.ts:112` 的 `normalizeTaskRecord` 为 spread+加缺省，可选字段透传，`view.ts:46` 的 `TaskView = Omit<TaskRecordWithPath, 'mode'|'stage'|'status'>` 原样携带三类凭据，守卫无需改 view。Step 8 Target 逐一点名 `records.ts`/`read-write.ts`/`confirm.ts`/`doc-review.ts`/`task-ops.ts` 的 check 写口，Procedure「confirmPrd/confirmPlan/checkTask 从当前 manifest/RESULT 盖章并追加摘要版本」，Failure/Verify「任一旧凭据、force:true 均无法绕过」「旧 rev1 凭据和 force 在 manifest rev2 时全拒，重新 confirm/check 后放行」形成写入→盖章→比对→重新确认的完整回环。

### R3-02 处置结论：已闭环

- **三条派发缝真实存在且都落在 `prompt-compose.ts`**：`executor.ts:459`（新派发）与 `:414`（reinject 续接）共用 `buildFullInjection`（`executor-injection.ts:36-59`）→ `buildExecutorPrompt`（`prompt-compose.ts:196-202`）→ `buildInternal`（`:209`）；`:428`（普通增量续接）→ `buildExecutorIncrementalPrompt`（`prompt-compose.ts:300-310`）；checker execution → `assertCheckDispatchGuards`（`:322-332`，`prompt-sections.ts:73` 的 `inlineCurrentCase` 同源调用）。新派发与 reinject 汇聚到同一个 `buildInternal`，在该处插一次校验即同时覆盖两条路径，是比「三处各插」更紧的单点，不构成遗漏。
- **抛错确实阻断派发**：`executor-injection.ts:56-58` 在 `promptErr !== null` 时 throw，`executor.ts:459`/`:414` 两处调用均无 try 包裹、直接传播；`buildExecutorIncrementalPrompt` 在 `executor.ts:428` 亦无 try 包裹，且现有 `assertCheckDispatchGuards` 已在该路径以抛错阻断（`prompt-compose.ts:325,330`），同型可复用。`buildExecutorIncrementalPrompt:304` 对非 checker 早返回 `userPrompt`，但 `:301` 已 `readTaskView`，硬校验可插在早返回之前；`buildInternal:230-234` 已有 `assertCaseTemplatesReady` 的逐角色校验先例，守卫可用 `root/taskRelPath` 读 manifest。Step 8 Target 点名「`prompt-compose.ts` 的 frontend 新派发/reinject/普通续接与 checker 守卫」，Procedure「对 required/existing 的 frontend 新派发、reinject、普通增量续接及 checker execution 都调用该硬校验，非设计任务零变化」。
- **Target 锚点真实可执行**：`transitions.ts`、`guards.ts`、`tracks.ts`、`state-machine.test.ts`、`task-store.test.ts`、`prompt-compose.test.ts`、`packages/dsh-workloom/test/executor.test.ts` 全部存在（第 1 轮文件清单 + 本轮 grep）；Step 8 Verify 中的 `packages/dsh-workloom/test/design.test.ts` 由 Step 5 Target 新建、Step 5 Verify 先运行，Step 8 在其后引用，非悬空。`--test-name-pattern='frontend|design|ui-designer'` 在 `executor.test.ts` 现有 `:3107` 用例即命中，Step 8 Procedure 又明确新增「implementing 阶段 frontend 新派发与续接」测试并「更新 executor.test.ts」，模式可命中；Step 1 同类的 `--test-name-pattern='label 组装'` 已实测命中 3 例（`:764,826,869`）。

### 两处修订未引入新的 P0/P1（定向检查）

- 新增 GuardKey 不破坏 `state-machine.test.ts:162-165` 的「TRANSITIONS 守卫键 ⊆ GUARD_KEYS」子集断言（加键仍成立），Step 8 Target 已列入更新 `state-machine.test.ts`；`workflow.md` 与 `contract-asset.test.ts` 对守卫键零 pin（本轮 grep 无命中），`protocol.test.ts` 只钉 workflow front-matter version，Step 7/8 均声明不 bump。
- `evaluateGuard`（`guards.ts:292-297`）按 `GUARDS[key]` 分发，新键随注册自动可达；`FORCEABLE_GUARD_GATES` 为 Partial，无强制补项要求。
- `confirm.ts:104` 的 ALIGNING→PLANNING 干跑只求值 `prd-confirmed`（`transitions.ts:63`），新守卫挂 start/archive 不触碰该边，bootstrap 顺序（decision #5 + Step 8「create 后写 1 再 confirm」）不变；UI Designer 首次派发（aligning、manifest 未生成）不在硬校验角色集合内，无新的 bootstrap 死锁。非设计任务由 Step 8 Preconditions「非设计旧记录无 designRevision 时保持原语义」与 Verify「非设计路径不变」兜底。
- 已核验但判定为**非本轮新问题**、不作为 finding 的既有结构事实：`executor.ts:407/495` 的 in-flight 登记早于 `:414/:428`/`:459` 的 prompt 组装，任何在该处抛错的守卫（含既有 `assertCaseTemplatesReady`/`assertCheckDispatchGuards`）都不释放 in-flight 槽位。这是既有代码形态，不是 R3-01/R3-02 修订引入，也不影响版本守卫的判定正确性。

### 结论

- **zero findings**：R3-01、R3-02 全部处置，锚点真实可执行，本轮修订未引入新的 P0/P1，也无残留的 P2 具体问题。第 1～3 轮其余发现维持「已处置」结论，不再展开。
- 无必须上交用户裁决的阻塞项或开放问题。

tasks/12-09-semi-design-confirmation:mxg4r1o9krk2xpac — 冲突声明（仅一次）：常驻 Executor 规范要求「直接实现、测试先行、跑 lint/typecheck/build 并报告改动文件与红绿证据」，与本次执行契约「实现开始前只评审 plan.md、代码评审归 Checker、永不改实现代码、plan/prd/代码文件保持原样」冲突；按权威的执行契约执行，只写本文件。

# 第 1 轮计划评审

评审基线：`prd.md` 的 R1-R10、AC1-AC8、Edge Cases、Alignment Decisions；被评审对象为当前 `plan.md`（mtime 2026-12-09 20:55:07，标题形态 `#### 步骤 1` 至 `#### 步骤 6`）。本轮未修改 `plan.md`、`prd.md` 与任何实现代码。

## 核对结论

- 格式与规范（Conformance）：六个步骤都带 `Covers`、`Target`、`Edit`、`Verify`；每处 `Edit` 的 `Input / Output / Preconditions / Procedure / Failure` 五字段齐全且顺序正确；`Verify` 均为可执行命令并写明预期退出码。计划不含 after-code（无实现后的 diff/代码块），符合「不预置改后代码」的约束。
- 覆盖（Fidelity）：`Covers` 覆盖 AC1-AC8 全部八条，无遗漏；AC 与 R 的编号、`验证方法` 齐全，PRD 无格式缺口。Alignment decisions 的六条口径在 Design decisions 与步骤中均有对应表达，未见超出 Scope 的改动（未改 states、步骤集、协议版本，未新增工具或前端设计产物）。
- 锚点与命令（Feasibility）：Target 列出的文件全部存在；`TaskAlignmentRecord`、`TaskPlanConfirmationRecord`、`TaskRecord`、`normalizeTaskRecord`、`confirmPrd`、`confirmPlan`、`AlignTarget`、`executeAlignInternal`、`reviewAlign`、`confirmPrdAlign`、`collectDesignConfirmationBlockers`、`collectConfirmationIssues`、`guardDesignVersionReady`、`checkConfirmCompleteness`、`collectChecks`、`POST_ALIGNING_STAGES`、`TOOL_DESCRIPTIONS`、`PARAM_DESCRIPTIONS`、`alignTaskTool`、`readManifest` 均在所列文件内唯一或可定位；两个「新文件」（`packages/core/src/task/design/align.ts`、`packages/core/src/workspace/doctor-confirm-rules.ts`）当前确实不存在，属于新增。逐一实跑 S1-S5 的 `Verify` 命令，退出码全为 0；S6 的 `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test` 链退出码 0；构建前后工作区仍只有未跟踪的任务目录，无实现代码被改动。
- 代码事实抽查：`doctor-check-rules.ts` 为 624 行（「超过 600 行」成立），`doc-review.ts` 为 527 行，`confirm.ts:80` 的 `auto = view.autonomy === AUTONOMY.AUTO`、`confirm.ts:173` 的 `auto = view.autonomy !== AUTONOMY.MANUAL`、`doc-review.ts:276` 的 target 归一、`tasks.ts:166` 的 `enum: ['prd','plan']`、`tasks.ts:438` 的参数映射、`doctor-check-rules.ts:219-304` 的 `checkConfirmCompleteness`、`collectChecks` 已持有 `projectRoot`、`tsconfig.json` 的 `include: ["src"]` 覆盖新文件，均与计划描述一致。
- 规范（Quality）：Design decisions 第 11 条 + S5 Failure 与 `repo/workflow` 的 `asset-version-bump` 一致；S5 Procedure 的「完整结构缺席」与 `repo/code-style` 的 `absence-assertions` 一致；S1 的归一补 null、不从旧 `alignment` 反推与 `repo/domain-module` 一致；S3 的「插件仅投影三值 target」与 `repo/architecture` 的 `projection` 一致；S6 的 dist 重建与 `repo/deployment` 的 `dist committed` 一致。

以下 12 条为发现，其中 P0 共 0 条，P1 共 7 条，P2 共 5 条。

## P1 发现

### P1-1 步骤 5 漏掉 workflow 契约的 norms 段与 planning 面包屑，以及钉住它们的逐字断言

- 计划锚点：S5（步骤 5）`Target`、`Output`、`Procedure`。
- 事实：`packages/core/resources/workflow/workflow.md:175` 的 norms 条目写着 "There are exactly two content confirmations: the PRD content is confirmed at 1.1 ... and the PLAN content is confirmed at 1.4 ... and no other fixed document confirmation exists"；`:134` 的 planning 面包屑写着 "then present the prd.md content, confirm it with the user, and record it with action=confirm (`target=prd`)" 以及 "the user's confirmation then runs action=confirm (`target=plan`)"。两处都在硬编码人工确认，且会被 `packages/core/test/contract-asset.test.ts:834`（「契约两次内容确认」）与 `:952`（"norms 缺「仅两次固定内容确认」口径"，断言 `contract.norms.includes('There are exactly two content confirmations')`）逐字钉住。S5 Target 只写「1.1、1.4 与 Autonomy 指引」，范围不覆盖这两处；Output 的「通用步骤按 autonomy 分支」也不等于 norms/面包屑分支化。按计划执行后，要么这两处残留旧口径而违背 AC6/R8，要么改了它们却没同步改两条 pin 测试而让 `contract-asset.test.ts` 变红。
- 修复建议：把 `workflow.md` 的 norms 段（尤其 `:173` Autonomy 条目与 `:175` 两道确认条目）和 `planning` 面包屑段（`:134`）写入 S5 Target；`Procedure` 明确按 autonomy 分支改写「两次固定内容确认」表述，并写明 semi 设计任务的唯一人工项是 `target=design` 的设计稿确认；同时列出 `contract-asset.test.ts:834`、`:952`、`:261-267`、`:309`、`:349` 这几条需要同步改写的断言。

### P1-2 步骤 3 的 Procedure 未落地「设计确认后再自动 PRD」的调用序列与返回形状

- 计划锚点：S3（步骤 3）`Output`、`Procedure`、`Failure`；Design decisions 第 6 条。
- 事实：Design decisions 第 6 条写了「先以非空摘要记录人工设计确认，再调用既有 `target=prd` 自动记录 PRD」，但 S3 `Procedure` 只写「confirm 调 confirmDesign；doc-review 只增加路由和 designConfirmation 返回字段」，没有说明第二步由谁调用哪个函数、带什么参数、返回什么结果。真实代码里 `executeAlignInternal`（`doc-review.ts:262-283`）在入口先读一次 `readTaskView`，`confirmPrdAlign`（`:325-359`）又从 `readManifest(insideWorkloom(...))?.revision` 取 `designRevision` 交给 `confirmPrd`；而 `confirmPrd`（`state/confirm.ts:65-129`）会自行重读记录，S2 的硬门禁依赖这点才看得到刚写入的设计确认。若 S3 让 `design/align.ts` 直接调 `confirmPrd` 而不经过 `confirmPrdAlign`，自动 PRD 凭据会漏掉 `designRevision` 盖章，AC3「二者绑定当前设计版本」与 S4 的版本比对随即失效。另外，`AlignConfirmResult`（`doc-review.ts:103-104`）是 `PrdConfirmResult | PlanConfirmResult` 二态联合，计划没说 `target=design` 的 confirm 返回哪种形状；`Failure` 也没说「设计确认已写入、自动 PRD 失败」这种部分成功如何呈现。
- 修复建议：在 S3 `Procedure` 写明调用链与函数名（例如 `executeAlignInternal` 的 design 分支 → `confirmDesign`（带当前 manifest 的正整数 revision）→ 复用 `confirmPrdAlign`/`confirmPrd` 并保留 `designRevision` 盖章），写明 `AlignConfirmResult` 中 design 目标的结果形态与 `renderTask` 的兼容性；在 `Failure` 写明设计凭据已落盘而 PRD 被拦时返回可判定错误、不回滚设计凭据；在测试清单中增加「设计确认成功、PRD 仍被结构 blocker 拦下」的零写入/部分成功断言。

### P1-3 步骤 3 新模块与 doc-review 的依赖方向未定义，且步骤 2 与步骤 3 存在重复的设计态校验

- 计划锚点：S3（步骤 3）`Input`、`Output`、`Procedure`；S2（步骤 2）`Target`、`Procedure`。
- 事实：`collectDesignConfirmationBlockers` 目前是 `packages/core/src/task/doc-review.ts:422-440` 的私有函数，`collectConfirmationIssues` 在 `task/design/prd.ts:112-163`，`readManifest`/`readStableViewsPresent` 在 `task/design/manifest.ts`；`doc-review.ts:32-37` 单向 import `design/manifest.ts` 与 `design/prd.ts`，`task/design/` 下无任何文件 import `doc-review.ts`。S3 `Input` 要求读 `collectDesignConfirmationBlockers` 并在新 `task/design/align.ts` 中「聚合设计目标专用的 PRD 模式、产物、stable views、revision 与 autonomy 校验」，而 `Output` 又要 `doc-review` 增加 design 路由（即 `doc-review` → `design/align.ts`）。若 `design/align.ts` 反向 import `doc-review.ts` 的私有函数，会形成循环依赖并需要把私有函数改成导出，与 `repo/code-style` 的 `private` 与 `repo/architecture` 的分层纪律相冲。同时 S2 `Procedure` 让 `confirmPrd` 也去「通过当前 PRD 的 required/existing 声明识别 semi 设计任务，再比对 manifest、designConfirmation 的版本和人工来源」，与 S3 的聚合校验形成两套设计态判定，违反 `repo/code-style` 的「优先抽象通用机制」，容易出现两处口径不一致。
- 修复建议：指定把设计态读取抽成 `task/design/` 内的共享件（例如 `readDesignConfirmationState(root, taskRelPath)`，复用 `extractUiDesignSection`、`readDesignDraft`、`collectConfirmationIssues`、`readManifest`、`readStableViewsPresent`），明确依赖方向为 `doc-review.ts`/`confirm.ts`/`guards.ts` → `task/design/`，`design/*` 不反向 import `doc-review.ts`；S2 的硬门禁与 S3 的 design review/confirm 共用该共享件，避免重复实现；在 S2 Target 里给「设计确认校验辅助函数」一个明确符号名并写进 `state/index.ts` 的导出说明。

### P1-4 步骤 4 未定义历史任务在 doctor 中的诊断规则，旧 semi 设计任务可能被新增告警

- 计划锚点：S4（步骤 4）`Output`、`Procedure`、`Failure`。
- 事实：`normalizeTaskRecord`（`storage/read-write.ts:112-163`）会给旧记录补 `designConfirmation: null`；`DoctorTaskNode`（`workspace/doctor-types.ts:80-93`）的 `view` 即兼容读视图，归档任务在 `checkConfirmCompleteness` 开头被跳过（`doctor-check-rules.ts:222`）。S4 `Output` 要求 doctor「能报告缺失设计确认」，`Procedure` 要求「从当前 PRD 识别 required/existing，读取 manifest 校验 semi 设计确认」，但没有给出旧格式任务的例外规则。于是所有旧 semi 设计任务（PRD 有 `## UI Design`、manifest 与 `alignment.designRevision` 俱在、却无新字段）都会新报一条「缺失设计确认」，与 PRD Edge Case「历史任务中缺少新设计确认字段时，读取与诊断逻辑必须给出明确处理规则」以及 AC7/R9「不再把缺少人工 PRD 的 `semi` 任务判为异常」的精神相冲，也触碰 `repo/domain-module` 的 `legacy fields`/`doctor write-back boundary` 边界。
- 修复建议：在 S4 `Procedure` 明确历史任务边界（例如只对带新格式标记的 semi 设计任务启用设计确认检查：视图已有自动 PRD 凭据、或记录含新格式凭据时代标记；缺字段的旧记录只保持可读，不新增设计确认告警，也不自动补写），在 `Failure` 写明「旧记录缺字段只给可判定诊断、不迁移」；在 `packages/core/test/doctor.test.ts` 增加一条「旧格式 semi 设计任务零新增告警」的断言（可复用 `test/fixtures/task-artifacts.js` 的 `markTaskLegacy` 夹具）。

### P1-5 AC6 的「检查 README 中英文」没有可执行的验证命令

- 计划锚点：S5（步骤 5）`Verify`、`Procedure`；S6（步骤 6）`Procedure`。
- 事实：AC6 的验证方法明确「运行注入、工具 schema 与资源测试，并检查 README 中英文」；`README.md:275`「semi 档只自动记录 PLAN」、`README.md:273` 设计版本说明、`README.en.md:274`「semi auto-records the PLAN only」都在研究报告的 20 处清单内。但仓库内无任何测试读取 `README.md`/`README.en.md`（`init.test.ts` 读的是 `.workloom/spec/README.md`，`coverage-compute.test.ts`/`case.test.ts` 只是把 `README.md` 当文件名样本），S5 `Verify` 的四条 `node --test` 命令都不覆盖 README；唯一相关表述是 S6 `Procedure` 里笼统的「旧文案检索」，没有命令、没有模式、没有预期结果，且在实现完成之后才做。
- 修复建议：在 S5 `Verify` 增加可复跑命令，对中英文 README 的旧句式做完整结构缺席检查、对新句式做正向检查（例如 `grep -n -F 'semi 档只自动记录 PLAN' README.md` 与 `grep -n -F 'semi auto-records the PLAN only' README.en.md` 预期无输出，并 grep 新口径关键词预期有输出），或把 README 文案纳入 S5 的契约测试；`Procedure` 里写明 `CHANGELOG.md` 的 Unreleased 条目内容边界，使 AC6 的验证可判定。

### P1-6 文案消费者未逐一分类，未推导预期红/绿清单

- 计划锚点：S5（步骤 5）`Input`、`Procedure`、`Verify`；S6（步骤 6）`Procedure`。
- 事实：`repo/code-style` 的 `red-green-expectations` 要求「从被改常量/夹具的全部消费者推导预期红绿清单，不能只看断言点，并覆盖 post-build 组合」。本任务实际会变红的消费者至少包括：`TOOL_DESCRIPTIONS.taskAlign`（`injection/surface.ts:57-58`）、`TOOL_DESCRIPTIONS.taskAutonomy`（`:68`）、`TOOL_SNIPPETS.taskAlign`（`:91-92`）、`PARAM_DESCRIPTIONS.autonomy/target/alignmentSummary/action`（`:137`、`:149-150`、`:152-153`、`:146-147`）、`packages/core/dist/injection/surface.d.ts:53`、`:100` 的旧 semi 文案、`packages/core/test/surface.test.ts:294-317` 的三条正则、`packages/core/test/contract-asset.test.ts:834`、`:952` 与 `:261-267`、`:309`、`:349`、`packages/dsh-workloom/test/tasks.test.ts:132-153` 的 `props.target.enum`、`workflow.md` 的 norms/面包屑、以及 `packages/core/resources/skills/workloom-alignment/SKILL.md:88-89`、`:93`、`:95`、`:99`、`:105` 的收敛协议。`workflow-alignment` 技能的 `evals/evals.json` 也由 `skills.test.ts:276` 起被解析。S5 `Input` 只说「重新检索……的全部消费者」，`Procedure` 只说「逐处更新」「测试同时钉住」，没有分类清单、没有预期红/绿列表，也没有把 dist 镜像文案与构建后组合纳入本步骤的验证，导致「缺一个消费者就是缺一个红项」的风险落在 S6 的笼统检索上。
- 修复建议：在 S5 `Input`/`Procedure` 中按四类列明消费者（core 运行文案、dist 镜像文案、逐字 pin 断言、README/CHANGELOG），给出预期红/绿清单与各自归属的测试文件；在 S5 `Verify` 或 S6 `Procedure` 写明 post-build 组合的旧文案检索命令（含 `packages/core/dist/`）；与 P1-5 一并补齐 AC6 的可判定验证。

### P1-7 Design decisions 第 8 条与步骤 4 的守卫范围不一致，自治度切换后的 guarding 未定义

- 计划锚点：Design decisions 第 8 条；S4（步骤 4）`Procedure`；S2（步骤 2）`Procedure`。
- 事实：Design decisions 第 8 条说「后续 start、派发和归档仍由 `design-version-ready` 比对设计确认、PRD、PLAN 与当前 manifest」，S4 `Procedure` 却说「守卫只对 semi 追加 `designConfirmation` 与 manifest 的版本比对，manual/auto 保持原条件」。`setAutonomy`（`task/task-ops.ts:339-358`）只改 `record.autonomy` 与 `autonomyLog`，凭据原样保留；因此「semi 设计任务确认设计后切到 auto」是可达状态：此时 `view.autonomy === 'auto'`，设计确认记录仍在但守卫跳过它，`guardDesignVersionReady`（`guards.ts:265-315`）只比对 PRD/PLAN/check 的 `designRevision`。PRD 的 R6 要求「后续实现与检查继续绑定同一版本」，Assumptions 又要求「自治度切换只影响尚未发生的确认，已有确认记录保持原样」，两处与计划表述需要一个明确的取舍与测试，否则 AC4 的「设计版本变化会使旧设计确认失效」在切换场景下缺少保护凭据。
- 修复建议：统一两处表述：或让守卫在 `view.designConfirmation !== null` 时无条件比对版本（不随当前 autonomy 变化），或明确写「仅 semi 检查」并说明切换后设计凭据只作审计、版本绑定由 PRD/PLAN 凭据承担；在 `packages/core/test/design-lifecycle.test.ts` 或 `task-ops.test.ts` 增加「semi 确认设计后切 auto，改版仍被拒且已有凭据不被重写」的断言，与 AC5 的切换用例合并验证。

## P2 发现

### P2-1 步骤 5 的 Target 漏 `TOOL_SNIPPETS.taskAlign` 与摘要参数口径

- 计划锚点：S5（步骤 5）`Target`、`Output`。
- 事实：`packages/core/src/injection/surface.ts:91-92` 的 `TOOL_SNIPPETS.taskAlign` 写着 "review or confirm the PRD/PLAN content"，是研究报告 20 处清单之一，且被 `packages/core/test/surface.test.ts:294-300` 断言；`PARAM_DESCRIPTIONS.alignmentSummary`（`surface.ts:152-153`）写着 "required by action=confirm"，与 semi/auto 无需摘要的新语义相反。S5 Target 只列 `TOOL_DESCRIPTIONS`、`PARAM_DESCRIPTIONS`，`Output` 的「align 文档说明 target=design 及摘要规则」未点名这两个常量。
- 修复建议：在 S5 Target 补 `TOOL_SNIPPETS.taskAlign` 与 `PARAM_DESCRIPTIONS.alignmentSummary`、`PARAM_DESCRIPTIONS.action`；在 `Procedure` 写明摘要要求按 autonomy 分支表达（manual 必填、semi 设计目标必填、semi 非设计/auto 忽略入参）。

### P2-2 子代理限制保持不变，但错误文案未随 target=design 更新

- 计划锚点：S3（步骤 3）`Failure`；S5（步骤 5）`Output`。
- 事实：`packages/dsh-workloom/src/tooling/tasks.ts:423-434` 的 `alignTaskTool` 在 `delegationDepth > 0` 时抛 "the PRD/PLAN content confirmations are user decisions"，`packages/core/resources/skills/workloom-alignment/SKILL.md:93` 有同款表述。S3 `Failure` 写「子代理调用限制保持不变」，限制本身合理，但三值 target 上线后这段说明不再涵盖「设计稿确认也是用户决定」；S5 `Output` 要求所有说明一致，却没提到这两处。
- 修复建议：明确「限制不变、文案补 design」的处理口径，把 `tasks.ts` 错误文案与 `SKILL.md:93` 加入 S3 或 S5 的 Target/Procedure，并在 `packages/dsh-workloom/test/tasks.test.ts` 的主会话限制用例中补一条文案断言（该用例现在只断言拒绝，不断言文案）。

### P2-3 步骤编号与引用不一致，若干 Target 锚点缺具体符号

- 计划锚点：全文 `#### 步骤 1` 至 `#### 步骤 6`；S2/S3/S4/S5/S6 的 `Preconditions`、`Procedure`；S1/S3/S6 的 `Target`。
- 事实：标题已改为「步骤 N」，但 Preconditions 仍写「S1」「S2」「S1-S3」「S1-S5」；`Target` 里「`create.ts` 的任务初始记录」「`doc-review.ts` 的确认结果类型」「`confirm.ts` 的设计确认校验辅助函数」「根目录 lint/typecheck/build 脚本」都没有可唯一定位的符号名或行范围，不符合「每步锚到真实文件与符号」的规定式写法。
- 修复建议：统一成「步骤 1…步骤 6」或恢复显式 `S1…S6` 编号；把上述模糊锚点补成具体符号与行范围，例如 `create.ts:180-215` 的初始记录对象、`AlignConfirmResult`/`AlignReviewResult`（`doc-review.ts:67-104`）、`validateDesignConfirmation` 之类的具名新辅助函数、根 `package.json` 的 `lint`/`typecheck`/`build` 脚本。

### P2-4 Verify 涉及的文件未全部进入 Target，dist 同提交纪律未写实

- 计划锚点：S5（步骤 5）`Target`、`Verify`；S6（步骤 6）`Target`、`Procedure`。
- 事实：S5 `Verify` 跑 `packages/dsh-workloom/test/skills.test.ts`，但 `Target` 只列 `tasks.test.ts` 的文案断言；`skills.test.ts:257-278` 解析 `SKILL.md` 正文并断言 `readyToConfirm`/`confirmBlockers` 等短语，改收敛协议时可能变红。S6 `Target` 只列两个 `dist-mirror.test.ts`，而 `packages/core/test/dist-dts.test.ts`（手写 `.d.ts` 锚点字节相等）与 `scripts/copy-domain-dts.mjs` 是 `repo/deployment` 的 `d.ts distribution` 纪律，S6 `Procedure` 未点名；`Procedure` 也未写明「dist 与源码在同一次提交中重建并提交」，只写了「检查 dist 与 src 文件镜像、git diff」。
- 修复建议：把 `skills.test.ts`、`dist-dts.test.ts` 补入相应 Target；在 S6 `Procedure` 写明 `pnpm -r build` 会经 `scripts/copy-domain-dts.mjs` 生成手写 `.d.ts` 锚点、两个包的新增源文件（`task/design/align.ts`、`workspace/doctor-confirm-rules.ts`）必须出现在 `dist/` 且随源码同提交入库，无过期或残留产物。

### P2-5 步骤 2 的测试清单未覆盖凭据字段集与 PLAN 确认的既有断言

- 计划锚点：S2（步骤 2）`Target`、`Procedure`、`Verify`。
- 事实：研究报告列出会受 `confirmPrd` 自动条件影响的既有断言还包括 `packages/core/test/task-store.test.ts:1825-1860`（`confirmPrd` 的 `Object.keys(alignment)` 恰为四字段）、`:1937-1965`（`confirmPlan` 凭据字段集）、`:1073-1074`（start 门禁样本的键集合），以及 `packages/core/test/state-machine.test.ts:663-680`（light 豁免下 semi 仍需 summary）。S2 `Target` 列了 `state-machine.test.ts`、`design-lifecycle.test.ts`、`task-ops.test.ts`，但没列 `task-store.test.ts`；而 `confirmDesign` 新增的凭据字段形状、以及 S2 的「既有 PLAN 与 autonomy 切换行为不变」正是靠这些断言兜底，AC2 的验证方法「运行 PRD/PLAN 确认测试」也指向它们。
- 修复建议：在 S2 `Target`/`Verify` 补 `packages/core/test/task-store.test.ts`（或明确写出「这些断言保持不动、由 S1 的 task-store 测试一并验证」），并在 `Procedure` 明确「三类凭据字段集」与「light 豁免」两组断言的预期变化，避免 AC2/AC5 的回归面落在步骤覆盖之外。

## 阻塞性开放问题

无。以上发现均可在计划修订中自行闭环，不需要用户裁决。本轮未修改 `plan.md`、`prd.md` 或任何实现代码；仅新增本评审文件。

---

# 第 2 轮复核（tasks/12-09-semi-design-confirmation:mxg4r1o9krk2xpac）

复核对象：当前 `plan.md`（mtime 2026-12-09 21:12:19，98 行）。本轮未修改 `plan.md`、`prd.md` 或任何实现代码。命令与锚点沿用第 1 轮已实跑的证据，并补查了新锚点：`packages/core/src/task/storage/create.ts:156` 确为 `buildTaskRecord`、`state/index.ts:43` 确为 `export { confirmPlan, confirmPrd } from './confirm.ts'`、`read-write.ts:112` 确为 `normalizeTaskRecord`；`task/design/confirmation.ts` 与 `workspace/doctor-confirm-rules.ts` 仍为待新增文件；`scripts/copy-domain-dts.mjs`、`dist-dts.test.ts`、`evals/evals.json` 均存在。

## 第 1 轮发现逐条关闭状态

| 编号 | 状态 | 关闭依据（当前 plan.md 锚点） |
| --- | --- | --- |
| P1-1 | 关闭 | Design decisions 第 12 条纳入 norms；步骤 5 `Target` 明列 `workflow.md` 的 1.1、1.4、planning 面包屑和 norms 的 Autonomy/内容确认条目，以及 `contract-asset.test.ts:261-267,834-854,935-954`（`:952` 的 "There are exactly two content confirmations" pin 落在 935-954 内）；`Procedure` 要求按 autonomy 改写并「同步所有逐字 pin」，预期红项列明 contract 的两次人工确认/norms/planning 断言。 |
| P1-2 | 关闭 | Design decisions 第 6 条改为两次独立调用；步骤 3 `Procedure` 写明 `confirmDesignAlignment` 返回 `target=design`、`designConfirmation`、当前 `alignment`/`planConfirmation`，`executeAlignInternal` 的 design confirm 不调 `confirmPrdAlign`，主会话随后单独走 `confirmPrdAlign` 写入当前 manifest revision；`AlignConfirmResult`/`DesignConfirmResult` 均进 `Target`；`Failure` 与测试清单覆盖「design 调用零 PRD 写入、PRD 失败不回滚设计、两次调用成功后的同版凭据」。 |
| P1-3 | 未完全关闭，见新发现 N1 | Design decisions 第 8 条、步骤 2/3/4 的共享设计态与单向依赖表述已堵住 `doc-review` ↔ `design` 的成环与重复校验，但把 `confirmDesignAlignment` 放进 `design/confirmation.ts` 引入了新的 `state` ↔ `design` 环。 |
| P1-4 | 关闭 | Design decisions 第 11 条 + 步骤 4 `Output`/`Procedure`/`Failure` 给出历史任务例外（只保证可读、不新增告警、不迁移），并列出「旧格式零新增告警」测试；`Failure` 保留 doctor 只读。 |
| P1-5 | 关闭 | 步骤 5 `Procedure` 要求 `contract-asset` 测试直接读两份 README、断言旧完整句式缺席与新关键词存在，`Verify` 注明该断言覆盖 AC6 的中英文检查；步骤 6 `Procedure` 追加构建后 grep 旧句式预期零匹配。 |
| P1-6 | 关闭 | 步骤 5 `Input` 把消费者分为五类，`Procedure` 给出「预期红项/直接绿项」与「dist 旧文案构建前允许仍为旧镜像、步骤 6 构建后全部转绿」，步骤 6 `Procedure` 落实 post-build 组合检索。 |
| P1-7 | 关闭 | Design decisions 第 9 条与步骤 4 `Procedure` 统一为「对 semi 设计任务要求确认存在 + 对所有非空 `designConfirmation` 无条件比对版本」，步骤 4 测试清单含「semi 确认后切 auto 仍拦截改版」。 |
| P2-1 | 关闭 | 步骤 5 `Target` 补 `TOOL_SNIPPETS.taskAlign` 与 `PARAM_DESCRIPTIONS.autonomy/action/target/alignmentSummary`；`Procedure` 明确 `alignmentSummary` 的分支摘要规则。 |
| P2-2 | 关闭（有轻微残留） | 步骤 3 `Target` 补「子代理限制错误文案」与 `tasks.test.ts` 的主会话限制测试，`Procedure` 更新为「PRD/PLAN/design 均由用户决定」；步骤 5 `Target` 覆盖 `SKILL.md` 的收敛协议/Boundaries。残留：`Failure` 的测试清单未单列「限制文案逐字断言」，建议在步骤 3 补一句。 |
| P2-3 | 关闭 | `Preconditions` 统一为「步骤 1」「步骤 1 至步骤 5」；`Target` 补齐具名符号与行号（含 `buildTaskRecord`、`normalizeTaskRecord`、`state/index.ts:43`、`AlignReviewResult`/`PrdConfirmResult`/`PlanConfirmResult`/`AlignConfirmResult`、根 `package.json` 脚本）。 |
| P2-4 | 关闭 | 步骤 5 `Target` 含 `skills.test.ts`；步骤 6 `Target` 含 `copy-domain-dts.mjs`、`dist-dts.test.ts`、两个 `dist-mirror.test.ts`，`Output` 写「dist 与源码同一次提交入库」，`Procedure` 写明构建后经 `copy-domain-dts.mjs` 与 dist-dts/dist-mirror 验证。 |
| P2-5 | 关闭 | 步骤 2 `Target`/`Verify` 补 `task-store.test.ts` 的 PRD/PLAN 凭据字段集与 start 门禁样本，`Procedure` 写明「三类凭据字段集」；步骤 1 `Procedure` 补「保留既有 PRD/PLAN 四字段断言，并为设计确认新增五字段断言」。 |

合计：12 条中 11 条关闭，1 条（P1-3）未完全关闭并转为 N1。

## 新发现

### N1（P1）新修订引入 `state` ↔ `design` 依赖环，且经 `guards` 形成三元环

- 计划锚点：Design decisions 第 8 条；步骤 2 `Target`/`Procedure`、步骤 3 `Target`/`Procedure`、步骤 4 `Input`/`Procedure`。
- 事实：第 1 轮指出的 `doc-review.ts` ↔ `task/design/` 环已被明确禁止（第 8 条「design 模块不得反向导入 doc-review」），但修订把设计目标编排也放进了共享模块：步骤 3 `Target` 把 `collectDesignTargetIssues`、`reviewDesignAlignment`、`confirmDesignAlignment`、`DesignConfirmResult` 都归入新文件 `task/design/confirmation.ts`，`Procedure` 又写「`confirmDesignAlignment` 调 `confirmDesign`」。而 `confirmDesign` 在 `state/confirm.ts`（步骤 2 `Target`），`state/confirm.ts` 又必须用步骤 2 的 `readDesignConfirmationState`（第 8 条明列 `state/confirm.ts` 单向依赖该模块，步骤 2 `Procedure` 的 `assertSemiDesignConfirmed` 消费「共享状态」）。于是形成 `state/confirm.ts → design/confirmation.ts → state/confirm.ts` 的环。再叠加步骤 4 `Input`「设计态读取统一复用 `readDesignConfirmationState`」作用于 `state/guards.ts`，而 `state/confirm.ts:16` 现有 `import { evaluateGuard, GUARDS } from './guards.ts'`，形成第二条环 `state/guards.ts → design/confirmation.ts → state/confirm.ts → state/guards.ts`。第 8 条只禁止了 `design → doc-review`，没有覆盖 `design → state`，所以修订后「单向依赖」的表述与实际调用图不符。ESM 下这些函数声明多为运行期调用，环未必导致启动失败，但违反 `repo/architecture` 的分层与 `repo/code-style` 的高内聚低耦合，并让 Typecheck 与后续拆分都承担隐性风险。
- 修复建议：把 `design/confirmation.ts` 限定为纯读取/诊断件（状态、结构问题、design review），把 `confirmDesignAlignment`/`DesignConfirmResult` 移到 `doc-review.ts` 或新建 `task/design/align.ts`（由 `doc-review.ts` 单向导入，且可经已有的 `state/index.ts` 导入导出到 `confirmDesign`）；或在 `confirmDesignAlignment` 上以参数注入 `confirmDesign`。同时在第 8 条把「design 不反向导入 state/confirm、state/guards」写成显式约束，并在步骤 3 `Procedure` 写明依赖方向。

### N2（P1）`assertSemiDesignConfirmed` 的自治度条件未写死，可能拦下 auto 设计任务的自动 PRD

- 计划锚点：步骤 2 `Output`/`Procedure`/`Failure`；Design decisions 第 7、9 条。
- 事实：步骤 2 `Procedure` 写「该辅助函数只对共享状态中的 `required`/`existing` 任务比对 manifest、designConfirmation 版本和人工来源」，限定条件只有设计声明，没有 `view.autonomy === semi`；而第 9 条说「`confirmPrd` 在任何记录修改前，用共享设计态校验 `semi` 设计任务的人工确认与当前版本」，第 7 条明确 `auto` 档不写 `designConfirmation`、`auto` 仍自动记录 PRD/PLAN。若按 `Procedure` 字面实现，任何 `required`/`existing` 任务（含 `auto` 档与 `manual` 档）在 `confirmPrd` 时都会因缺少设计确认而被拒，直接违反 R7/AC2「`manual` 和 `auto` 的既有语义不回归」。现有测试也兜不住这个回归：`packages/core/test/design-lifecycle.test.ts:61`、`:251` 用 `createTask` 不带 autonomy（缺省 manual），`packages/core/test/state-machine.test.ts:663-746` 的 auto/semi 用例都没有 `## UI Design` 小节，步骤 2 的测试清单只写「auto 原义」，未点名「auto + required 设计任务」。
- 修复建议：在步骤 2 `Procedure` 写明 `assertSemiDesignConfirmed` 的完整卫语句（`view.autonomy === AUTONOMY.SEMI` 且共享状态为 `required`/`existing`，否则直接放行），在 `Failure` 写明 manual/auto 设计任务不受该门禁；测试清单补「auto 设计任务（带 `## UI Design`/manifest）自动 PRD 无需设计确认」「manual 设计任务只需摘要」两条，与 AC2/R7 对齐。

### N3（P2）工具调用与内部函数混写；运行指引未把两次调用顺序写成必经步骤与断言

- 计划锚点：Design decisions 第 6 条；步骤 3 `Output`/`Procedure`；步骤 5 `Target`/`Output`/`Procedure`。
- 事实：步骤 3 `Procedure` 写「主会话随后单独调用 `confirmPrdAlign`，由其写入当前 manifest revision」，但 `confirmPrdAlign` 是 `packages/core/src/task/doc-review.ts:325` 的私有编排函数，主会话只能调用 `workloom_task_align`（经 `executeAlignInternal` 路由）。同时步骤 5 `Procedure` 只写「按 autonomy 改写 1.1/1.4、planning 面包屑和 norms，明确 semi 设计唯一人工项为 `target=design`」，没有把第 6 条的「design confirm 成功 → 独立 prd confirm」写成运行指引的必经顺序；`packages/core/resources/skills/workloom-alignment/evals/evals.json` 现有 `align-auto-entry`、`align-convergence-order` 场景未被 `packages/dsh-workloom/test/skills.test.ts:288-307` 的四个 id 断言钉住，「增加 semi 设计分支」也尚无明确断言锚点。执行者若只按步骤 5 字面改文案，主会话仍可能只调一次 `target=design` 后停在 aligning，或先调 `target=prd` 撞上硬门禁，AC3 的「确认后产生独立人工设计记录和自动 PRD 记录」在真实流程里不可达。
- 修复建议：步骤 3 `Procedure` 改成「主会话随后单独调用 `workloom_task_align(target=prd)`，由 `executeAlignInternal` 路由到 `confirmPrdAlign`」；步骤 5 `Procedure` 写明 semi 设计分支的完整调用顺序（design 的 `action=review` 就绪 → 用户确认设计稿 → `target=design` `action=confirm` 带非空摘要 → 独立 `target=prd` `action=confirm` 自动记录），并要求 `workflow.md` 的 1.1/面包屑、`SKILL.md` 的收敛协议都逐字体现该顺序；给新增的 semi 设计 eval 分支补一条 `skills.test.ts` 断言（或纳入 `contract-asset.test.ts` 的逐字 pin），使「同步所有逐字 pin」有具体落点。

### N4（P2）共享设计态与设计目标校验的职责边界未写清

- 计划锚点：Design decisions 第 8 条；步骤 2 `Procedure`；步骤 3 `Target`/`Procedure`。
- 事实：第 8 条要求「设计态判定只保留这一份实现」，步骤 2 `Procedure` 让 `readDesignConfirmationState` 返回 `draft`、`manifest`、`stableViewsPresent` 与结构问题；步骤 3 `Procedure` 却写 `collectDesignTargetIssues`「校验 semi、required/existing、产物、stable views 与 revision」，其中「产物、stable views 与 revision」正是共享态已算过的内容。步骤 3 `Input` 虽写「复用步骤 2 的共享设计态」，但没有明确 `collectDesignTargetIssues` 是消费共享态的 `issues` 再追加 autonomy 检查，还是自行重算一套，存在同语义两套判定的残留风险。
- 修复建议：在步骤 3 `Procedure` 写明 `collectDesignTargetIssues` 以 `readDesignConfirmationState` 的返回为唯一输入（消费其 `issues`），只追加「autonomy=semi 与目标合法性」两类检查，并明确 `reviewDesignAlignment` 与 `confirmDesignAlignment` 共用同一份聚合结果，与第 8 条的「只保留这一份实现」自洽。

## 三项专项检查结论

- 依赖循环：未通过。`doc-review` ↔ `design` 环已堵住，但新增 `state/confirm.ts` ↔ `design/confirmation.ts` 与 `state/guards.ts` → `design/confirmation.ts` → `state/confirm.ts` → `state/guards.ts` 两处环，见 N1。
- 部分成功：通过。第 6 条把 design 与 prd 拆成两次独立调用，消除了「同一次调用内设计已写、PRD 失败」；步骤 3 `Failure` 明确「后续独立 PRD 调用失败时保留设计凭据并报告 PRD 未写入」并列了三条测试断言。残留观察：两次调用之间发生改版时，`assertSemiDesignConfirmed` 会按版本不符拒绝 PRD（这是期望行为），但计划未单列该时序测试，可在步骤 3 测试清单顺手补一条。
- 历史任务语义：通过。第 11 条与步骤 4 明确旧格式 semi 设计任务只可读、零新增告警、不迁移；新流程标记取 `alignment.source=auto && alignment.autonomy=semi`，查证旧代码 `state/confirm.ts:80` 只在 `view.autonomy === AUTONOMY.AUTO` 时自动记录且凭据写入 `autonomy: view.autonomy`，因此旧数据中不可能出现 `source=auto` 且 `autonomy=semi` 的组合，该标记确实只由新流程产生，不属于 `repo/domain-module` 禁止的「读旧字段驱动新门禁」；`S1` 的归一补 null 与 doctor 只读边界也一致。残留观察：步骤 4「缺 PRD 告警只保留 manual」把 `semi` 且 `alignment === null` 的旧异常检测一并去掉了，PRD/AC7 未要求该检测，属可接受的语义收窄，建议在 `Procedure` 用一句话写明这是有意为之，避免执行者误判为遗漏。

## 第 2 轮阻塞性开放问题

无。N1、N2 属计划文本可自行闭环的修订项，N3、N4 为精度补齐，不需要用户裁决。本轮未修改 `plan.md`、`prd.md` 或任何实现代码；仅追加本评审章节。

---

# 第 3 轮复核（tasks/12-09-semi-design-confirmation:mxg4r1o9krk2xpac）

复核对象：当前 `plan.md`（mtime 2026-12-09 21:19:48，98 行）。本轮未修改 `plan.md`、`prd.md` 或任何实现代码；未重复跑构建链（S1-S6 的 `Verify` 命令形态与第 1 轮实跑通过的版本一致）。补查事实：`AUTONOMY` 定义于 `packages/core/src/task/state/values.ts:69-73`，`values.ts` 无 import；`packages/core/src/task/design/` 现有文件不含 `'semi'` 字面量，但 `design/service.ts:20` 已存在 `import { recordPlanReview } from '../state/index.ts'`；`task/design/confirmation.ts`、`task/design/align.ts`、`workspace/doctor-confirm-rules.ts` 仍为待新增文件。

## N1-N4 关闭状态

| 编号 | 状态 | 关闭依据（当前 plan.md 锚点） |
| --- | --- | --- |
| N1 | 关闭 | Design decisions 第 8 条重写：`confirmation.ts` 只做读取与纯诊断，明确「不得导入 doc-review 或 state」；`state/confirm.ts`、`state/guards.ts` 单向依赖 confirmation；新文件 `task/design/align.ts` 承担编排且「可以调用 state 和 confirmation」；`doc-review.ts` 单向依赖 align/confirmation；并给出 `doc-review → design/align → state` 与 `state → design/confirmation` 的依赖图。步骤 3 `Target` 已把 `reviewDesignAlignment`、`confirmDesignAlignment`、`DesignConfirmResult` 从 confirmation 移到新 align.ts，`Input`/`Procedure` 与第 8 条同口径。按该图重画调用链：`doc-review → align → state/index → confirm → guards → confirmation`，confirmation 与 align 都没有回到 doc-review 的边，`confirm` 也没有回到 align 的边；第 2 轮的两处环（含 `guards → confirmation → confirm → guards`）消失。步骤 6 `Output` 同步补上 `task/design/align` 的 dist 产物。 |
| N2 | 关闭 | 步骤 2 `Procedure` 写明 `assertSemiDesignConfirmed` 卫语句「必须同时满足 `view.autonomy === AUTONOMY.SEMI` 且共享状态为 `required`/`existing`，否则直接放行」，并新增「带 UI Design/manifest 的 auto 设计任务无需设计确认」「manual 设计任务只需摘要」两条回归；`Failure` 补「manual/auto 设计任务不受该门禁」。`AUTONOMY` 位于 `state/confirm.ts` 已导入的 `./values.ts`，单源可解析。 |
| N3 | 关闭 | 步骤 3 `Procedure` 改为「主会话随后单独调用 `workloom_task_align(target=prd)`，由 `executeAlignInternal` 路由到 `confirmPrdAlign` 写入当前 manifest revision」，工具与内部函数已分开；步骤 3 `Failure` 补「两次调用之间改版时 PRD 因版本不符拒绝」，`Procedure` 补「插件…补该文案断言」（第 2 轮 P2-2 残留）。步骤 5 `Procedure` 要求 workflow 1.1/面包屑与 SKILL 收敛协议「逐字写明」四段顺序（`target=design action=review` 就绪 → 用户确认设计稿 → `target=design action=confirm` 带非空摘要 → 独立 `target=prd action=confirm` 自动记录），「不得只写原则」；并要求 evals 增加含完整调用顺序的 semi 设计分支、`skills.test.ts` 按新 eval id 找到该分支断言四段顺序。步骤 4 `Procedure` 也把「有意收窄」写明。 |
| N4 | 关闭 | 步骤 3 `Procedure`：`readDesignConfirmationState` 只读盘一次并返回 `draft`、`manifest`、`stableViewsPresent`、`issues`；`collectDesignTargetIssues` 以「包含共享状态和当前 autonomy 的单个参数对象」为输入（顺带符合 `repo/code-style` 的 `params`），直接消费 `state.issues`，只追加 autonomy 与目标合法性检查，「不重算产物或版本」；`align.ts` 的 review/confirm 各自执行一次 read + collect 并共享同份聚合结果；`collectDesignConfirmationBlockers` 复用共享设计态；步骤 4 `Input` 与步骤 2 的 `assertSemiDesignConfirmed` 都统一到 `readDesignConfirmationState`。诊断逻辑确实收敛为一份实现。 |

结论：4 条全部关闭，且关闭方式没有牺牲第 1 轮的 11 条已关闭项（`Covers` 仍覆盖 AC1-AC8；六处 `Edit` 五字段顺序不变；S1-S6 的 `Verify` 命令未变；仍无 after-code）。

## 本轮新发现

### M1（P1）`collectDesignTargetIssues` 的 autonomy 检查与「confirmation 不得导入 state」互相冲突

- 计划锚点：Design decisions 第 8 条；步骤 3 `Target`/`Procedure`；步骤 2 `Procedure`。
- 事实：第 8 条把 `collectDesignTargetIssues` 放进 `task/design/confirmation.ts`，同时禁止该文件导入 `state`；步骤 3 `Procedure` 却要求它「只追加 autonomy=semi 和目标合法性检查」。自治度枚举的唯一来源是 `packages/core/src/task/state/values.ts:69-73` 的 `AUTONOMY`，即 `state` 子包；`task/design/` 现有文件里没有任何 `'semi'` 字面量（唯一跨子包引用是 `design/service.ts:20` 导入 `state/index.ts`，而新模块被明令禁止这类边）。于是实现只有两条路：违反第 8 条导入 `AUTONOMY`，或在纯诊断件里硬编码 `'semi'` 而违反 `repo/code-style` 的 `enums`（重复字符串须命名常量、禁 magic value）；这两条都与计划自己的约束冲突。步骤 3 `Procedure` 说参数对象里带「当前 autonomy」，但没说该值如何与 `semi` 比较而不引入 state 依赖。
- 修复建议：把 `autonomy === AUTONOMY.SEMI` 与目标合法性判断移到 `design/align.ts`（第 8 条允许它调用 state），由 align.ts 传入已经算好的布尔标记或已追加的两条 issue；`confirmation.ts` 只消费 `state.issues`，彻底不碰 autonomy 值。若坚持让 `collectDesignTargetIssues` 做该检查，则需在计划中显式允许「仅从 `state/values.ts` 导入 `AUTONOMY` 常量、且不构成反向依赖」并说明 `values.ts` 无 import、不产生环，同时把第 8 条的「不得导入 state」改成「不得导入 state 的写口/编排模块」。

### M2（P2）依赖图未列全合法边，且与既有 `design → state` 边字面冲突

- 计划锚点：Design decisions 第 8 条；步骤 3 `Input`/`Procedure`。
- 事实：第 8 条的依赖图只写「`doc-review → design/align → state`，以及 `state → design/confirmation`，任何反向边都禁止」，但同一修订里还至少需要两条边：`doc-review → design/confirmation`（步骤 3 的 `collectDesignConfirmationBlockers`「复用共享设计态」）与 `design/align → design/confirmation`（`align.ts` 的 read + collect）。这两条都不是反向边，却没进白名单；「任何反向边都禁止」配合不完整的图，容易让执行者把合法边当成违规删掉。另外，现存 `packages/core/src/task/design/service.ts:20` 就有一条 `design → state/index.ts` 的边，第 8 条若按字面覆盖整个 design 子包，会与现状冲突（该边经 `state/index → confirm → guards → confirmation` 不回到 service.ts，实际无环）。
- 修复建议：把第 8 条改成显式边白名单（`doc-review → design/align`、`doc-review → design/confirmation`、`design/align → state`、`design/align → design/confirmation`、`state → design/confirmation`），并注明该约束只针对本次新增/修改的三个模块，存量 `design/service.ts → state/index.ts` 保持不变；把「任何反向边都禁止」改成「上述白名单之外的新增边禁止」，避免与既有代码事实打架。

### M3（P2）「只读盘一次」未限定作用域，可能被误读成全局约束而弱化硬门禁

- 计划锚点：步骤 3 `Procedure`；步骤 2 `Procedure`；步骤 4 `Input`。
- 事实：步骤 3 `Procedure` 写「`readDesignConfirmationState` 只读盘一次并返回…」，没有限定这是「`align.ts` 每次 review/confirm 调用内」的口径。而 PRD confirm 路径必然多次读取共享态：`confirmPrdAlign`（`doc-review.ts:325-359`）先经 `collectPrdBlockers` → `collectDesignConfirmationBlockers` 读一次，随后 `confirmPrd`（`state/confirm.ts`）里的 `assertSemiDesignConfirmed` 因 `confirmPrd` 只有 `(root, taskRelPath, entry)` 三个入参，必须自行再读当前态；`guardDesignVersionReady` 在阶段迁移时（步骤 4 `Input`）也会读。门禁自行读当前态是正确的（不能信任服务层的旧快照，`repo/code-style` 的 `concurrency` 也要求门禁与被保护动作之间不留缝），但计划没把这两类读分开表述。执行者若把「只读盘一次」理解成全链路约束，可能把 `assertSemiDesignConfirmed` 改成接收服务层传入的状态对象，从而让 PRD 写口的硬门禁降级为编排层自律，直接违背 Design decisions 第 9 条。
- 修复建议：在步骤 3 `Procedure` 把表述限定为「`align.ts` 每次 review/confirm 调用内只执行一次 read + collect，不重复读盘」；在步骤 2 `Procedure` 补一句「`assertSemiDesignConfirmed` 在状态机内独立调用 `readDesignConfirmationState` 读取当前态，门禁以该次读取为准，不接收服务层快照」；步骤 4 `Input` 同样注明守卫自行读取，使三处口径自洽。

## 专项复查

- 依赖循环：通过（新模块的图是无环 DAG），但白名单表述有 M2 的精度问题；M1 的常量依赖冲突需要解决后才算完全可执行。
- 部分成功：通过且比上一轮更完整。Design decisions 第 6 条与步骤 3 `Failure` 的四条断言（design 调用零 PRD 写入、PRD 失败不回滚设计、两次调用成功后的同版凭据、两次调用之间改版时 PRD 因版本不符拒绝）覆盖了拆分后的主要时序；`confirmDesignAlignment` 返回的 `designConfirmation` 与「当前 alignment/planConfirmation」也不会把未写入的 PRD 伪装成已写入。
- 历史任务语义：通过且无回归。Design decisions 第 11 条未变；步骤 4 `Procedure` 新增「缺 PRD 告警只保留 manual，这是有意收窄，semi 不再做缺失 PRD 的事后告警」，把第 2 轮的残留观察写成显式决定；「旧格式 null 字段零新增告警」「新流程缺失/旧版告警」「semi 确认后切 auto 仍拦截改版」三类测试仍在清单内。新流程标记 `alignment.source=auto && alignment.autonomy=semi` 依旧只可能由新代码产生（旧 `confirm.ts:80` 仅在 `autonomy=AUTO` 自动记录并把 `autonomy` 写进快照）。
- 覆盖、格式与命令：`Covers` 仍覆盖 AC1-AC8；六处 `Edit` 的 `Input/Output/Preconditions/Procedure/Failure` 顺序与内容完整；`Preconditions` 统一「步骤 N」；S1-S6 `Verify` 命令未变（第 1 轮逐一实跑退出码 0，S6 链退出码 0）；计划仍无 after-code；新增的 `task/design/align` 已进入步骤 6 `Output` 的 dist 产物清单，`tsconfig.json` 的 `include: ["src"]` 会覆盖它。

## 第 3 轮阻塞性开放问题

无。M1 需要在「把 autonomy 检查移到 align.ts」与「放宽 confirmation 的枚举导入」之间做一个计划内取舍，但两者都不需要用户裁决，由计划修订方按第 8 条的分层意图自行选定即可。本轮未修改 `plan.md`、`prd.md` 或任何实现代码；仅追加本评审章节。

---

# 最终处置复核（tasks/12-09-semi-design-confirmation:mxg4r1o9krk2xpac）

复核对象：当前 `plan.md`（mtime 2026-12-09 21:26:25，98 行）。只核对 M1-M3 的关闭状态与本次修订是否引入新问题，未扩大评审范围。本轮未修改 `plan.md`、`prd.md` 或任何实现代码。

## M1-M3 关闭确认

- M1 关闭：Design decisions 第 8 条把 `confirmation.ts` 收窄为「只做设计态读取，提供 `readDesignConfirmationState`，不得导入 doc-review 或 state」，把「目标合法性与设计确认编排」交给 `task/design/align.ts`，并写明它「可以使用 `AUTONOMY`、state 和 confirmation」；步骤 3 `Target` 把 `collectDesignTargetIssues` 从 confirmation 移到新 align.ts，`Input` 写明「confirmation.ts 保持纯设计读取且不含 autonomy 判断」，`Procedure` 写明 `collectDesignTargetIssues`「用 state/index 的 `AUTONOMY` 追加 autonomy=semi 与目标合法性检查，不重算产物或版本」。自治度判断留在允许导入 state 的模块，`AUTONOMY` 单源（`state/values.ts:69-73`）可复用，不再需要 magic string，也不再有常量依赖与分层约束冲突。
- M2 关闭：第 8 条改为显式白名单「本次允许的依赖边仅为 `doc-review → design/align`、`doc-review → design/confirmation`、`design/align → state/index`、`design/align → design/confirmation`、`state/confirm → design/confirmation`、`state/guards → design/confirmation`；confirmation 不得添加任何回边」，并明确「现存 `design/service.ts → state/index.ts` 不在本次修改范围，也不受这条新增约束影响」。六条边覆盖本次全部新增依赖，既有边的例外也已写实；「任何反向边都禁止」的笼统表述已撤下，与 `design/service.ts:20` 的现状不再冲突。
- M3 关闭：步骤 3 `Procedure` 把一次读取限定为「`reviewDesignAlignment` 与 `confirmDesignAlignment` 的每次 align 调用内只执行一次 read + collect 并共享同份聚合结果」，并补「状态机门禁仍在 `confirmPrd` 内独立读取最新状态，不得复用服务层快照」；与步骤 2 `assertSemiDesignConfirmed` 的卫语句、步骤 4 `Input` 的「设计态读取统一复用 `readDesignConfirmationState`」自洽。硬门禁仍以权威的当前态为准，不会被「只读一次」的措辞弱化。

## 新增问题核查

按白名单重画依赖图：`doc-review → align → state/index → confirm → guards → confirmation`，加上 `doc-review → confirmation`、`align → confirmation`，confirmation 与 align 均无回边，仍是无环 DAG。核对说明：既有 `doc-review.ts:30 → state/index.ts` 属基线依赖，白名单限定「本次」新增边并已为 `design/service.ts` 写明例外，因此该基线边不受影响，不构成新问题。其余结构未变：六条 `Covers` 仍覆盖 AC1-AC8；六处 `Edit` 的 `Input/Output/Preconditions/Procedure/Failure` 各 6 处、顺序齐全；六条 `Verify` 命令形态未变（第 1 轮实跑均为退出码 0）；仍无 after-code；步骤 6 `Output` 仍列入 `task/design/confirmation`、`task/design/align`、`workspace/doctor-confirm-rules` 三个新产物。本次修订只改动第 8 条与步骤 3 的 `Target`/`Input`/`Procedure`，没有触碰已关闭的第 1、2 轮各项的锚点。

**结论：M1-M3 全部关闭，本轮无新增问题，零未决发现（P0/P1/P2 均未决 0 条），无阻塞性开放问题。计划可进入实现阶段。**

本轮未修改 `plan.md`、`prd.md` 或任何实现代码；仅追加本评审章节。

---

# 增量复核：新建任务默认 semi（tasks/12-09-semi-design-confirmation:mxg4r1o9krk2xpac）

复核对象：当前 `plan.md`（mtime 2026-12-09 22:32:08，99 行）与 `prd.md`（mtime 22:30:41）。只复核本次增量（R11/AC9 与 `plan.md` 的对应落地），不重开已关闭项。本轮未修改 `plan.md`、`prd.md` 或任何实现代码。

## 增量落地核对

- PRD 格式：新增 R11（第 43 行区域）与 AC9（覆盖 R11，带验证方法「运行 core create/executeCreateTask、插件 create schema/execute 和旧记录兼容测试」），另在 Scope（第 14 行）、Edge Cases（第 65 行）、Alignment Decisions（第 78 行）同步了口径，无编号或验证方法缺口。
- PLAN 结构：Design decisions 新增第 12 行；步骤 1 标题改为「增加设计确认记录、兼容读与默认 semi」、`Covers` 加 AC9、`Target` 加三处锚点、`Output`/`Procedure`/`Failure` 均补新语义、`Verify` 加 `test/task-ops.test.ts` 与插件 `test/tasks.test.ts`；步骤 5 `Output` 与 `Procedure` 的预期红项补「新建任务默认 semi」「create 默认 manual 断言」。六处 `Edit` 五字段仍各 6 处且顺序完整；`Covers` 仍覆盖 AC1-AC9；仍无 after-code；没有新增模块或白名单边。实跑增量后的 S1 `Verify`：`node --test test/task-store.test.ts test/task-ops.test.ts` 与插件 `node --test test/tasks.test.ts`，退出码分别 0（127 通过）与 0（15 通过）。
- 历史读取不变：Design decisions 第 12 行、S1 `Output`/`Procedure` 都写明「历史记录缺省读 manual」「normalizeTaskRecord/mapAutonomy 继续把历史缺省读作 manual」「既有任务和 autonomyLog 不迁移」，与 PRD Edge Cases 第 65 行一致。代码事实核对：`mapAutonomy`（`state/view.ts:240-247`）对 `undefined`/`null` 返回 `AUTONOMY.MANUAL`，`normalizeTaskRecord`（`storage/read-write.ts:112-163`）只透传 `autonomy`、不补默认值，因此把创建默认值改成 semi 不会改变旧记录的读取结果；`session-context.test.ts` 的 `addTask` 夹具直写 `{title, status}` 无 autonomy，走的正是这条兼容读，其 `autonomy: manual` 断言应继续为绿。doctor 的新流程标记 `alignment.source=auto && alignment.autonomy=semi` 在默认 semi 下依旧只对应新流程，没有与历史例外冲突。

**结论：增量本身方向正确、历史读取保持不变、结构未新增模块；但默认值消费者未覆盖齐全，且常量锚点名与依赖口径有两处风险，共 3 条发现（P1 2 条、P2 1 条）。**

## 发现

### K1（P1）默认值消费者未按「全部消费者」推导预期红/绿清单

- 计划锚点：S1（步骤 1）`Target`/`Procedure`/`Verify`；S5（步骤 5）`Procedure` 的预期红项与直接绿项。
- 事实：`repo/code-style` 的 `red-green-expectations` 要求从被改常量/夹具的全部消费者推导红绿清单，不能只看被替换文本的断言点。本次改的是「新建任务自治度默认值」，其消费者是所有不带 `autonomy` 的 `createTask`/`executeCreateTask`/`workloom_task_create` 调用：`packages/core/test/task-store.test.ts` 有 115 处、`state-machine.test.ts` 25 处，另有 `design-lifecycle`、`workflow-service`、`worktree-lifecycle`、`design-service`、`doctor` 等测试，以及 `packages/core/test/task-ops.test.ts` 的 20 余处 `executeCreateTask`。S5 预期红项只加了一条「create 默认 manual 断言」，S1 `Procedure` 只写「core 与插件测试覆盖缺省、空串、显式三值和旧 autonomyLog 不变」，没有分类这些存量夹具。已经可以定位到必然变红的例子：`packages/core/test/task-store.test.ts:1825-1860`（`createTask` 不带 autonomy，断言 `source: 'user'`、`autonomy: 'manual'`、`summary: 'frontier empty'`，默认 semi 后自动凭据会改写三者）、`:1891-1913`（断言 `confirmPrd` 缺 summary 报 `non-empty summary` 且零写入，默认 semi 后自动记录不再要求摘要）、`packages/core/test/task-ops.test.ts:97-137`（「创建缺省 manual」断言，以及紧随其后的 `manual → semi` 切换与 `autonomyLog.length === 1` 断言，同值切换幂等会使其失败）、`packages/dsh-workloom/test/tasks.test.ts:306-320`（默认 manual 断言）。其中 `task-store.test.ts`、`task-ops.test.ts`、`tasks.test.ts` 在 S1 Target 内，但其余测试文件既不在 S1 Target/Verify，也不在 S5 的直接绿项清单里；`state-machine.test.ts:383` 的「兼容读：autonomy 缺省 manual」属兼容读夹具、应继续为绿，计划也没写明。
- 修复建议：在 S1 `Procedure`（或 S5 预期红项）列出按文件分类的消费者清单，逐类给出处置（保持原语义的夹具显式传 `autonomy: 'manual'`；验证新默认的夹具改断言为 `semi`；兼容读夹具保持不动并列入直接绿项），把受影响的测试文件补进 S1/S2 `Verify`；在 S5 预期红项补充「依赖 manual 默认语义的断言（source=user、autonomy=manual、非空 summary、autonomyLog 首条）」这一类别，而非只写「create 默认 manual 断言」。

### K2（P1）`DEFAULT_CREATE_AUTONOMY` 不是真实符号，且「使用 AUTONOMY.SEMI」可能引入 storage→state 运行时环

- 计划锚点：Design decisions 第 12 行；S1（步骤 1）`Target`/`Procedure`；Design decisions 第 8 行的依赖白名单。
- 事实：`packages/core/src/task/storage/create.ts:120` 的真实常量是 `const DEFAULT_AUTONOMY: AutonomyValue = 'manual'`，全仓无 `DEFAULT_CREATE_AUTONOMY`（`grep` 零命中）；同文件 `:119` 中文注释写明「值域单源在 task/state 的 AUTONOMY.MANUAL，类型钉住字面量」，`:38-40` 只做 `import type { AutonomyValue... } from '../state/index.ts'` 并明确注释「type-only import 不成运行时环，值域漂移由 tsc 拦截」。`task-ops.ts:278` 的 `resolveCreateAutonomy` 确实存在于该行，且 `task-ops.ts:40` 已从 `./state/index.ts` 运行时导入 `AUTONOMY`，改它返回 `AUTONOMY.SEMI` 无环风险。但 Design decisions 第 12 行与 S1 `Procedure` 写的「`DEFAULT_CREATE_AUTONOMY` 改为/使用 `AUTONOMY.SEMI`」若被理解为在 `storage/create.ts` 里运行时导入 `AUTONOMY`，就会新增 `storage/create → state/index` 边；而 `state/view.ts:14` 运行时导入 `../storage/index.ts`，后者又重导出 `create.ts`，形成 `create → state/index → view → storage/index → create` 的环，且这条边不在第 8 行的六条白名单内。符号名不符也让「锚到真实文件与符号」的要求落空。
- 修复建议：把 Design decisions/S1 Target/Procedure 的常量名统一为 `DEFAULT_AUTONOMY`；沿现有写法保持类型钉住的字面量 `const DEFAULT_AUTONOMY: AutonomyValue = 'semi'`（仅把 `:119` 注释的值域单源改为 `AUTONOMY.SEMI`），`resolveCreateAutonomy` 在 `task-ops.ts` 内返回 `AUTONOMY.SEMI`，这样不新增任何运行时跨子包边。若确实要导入枚举，则须把 `storage/create → state/values.ts` 显式加入第 8 行白名单并说明 `values.ts` 无 import、不产生环（禁止从 `state/index.ts` 导入）。

### K3（P2）旧默认口径的注释、错误文案与 post-build 检查未列入锚点

- 计划锚点：S1（步骤 1）`Target`/`Procedure`；S5（步骤 5）`Procedure`；S6（步骤 6）`Procedure`。
- 事实：除 K2 提到的常量外，还有多处「缺省 manual」字面会随增量失效且未被任何 Target/Procedure 点名：`packages/core/src/task/storage/create.ts:119`、`:201`、`:485`（`assertAutonomy` 的中文设计意图注释）、`packages/core/src/task/storage/records.ts:308`（`CreateTaskParams.autonomy` 的中文注释）、`packages/core/src/task/task-ops.ts:272-277`（`resolveCreateAutonomy` 的中文注释「缺省/空串视为 manual」）与 `:283` 的英文错误文案「defaults to manual」；`packages/core/src/injection/surface.ts:137` 的 `"manual" (default; ...)` 与 `SKILL.md:95` 的 "`manual` (default)" 已在 S5 Target 内，但 S6 `Procedure` 的构建后 grep 仍只写「旧 semi 人工 PRD 句式，预期零匹配」，未覆盖新的默认口径；S5 对 README 的断言只写「新关键词存在」，未把「新建任务默认 semi」钉成具体句式。这些都不影响行为，但会让 `repo/code-style` 的注释纪律、`repo/language` 的英文运行文案与 `absence-assertions` 的完整结构缺席断言出现残留。
- 修复建议：把上述 create.ts/records.ts/task-ops.ts 的注释与错误文案锚点补进 S1 `Target`/`Procedure`（注明中文注释改中文、英文错误文案改 `defaults to semi`）；S5 `Procedure` 把 README 断言的「新关键词」明确为默认 semi 的完整句式；S6 `Procedure` 的 post-build grep 增加 `manual (default)`、`defaults to manual`、`缺省 manual` 三组旧口径，预期零匹配。

## 增量专项结论

- 默认值消费者：未覆盖齐全，K1 需要处理；K3 是其中的注释/文案子集。
- 历史读取不变：通过，代码事实与计划表述一致，无迁移、无兼容读口径变化。
- 结构：Covers/五字段/Verify/无 after-code/白名单边数/新模块清单均未因增量退化；但 K2 的常量名与潜在运行时边是需要在实施前收口的依赖问题。
- 阻塞性开放问题：无。三条发现都可在计划文本内自行闭环，不需要用户裁决。本轮未修改 `plan.md`、`prd.md` 或任何实现代码；仅追加本评审章节。

---

# K1-K3 修正复核（tasks/12-09-semi-design-confirmation:mxg4r1o9krk2xpac）

复核对象：当前 `plan.md`（mtime 2026-12-09 22:41:24，99 行）。只核对 K1-K3 是否关闭及本次修正是否引入新问题，不重开已关闭项。本轮未修改 `plan.md`、`prd.md` 或任何实现代码。

## 关闭状态

| 编号 | 状态 | 依据 |
| --- | --- | --- |
| K1 | 关闭 | S1（步骤 1）`Procedure` 新增按「全部 `createTask`/`executeCreateTask` 调用消费者」的分类：需要人工确认语义的 `task-store`/`state-machine`/`task-ops`/`design-lifecycle` 夹具显式传 `manual`（红转绿）；dsh `tasks.test.ts` 的缺省断言改 `semi`（红转绿）；`design-service`、`workflow-service`、`worktree-compat`、`worktree-lifecycle`、`doctor`、dsh `design`/`case` 等不消费默认值的调用直接绿；`state-machine:383` 的历史缺省 manual 兼容读直接绿。抽查分类正确性：这些文件名都真实存在（`packages/core/test/worktree-compat.test.ts` 等），`worktree-compat.test.ts:141`/`worktree-lifecycle.test.ts:261` 的 `alignTask` 只断言 `confirmPrd`/`confirmPlan` 无错误、不校验摘要或来源，默认 semi 下自动记录同样无错，属直接绿无误；`doctor.test.ts:145` 是 light 任务、`state-machine.test.ts:383` 是兼容读夹具，也都保持绿。 |
| K2 | 关闭 | Design decisions 第 12 行改用真实常量名 `DEFAULT_AUTONOMY`，明确「继续以 `AutonomyValue` 类型钉住 `'semi'` 字面量，避免运行时导入 state 形成 `create → state/index → view → storage/index → create` 环」，`resolveCreateAutonomy` 用已有的 `AUTONOMY.SEMI`；S1 `Target`/`Procedure` 同口径（「不在 storage 运行时导入 state」）。核对 `create.ts:120` 确为 `const DEFAULT_AUTONOMY: AutonomyValue = 'manual'`，`task-ops.ts:40` 已运行时导入 `AUTONOMY`，`task-ops.ts:278` 确为 `resolveCreateAutonomy`；新写法不新增任何跨子包运行时边，第 8 行六条白名单无需改动。 |
| K3 | 基本关闭，残留 1 条 P2（见 K4） | S1 `Target` 补 `create.ts:489` 的 `assertAutonomy` 及相关注释、`records.ts:308` 的 `CreateTaskParams` 注释、`task-ops.ts:272-287` 的注释与错误文案，`Procedure` 补「同步 create/records/task-ops 注释和非法值错误文案」；三处行号实测准确。S5 `Procedure` 把 README 断言钉成中文「新建任务默认使用 `semi`」与英文「new tasks default to `semi`」完整句式（两句目前都不在 README 中，属需新增的正向断言）；S6 `Procedure` 的 post-build grep 补「创建默认值 `defaults to manual`」并写明「历史兼容读 manual 的说明不属于创建默认值，不做裸词缺席断言」，这一豁免与 `repo/code-style` 的 `absence-assertions` 一致，避免误伤 `view.ts:59`、`:239` 等兼容读注释。 |

## 新发现

### K4（P2）post-build 检索仍漏 `"manual" (default` 与 `` `manual` (default) `` 两种创建默认句式

- 计划锚点：S6（步骤 6）`Procedure`；S5（步骤 5）`Procedure` 的「同步所有逐字 pin」。
- 事实：K3 要求的三组旧口径里，S6 只补了 `defaults to manual`（`task-ops.ts:283` 的非法值错误文案）与原有的「旧 semi 人工 PRD 句式」，没有覆盖另两处真正的创建默认说明：`packages/core/src/injection/surface.ts:137` 的 `"manual" (default; every content confirmation is human)`，以及 `packages/core/resources/skills/workloom-alignment/SKILL.md:95` 的 `` `manual` (default) keeps both content confirmations human ``。两者都不属于「历史兼容读 manual」，不适用 S6 新增的裸词豁免；当前 `packages/core/test/surface.test.ts:294-317` 与 `packages/dsh-workloom/test/skills.test.ts:257-278` 的逐字 pin 也没有对这两句做完整结构缺席断言，S5 的「同步所有逐字 pin」只覆盖已有的 pin 点。结果：若实施时漏改这两句或 dist 镜像里残留，S5/S6 的验证都发现不了，与 AC6/R8 的「所有说明一致表达新建任务默认 semi」不完全对齐。
- 修复建议：在 S6 `Procedure` 的 post-build 检索中补上 `"manual" (default;` 与 `` `manual` (default) `` 两条完整句式（保持「不做裸词缺席断言」的口径），或在 S5 `Procedure` 明确要求 `surface.test.ts`/`skills.test.ts` 增加对应两句的完整结构缺席断言；两者择一即可，无需同时改。

## 其他核查

- 未引入新问题：Design decisions 第 8 行的白名单边、三个新增模块、六个步骤的 `Covers`（仍覆盖 AC1-AC9）、六处 `Edit` 五字段（各 6 处、顺序完整）、六条 `Verify` 命令形态、无 after-code、无新增工具或步骤，都与上一轮一致；S1 新增的 `create.ts:489`、`records.ts:308`、`task-ops.ts:272-287` 锚点均实测存在；`DEFAULT_AUTONOMY` 改字面量不动 `buildTaskRecord` 的 `input.params.autonomy ?? DEFAULT_AUTONOMY`（`create.ts:202`）这一取值链，显式三值仍优先。
- 核对说明（不构成本轮发现）：S1 `Verify` 只跑 `task-store.test.ts`/`task-ops.test.ts` 与插件 `tasks.test.ts`，分类清单里的其余文件由 S2/S4 的定向命令与 S6 的 core/插件全量测试覆盖（`pnpm --dir packages/core test` 跑 `test/*.test.ts`），因此不会出现无人验证的红色夹具，只是发现时点靠后。
- 阻塞性开放问题：无。K4 属于计划文本内可自行补一句检索口径的精度项，不需要用户裁决。

**结论：K1、K2 关闭，K3 基本关闭并转为 K4（P2 1 条）；本次修正未引入其他新问题。**

本轮未修改 `plan.md`、`prd.md` 或任何实现代码；仅追加本评审章节。

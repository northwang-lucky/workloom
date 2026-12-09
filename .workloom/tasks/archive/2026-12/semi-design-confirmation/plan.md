# 调整 semi 模式确认范围实施计划

## Design decisions

- 新增 `task.json.designConfirmation` 顶层凭据，只承载 `semi` 设计任务的人工设计确认。字段为 `passedAt`、`summary`、`source`、`autonomy`、`designRevision`。旧任务缺字段时读为 `null`，不从旧 `alignment` 反推或迁移。
- `workloom_task_align` 增加 `target=design`。该目标只负责设计确认，不在同一次调用中附带写 PRD。主会话先调用 `target=design` 并提交非空摘要，成功后再单独调用 `target=prd` 自动记录 PRD。因此 design 调用不存在“设计已写、PRD 失败”的内部部分成功；后续独立 PRD 调用失败时保留已确认设计，由错误明确告知 PRD 未写入。
- `target=design` 仅允许 `semi` 的 `required`/`existing` 任务。`manual` 仍通过人工 PRD 确认同时确认设计预览，`auto` 仍自动记录 PRD/PLAN；两档不写 `designConfirmation`。
- 新模块 `task/design/confirmation.ts` 只做设计态读取，提供 `readDesignConfirmationState`，不得导入 doc-review 或 state。另一个 `task/design/align.ts` 负责目标合法性与设计确认编排，可以使用 `AUTONOMY`、state 和 confirmation。本次允许的依赖边仅为 `doc-review → design/align`、`doc-review → design/confirmation`、`design/align → state/index`、`design/align → design/confirmation`、`design/align → design/model`、`design/align → storage/index`（type-only）、`design/align → workspace/locate`、`state/confirm → design/confirmation`、`state/guards → design/confirmation`；confirmation 不得添加任何回边。现存 `design/service.ts → state/index.ts` 不在本次修改范围，也不受这条新增约束影响。
- `confirmPrd` 在任何记录修改前，用共享设计态校验 `semi` 设计任务的人工确认与当前版本。`design-version-ready` 对当前 `semi` 设计任务要求设计确认存在；只要 `designConfirmation` 已存在，无论之后切到哪档自治度，都继续比对其版本。这样 semi 确认后切 auto 也不会失去改版保护。
- 设计改版后，先重新调用 `target=design`，再刷新自动 PRD；PLAN 仍等 Judger 轨道重新清洁后自动刷新，不在设计确认时跳过评审。
- doctor 对旧格式 semi 设计任务只保证可读，不因缺少新字段新增告警，也不自动迁移。只有出现新流程标记（`alignment.source=auto` 且 `alignment.autonomy=semi`）而设计确认缺失时才报告缺失；已有设计确认的版本异常在任何当前自治度下都报告。
- 新建任务沿用真实常量名 `DEFAULT_AUTONOMY`，在 storage/create.ts 继续以 `AutonomyValue` 类型钉住 `'semi'` 字面量，避免运行时导入 state 形成 `create → state/index → view → storage/index → create` 环；`resolveCreateAutonomy` 使用已有的 `AUTONOMY.SEMI`。该默认值与历史记录缺省读的 manual 明确分离，既有任务和 autonomyLog 不迁移。
- 本次只修改既有步骤和 norms 的指引，不调整 states、步骤集合或顺序，因此工作流资源版本和协议常量保持不变。

## Steps

#### 步骤 1 增加设计确认记录、兼容读与默认 semi

- Covers: AC5, AC9
- Target: `packages/core/src/task/storage/records.ts` 的 `TaskDesignConfirmationRecord`、`TaskRecord`；`packages/core/src/task/storage/create.ts:120` 的 `DEFAULT_AUTONOMY`、`:156` 的 `buildTaskRecord`、`:489` 的 `assertAutonomy` 及相关注释；`packages/core/src/task/storage/records.ts:308` 的 CreateTaskParams 注释；`packages/core/src/task/task-ops.ts:272-287` 的 `resolveCreateAutonomy` 注释与错误文案；`packages/core/src/task/storage/read-write.ts:112` 的 `normalizeTaskRecord`；`packages/core/src/task/storage/index.ts` 的类型导出；`packages/core/test/task-store.test.ts` 的任务创建、兼容读和凭据字段集测试；`packages/core/test/task-ops.test.ts` 的 create/autonomy 测试；`packages/dsh-workloom/test/tasks.test.ts` 的 create schema 与执行测试。
- Edit:
  ```text
  Input: 读取 TaskAlignmentRecord、TaskPlanConfirmationRecord、TaskRecord，以及 buildTaskRecord/normalizeTaskRecord 中 alignment 和 planConfirmation 的默认值处理。
  Output: 新增同形 TaskDesignConfirmationRecord；TaskRecord 增加可为 null 的 designConfirmation；新任务与历史任务缺省均为 null；新建任务未传/空串 autonomy 默认 semi；显式三值和历史兼容读不变；类型经 storage 唯一入口导出。
  Preconditions: PRD 已确认，研究报告已列入 implement/check 上下文。
  Procedure: 复用现有确认字段语义并绑定正整数设计版本；不得复用 meta 或 alignment 表示新确认；归一化只补 null，不改写旧文件；保留既有 PRD/PLAN 四字段断言，并为设计确认新增五字段断言；DEFAULT_AUTONOMY 只用 AutonomyValue 类型钉住 semi 字面量，不在 storage 运行时导入 state，resolveCreateAutonomy 使用 AUTONOMY.SEMI，normalizeTaskRecord/mapAutonomy 继续把历史缺省读作 manual；同步 create/records/task-ops 注释和非法值错误文案。按全部 createTask/executeCreateTask 调用消费者分类：需要人工确认语义的 task-store/state-machine/task-ops/design-lifecycle 夹具显式传 manual，预期由红转绿；dsh tasks 的缺省断言改为 semi，预期由红转绿；design-service、workflow-service、worktree-compat、worktree-lifecycle、doctor、dsh design/case 等不消费默认值的调用保持直接绿；state-machine:383 的历史缺省 manual 兼容读保持直接绿。core 与插件测试覆盖缺省、空串、显式三值和旧 autonomyLog 不变。
  Failure: 非法或缺失的新记录在业务写口拒绝；历史任务缺字段不得导致 JSON 解析或兼容读失败；非法 autonomy 仍拒绝且零写入。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/task-store.test.ts test/task-ops.test.ts`，再在 `packages/dsh-workloom` 运行 `node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 2 实现 semi 自动 PRD 与独立设计确认窄写口

- Covers: AC1, AC2, AC5
- Target: 新文件 `packages/core/src/task/design/confirmation.ts` 的 `DesignConfirmationState`、`readDesignConfirmationState`；`packages/core/src/task/state/confirm.ts` 的 `confirmDesign`、`confirmPrd`、`assertSemiDesignConfirmed`；`packages/core/src/task/state/index.ts:43` 的确认导出；`packages/core/test/state-machine.test.ts:663-746` 的 light/planReview/PRD 自治度测试；`packages/core/test/design-lifecycle.test.ts` 的确认凭据测试；`packages/core/test/task-ops.test.ts:97-137` 的自治度切换测试；`packages/core/test/task-store.test.ts` 的 PRD/PLAN 凭据字段集与 start 门禁样本。
- Edit:
  ```text
  Input: 读取 confirmPrd 当前 auto 分支、confirmPlan 的非 manual 自动分支、ConfirmEntryInput，以及 design/prd.ts 与 design/manifest.ts 的现有解析器。
  Output: 共享设计态读取器；confirmDesign 只写 source=user 的 designConfirmation；semi/auto 的 confirmPrd 自动记录，manual 仍需摘要；semi 设计任务在 PRD 写入前硬校验当前版本的人工设计确认；既有 PLAN 与 autonomy 切换行为不变。
  Preconditions: 步骤 1 的存储字段和测试通过。
  Procedure: readDesignConfirmationState 统一返回 draft、manifest、stableViewsPresent 与结构问题；confirmDesign 校验任务未完成、autonomy=semi、非空摘要和正整数 revision；confirmPrd 把自动条件改为非 manual，并在写记录前调用 assertSemiDesignConfirmed；该辅助函数的卫语句必须同时满足 view.autonomy === AUTONOMY.SEMI 且共享状态为 required/existing，否则直接放行，通过后才比对 manifest、designConfirmation 版本和人工来源；测试覆盖 semi 非设计自动 PRD、light 豁免、manual 摘要、PLAN 清洁门禁、三类凭据字段集和切换不改写记录，并新增带 UI Design/manifest 的 auto 设计任务无需设计确认、manual 设计任务只需摘要两条回归。
  Failure: 非 semi 调 confirmDesign、摘要为空、版本非法、设计确认缺失或版本不符均返回可判定错误且零写入；manual/auto 设计任务不受该门禁；不得用 force 绕过。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/state-machine.test.ts test/design-lifecycle.test.ts test/task-ops.test.ts test/task-store.test.ts`，预期退出码 0。

#### 步骤 3 接入 align 的 design 目标与插件工具投影

- Covers: AC3, AC6
- Target: `packages/core/src/task/design/confirmation.ts` 的 `readDesignConfirmationState`；新文件 `packages/core/src/task/design/align.ts` 的 `collectDesignTargetIssues`、`reviewDesignAlignment`、`confirmDesignAlignment`、`DesignConfirmResult`；`packages/core/src/task/doc-review.ts` 的 `AlignTarget`、`AlignReviewResult`、`PrdConfirmResult`、`PlanConfirmResult`、`AlignConfirmResult`、`executeAlignInternal`、`reviewAlign`、`confirmPrdAlign`、`collectDesignConfirmationBlockers`；`packages/dsh-workloom/src/tooling/tasks.ts` 的 align schema、`alignTaskTool` 和子代理限制错误文案；`packages/core/test/task-ops.test.ts` 的 align 编排测试；`packages/core/test/design-lifecycle.test.ts` 的 required/existing 设计路径测试；`packages/dsh-workloom/test/tasks.test.ts` 的 align schema 与主会话限制测试。
- Edit:
  ```text
  Input: 读取 executeAlignInternal 的 target 分流、confirmPrdAlign 的 designRevision 盖章，以及插件 target 枚举和参数映射；confirmation.ts 保持纯设计读取且不含 autonomy 判断，align.ts 可以调用 state/confirmation，任何 design 文件都不得导入 doc-review。
  Output: align 支持 target=design 的 review/confirm；主会话按“design confirm 成功 → 独立 prd confirm”两次工具调用完成流程；doc-review 不越过 600 行；插件仅投影 prd/plan/design 三值 target。
  Preconditions: 步骤 2 的 confirmDesign、共享设计态和 semi 自动 PRD 写口可用。
  Procedure: readDesignConfirmationState 返回 draft、manifest、stableViewsPresent、issues；align.ts 的 collectDesignTargetIssues 以包含共享状态和当前 autonomy 的单个参数对象为输入，直接消费 state.issues，并用 state/index 的 AUTONOMY 追加 autonomy=semi 与目标合法性检查，不重算产物或版本；reviewDesignAlignment 与 confirmDesignAlignment 的每次 align 调用内只执行一次 read + collect 并共享同份聚合结果，状态机门禁仍在 confirmPrd 内独立读取最新状态，不得复用服务层快照；confirm 成功时调 confirmDesign，返回 target=design、designConfirmation、当前 alignment/planConfirmation；executeAlignInternal 的 design confirm 只路由到 confirmDesignAlignment，不调用 confirmPrdAlign；主会话随后单独调用 workloom_task_align(target=prd)，由 executeAlignInternal 路由到 confirmPrdAlign 写入当前 manifest revision；三个确认结果和 review 均暴露 designConfirmation；collectDesignConfirmationBlockers 复用共享设计态；插件更新 schema、参数映射和“PRD/PLAN/design 均由用户决定”的限制文案，并补该文案断言。
  Failure: 非设计任务或非 semi 的 design 目标返回明确错误；任一 blocker 聚合返回且不写设计凭据；后续独立 PRD 调用失败时保留设计凭据并报告 PRD 未写入；测试分别断言 design 调用零 PRD 写入、PRD 失败不回滚设计、两次调用成功后的同版凭据，以及两次调用之间改版时 PRD 因版本不符拒绝。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/task-ops.test.ts test/design-lifecycle.test.ts`，再在 `packages/dsh-workloom` 运行 `node --test test/tasks.test.ts`，预期均以退出码 0 结束。

#### 步骤 4 扩展设计版本守卫和 doctor

- Covers: AC4, AC7
- Target: `packages/core/src/task/state/guards.ts` 的 `guardDesignVersionReady`；新文件 `packages/core/src/workspace/doctor-confirm-rules.ts` 的 `POST_ALIGNING_STAGES`、`checkConfirmCompleteness`；`packages/core/src/workspace/doctor-check-rules.ts` 中迁出的确认规则；`packages/core/src/workspace/doctor-checks.ts` 的 `collectChecks`；`packages/core/test/design-lifecycle.test.ts` 的版本守卫与改版测试；`packages/core/test/doctor.test.ts` 的确认完整性测试。
- Edit:
  ```text
  Input: 读取 guardDesignVersionReady 的 PRD/PLAN/check 版本比对、checkConfirmCompleteness 全文及 collectChecks 调用；设计态读取统一复用 readDesignConfirmationState。
  Output: 当前 semi 设计任务缺设计确认时守卫拒绝；已有 designConfirmation 在任何自治度下都与 manifest 比对；doctor 遵守历史任务例外并识别新流程缺失和版本异常；确认规则独立成模块。
  Preconditions: 步骤 1 至步骤 3 已能写入和读取 designConfirmation。
  Procedure: 守卫保留 PRD/PLAN/check 比对，对 semi 设计任务要求确认存在，并对所有非空 designConfirmation 无条件比对版本；把 POST_ALIGNING_STAGES 与 checkConfirmCompleteness 移到新模块并改为接收 projectRoot；缺 PRD 告警只保留 manual，这是有意收窄，semi 不再做缺失 PRD 的事后告警；新流程 semi 自动 PRD 已存在但设计确认缺失时告警，旧格式 null 字段零新增告警；非空设计确认与 manifest 不一致时告警；保留 PLAN、自动审计和评审轨道检查；更新 collectChecks；测试覆盖改版拒绝、重新确认放行、semi 自动 PRD 无误报、旧格式零新增告警、新流程缺失/旧版告警、semi 确认后切 auto 仍拦截改版。
  Failure: 设计确认缺失或版本过期时守卫拒绝且 force 无效；doctor 只读报告问题，不自动修复或迁移；PRD/manifest 不可读时给可判定诊断，不导致整个 doctor 崩溃。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/design-lifecycle.test.ts test/doctor.test.ts`，预期退出码 0。

#### 步骤 5 统一工具说明、工作流、评测和中英文文档

- Covers: AC6
- Target: `packages/core/src/injection/surface.ts` 的 `TOOL_DESCRIPTIONS.taskAlign/taskAutonomy`、`TOOL_SNIPPETS.taskAlign`、`PARAM_DESCRIPTIONS.autonomy/action/target/alignmentSummary`；`packages/core/resources/workflow/workflow.md` 的 1.1、1.4、planning 面包屑和 norms 的 Autonomy/内容确认条目；`packages/core/resources/skills/workloom-alignment/SKILL.md` 的收敛协议、Autonomy、Boundaries、Completion criteria；`references/ui-design.md` 的设计确认段；`evals/evals.json` 的收敛与 autonomy 场景；`README.md`、`README.en.md` 的计划和确认说明；`CHANGELOG.md` 的 Unreleased 条目；`packages/core/test/surface.test.ts`、`packages/core/test/contract-asset.test.ts:261-267,834-854,935-954`、`packages/dsh-workloom/test/tasks.test.ts`、`packages/dsh-workloom/test/skills.test.ts`。
- Edit:
  ```text
  Input: 以研究报告 20 处引用为底册，重新检索 semi、PRD confirmation、two content confirmations、设计预览合并确认的全部消费者；消费者分为 core 运行文案、workflow/skill/evals、逐字 pin、README/CHANGELOG、dist 镜像五类。
  Output: 所有说明一致表达新建任务默认 semi、manual 两道人工内容确认、semi 自动 PRD/PLAN 且仅设计任务人工确认设计稿、auto 全自动；align 说明 target=design 与分支摘要规则；README 中英文均有可执行断言。
  Preconditions: 步骤 1 至步骤 4 行为已经固定，测试能提供准确语义。
  Procedure: 按 autonomy 改写 1.1/1.4、planning 面包屑和 norms；workflow 1.1/面包屑与 SKILL 收敛协议都必须逐字写明 semi 设计顺序“target=design action=review 就绪 → 用户确认设计稿 → target=design action=confirm 带非空摘要 → 独立 target=prd action=confirm 自动记录”，不得只写原则；更新 alignmentSummary 为“manual 内容确认及 semi 设计确认必填，其余自动路径忽略”；更新 evals 的固定收敛场景并增加含完整调用顺序的 semi 设计分支，skills.test.ts 必须按新 eval id 找到该分支并断言四段顺序；CHANGELOG 只记录本次行为和新凭据；contract-asset 测试直接读取两份 README，断言旧完整句式缺席，并分别钉住中文“新建任务默认使用 `semi`”与英文“new tasks default to `semi`”完整句式；同步所有逐字 pin；surface.test.ts 对 `"manual" (default;` 完整结构做缺席断言，skills.test.ts 对 `` `manual` (default) `` 完整结构做缺席断言，两者均不归入历史兼容读豁免。预期红项：surface 旧正则、contract 的两次人工确认/norms/planning 断言、dsh target 枚举与旧描述、create 默认 manual 断言、eval 旧收敛预期、README 新旧句式断言。直接绿项：manual/auto 行为、CASE、states/步骤集/协议版本。dist 旧文案在构建前允许仍为旧镜像，步骤 6 构建后必须全部转绿。
  Failure: 任一旧语义残留或新入口未说明时，对应文案测试失败；不得为文案变更提升工作流协议版本。
  ```
- Verify: 在 `packages/core` 运行 `node --test test/surface.test.ts test/contract-asset.test.ts`，再在 `packages/dsh-workloom` 运行 `node --test test/tasks.test.ts test/skills.test.ts`，预期均以退出码 0 结束；其中 contract-asset 的 README 断言直接覆盖 AC6 的中英文检查。

#### 步骤 6 全量验证并同步构建产物

- Covers: AC8
- Target: 根 `package.json` 的 `lint/typecheck/build` 脚本；`packages/core/scripts/copy-domain-dts.mjs` 的构建后分发；`packages/core/test/dist-dts.test.ts`、`packages/core/test/dist-mirror.test.ts`、`packages/dsh-workloom/test/dist-mirror.test.ts`；`packages/core/dist/`、`packages/dsh-workloom/dist/` 的生成产物。
- Edit:
  ```text
  Input: 已完成的 src、resources、README、evals 和测试改动，以及现有构建验证脚本。
  Output: 两个包重新生成与源码镜像一致的 dist；新增 task/design/confirmation、task/design/align 与 workspace/doctor-confirm-rules 产物存在；全部标准验证通过；dist 与源码同一次提交入库。
  Preconditions: 步骤 1 至步骤 5 的定向测试全部通过，没有仍在写入的 executor。
  Procedure: 依次运行 pnpm lint、pnpm -r typecheck、pnpm -r build、core 全量测试和插件全量测试；core 构建继续执行 copy-domain-dts.mjs，并由 dist-dts/dist-mirror 验证；构建后用 grep 工具检索 src、dist、resources 和 README 的旧 semi 人工 PRD 句式及创建默认值 `defaults to manual`、`"manual" (default;`、`` `manual` (default) `` 三条完整句式，预期零匹配；历史兼容读 manual 的说明不属于创建默认值，不做裸词缺席断言；再检查 git diff 只含任务预期改动。
  Failure: 任一命令非零、dist 缺失/残留、post-build 旧文案仍有匹配或出现任务外改动即停止交付，不得提交过期构建产物。
  ```
- Verify: 根目录执行 `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test`，预期退出码 0。

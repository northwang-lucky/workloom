# 引入 UI Designer 与本地 OpenPencil 设计流程实施计划

## Design decisions

- 不新增主线 stage。UI Designer 首次派发只发生在 `aligning`，后续经 `locateContinueChildId` 同角色续接。首次派发只检查草稿声明与 UI 稳定条件；PRD review/confirm 使用独立的确认就绪校验，避免“无 revision 不能 create、未 create 又要求 revision”的死结。
- 不在 `task.json` 复制设计 revision。`design/manifest.json` 是唯一当前版本指针，并记录 `{provider, kind, revision, ownerSession, paths, screens, warnings, updatedAt}`。`ownerSession` 专指 UI Designer childId，与 `case.designSession` 无关；`task.json.dispatches` 继续承担会话及 `fallbackOf` 失败转移审计。
- 采用不可变 `design/versions/<revision>/` 完整快照。先在 staging 生成全部文件并重命名版本目录，再原子写顶层 manifest 作为唯一逻辑提交点，最后物化 `design/ui.fig`、`design.md`、`previews/`、`tokens/`、`assets/` 等稳定视图。提交前失败保留旧指针；提交后物化失败由同 revision `export` 修复。inspect 始终读取指针对应快照，不读半成品稳定视图。
- 每个任务在首个 await 前同步进入 per-task 写队列；写者在队列内重读 baseRevision，整个异步 staging/提交期间互斥。inspect 只读不可变快照，可与写并行。stable views 与 versions/manifest 只能由 `workloom_design` 物化；UI Designer 的 write/edit 仅可写 `design/authoring/` 输入。用户在桌面应用中的带外 `.fig` 修改只有经主会话 `adopt` 才进入新快照。
- `create/revise/adopt` 增加 revision，`export` 不增版并负责恢复 stable views，`inspect` 只读。baseRevision 规则固定：create=0；revise/export=当前正整数；adopt 在 manifest 不存在时允许 0 并提交 revision=1，manifest 已存在时要求当前正整数；inspect 可省略、提供时仅作期望值校验。
- `existing` 由主会话用 `adopt` 做 intake，不派发 UI Designer：`.fig` 来源生成可编辑快照；已有设计包目录必须含 manifest/design.md/previews/tokens/assets，复制为 `kind=reference` 快照，允许无 ui.fig，但 inspect 的节点查询明确返回 reference-only。初始 intake baseRevision=0；后续 intake 使用当前 revision。required 始终是可编辑 fig 快照且绑定 ownerSession，existing 不要求 ownerSession。
- PRD 与 PLAN 的 `Design revision` 均由主会话根据工具结果写入，UI Designer 不写 PRD。`TaskAlignmentRecord`、`TaskPlanConfirmationRecord`、`TaskCheckRecord` 增加可选 `designRevision`，confirm/check 时从 manifest 盖章并自动在摘要附加 `Design revision: N`；非设计旧记录缺字段保持原语义。可见 revise/adopt 后，旧凭据的 typed revision 与 manifest 不一致会阻止 start、frontend/check dispatch 和 archive，主会话只改文档无法绕过重新确认。版本一致性由新增、不可 force 的 `design-version-ready` 硬守卫承接，不能靠 `workloom_task_start(force:true)` 绕过。若 PLAN 已确认，服务通过新增合法 `clean→revising` 边进入返工；Judger 再沿 `revising→reviewing` 审阅，manual/semi/auto 沿用现有确认语义。
- OpenPencil 是 agent runtime 无关的本地设计引擎，放在 core 的 `task/design/` 符合分层；仅声明精确依赖 `@open-pencil/core@0.17.0` 并动态 import。dsh-workloom 只解析调用者与投影工具。构建测试必须从 dist 解析 SDK 子路径和包内 CanvasKit WASM。
- `workloom_design` 登记在 `TOOL_NAMES`，不加入 `NATIVE_TOOLS`。UI Designer 使用缩小后的原生工具集；Frontend Developer 与 Checker 仅对 required/existing 任务默认补入 inspect 工具。非设计任务的旧五角色 toolsAllow 快照保持不变；必需工具被 excludes 时的 fail loud 也只限上述设计场景。
- 固定样例采用研究已实测的 `WF-Fixture-Sans.ttf`（19 KB、OFL、已改保留字体名）与许可证、字符表和验证脚本，直接提交，CI 不依赖 fontTools。组件验收只要求 `.fig` 图结构含真实 COMPONENT/INSTANCE 及正确 componentId，不把实例进入预览画板作为 AC3 条件；测试只断言结构、id、PNG、tokens 和零网络，不断言 `.fig` 字节稳定。
- 在线字体全部关闭，字体从本地文件读入。除 `prepareGraphFonts` 外，必须使用 `collectGraphFontRequirements + missingGraphFontScripts` 默认选项检查 glyph 覆盖，禁止 `treatUnknownCoverageAsMissing`。网络测试 hook `fetch/http/https` 并检查 PATH 无 openpencil；SDK 本身无遥测开关，桌面应用遥测只归 AC4 人工环境记录。
- CASE/RESULT 模板升 v2、旧 v1 数据只读兼容，项目模板副本仍由 `workloom init` 内容比对刷新。required/existing 强制 v2；非设计 v1 继续通过。runner/target/environment 是开放字符串。机器只校验版本映射、非空字段、退出码和 case-evidence 文件；Checker 与主会话负责鉴别截图内容和工具适用性，不承诺机器能识别伪造图片。
- AC4 的桌面打开/编辑/保存及 AC11 的归档后桌面打开是 2.3 人工项。实现步骤只交付前置能力，不把 SDK 读回或 pending/blocked 写成人工验收通过。

## Steps

#### 步骤 1 — 扩展执行器角色值域与本机提示词目标

- Covers: AC1
- Target: `packages/core/src/dispatch/executor-roles.ts` 的 `EXECUTOR_ROLES/ROLE_LABELS`；`packages/core/src/injection/local-prompts.ts` 的 `LOCAL_FRAGMENT_TARGETS/TARGET_BY_FILE`；`packages/core/src/injection/surface.ts` 与 `session-context.ts` 的角色清单文本；`packages/core/resources/skills/workloom-migrate-to-sop/scripts/migrate-config.mjs`；对应 `executor-roles.test.ts`、`local-prompts.test.ts`、`session-context.test.ts`、`task-store.test.ts`、`migrate-to-sop.test.ts` 与 `packages/dsh-workloom/test/executor.test.ts`。
- Edit:
  ```text
  Input: 五角色常量、legacy kind 映射、角色清单测试和 executor schema 对 Object.values(EXECUTOR_ROLES) 的复用。
  Output: 第六角色 ui-designer、UI Designer label、ui-designer.md 本机片段及全部角色清单一致。
  Preconditions: legacy kind 五值和旧角色顺序不变；按 code-style 枚举全部角色清单消费者。
  Procedure: 先写六角色正向、旧值拒绝、画像、label 和迁移保留测试并确认 red；再加入常量、label、本机片段映射及硬编码清单；迁移接受 ui-designer 但不给旧配置自动新增该键。
  Failure: 旧 kind、未知角色和跨角色 continuation 维持原拒绝；不得通过删除旧断言或放宽快照制造 green。
  ```
- Verify: `cd packages/core && node --test test/executor-roles.test.ts test/local-prompts.test.ts test/session-context.test.ts test/task-store.test.ts test/migrate-to-sop.test.ts && cd ../dsh-workloom && node --test --test-name-pattern='label 组装' test/executor.test.ts`；预期全部退出 0。

#### 步骤 2 — 建立设计草稿声明、manifest 模型与 design.jsonl seed

- Covers: AC2
- Target: `packages/core/src/task/storage/records.ts` 的 `FILE_NAMES`；`packages/core/src/task/storage/create.ts` 的 `LOG_SEEDS/createTaskInternal`；新建 `packages/core/src/task/design/model.ts`、`prd.ts`；新建 `packages/core/test/design-model.test.ts`。
- Edit:
  ```text
  Input: UI Design 小节、现有任务 seed 与 doc-review“草稿可读、ready 单独判定”语义。
  Output: required/existing/none 草稿解析、manifest 类型与 action 常量、新任务 design.jsonl seed。
  Preconditions: Step 1 green；TaskRecord 不新增 design 字段，旧任务存储快照不变。
  Procedure: 先写草稿无 revision、三模式、重复/非法字段和 seed 测试；草稿解析只要求 mode、existing source、none reason，required source 可预填 design/ui.fig，revision 在 create/adopt 前允许缺省；另写 parseConfirmationRevision 供步骤 8 要求正整数；manifest 模型包含唯一指针和不可变快照路径。
  Failure: 非法 mode、重复字段、existing 缺 source、none 缺 reason和确认态非法 revision 返回稳定 issue code；不从标题推断，不在草稿解析时要求文件已存在。
  ```
- Verify: `cd packages/core && node --test test/design-model.test.ts test/task-store.test.ts`；预期 pre-create 草稿可解析，旧 task.json 快照不变。

#### 步骤 3 — 实现 OpenPencil 引擎、离线字体和已验证固定样例

- Covers: AC3, AC9, AC10
- Target: `packages/core/package.json`、`pnpm-lock.yaml`；新建 `packages/core/src/task/design/openpencil-engine.ts`、`openpencil-fonts.ts`、`errors.ts`；新建 `packages/core/test/design-openpencil.test.ts` 与 `packages/core/test/fixtures/design/`。
- Edit:
  ```text
  Input: 三份研究材料；研究目录 WF-Fixture-Sans.ttf、OFL、fixture-chars.txt、fixture-verify.mjs 和 fixture-negative-check.mjs。
  Output: 建图、JSX、布局、读回/populate、PNG、tokens、巡检与原子写底层接口；含真实组件/实例结构的多页固定样例。
  Preconditions: Step 2 green；core 只依赖非 runtime 的 @open-pencil/core 公开 exports；根 .npmrc 已固定公开 registry。
  Procedure: 先写真实引擎失败测试；复制已验证 19KB 字体/OFL/字符表和研究脚本，断言 COMPONENT/INSTANCE 类型与 componentId；锁 0.17.0 后在 worktree 跑 pnpm install；动态加载研究确认的公开符号，关闭在线字体并配置本地 loader；用默认 missingGraphFontScripts 检查覆盖，映射稳定错误；记录 fetch/http/https 请求和 PATH 检查，renderer 用后 destroy。
  Failure: 缺族、缺 glyph、空目标、未支持 JSX、token issue 和渲染异常均分类；必需字体不满足时禁止成功；不启用 strict unknown coverage，不运行时下载字体或依赖内网镜像。
  ```
- Verify: `cd packages/core && node --test test/design-openpencil.test.ts && mise exec node@22 -- node --test test/design-openpencil.test.ts`；预期中英文/两尺寸/COMPONENT与INSTANCE结构/空状态/tokens/id/缺字负样本通过，网络计数为 0 且 `command -v openpencil` 非 0。

#### 步骤 4 — 实现不可变快照、单指针提交和五种设计动作

- Covers: AC3, AC4, AC6, AC7
- Target: 新建 `packages/core/src/task/design/manifest.ts`、`store.ts`、`service.ts`、`policy.ts`、`session.ts`；新建 `packages/core/test/design-service.test.ts` 与 `packages/core/test/fixtures/design/store-crash-child.mjs`。
- Edit:
  ```text
  Input: Step 2 manifest/草稿模型、Step 3 引擎、现有 writeFileAtomic 单文件原语和 dispatches/fallbackOf。
  Output: create/revise/adopt/export/inspect、不可变版本目录、单原子 manifest 指针、stable views 恢复和有界只读 inspect。
  Preconditions: Step 3 green；AC4 此处只交付 SDK 前置，桌面人工项不在本步骤标绿。
  Procedure: 先写并发 revise、崩溃点前后、物化失败恢复、baseRevision、首次 existing adopt(0)→1、后续 adopt(0) 拒绝和会话链测试；create/revise 从 action 输入及 design/authoring/ 读取 Design JSX、designNotes 与本地 assets，稳定文件只由服务写入；首 await 前进入写队列，队列内重读版本；完整 staging 重命名为 versions/<rev> 后才原子提交 manifest，再从快照重建 stable views；create 写 ownerSession，revise 校验同 childId 或 fallbackOf 链，required adopt 保持 ownerSession，existing intake 置 null；reference 包保留只读来源语义。
  Failure: 提交前异常只留可清理孤儿版本，旧指针不变；提交后物化异常返回可恢复错误并由同版 export 修复；版本/会话/任务/路径冲突不提交；inspect 不写盘且拒绝 reference 节点查询时给出明确能力错误。
  ```
- Verify: `cd packages/core && node --test test/design-service.test.ts test/design-model.test.ts`；预期子进程在版本目录 rename 后、指针前退出时 inspect 仍为旧版，物化故障可 export 恢复，两个并发写只有一个以 baseRevision 成功。

#### 步骤 5 — 注册 workloom_design 并强制 action 调用授权

- Covers: AC12
- Target: `packages/core/src/injection/surface.ts`、`packages/core/src/index.ts`；新建 `packages/dsh-workloom/src/tooling/design.ts`、`design-caller.ts`；`packages/dsh-workloom/src/plugin.ts`；新建 `packages/dsh-workloom/test/design.test.ts`；`packages/core/test/surface.test.ts`。
- Edit:
  ```text
  Input: Step 4 服务、tasks.ts 主会话深度判定、dispatch-scan 的 childId→task/role 与 executor-toolface 冷恢复记录。
  Output: 单一 workloom_design、五 action 条件 schema 和运行时身份/任务/路径/阶段/会话授权。
  Preconditions: Step 4 green；TOOL_NAMES 不加入 NATIVE_TOOLS。
  Procedure: 先写 PRD 权限表逐格、未知身份、跨任务、冷恢复和 ownerSession/fallbackOf 测试；schema 固定 create=0、revise/export 正整数、adopt 为 >=0 整数、inspect 可选 baseRevision，core policy 再按 manifest 是否存在限定 adopt=0 或当前正整数；adapter 解析 exec.agent 后传完整 caller {role,childId,taskRelPath,stage} 给 core policy；inspect 可并发，其余进入写队列；adopt 接收 sourcePath 仅限 main，输出不返全图/base64。
  Failure: 未识别身份、越权 action、错误 baseRevision、跨任务/目录、错误阶段和会话链均 fail closed；schema 通过不能绕过执行授权，adopt 后原 ownerSession 是否可 revise 由测试固定。
  ```
- Verify: `cd packages/dsh-workloom && node --test test/design.test.ts test/plugin.test.ts && cd ../core && node --test test/surface.test.ts`；预期全部退出 0。

#### 步骤 6 — 施加角色默认工具策略和任务 design/ 写入守卫

- Covers: AC1, AC12
- Target: `packages/core/src/dispatch/executor-tools.ts`；`packages/dsh-workloom/src/dispatch/executor-dispatch.ts` 新增 `ROLE_NATIVE_TOOLS/ROLE_DEFAULT_INCLUDES/assertRequiredTools`；`packages/dsh-workloom/src/dispatch/executor.ts` 调用点；`executor-guard.ts` 角色/任务允许域；`packages/core/test/executor-tools.test.ts`、`packages/dsh-workloom/test/executor.test.ts`。
- Edit:
  ```text
  Input: 原 NATIVE_TOOLS 15 名、主会话 visibleNames、includes/excludes 和派发 toolsAllow 冷恢复。
  Output: 按角色/设计模式生成默认工具面；UI Designer 无 bash，write/edit 仅 authoring 输入，stable views 与 versions/manifest 只由设计工具物化。
  Preconditions: Step 5 已注册工具；NATIVE_TOOLS 本身不变；非设计旧角色 toolsAllow 快照不变。
  Procedure: 先写六角色设计与非设计 allow 快照、excludes、authoring 放行和 stable/versions/manifest 直改拒绝测试；buildAllowFilter 接收 role/task design mode，ui-designer 使用 read/write/edit/glob/grep/read_image/view_image/skill 基集，ui-designer 总是、frontend/checker 仅设计任务默认 includes workloom_design；visibleNames 继续求交；assertRequiredTools 只在相应设计场景检查；guard 按 dispatch taskRelPath 把 UI Designer write/edit 限到主任务 design/authoring/，researcher/judger 保持原域。
  Failure: 设计场景缺必需工具时给出配置错误；researcher/developer/judger 及非设计 frontend/checker 不因无设计工具被拒绝；直改 ui.fig/design.md/previews/tokens/assets/manifest/versions、相对/绝对/.. 越界均拒绝，export 不会覆盖 UI Designer 直接写入的交付文件。
  ```
- Verify: `cd packages/dsh-workloom && node --test test/executor.test.ts test/design.test.ts && cd ../core && node --test test/executor-tools.test.ts`；预期旧五角色非设计 toolsAllow 与基线一致。

#### 步骤 7 — 接入设计上下文、角色纪律与英文工作流资源

- Covers: AC2, AC8
- Target: `packages/core/src/injection/prompt-compose.ts`、`prompt-sections.ts`；`packages/dsh-workloom/src/dispatch/discipline-text.ts`；`packages/core/resources/workflow/workflow.md`；`packages/core/resources/skills/workloom-alignment/SKILL.md`、`references/ui-design.md`、`references/plan-authoring.md`；新建 `packages/core/resources/skills/workloom-openpencil/SKILL.md`；`packages/core/src/resources-manifest.ts`；相关 prompt/discipline/contract/skills 测试。
- Edit:
  ```text
  Input: 草稿/确认两阶段、required/existing intake、manifest/design.md 和现有分层加载协议。
  Output: UI Designer 必读 PRD+design.jsonl，frontend/checker 读取同版设计指针；主会话负责把工具 revision 写入 PRD/PLAN。
  Preconditions: Steps 2/5/6 完成；编写 skill 前加载 writing-for-agents；core resources 与运行注入文本全部英文；workflow step 集合不变，不 bump protocol version。
  Procedure: 先写无 plan 的 UI Designer 例外、指针顺序、六角色纪律和 skill 清单测试；design.jsonl 只映射 ui-designer；OpenPencil skill 明确 write/edit 仅 authoring，Design JSX/designNotes/assets 经 action 输入提交，stable views 与 versions/manifest 由工具物化；required/existing intake 后为 frontend/checker 注入 manifest/design.md/revision；1.1 写清稳定后派发和合并确认，plan-authoring 写 Design revision 字段；2.1/2.2/2.3 写按稿实现、runner 选择与人工证据复核。
  Failure: required 首次派发缺草稿稳定字段或 design.jsonl 有效记录时拒绝；不把完整 .fig/场景树/全部预览内联，不让 UI Designer 写 PRD。
  ```
- Verify: `cd packages/core && node --test test/prompt-compose.test.ts test/contract-asset.test.ts && cd ../dsh-workloom && node --test test/discipline-text.test.ts test/skills.test.ts`；预期全部退出 0。

#### 步骤 8 — 分离草稿/确认校验并接通版本返工与生命周期

- Covers: AC5, AC6, AC7, AC8, AC11
- Target: `packages/core/src/task/design/prd.ts` 的 `collectDraftIssues/collectConfirmationIssues`；`packages/core/src/task/storage/records.ts` 的三类凭据与 `read-write.ts` 归一；`packages/core/src/task/state/confirm.ts`；`packages/core/src/task/doc-review.ts`；`packages/core/src/task/task-ops.ts` 的 check 写口；`packages/core/src/task/state/guards.ts` 新增 `guardDesignVersionReady`、`transitions.ts` 新增硬守卫键及 start/archive 挂载、`tracks.ts`；`packages/core/src/injection/prompt-compose.ts` 的 frontend 新派发/reinject/普通续接与 checker 守卫；`packages/core/src/task/design/service.ts`；新建 `packages/core/test/design-lifecycle.test.ts`，并更新 `state-machine.test.ts`、`task-store.test.ts`、`prompt-compose.test.ts`、`packages/dsh-workloom/test/executor.test.ts`。
- Edit:
  ```text
  Input: 唯一 manifest revision、主会话写入的 PRD/PLAN Design revision、三类确认凭据和 planReview 轨道。
  Output: bootstrap→create/adopt→主会话写 revision→confirm 盖章的完整回环；start/frontend/check/archive 同时比对文档与 typed credential revision。
  Preconditions: Steps 4/7 green；非设计旧记录无 designRevision 时保持原语义。
  Procedure: 先写 pre-create false、create 后写 1 再 confirm、revise 后仅改文档但旧凭据仍拒绝、force start/archive、implementing 阶段 frontend 新派发与续接、PLAN 已确认返工测试；三类 record 增加可选 designRevision，confirmPrd/confirmPlan/checkTask 从当前 manifest/RESULT 盖章并追加摘要版本；新增 design-version-ready GuardKey 且不进入 FORCEABLE_GUARD_GATES，挂到 standard start 与相关 archive 边，统一比对 PRD/PLAN/check typed revision；prompt-compose 对 required/existing 的 frontend 新派发、reinject、普通增量续接及 checker execution 都调用该硬校验，非设计任务零变化；可见 revise/adopt 若 PLAN 已确认则走 clean→revising。
  Failure: 只改文档、任一旧凭据、缺 ownerSession、未恢复 stable views、force:true 和 frontend continuation 均无法绕过硬版本守卫；auto/semi 也必须同版重新盖章，case-outcome 错误不可 force，不使用清空凭据写口。
  ```
- Verify: `cd packages/core && node --test test/design-lifecycle.test.ts test/task-ops.test.ts test/state-machine.test.ts test/task-store.test.ts test/prompt-compose.test.ts && cd ../dsh-workloom && node --test --test-name-pattern='frontend|design|ui-designer' test/executor.test.ts test/design.test.ts`；预期旧 rev1 凭据和 force 在 manifest rev2 时全拒，frontend 新派发/续接均拒，重新 confirm/check 后放行，非设计路径不变。

#### 步骤 9 — 升级 CASE/RESULT v2 并实现跨平台证据结构与门禁

- Covers: AC13
- Target: `packages/core/resources/templates/case.md`、`case-result.md`；`packages/core/src/task/case-structure.ts`、`case-gates.ts`、`doc-review.ts`；`packages/core/src/injection/prompt-sections.ts` 的副本就绪守卫；`packages/dsh-workloom/src/tooling/commands.ts` 的 init 刷新调用；`packages/core/test/case.test.ts`、`case-templates.test.ts`、`contract-asset.test.ts`。
- Edit:
  ```text
  Input: v1 SR/C/Traceability、模板副本 init 刷新、现有 blocked 非通过语义和唯一 manifest revision。
  Output: v2 Design Baseline(Mode/Source/Revision/Manifest+Screen 表)、C 项 Design screens/Runner/Selection reason/Target/Environment、RESULT designRevision/Design verification/Actual command/Exit code/Runner/Target/Environment/Run report。
  Preconditions: Step 8 提供 required/existing manifest screens/revision；v1 数据 fixture 原样保留，v1 项目模板副本由 init 升 v2。
  Procedure: 先写 v1 非设计、v1 设计拒绝、v2 四平台和副本 outdated 测试；解析器与 case-gates 按各自 meta.version 选择 v1/v2 字段，允许非设计 v1/v2 组合；required/existing 即使 case.required=false 也先计算设计/v2 issues；视觉 C 覆盖全部 manifest screen，RESULT revision 与 manifest/CASE/PRD 一致，check credential designRevision 也与 RESULT 一致；机器只查字段非空、命令/exit0、case-evidence 文件存在且非空，blocked 沿用 item.status 非 passed 拒绝；存量项目升级后首次 Checker 派发由 assertCaseTemplatesReady 拒绝并提示主会话运行 workloom init，commands.ts 内容比对刷新 v2 后再派发，不做隐式迁移。
  Failure: 缺版本/screen/runner/理由/环境/报告、路径逃逸和 blocked 不通过；不声称机器能识别截图来源或内容真实性，四平台 fixture 只验结构，真实运行由 Checker/主会话证据复核。
  ```
- Verify: `cd packages/core && node --test test/case.test.ts test/case-templates.test.ts test/contract-asset.test.ts test/design-lifecycle.test.ts && cd ../dsh-workloom && node --test test/case.test.ts test/case-executor.test.ts`；预期历史非设计 v1 通过、设计 v1 拒绝、v1 副本→init→v2→Checker 可派发连续路径通过，四平台结构夹具与坏证据路径全绿。

#### 步骤 10 — 更新文档、归档样例和人工验收说明

- Covers: AC4, AC11
- Target: `README.md`、`README.en.md`；`packages/core/test/session-context.test.ts`、`design-lifecycle.test.ts`；`packages/core/test/fixtures/design/README.md`。
- Edit:
  ```text
  Input: 六角色、唯一 manifest 指针、existing intake、CASE v2 和实际验证边界。
  Output: 中英文文档一致；归档后 inspect/文件引用自动验证；AC4/AC11 桌面人工步骤和证据模板明确。
  Preconditions: Steps 1-9 green；core resources 英文、README.md 中文、README.en.md 英文；本步骤不把人工项写成已通过。
  Procedure: 更新六角色、1.1 合并确认、design/authoring 输入与工具物化产物、两道确认、typed designRevision 凭据和跨平台 runner；写明插件升级后按 Checker 提示运行 workloom init 刷新 CASE v2 副本；归档测试移动完整任务后从归档 manifest inspect 并校验引用；fixture README 记录 WF 字体/OFL/公开 registry/字符限制/Node22 命令；写明用户桌面编辑后 main adopt，以及归档后桌面打开的人工证据。
  Failure: 出现五角色、第三确认、强制浏览器、CLI 运行时或 SDK 可替代桌面人工的表述均返工；人工未执行时 AC4/AC11 对应 C 项保持 pending/blocked。
  ```
- Verify: `cd packages/core && node --test test/session-context.test.ts test/design-lifecycle.test.ts && git diff --check -- README.md README.en.md`；预期退出 0，人工 AC4/AC11 证据项留待 2.3。

#### 步骤 11 — 全量验证、dist/WASM 解析与真机并发恢复检查

- Covers: AC10, AC11
- Target: `packages/core/dist/`、`packages/dsh-workloom/dist/`、`pnpm-lock.yaml` 及前列全部 src/resources/test 变更。
- Edit:
  ```text
  Input: Steps 1-10、repo/code-style/verify、concurrency 和 repo/deployment。
  Output: 标准验证与 Node22 全绿，dist 可解析 OpenPencil 子路径/WASM，真机并发与崩溃恢复证据完整。
  Preconditions: 无关键测试 skip；所有 @open-pencil/* 锁在 0.17.0；AC4/AC11 人工项仍由 CASE 明确承载。
  Procedure: 跑标准验证和 Node22 真实 SDK/服务测试；从 core dist 动态导入引擎并读取 CanvasKit WASM；构建两包并比对 src/dist 清单；真机并行发起两个 revise 验证写队列/baseRevision，运行 store-crash-child 验证最近完整快照与 export 恢复；记录证据供 CASE，不更新 profile、不重启 DSH。
  Failure: 任一 lint/tsc/test/build/Node22/dist/WASM/并发/恢复检查失败即返回对应步骤；不提交过期 dist，不用构建成功代替人工验收。
  ```
- Verify: `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm -r test && cd packages/core && mise exec node@22 -- node --test test/design-openpencil.test.ts test/design-service.test.ts && node --test test/dist-dts.test.ts`；预期全部退出 0，真机并发/恢复结果写入后续 CASE 证据。

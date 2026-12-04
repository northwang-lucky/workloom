---
version: 1
task: tasks/12-03-ui-designer-openpencil
---

# CASE: 引入 UI Designer 与本地 OpenPencil 设计流程

## References

- PRD: `prd.md`
- Implementation: `plan.md`
- Code target: `workloom/12-03-ui-designer-openpencil @ .workloom/.runtime/worktrees/12-03-ui-designer-openpencil（base main）`
- Source task: `none`

## Scope

- Requirements: `R1–R24`
- Acceptance criteria: `AC1–AC13`
- Out of scope:
  - `Figma 导入与往返兼容验收（PRD Non-goals，第一期不验收）`
  - `OpenPencil CLI / MCP / Vue SDK / CanvasKit 直接接口的接入（PRD Non-goals）`
  - `DSH profile 依赖锁重钉与用户授权后的实例重启（部署纪律要求用户授权，本 CASE 只核对 dist 与 src 同步）`
  - `CASE/RESULT 模板 v2 在项目模板副本中的生效（属实现内容，由 SR65–SR73 与 C6 验证；本 CASE 自身按项目当前 v1 模板编写，不引入 v2 字段）`
  - `OpenPencil 桌面应用内部遥测开关的代码核实（桌面应用不在本仓库；AC4 人工项只记录操作环境）`

## Static Review

### SR1 六角色枚举与展示名

- Covers: `AC1`
- Target: `packages/core/src/dispatch/executor-roles.ts#EXECUTOR_ROLES`
- Checks:
  1. `EXECUTOR_ROLES` 冻结六值，新增 `UI_DESIGNER: 'ui-designer'`，旧五值与顺序不变。
  2. `ROLE_LABELS` 增加 UI Designer 展示名；`isExecutorRole` 只收六值；`LEGACY_KIND_TO_ROLE` 五值映射不变。
- Expected: 六角色正向通过；旧 kind、未知角色与跨角色 continuation 维持原拒绝。

### SR2 ui-designer 本机片段映射

- Covers: `AC1`
- Target: `packages/core/src/injection/local-prompts.ts#LOCAL_FRAGMENT_TARGETS`
- Checks:
  1. `LOCAL_FRAGMENT_TARGETS`/`TARGET_BY_FILE` 增加 `ui-designer.md` 片段映射。
  2. 其余五角色片段映射与文件名不变。
- Expected: ui-designer 本机片段可解析；旧角色片段查找行为不变。

### SR3 工具面单源与角色清单文本

- Covers: `AC1, AC12`
- Target: `packages/core/src/injection/surface.ts#TOOL_NAMES`
- Checks:
  1. `TOOL_NAMES` 登记 `workloom_design`，且不加入 `NATIVE_TOOLS`；描述与速览文案齐全。
  2. executor 工具描述与角色清单文本列举六角色，含 ui-designer。
- Expected: 名称、描述、文案单源一致；`NATIVE_TOOLS` 值域不变。

### SR4 会话上下文角色清单

- Covers: `AC1`
- Target: `packages/core/src/injection/session-context.ts#whole-file`
- Checks:
  1. 会话上下文角色清单文本列举六角色。
  2. guidelines、norms 等其余注入段不变。
- Expected: 角色清单六值一致；旧任务快照文本不变。

### SR5 迁移脚本接受 ui-designer

- Covers: `AC1`
- Target: `packages/core/resources/skills/workloom-migrate-to-sop/scripts/migrate-config.mjs#whole-file`
- Checks:
  1. 迁移接受 `ui-designer` 角色键且不报错。
  2. 不给旧配置自动新增 ui-designer 键；其余角色迁移行为不变。
- Expected: 含 ui-designer 的配置迁移通过；旧五角色配置迁移结果与基线一致。

### SR6 角色枚举测试

- Covers: `AC1`
- Target: `packages/core/test/executor-roles.test.ts#whole-file`
- Checks:
  1. 新增六角色正向、旧值拒绝、画像与 label 断言。
  2. 既有五角色断言未删除、未放宽。
- Expected: 测试先 red 后 green；断言命中六值枚举与 label 单源。

### SR7 本机片段测试

- Covers: `AC1`
- Target: `packages/core/test/local-prompts.test.ts#whole-file`
- Checks:
  1. 新增 ui-designer.md 片段目标断言。
  2. 旧角色片段断言保持不变。
- Expected: 片段映射测试通过。

### SR8 会话上下文测试

- Covers: `AC1, AC11`
- Target: `packages/core/test/session-context.test.ts#whole-file`
- Checks:
  1. 角色清单断言更新为六角色，无五角色残留文案断言。
  2. 步骤 10 的归档与文档相关断言同步更新。
- Expected: 会话上下文测试通过。

### SR9 任务记录测试

- Covers: `AC1, AC2, AC6`
- Target: `packages/core/test/task-store.test.ts#whole-file`
- Checks:
  1. 旧 task.json 快照断言不变（TaskRecord 无 design 字段）。
  2. 新增三类凭据可选 `designRevision` 的归一与盖章断言。
- Expected: 非设计旧记录语义保持；新字段缺省行为固定。

### SR10 迁移测试

- Covers: `AC1`
- Target: `packages/core/test/migrate-to-sop.test.ts#whole-file`
- Checks:
  1. 新增 ui-designer 角色迁移接受断言。
  2. 旧配置不自动新增该键的断言。
- Expected: 迁移测试通过。

### SR11 DSH 派发测试

- Covers: `AC1, AC6, AC12`
- Target: `packages/dsh-workloom/test/executor.test.ts#whole-file`
- Checks:
  1. label 组装断言覆盖六角色。
  2. 新增六角色设计与非设计 toolsAllow 快照、excludes、authoring 放行与 stable/versions/manifest 直改拒绝断言。
  3. frontend/design/ui-designer 的版本守卫断言（步骤 8）。
- Expected: 旧五角色非设计 toolsAllow 与基线一致；新断言先 red 后 green。
### SR12 存储文件名与凭据字段

- Covers: `AC2, AC6`
- Target: `packages/core/src/task/storage/records.ts#FILE_NAMES`
- Checks:
  1. `FILE_NAMES` 增加 design.jsonl 文件名常量。
  2. `TaskAlignmentRecord`/`TaskPlanConfirmationRecord`/`TaskCheckRecord` 增加可选 `designRevision`；`TaskRecord` 不新增 design 字段。
- Expected: 旧任务记录归一后无 `designRevision` 时语义不变；字段定义与凭据归一一致。

### SR13 新任务 design.jsonl seed

- Covers: `AC2`
- Target: `packages/core/src/task/storage/create.ts#LOG_SEEDS`
- Checks:
  1. `LOG_SEEDS`/`createTaskInternal` 为新任务写 design.jsonl seed。
  2. 其余 seed 与创建流程不变。
- Expected: 新任务含 design.jsonl seed；旧任务目录结构不变。

### SR14 设计 manifest 模型

- Covers: `AC2`
- Target: `packages/core/src/task/design/model.ts#whole-file`
- Checks:
  1. 定义 manifest 类型（`provider/kind/revision/ownerSession/paths/screens/warnings/updatedAt`）与五种 action 常量。
  2. manifest 是唯一当前版本指针，含不可变快照路径。
- Expected: 类型与常量单源；与 prd.ts、service.ts 的消费一致。

### SR15 草稿解析与确认就绪校验

- Covers: `AC2, AC5`
- Target: `packages/core/src/task/design/prd.ts#whole-file`
- Checks:
  1. 草稿解析只要求 mode、existing source、none reason；required source 可预填 `design/ui.fig`；revision 在 create/adopt 前允许缺省。
  2. `collectDraftIssues` 与 `collectConfirmationIssues` 分离；`parseConfirmationRevision` 要求正整数。
  3. 非法 mode、重复字段、existing 缺 source、none 缺 reason、确认态非法 revision 返回稳定 issue code。
- Expected: 草稿无 revision 可解析；不从标题推断；不在草稿解析时要求文件已存在。

### SR16 设计模型测试

- Covers: `AC2`
- Target: `packages/core/test/design-model.test.ts#whole-file`
- Checks:
  1. 覆盖草稿无 revision、三模式、重复/非法字段与 seed 断言。
  2. 覆盖 `parseConfirmationRevision` 正整数断言。
- Expected: 全部断言通过；pre-create 草稿可解析。

### SR17 core 依赖声明

- Covers: `AC3, AC10`
- Target: `packages/core/package.json#dependencies`
- Checks:
  1. 仅新增精确版本 `@open-pencil/core: 0.17.0` 一个运行时依赖。
  2. 无 `@open-pencil/cli`、MCP、Vue SDK 等其他 OpenPencil 包。
- Expected: 依赖声明与 plan 一致；公开 registry 下 `pnpm install` 可复现。

### SR18 锁文件固定

- Covers: `AC10`
- Target: `pnpm-lock.yaml#whole-file`
- Checks:
  1. 所有 `@open-pencil/*` 传递依赖锁定 0.17.0，无跨版本漂移。
  2. 无其他新增运行时依赖项。
- Expected: 锁文件与 package.json 一致；根 .npmrc 指向公开 registry。

### SR19 OpenPencil 引擎封装

- Covers: `AC3, AC10`
- Target: `packages/core/src/task/design/openpencil-engine.ts#whole-file`
- Checks:
  1. 动态 import `@open-pencil/core` 子路径（io、design-jsx、layout、text、node/fs、canvas），不静态引入、不依赖 CLI 或桌面应用。
  2. 提供建图、JSX 渲染、布局、读回/populate、PNG、tokens、巡检与原子写接口；renderer 用后 destroy。
  3. 构建后从 dist 可解析 SDK 子路径与包内 CanvasKit WASM。
- Expected: 接口与研究确认的公开符号一致；PATH 无 openpencil 时可运行。

### SR20 离线字体与覆盖检查

- Covers: `AC9, AC10`
- Target: `packages/core/src/task/design/openpencil-fonts.ts#whole-file`
- Checks:
  1. 在线字体提供方全部关闭；字体从本地文件经 host loader 读入。
  2. 覆盖检查用 `collectGraphFontRequirements` 加默认 `missingGraphFontScripts`，禁止 `treatUnknownCoverageAsMissing`。
- Expected: 缺族与缺 glyph 均分类报告；必需字体不满足时禁止成功；零网络请求。

### SR21 设计错误分类

- Covers: `AC7, AC9`
- Target: `packages/core/src/task/design/errors.ts#whole-file`
- Checks:
  1. 定义稳定错误分类：引擎不可用、缺字体、字形未覆盖、渲染失败、导出失败、非法请求等。
  2. 错误与警告区分；未支持 JSX 特性、空目标、token issue 均有归类。
- Expected: 分类与研究映射表一致；无静默成功路径。

### SR22 固定样例资产

- Covers: `AC3, AC9, AC10`
- Target: `packages/core/test/fixtures/design/`
- Checks:
  1. 含 WF-Fixture-Sans.ttf（约 19 KB，SHA-256 与研究记录一致）、OFL 许可证、fixture-chars.txt 字符表与研究验证脚本。
  2. 固定样例含真实 COMPONENT/INSTANCE 且 componentId 指回组件，覆盖多页、1440×900 与 390×844、空状态、中英混排。
  3. 字体 family 已改名为 WF Fixture Sans，不含保留字体名 LXGW。
- Expected: 资产与研究产物一致；运行不依赖 fontTools 与在线字体下载。

### SR23 OpenPencil 引擎测试

- Covers: `AC3, AC9, AC10`
- Target: `packages/core/test/design-openpencil.test.ts#whole-file`
- Checks:
  1. 真实引擎失败测试先行（red）；断言结构、id、PNG、tokens 与零网络，不断言 `.fig` 字节稳定。
  2. hook fetch/http/https 并检查 PATH 无 openpencil；含缺字负样本。
- Expected: Node 22 与仓库默认 Node 均通过；网络计数为 0。

### SR24 manifest 单指针提交

- Covers: `AC3, AC6`
- Target: `packages/core/src/task/design/manifest.ts#whole-file`
- Checks:
  1. manifest 经单文件原子写提交，作为唯一逻辑提交点。
  2. 字段含 provider/kind/revision/ownerSession/paths/screens/warnings/updatedAt。
- Expected: 提交前失败保留旧指针；task.json 不复制设计 revision。

### SR25 不可变快照与写队列

- Covers: `AC3, AC4, AC11`
- Target: `packages/core/src/task/design/store.ts#whole-file`
- Checks:
  1. 不可变 `design/versions/<revision>/` 完整快照：staging 生成后重命名版本目录，再原子写 manifest，最后物化 stable views。
  2. 每任务写队列在首个 await 前同步进入；写者在队列内重读 baseRevision；inspect 只读不可变快照。
  3. 提交后物化失败可由同 revision `export` 修复；inspect 始终读指针对应快照。
- Expected: 崩溃点前后语义符合 plan；stable views 与 versions/manifest 只由服务物化。

### SR26 五种设计动作编排

- Covers: `AC3, AC4, AC5, AC6, AC7`
- Target: `packages/core/src/task/design/service.ts#whole-file`
- Checks:
  1. 实现 create/revise/adopt/export/inspect；baseRevision 规则：create=0，revise/export=当前正整数，adopt 按 manifest 存在性取 0 或当前正整数，inspect 可省略且仅作期望值校验。
  2. create/revise 从 action 输入与 `design/authoring/` 读取 Design JSX、designNotes 与本地 assets；create 写 ownerSession；revise 校验同 childId 或 fallbackOf 链；required adopt 保持 ownerSession，existing intake 置 null。
  3. export 不增版并负责恢复 stable views；可见 revise/adopt 后旧凭据被版本守卫拒绝。
- Expected: 五动作语义与 plan 的 baseRevision 规则逐条一致；reference 包保留只读来源语义。

### SR27 角色×action 授权策略

- Covers: `AC12`
- Target: `packages/core/src/task/design/policy.ts#whole-file`
- Checks:
  1. 实现 PRD R19 权限表：UI Designer create/revise/export/inspect，Frontend Developer 与 Checker 仅 inspect，主会话 adopt/export/inspect，其他角色拒绝。
  2. 未识别身份 fail closed；校验任务、路径、阶段与会话链。
- Expected: 权限表与 R19 逐格一致；schema 通过不能绕过执行授权。

### SR28 设计会话链

- Covers: `AC4, AC6`
- Target: `packages/core/src/task/design/session.ts#whole-file`
- Checks:
  1. `ownerSession` 专指 UI Designer childId，与 `case.designSession` 无关。
  2. fallbackOf 链校验复用 task.json dispatches 记录。
- Expected: 会话链断裂拒绝；required 始终绑定 ownerSession，existing 不要求。

### SR29 设计服务测试

- Covers: `AC3, AC4, AC6, AC7`
- Target: `packages/core/test/design-service.test.ts#whole-file`
- Checks:
  1. 覆盖并发 revise、崩溃点前后、物化失败恢复、baseRevision 规则、首次 existing adopt(0)→1、后续 adopt(0) 拒绝与会话链。
  2. 断言两个并发写只有一个以 baseRevision 成功。
- Expected: 全部通过；由子进程崩溃夹具驱动。

### SR30 崩溃子进程夹具

- Covers: `AC6, AC11`
- Target: `packages/core/test/fixtures/design/store-crash-child.mjs#whole-file`
- Checks:
  1. 子进程在版本目录 rename 后、manifest 指针提交前退出。
  2. 可被 design-service 测试以受控方式启动并观察中间态。
- Expected: 崩溃后 inspect 仍为旧版；同版 export 可恢复。
### SR31 core 包入口导出

- Covers: `AC12`
- Target: `packages/core/src/index.ts#whole-file`
- Checks:
  1. 导出设计服务、策略、模型、错误分类的新值与类型。
  2. 值导出与类型导出分组，`verbatimModuleSyntax` 下无类型误导出。
- Expected: dsh-workloom 只从 `@workloom-ai/core` 包入口解析消费符号；typecheck 通过。

### SR32 workloom_design 工具注册

- Covers: `AC12`
- Target: `packages/dsh-workloom/src/tooling/design.ts#whole-file`
- Checks:
  1. 注册单一 `workloom_design`，五 action 条件 schema：create=0、revise/export 正整数、adopt 为 >=0 整数、inspect 可选 baseRevision；`additionalProperties: false`。
  2. 输出只含版本、路径、警告、错误与按需节点信息，不返完整场景树或 base64；adopt 的 sourcePath 仅限主会话。
- Expected: inspect 可并发，其余 action 进入写队列；core policy 再按 manifest 存在性限定 adopt 取值。

### SR33 调用者身份解析

- Covers: `AC12`
- Target: `packages/dsh-workloom/src/tooling/design-caller.ts#whole-file`
- Checks:
  1. 解析 `exec.agent` 为完整 caller `{role, childId, taskRelPath, stage}` 并传给 core policy。
  2. 未识别身份、跨任务、冷恢复场景 fail closed。
- Expected: 身份解析复用 dispatch-scan 的 childId→task/role 与 executor-toolface 冷恢复记录。

### SR34 插件入口接线

- Covers: `AC12`
- Target: `packages/dsh-workloom/src/plugin.ts#whole-file`
- Checks:
  1. 插件入口接线 design 工具注册。
  2. 既有工具注册、守卫与监听不变。
- Expected: 插件测试通过；工具清单含 workloom_design。

### SR35 DSH 设计工具测试

- Covers: `AC5, AC12`
- Target: `packages/dsh-workloom/test/design.test.ts#whole-file`
- Checks:
  1. 覆盖 PRD 权限表逐格、未知身份、跨任务、冷恢复与 ownerSession/fallbackOf 测试。
  2. 以测试固定 adopt 后原 ownerSession 是否可 revise。
- Expected: 先 red 后 green；权限矩阵与 R19 一致。

### SR36 工具面单源测试

- Covers: `AC12`
- Target: `packages/core/test/surface.test.ts#whole-file`
- Checks:
  1. 键集对齐断言覆盖 workloom_design 与六角色文本。
  2. 含 `NATIVE_TOOLS` 不含 workloom_design 的断言。
- Expected: surface 测试通过。

### SR37 角色工具面过滤

- Covers: `AC1, AC12`
- Target: `packages/core/src/dispatch/executor-tools.ts#buildAllowFilter`
- Checks:
  1. `buildAllowFilter` 接收 role 与任务 design mode；ui-designer 基集为 read/write/edit/glob/grep/read_image/view_image/skill，无 bash。
  2. `NATIVE_TOOLS` 本身不变；includes/excludes 语义不变。
- Expected: 非设计任务旧五角色 toolsAllow 快照不变。

### SR38 派发默认工具策略

- Covers: `AC1, AC12`
- Target: `packages/dsh-workloom/src/dispatch/executor-dispatch.ts#whole-file`
- Checks:
  1. 新增 `ROLE_NATIVE_TOOLS`/`ROLE_DEFAULT_INCLUDES`/`assertRequiredTools`。
  2. ui-designer 总是、frontend/checker 仅设计任务默认 includes workloom_design；visibleNames 继续求交。
  3. `assertRequiredTools` 只在相应设计场景检查必需工具被 excludes 的情形。
- Expected: researcher/developer/judger 及非设计 frontend/checker 不因无设计工具被拒绝。

### SR39 派发调用点

- Covers: `AC12`
- Target: `packages/dsh-workloom/src/dispatch/executor.ts#whole-file`
- Checks:
  1. 派发调用点接入新工具面策略与 `assertRequiredTools`。
  2. 既有派发、同角色续接与 failover 行为不变。
- Expected: 派发测试通过；旧路径零变化。

### SR40 写入守卫允许域

- Covers: `AC1, AC12`
- Target: `packages/dsh-workloom/src/dispatch/executor-guard.ts#whole-file`
- Checks:
  1. UI Designer write/edit 按 dispatch taskRelPath 限定主任务 `design/authoring/`；researcher/judger 保持原域。
  2. 相对路径、绝对路径与 `..` 越界均拒绝；ui.fig/design.md/previews/tokens/assets/manifest/versions 直改拒绝。
- Expected: 越界写入 fail closed；export 不会覆盖 UI Designer 直接写入的交付文件。

### SR41 工具过滤测试

- Covers: `AC1, AC12`
- Target: `packages/core/test/executor-tools.test.ts#whole-file`
- Checks:
  1. 新增角色与设计模式工具面快照断言。
  2. 旧五角色非设计快照断言不变。
- Expected: 测试通过；基线快照不漂移。

### SR42 设计上下文注入

- Covers: `AC2, AC5, AC8`
- Target: `packages/core/src/injection/prompt-compose.ts#whole-file`
- Checks:
  1. design.jsonl 只映射 ui-designer；UI Designer 必读 PRD 与 design.jsonl；frontend/checker 注入 manifest/design.md/revision 指针。
  2. required/existing 的 frontend 新派发、reinject、普通增量续接与 checker execution 都调用设计版本硬校验；非设计任务零变化。
  3. 不内联完整 `.fig`、场景树或全部预览。
- Expected: 指针顺序符合分层加载协议；版本不一致时派发拒绝。

### SR43 模板副本就绪守卫

- Covers: `AC8, AC13`
- Target: `packages/core/src/injection/prompt-sections.ts#whole-file`
- Checks:
  1. `assertCaseTemplatesReady` 对缺失或过期副本 fail loud，并提示主会话运行 `workloom init`。
  2. 既有 worktree 纪律段与指针段不变。
- Expected: v1 副本经 init 刷新为 v2 后 Checker 可派发；不做隐式迁移。

### SR44 六角色纪律段

- Covers: `AC8`
- Target: `packages/dsh-workloom/src/dispatch/discipline-text.ts#whole-file`
- Checks:
  1. 纪律段覆盖六角色，含 ui-designer 与 frontend/checker 的设计纪律。
  2. 2.1/2.2/2.3 写明按稿实现、runner 选择与人工证据复核。
- Expected: 纪律文本与角色单源一致；无五角色残留表述。

### SR45 工作流契约资源

- Covers: `AC2, AC8`
- Target: `packages/core/resources/workflow/workflow.md#whole-file`
- Checks:
  1. 1.1 写清 UI 稳定后派发与 PRD/设计合并确认；2.1/2.2/2.3 写按稿实现、runner 选择与人工证据复核。
  2. workflow step 集合与顺序不变，front-matter version 不 bump。
  3. 全文英文。
- Expected: contract-asset 测试通过；步骤集合与基线一致。

### SR46 alignment 技能主文档

- Covers: `AC2, AC5`
- Target: `packages/core/resources/skills/workloom-alignment/SKILL.md#whole-file`
- Checks:
  1. 写入设计方式（required/existing/none）确认与设计活动节点。
  2. 合并确认流程与现有 review/confirm 语义一致；全文英文。
- Expected: 技能文本与草稿/确认两阶段校验一致。

### SR47 UI 适用性参考

- Covers: `AC2`
- Target: `packages/core/resources/skills/workloom-alignment/references/ui-design.md#whole-file`
- Checks:
  1. UI 适用性节点扩展设计方式三值与稳定条件。
  2. 与既有七轴结构兼容；全文英文。
- Expected: 参考文本与草稿解析字段一致。

### SR48 PLAN 编写参考

- Covers: `AC6, AC8`
- Target: `packages/core/resources/skills/workloom-alignment/references/plan-authoring.md#whole-file`
- Checks:
  1. 写明 PLAN 的 Design revision 字段由主会话按工具结果填写。
  2. 与 PLAN 确认/返工语义一致；全文英文。
- Expected: 参考文本与 confirm 盖章语义一致。

### SR49 OpenPencil 技能

- Covers: `AC3, AC8`
- Target: `packages/core/resources/skills/workloom-openpencil/SKILL.md#whole-file`
- Checks:
  1. 写明 write/edit 仅 authoring，Design JSX/designNotes/assets 经 action 输入提交，stable views 与 versions/manifest 由工具物化。
  2. 全文英文；front-matter 与技能清单格式合规。
- Expected: skills 测试通过；编写过程遵循 writing-for-agents。

### SR50 资源清单登记

- Covers: `AC8`
- Target: `packages/core/src/resources-manifest.ts#whole-file`
- Checks:
  1. 登记 workloom-openpencil 技能与新资源条目。
  2. 既有条目不变。
- Expected: 资源清单测试通过；dist 资源与 src 同步。

### SR51 prompt 组装测试

- Covers: `AC2, AC8`
- Target: `packages/core/test/prompt-compose.test.ts#whole-file`
- Checks:
  1. 覆盖无 plan 的 UI Designer 例外、指针顺序、六角色纪律与技能清单断言。
  2. 覆盖版本守卫下 frontend/checker 派发与续接拒绝断言。
- Expected: 先 red 后 green；非设计注入零变化。

### SR52 契约资产测试

- Covers: `AC8, AC13`
- Target: `packages/core/test/contract-asset.test.ts#whole-file`
- Checks:
  1. workflow 与技能文本契约断言更新到六角色与设计活动。
  2. 步骤 9 的 v2 模板章节与字段契约断言。
- Expected: 契约测试通过；v1 兼容断言保留。

### SR53 纪律文本测试

- Covers: `AC8`
- Target: `packages/dsh-workloom/test/discipline-text.test.ts#whole-file`
- Checks:
  1. 六角色纪律段断言，含设计纪律关键句。
- Expected: 测试通过。

### SR54 技能清单测试

- Covers: `AC8`
- Target: `packages/dsh-workloom/test/skills.test.ts#whole-file`
- Checks:
  1. workloom-openpencil 技能登记与加载断言。
- Expected: 测试通过。
### SR55 凭据读写归一

- Covers: `AC6`
- Target: `packages/core/src/task/storage/read-write.ts#whole-file`
- Checks:
  1. 三类凭据可选 `designRevision` 的读写归一。
  2. 旧记录缺字段保持原语义；不提供清空凭据的写口。
- Expected: 归一测试通过；旧 task.json 读回字段不变。

### SR56 确认盖章

- Covers: `AC5, AC6`
- Target: `packages/core/src/task/state/confirm.ts#whole-file`
- Checks:
  1. `confirmPrd`/`confirmPlan` 从当前 manifest 盖章 `designRevision`，并在摘要附加 `Design revision: N`。
  2. auto/semi 模式也必须同版重新盖章。
- Expected: 盖章来源为 manifest 而非文档文本；旧凭据 typed revision 不一致即失效。

### SR57 文档评审就绪校验

- Covers: `AC5, AC7, AC13`
- Target: `packages/core/src/task/doc-review.ts#whole-file`
- Checks:
  1. PRD review 把设计产物完整性与版本一致性纳入 `readyToConfirm`；草稿与确认两阶段分离。
  2. case review 按 `meta.version` 选择 v1/v2 字段；required/existing 即使 `case.required=false` 也先计算设计与 v2 issues。
- Expected: 设计缺失、产物不完整、版本不一致、需求未稳定分别返回 `readyToConfirm: false` 及具体原因。

### SR58 check 写口与版本比对

- Covers: `AC6, AC7`
- Target: `packages/core/src/task/task-ops.ts#whole-file`
- Checks:
  1. `checkTask` 从当前 manifest/RESULT 盖章 `designRevision` 并追加摘要版本。
  2. start/check/archive 统一比对文档与 typed credential revision；case-outcome 错误不可 force。
- Expected: manifest 前进后旧 rev 凭据全拒；force 不产生绕过记录。

### SR59 设计版本硬守卫

- Covers: `AC5, AC6, AC7`
- Target: `packages/core/src/task/state/guards.ts#guardDesignVersionReady`
- Checks:
  1. 新增 `guardDesignVersionReady`，统一比对 PRD/PLAN/check typed revision 与 manifest。
  2. 不进入 `FORCEABLE_GUARD_GATES`；挂到 standard start 与相关 archive 边。
- Expected: 硬守卫不可 force；非设计任务零影响。

### SR60 迁移表与硬守卫键

- Covers: `AC6`
- Target: `packages/core/src/task/state/transitions.ts#whole-file`
- Checks:
  1. 新增硬守卫键并挂载 start/archive 边。
  2. 新增合法 `clean→revising` 边；三模式迁移表其余条目不变。
- Expected: PLAN 已确认时可见 revise/adopt 经 `clean→revising` 进入返工。

### SR61 planReview 轨道回环

- Covers: `AC6`
- Target: `packages/core/src/task/state/tracks.ts#whole-file`
- Checks:
  1. planReview 轨道支持 `revising→reviewing` 回环，Judger 再审沿用现有确认语义。
  2. CASE 轨道语义不变；不新增设计阶段或第三确认轨道。
- Expected: 返工沿既有轨道推进；manual/semi/auto 语义保持。

### SR62 设计生命周期测试

- Covers: `AC5, AC6, AC7, AC11`
- Target: `packages/core/test/design-lifecycle.test.ts#whole-file`
- Checks:
  1. 覆盖 pre-create false、create 后写 1 再 confirm、revise 后仅改文档但旧凭据仍拒绝、force start/archive、frontend 新派发与续接、PLAN 已确认返工。
  2. 归档测试：移动完整任务后从归档 manifest inspect 并校验文件与路径引用（步骤 10）。
- Expected: 全部通过；非设计路径不变。

### SR63 状态机测试

- Covers: `AC6`
- Target: `packages/core/test/state-machine.test.ts#whole-file`
- Checks:
  1. 新增 `clean→revising` 边与新守卫键断言。
  2. 既有迁移表断言不放宽。
- Expected: 测试通过。

### SR64 任务操作测试

- Covers: `AC5, AC6, AC7`
- Target: `packages/core/test/task-ops.test.ts#whole-file`
- Checks:
  1. confirm/check 盖章与版本比对断言。
  2. force 拒绝与不可 force 守卫断言。
- Expected: 测试通过。

### SR65 CASE v2 模板

- Covers: `AC13`
- Target: `packages/core/resources/templates/case.md#whole-file`
- Checks:
  1. front matter 升 `version: 2`；新增 Design Baseline（Mode/Source/Revision/Manifest 与 Screen 表）。
  2. C 项新增 Design screens/Runner/Selection reason/Target/Environment 字段；SR/C/Traceability 体系保留，不新增 D 类用例。
- Expected: 与 case-structure.ts 的 v2 结构定义逐项一致；全文英文。

### SR66 CASE RESULT v2 模板

- Covers: `AC13`
- Target: `packages/core/resources/templates/case-result.md#whole-file`
- Checks:
  1. front matter 升 `version: 2`；新增 designRevision/Design verification/Actual command/Exit code/Runner/Target/Environment/Run report。
  2. 既有 Summary、覆盖率三态与末尾 Open issues 结构保留。
- Expected: 与 case-gates.ts 的 v2 校验字段一致；全文英文。

### SR67 CASE 结构解析

- Covers: `AC13`
- Target: `packages/core/src/task/case-structure.ts#whole-file`
- Checks:
  1. 按 `meta.version` 选择 v1/v2 字段解析；允许非设计 v1/v2 组合；设计任务拒绝 v1。
  2. v1 数据 fixture 原样通过；`CASE version must be 1` 单点硬编码消除。
- Expected: 版本映射稳定；旧 v1 任务记录与模板只读兼容。

### SR68 CASE 结果门禁

- Covers: `AC13`
- Target: `packages/core/src/task/case-gates.ts#whole-file`
- Checks:
  1. RESULT 门禁按版本选字段；视觉 C 覆盖全部 manifest screen；RESULT 与 check 凭据的 designRevision 同 manifest/CASE/PRD 一致。
  2. 机器只校验字段非空、命令退出码 0、`case-evidence` 文件存在且非空；blocked 沿用 item.status 非 passed 拒绝；路径逃逸拒绝。
- Expected: 不声称机器能识别截图来源或内容真实性；四平台结构夹具通过。

### SR69 init 模板刷新

- Covers: `AC13`
- Target: `packages/dsh-workloom/src/tooling/commands.ts#whole-file`
- Checks:
  1. `workloom init` 调用 ensureCaseTemplates 按内容比对刷新 v2 副本。
  2. 不做隐式迁移；其余 init 行为不变。
- Expected: v1 副本→init→v2→Checker 可派发的连续路径通过。

### SR70 core CASE 测试

- Covers: `AC13`
- Target: `packages/core/test/case.test.ts#whole-file`
- Checks:
  1. 覆盖 v1 非设计通过、v1 设计拒绝、v2 四平台结构夹具与坏证据路径。
  2. 覆盖缺版本/screen/runner/理由/环境/报告与 blocked 不通过断言。
- Expected: 先 red 后 green。

### SR71 模板副本测试

- Covers: `AC13`
- Target: `packages/core/test/case-templates.test.ts#whole-file`
- Checks:
  1. 模板副本 outdated 判定与内容比对刷新断言更新到 v2。
- Expected: 测试通过。

### SR72 DSH CASE 工具测试

- Covers: `AC13`
- Target: `packages/dsh-workloom/test/case.test.ts#whole-file`
- Checks:
  1. v2 CASE review 投影与版本映射断言。
- Expected: 测试通过。

### SR73 DSH CASE 派发测试

- Covers: `AC13`
- Target: `packages/dsh-workloom/test/case-executor.test.ts#whole-file`
- Checks:
  1. 副本过期拒绝派发与 init 提示断言。
- Expected: 测试通过。

### SR74 中文 README

- Covers: `AC4, AC11`
- Target: `README.md#whole-file`
- Checks:
  1. 更新六角色、1.1 合并确认、design/authoring 输入与工具物化产物、两道确认、typed designRevision 凭据与跨平台 runner。
  2. 写明插件升级后按 Checker 提示运行 `workloom init` 刷新 CASE v2 副本；不出现五角色、第三确认、强制浏览器、CLI 运行时或 SDK 替代桌面人工的表述。
- Expected: 与实现行为一致；全文中文。

### SR75 英文 README

- Covers: `AC4, AC11`
- Target: `README.en.md#whole-file`
- Checks:
  1. 内容与 README.md 一致，含人工桌面步骤边界说明。
  2. 全文英文。
- Expected: 双语文档一致；`git diff --check` 无空白问题。

### SR76 固定样例说明

- Covers: `AC3, AC10`
- Target: `packages/core/test/fixtures/design/README.md#whole-file`
- Checks:
  1. 记录 WF 字体来源、OFL 许可证、公开 registry、字符覆盖边界与 Node 22 复跑命令。
  2. 写明 `.fig` 字节不稳定、断言只针对结构/PNG/tokens。
- Expected: 说明与研究记录一致；可按文档复跑。
## Runtime Cases

以下命令均在主仓根执行，先执行 `WT=.workloom/.runtime/worktrees/12-03-ui-designer-openpencil`，命令中的 `$WT` 使用该变量。C1 先于其他 C 项执行，构建顺序先于一切运行时用例。

### C1 标准验证与 dist 同步

- Covers: `AC10, AC11`
- Preconditions:
  1. 实施完成，计划内全部 src/resources/test 变更已提交到任务分支。
- Steps:
  1. 在 `$WT` 根依次运行 `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build`、`pnpm -r test`，记录各命令退出码。
  2. 记录 `packages/core/dist` 与 `packages/dsh-workloom/dist` 的文件清单与 SHA-256，再次运行 `pnpm -r build` 后重新计算并比对；运行 `git -C $WT status --short -- packages/core/dist packages/dsh-workloom/dist`。
  3. 运行 `cd $WT/packages/core && node --test test/dist-dts.test.ts`，并从 core dist 动态导入设计引擎模块、读取 `@open-pencil/canvaskit` 包内 WASM 文件路径。
- Expected:
  1. 四条标准验证命令全部 exit 0。
  2. 第二次构建无新增差异；dist 与 src 文件清单镜像，无已删模块残留；git status 无未提交 dist 差异。
  3. dist-dts 通过；dist 可解析 `@open-pencil/core` 子路径与包内 CanvasKit WASM。
- Evidence:
  - `case-evidence/c1-verification.log`
- Cleanup: `none`

### C2 Node 22 固定样例复跑与离线证据

- Covers: `AC3, AC9, AC10`
- Preconditions:
  1. C1 的 build 已完成；本机 mise 可解析 node@22。
- Steps:
  1. 运行 `cd $WT/packages/core && mise exec node@22 -- node --test test/design-openpencil.test.ts test/design-service.test.ts`。
  2. 在 Node 22 PATH 下运行 `command -v openpencil`，记录退出码。
  3. 核对测试输出中的网络 hook 计数、缺字负样本与固定样例结构断言。
- Expected:
  1. Node 22 下两个测试文件 exit 0：中英文、两尺寸、COMPONENT/INSTANCE 结构、空状态、tokens、节点 id 与缺字负样本全部通过。
  2. `command -v openpencil` 退出码非 0；测试内 fetch/http/https 计数为 0，无 OpenPencil Cloud、Figma 或遥测请求。
  3. 缺字负样本被默认 `missingGraphFontScripts` 检出；SDK 的 faithful/issues 漏报不被当作通过。
- Evidence:
  - `case-evidence/c2-node22-fixture.log`
- Cleanup: `none`

### C3 角色派发与设计授权端到端

- Covers: `AC1, AC2, AC12`
- Preconditions:
  1. C1 完成，core 与 dsh-workloom dist 为最新。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/executor-roles.test.ts test/executor-tools.test.ts test/design-model.test.ts test/surface.test.ts`。
  2. 运行 `cd $WT/packages/dsh-workloom && node --test test/executor.test.ts test/design.test.ts`。
  3. 在 `/tmp/wl-c3` 构造临时任务，分别以 required、existing、none 与小修改四类草稿调用草稿解析与 align review，核对设计方式来自需求对齐记录而非标题推断。
  4. 在同一临时任务按角色×action 矩阵抽查：UI Designer create 允许、Frontend Developer create 拒绝、Checker revise 拒绝、主会话 adopt 允许、未识别身份拒绝、跨任务与错误阶段拒绝。
  5. 核对 UI Designer 派发工具面不含 bash，write/edit 越出 `design/authoring/` 被拒绝。
- Expected:
  1. 两组测试命令 exit 0；旧五角色非设计 toolsAllow 与基线一致。
  2. 四模式判定来自对齐记录；权限矩阵逐格符合 PRD R19；越权写入被拒绝。
- Evidence:
  - `case-evidence/c3-dispatch-authz.log`
- Cleanup: 删除 `/tmp/wl-c3`

### C4 设计版本生命周期端到端

- Covers: `AC5, AC6, AC7`
- Preconditions:
  1. C1 完成。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/design-lifecycle.test.ts test/design-service.test.ts test/task-ops.test.ts test/state-machine.test.ts test/task-store.test.ts test/prompt-compose.test.ts`。
  2. 在 `/tmp/wl-c4` 临时任务走完整回环：bootstrap→create(rev1)→主会话写 PRD/PLAN revision→confirm 盖章→revise(rev2)→旧凭据 start/frontend/check/archive 拒绝（含 `force: true`）→`clean→revising`→`revising→reviewing`→重新 confirm/check 放行。
  3. 纯导出修复：调用 export，记录版本不变且 stable views 恢复。
  4. 并发发起两个 revise，记录只有一个以 baseRevision 成功。
  5. 运行 store-crash-child 崩溃夹具：指针提交前崩溃后 inspect 仍为旧版，同版 export 恢复。
  6. 分别模拟引擎不可用、字体缺失、渲染失败、产物不完整，调用 PRD review 或 start；随后执行重试与经 PRD 变更改用 existing/none 两条路径。
- Expected:
  1. 测试命令 exit 0。
  2. 旧 rev1 凭据与 force 在 manifest rev2 时全部拒绝；重新盖章后放行；auto/semi 也同版重新盖章。
  3. export 不增版；并发只有一个成功；崩溃后旧版可读且可恢复。
  4. 四类失败明确阻止并保留最近完整设计；重试与改设计方式两条路径可用。
- Evidence:
  - `case-evidence/c4-lifecycle.log`
- Cleanup: 删除 `/tmp/wl-c4`

### C5 frontend 与 checker 同版本交接

- Covers: `AC8`
- Preconditions:
  1. C1 完成。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/prompt-compose.test.ts test/contract-asset.test.ts && cd ../dsh-workloom && node --test test/discipline-text.test.ts test/skills.test.ts`。
  2. 在 `/tmp/wl-c5` 构造 required 任务并推进到 implementing：核对 frontend 新派发、reinject、普通增量续接与 checker execution 在凭据版本落后 manifest 时均拒绝；重新盖章后放行。
  3. 核对注入文本含 manifest/design.md 指针与 revision，不含完整 `.fig`、场景树或 base64。
- Expected:
  1. 测试命令 exit 0。
  2. 版本不一致拒绝、一致放行；注入为指针而非内联全量。
- Evidence:
  - `case-evidence/c5-handoff.log`
- Cleanup: 删除 `/tmp/wl-c5`

### C6 CASE v2 模板与跨平台证据结构

- Covers: `AC13`
- Preconditions:
  1. C1 完成，core dist 含 v2 模板与解析器。
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/case.test.ts test/case-templates.test.ts test/contract-asset.test.ts && cd ../dsh-workloom && node --test test/case.test.ts test/case-executor.test.ts`。
  2. 在 `/tmp/wl-c6` 构造网页、APP、小程序、桌面客户端四个 v2 CASE+RESULT 夹具：runner 为开放字符串并含选择理由、目标、环境、实际命令、退出码与 case-evidence 文件，调用 case review 与结果门禁。
  3. 构造 v1 非设计 CASE（预期通过）、v1 设计 CASE（预期拒绝）、v1 模板副本经 `workloom init` 刷新为 v2 后 Checker 可派发的连续路径。
  4. 构造 blocked 项、缺 case-evidence 文件、路径逃逸与缺 screen/runner/理由/环境字段的坏证据路径。
- Expected:
  1. 测试命令 exit 0。
  2. 四平台结构夹具通过；v1 非设计通过、设计 v1 拒绝；init 刷新后可派发。
  3. blocked 与坏证据路径全部拒绝。
- Evidence:
  - `case-evidence/c6-case-v2.log`
- Cleanup: 删除 `/tmp/wl-c6`

### C7 人工：OpenPencil 桌面编辑与主会话 adopt

- Covers: `AC4`
- Preconditions:
  1. C2 已产出固定样例 `.fig`，或实施任务已生成任务 `design/ui.fig`。
  2. 本机已安装 OpenPencil 官方桌面应用，用户已关闭其匿名遥测。
  3. 主会话在线，可调用 `workloom_design`。**本项需要用户配合完成真实桌面操作。**
- Steps:
  1. Checker 把待编辑 `.fig` 的绝对路径与操作指引交给用户。
  2. 用户用 OpenPencil 桌面应用打开该 `.fig`，修改一个文本图层内容并保存，记录修改前后文本。
  3. 主会话调用 `workloom_design(action=adopt, sourcePath=<保存后的 .fig 绝对路径>, baseRevision=<当前 manifest revision>)`。
  4. Checker 用 SDK inspect 读回新快照，核对修改后的文本可见、revision 递增 1、stable views（ui.fig/design.md/previews/tokens/assets）已更新。
- Expected:
  1. adopt 返回新版本与路径，无错误。
  2. inspect 读回的文本为用户修改后的内容；manifest revision +1；派生产物已更新。
  3. 桌面操作截图与 adopt 调用记录一并归档；人工未执行时本项保持 pending/blocked，不得以 SDK 读回或测试通过冒充人工验收。
- Evidence:
  - `case-evidence/c7-desktop-adopt/`（桌面打开、文本修改、保存截图各一张；adopt 调用与返回记录；inspect 读回输出）
- Cleanup: `none`

### C8 归档后设计可用性

- Covers: `AC11`
- Preconditions:
  1. C1 完成；临时仓库可执行 archive。**桌面打开部分需要用户配合。**
- Steps:
  1. 运行 `cd $WT/packages/core && node --test test/design-lifecycle.test.ts`，其中含归档移动后从归档 manifest inspect 并校验引用的自动断言。
  2. 在 `/tmp/wl-c8` 临时仓库完成任务并调用 `workloom_task_archive` 归档；从归档路径用适配器 inspect 读取 manifest 与快照，核对 `design/` 全部文件与路径引用有效。
  3. 用户用 OpenPencil 桌面应用打开归档目录中的 `ui.fig`，确认文件可打开、页面与文本完整，并截图。
- Expected:
  1. 自动部分：归档后 inspect 返回完整快照，文件与路径引用全部有效。
  2. 人工部分：桌面应用正常打开归档 `.fig`，截图归档；人工未执行时本项保持 pending/blocked。
- Evidence:
  - `case-evidence/c8-archive.log`
  - `case-evidence/c8-archive-desktop/`（桌面打开截图与操作记录）
- Cleanup: 删除 `/tmp/wl-c8`

## Coverage

- Tool: `Node 内置覆盖率（node --test --experimental-test-coverage --test-reporter=lcov）；仓库 .workloom/config.json 未配置 coverage 字段，按内置 typescript 默认：lcov 格式、threshold 90（严格大于）；运行时为仓库 mise 固定的 Node 26，测试经 Node 原生 type stripping 直跑 TS`
- Instrumentation: `按包运行全部测试并输出 LCOV 到任务 coverage/；再用 core 包内 scripts/task-diff-coverage.mjs（resources/ 下，包相对路径，依赖 core dist，故 C1 build 先行）以 main...HEAD merge-base 语义计算任务 diff 新增与修改可执行行的交集，产出 changed-lines.json 与 diff-coverage.json；dist、测试与文本资产经 --exclude 排除`
- Aggregate command:
  ```bash
  REPO="$(pwd)"
  WT="$REPO/.workloom/.runtime/worktrees/12-03-ui-designer-openpencil"
  TASK="$REPO/.workloom/tasks/12-03-ui-designer-openpencil"
  mkdir -p "$TASK/coverage"
  (cd "$WT/packages/core" && node --experimental-test-coverage --test-reporter=lcov --test-reporter-destination="$TASK/coverage/lcov-core.info" --test 'test/*.test.ts') 2> "$TASK/coverage/core-test.log"
  (cd "$WT/packages/dsh-workloom" && node --experimental-test-coverage --test-reporter=lcov --test-reporter-destination="$TASK/coverage/lcov-dsh-workloom.info" --test 'test/*.test.ts') 2> "$TASK/coverage/dsh-workloom-test.log"
  node "$WT/packages/core/resources/scripts/task-diff-coverage.mjs" "$WT" main \
    "$TASK/coverage/lcov-core.info" "$TASK/coverage/lcov-dsh-workloom.info" \
    --json --out-dir "$TASK/coverage" \
    --exclude 'packages/core/dist/' --exclude 'packages/dsh-workloom/dist/' \
    --exclude 'packages/core/test/' --exclude 'packages/dsh-workloom/test/' \
    --exclude 'packages/core/resources/'
  ```
- Scope: `任务 diff（main...HEAD，merge-base 语义）的新增与修改可执行行；删除行不计入分母。适用文件为 packages/core/src 与 packages/dsh-workloom/src 下全部改动的 TS 文件（task/design 子包、dispatch、injection、state、storage、tooling 等），以 coverage/changed-lines.json 为准`
- Exclusions:
  - `packages/core/dist/`: tsc 构建产物，由对应 src 的 SR 与 C1 的 dist 同步检查覆盖
  - `packages/dsh-workloom/dist/`: tsc 构建产物，由对应 src 的 SR 与 C1 的 dist 同步检查覆盖
  - `packages/core/test/`: 测试代码与固定样例资产，由自身断言与标准验证覆盖
  - `packages/dsh-workloom/test/`: 测试代码，由自身断言与标准验证覆盖
  - `packages/core/resources/`: workflow/skill/模板/迁移与交集脚本等文本资产及 CLI 薄壳，由 SR 与契约、迁移测试覆盖
- Raw outputs:
  - `coverage/changed-lines.json`
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh-workloom.info`
  - `coverage/diff-coverage.json`

## Traceability

| AC | Static review | Runtime cases |
| --- | --- | --- |
| AC1 | SR1–SR11, SR37–SR41 | C3 |
| AC2 | SR12–SR16, SR42, SR45–SR47, SR51 | C3 |
| AC3 | SR17, SR19, SR22–SR26, SR29, SR49, SR76 | C2 |
| AC4 | SR25, SR26, SR28–SR30, SR74, SR75 | C7 |
| AC5 | SR15, SR26, SR35, SR42, SR46, SR56–SR59, SR62, SR64 | C4 |
| AC6 | SR9, SR12, SR24, SR26, SR28–SR30, SR48, SR55–SR64 | C4 |
| AC7 | SR21, SR26, SR29, SR57–SR59, SR62, SR64 | C4 |
| AC8 | SR42–SR54, SR62 | C5 |
| AC9 | SR20–SR23 | C2 |
| AC10 | SR17–SR20, SR22, SR23, SR76 | C1, C2 |
| AC11 | SR8, SR25, SR30, SR62, SR74, SR75 | C1, C8 |
| AC12 | SR3, SR11, SR27, SR31–SR41 | C3 |
| AC13 | SR43, SR52, SR57, SR65–SR73 | C6 |

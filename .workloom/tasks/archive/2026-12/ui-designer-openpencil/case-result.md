---
version: 1
task: tasks/12-03-ui-designer-openpencil
codeBaseline: workloom/12-03-ui-designer-openpencil @ .workloom/.runtime/worktrees/12-03-ui-designer-openpencil（base main，HEAD 2979daf）; codeFingerprint=5640a47a5aa17dc8deb27d0d3a17d70f49f39ca9af48bae7e6ec47ef55c61a8a
checkSession: 7ae9c542-3ce8-4857-8135-2d77baf9221b
status: passed
startedAt: 2026-12-04T16:21:05+08:00
completedAt: 2026-12-04T17:25:00+08:00
---

# CASE Result: 引入 UI Designer 与本地 OpenPencil 设计流程

## Summary

- Static review: `76/76`
- Runtime cases: `7/8; blocked: 0`
- Coverage: `generated`
- Standard verification: `passed`

## Static Review Results

### SR1 六角色枚举与展示名

- Status: `passed`
- Evidence: `packages/core/src/dispatch/executor-roles.ts:22-29`（六值含 UI_DESIGNER）、`:56-63`（ROLE_LABELS 六名）、`:51-53`（isExecutorRole）、`:66-72`（LEGACY_KIND_TO_ROLE 五值不变）
- Findings: `none`

### SR2 ui-designer 本机片段映射

- Status: `passed`
- Evidence: `packages/core/src/injection/local-prompts.ts:36-45`（LOCAL_FRAGMENT_TARGETS 含 ui-designer）、`:63-74`（TARGET_BY_FILE 含 ui-designer.md，旧文件名兼容映射不变）
- Findings: `none`

### SR3 工具面单源与角色清单文本

- Status: `passed`
- Evidence: `packages/core/src/injection/surface.ts:43`（TOOL_NAMES.design）、`:70`（描述列举六角色）、`:107`（snippet）、`:174`（role 参数描述）；NATIVE_TOOLS 不含设计工具见 SR36 证据
- Findings: `none`

### SR4 会话上下文角色清单

- Status: `passed`
- Evidence: `packages/core/src/injection/session-context.ts:470-473`（经 Object.values(EXECUTOR_ROLES) 动态列举六角色，单源无硬编码清单）
- Findings: `none`

### SR5 迁移脚本接受 ui-designer

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-migrate-to-sop/scripts/migrate-config.mjs:155-175`（isExecutorRole 六值直收、旧键改名、未知键报错列六角色；不自动新增键）
- Findings: `none`

### SR6 角色枚举测试

- Status: `passed`
- Evidence: `packages/core/test/executor-roles.test.ts:36-43`（六键值域钉住）、`:104-111`（六显示名）；C3 测试运行 60/60 通过
- Findings: `none`

### SR7 本机片段测试

- Status: `passed`
- Evidence: `packages/core/test/local-prompts.test.ts:116`（合法文件清单含 ui-designer.md）、`:204`（未知 target 报错）、`:208-217`（ui-designer 片段映射与排序）
- Findings: `none`

### SR8 会话上下文测试

- Status: `passed`
- Evidence: `packages/core/test/session-context.test.ts:643`（六角色循环断言）
- Findings: `none`

### SR9 任务记录测试

- Status: `passed`
- Evidence: `packages/core/test/task-store.test.ts:160-175`（design.jsonl seed 落盘、TaskRecord 无 design 字段快照不变）；三类凭据 designRevision 盖章断言实际位于 `packages/core/test/design-lifecycle.test.ts:97-114`（SR62 覆盖）
- Findings: `case.md SR9 check 2 的归属文件偏差：凭据断言在 design-lifecycle.test.ts 而非本文件，行为已验证`

### SR10 迁移测试

- Status: `passed`
- Evidence: `packages/core/test/migrate-to-sop.test.ts:180-201`（报错列六角色、旧配置不自动新增 ui-designer 键）
- Findings: `none`

### SR11 DSH 派发测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/executor.test.ts:915`（六角色 label）、`:3761-3800`（ui-designer 基集无 bash、ROLE_NATIVE_TOOLS/ROLE_DEFAULT_INCLUDES/assertRequiredTools）、`:3861`（冷恢复）；C3 运行 136/136 通过
- Findings: `none`

### SR12 存储文件名与凭据字段

- Status: `passed`
- Evidence: `packages/core/src/task/storage/records.ts:43`（designLog: design.jsonl）、`:119,136,150`（三类凭据可选 designRevision）；TaskRecord 无 design 字段（SR9 证据）
- Findings: `none`

### SR13 新任务 design.jsonl seed

- Status: `passed`
- Evidence: `packages/core/src/task/storage/create.ts:230-236`（LOG_SEEDS.design）、`:446-448`（三份日志 seed 落盘）
- Findings: `none`

### SR14 设计 manifest 模型

- Status: `passed`
- Evidence: `packages/core/src/task/design/model.ts:27-36`（DESIGN_ACTIONS 五动作）、`:118-125`（不可变快照路径）、`:192-195`（provider/kind/revision/ownerSession 字段）
- Findings: `none`

### SR15 草稿解析与确认就绪校验

- Status: `passed`
- Evidence: `packages/core/src/task/design/prd.ts:85`（collectDraftIssues）、`:112-127`（collectConfirmationIssues 与 parseConfirmationRevision 正整数）；C3 探针四模式解析正确、无小节报 DESIGN_MODE_MISSING
- Findings: `none`

### SR16 设计模型测试

- Status: `passed`
- Evidence: `packages/core/test/design-model.test.ts:25-120`（草稿无 revision、三模式、重复/非法字段、seed、确认态正整数、manifest 常量）；C3 测试运行通过
- Findings: `none`

### SR17 core 依赖声明

- Status: `passed`
- Evidence: `packages/core/package.json:36`（"@open-pencil/core": "0.17.0" 精确版本，dependencies 仅它与 yaml）
- Findings: `none`

### SR18 锁文件固定

- Status: `passed`
- Evidence: `pnpm-lock.yaml:437-492`（canvaskit/core/design-jsx/dom-css/drawio/emit/fig/html-engine/kiwi/mermaid/pen/scene-graph/std 全部 0.17.0）
- Findings: `none`

### SR19 OpenPencil 引擎封装

- Status: `passed`
- Evidence: `packages/core/src/task/design/openpencil-engine.ts:24-32,187-195`（动态 import 子路径）、OpenPencilEngine 接口（configureFonts/createGraph/renderJSX/applyLayout/writeFig/readFig/exportPng/exportTokens/prepareFonts，exportPng 按次创建释放 renderer）；C1 从 dist 端到端出 PNG（case-evidence/c1-wasm.log）
- Findings: `none`

### SR20 离线字体与覆盖检查

- Status: `passed`
- Evidence: `packages/core/src/task/design/openpencil-fonts.ts:80-96`（关在线提供方、host catalog/loader）、`:117-119`（collectGraphFontRequirements + 默认 missingGraphFontScripts，注释禁用 strict）
- Findings: `none`
### SR21 设计错误分类

- Status: `passed`
- Evidence: `packages/core/src/task/design/errors.ts:12-28`（八类稳定错误码）、`:67-72`（SDK 错误映射表）；C2 测试 ok 4（缺字体族/JSX 未支持属性/空导出目标不静默通过）
- Findings: `none`

### SR22 固定样例资产

- Status: `passed`
- Evidence: `packages/core/test/fixtures/design/`（WF-Fixture-Sans.ttf 19,284 字节、OFL、fixture-chars.txt、验证脚本随仓提交）；C2 测试 ok 1（资产钉住）、ok 2（两尺寸/COMPONENT/INSTANCE/空状态/中英混排）
- Findings: `none`

### SR23 OpenPencil 引擎测试

- Status: `passed`
- Evidence: `packages/core/test/design-openpencil.test.ts:25-43`（fetch/http/https hook）、`:61`（net 空断言）；C2 Node 22 运行 14/14 通过、网络计数 0、PATH 无 openpencil
- Findings: `none`

### SR24 manifest 单指针提交

- Status: `passed`
- Evidence: `packages/core/src/task/design/manifest.ts:51-77`（validateManifest 字段校验）、`:90-91`（writeFileAtomic 单原子提交点）、`:85-99`（复审轮新增 readStableViewsPresent：design.md+快照 manifest+editable 的 ui.fig 单一判定，reference 允许无 ui.fig，guards 与 doc-review 共用）；task.json 不复制 revision（SR9 证据）
- Findings: `none`

### SR25 不可变快照与写队列

- Status: `passed`
- Evidence: `packages/core/src/task/design/store.ts:96-108`（withTaskLock 首 await 前同步入队）、`:163-197`（staging→rename→原子指针→物化）、`:33-35`（崩溃/物化故障 hook）；C4 探针并发/崩溃/恢复全过
- Findings: `none`

### SR26 五种设计动作编排

- Status: `passed`
- Evidence: `packages/core/src/task/design/service.ts:296`（resolveRevision）、`:309-321`（authoring 读取+create 写 ownerSession）、`:352`（revise 保持 ownerSession）、`:406-411`（required adopt 保留/existing 置 null）；C2 ok 10/11/12、C4 探针回环
- Findings: `none`

### SR27 baseRevision 规则与服务错误

- Status: `passed`
- Evidence: `packages/core/src/task/design/policy.ts:5-9`（create=0/revise/export=当前/adopt 0 或当前/inspect 可选）、`:14-31`（稳定错误码）、resolveRevision 实现；C2 测试 ok 10
- Findings: `case.md SR27 check 1 的 R19 权限表实际位于 design-caller.ts:91-96,183-198（SR33 覆盖）；本文件实现 baseRevision 规则，均验证通过`

### SR28 设计会话链

- Status: `passed`
- Evidence: `packages/core/src/task/design/session.ts:40-55`（sessionChainReaches 沿 fallbackOf 链）、`:66`（assertReviseSession）；C2 测试 ok 11（create 写 ownerSession、revise 需同 childId 或链）
- Findings: `none`

### SR29 设计服务测试

- Status: `passed`
- Evidence: `packages/core/test/design-service.test.ts`（并发/崩溃/物化恢复/baseRevision/adopt/会话链/reference/inspect 只读，C2 运行 ok 6-14 全过）
- Findings: `none`

### SR30 崩溃子进程夹具

- Status: `passed`
- Evidence: `packages/core/test/fixtures/design/store-crash-child.mjs:22-24`（afterSnapshotRename hook 处 process.exit(7)）；C4 探针 childExit=7、inspect 仍 rev3、孤儿快照完整
- Findings: `none`

### SR31 core 包入口导出

- Status: `passed`
- Evidence: `packages/core/src/index.ts:484-558`（design 子包值/类型分组导出：model/policy/errors/manifest/store/prd/session/service/engine/fonts）
- Findings: `none`

### SR32 workloom_design 工具注册

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/tooling/design.ts:81-117`（五 action 条件 schema：create const 0、revise/export minimum 1、adopt minimum 0、inspect 可选，additionalProperties:false）、`:61-74,138`（有界投影，无全图/base64）；C3 design.test ok（输出面）
- Findings: `none`

### SR33 调用者身份解析

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/tooling/design-caller.ts:91-96`（ALLOWED 权限表与 R19 逐格一致）、`:100-105`（ALLOWED_STAGES）、`:133-166`（主会话 depth=0/executor dispatch-scan 反查、未识别 fail closed）、`:183-198`（action/阶段校验）；C3 探针矩阵九格全对
- Findings: `none`

### SR34 插件入口接线

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/plugin.ts:51`（import registerDesignTools）、`:123`（注册）；plugin 测试通过（C1 pnpm -r test）
- Findings: `none`

### SR35 DSH 设计工具测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/design.test.ts:78`（25 格权限矩阵）、`:105,117,135,153`（未知身份/跨任务/阶段/冷恢复）、`:164`（adopt 后原 owner 可 revise）、`:205`（输出面）；C3 运行通过
- Findings: `none`

### SR36 工具面单源测试

- Status: `passed`
- Evidence: `packages/core/test/surface.test.ts:58-62`（TOOL_NAMES.design 登记、描述/snippet/参数键集）；`packages/dsh-workloom/test/design.test.ts:74`（不进 NATIVE_TOOLS）
- Findings: `none`

### SR37 角色工具面过滤

- Status: `passed`
- Evidence: `packages/core/src/dispatch/executor-tools.ts:40-71`（buildAllowList 收 role/designMode/roleNativeTools/roleDefaultIncludes/designToolName，frontend/checker 仅设计任务补设计工具）；NATIVE_TOOLS 15 名不变（executor.test.ts:3785 钉住）
- Findings: `case.md 与 plan 称 buildAllowFilter，core 机制层实际名 buildAllowList；dsh 侧包装为 buildAllowFilter（executor-dispatch.ts:99），语义一致`

### SR38 派发默认工具策略

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/dispatch/executor-dispatch.ts:51-57`（ROLE_NATIVE_TOOLS/ROLE_DEFAULT_INCLUDES）、`:117-119`（needsDesignTool 条件补入）、`:137-155`（assertRequiredTools 仅设计场景 fail loud）；C3 探针工具面无 bash 含设计工具
- Findings: `none`

### SR39 派发调用点

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/dispatch/executor.ts:330-331`（buildAllowFilter 传 role/designMode + assertRequiredTools）；C3 executor.test 136/136 通过
- Findings: `none`

### SR40 写入守卫允许域

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/dispatch/executor-guard.ts:174-187`（UI Designer write/edit 限派发任务 design/authoring/，缺 file_path 或越界拒绝）、`:102-113`（冷重启按 dispatches 懒重建）；executor.test 直改 stable/versions/manifest 拒绝断言通过
- Findings: `none`

### SR41 工具过滤测试

- Status: `passed`
- Evidence: `packages/core/test/executor-tools.test.ts:145-175`（ui-designer 无 bash、design tool 条件 includes、旧五角色快照不变）；C3 运行通过
- Findings: `none`

### SR42 设计上下文注入

- Status: `passed`
- Evidence: `packages/core/src/injection/prompt-compose.ts:70-71`（design.jsonl 只映射 ui-designer）、`:161,278`（UI Designer 必读 PRD+design.jsonl）、`:227`（evaluateGuard design-version-ready）、`:296`（frontend/checker 同版基线段）；C5 探针注入含指针与 revision、无全图/base64
- Findings: `none`

### SR43 模板副本就绪守卫

- Status: `passed`
- Evidence: `packages/core/src/injection/prompt-sections.ts:108-121`（assertCaseTemplatesReady 对缺失/过期 fail loud 并提示 workloom init）；C6 探针 v1 副本拒绝→init 刷新→放行
- Findings: `none`

### SR44 六角色纪律段

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/dispatch/discipline-text.ts:128-134`（UI Designer authoring 纪律）、`:140`（runner 选择与人工证据复核）、`:208`（ui-designer 条目）；discipline-text.test 32/32 通过
- Findings: `none`

### SR45 工作流契约资源

- Status: `passed`
- Evidence: `packages/core/resources/workflow/workflow.md:38`（mode 声明+稳定后派发+合并确认）、`:82,89,97`（按稿实现/screen 覆盖+runner 理由/同版验收+人工复核）；diff vs main 无 front-matter 与标题改动（version 25 不变、步骤集合不变）；全英文
- Findings: `none`
### SR46 alignment 技能主文档

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-alignment/SKILL.md:21`（UI 节点声明 required/existing/none）、`:9,84`（合并确认与 autonomy 语义）；全英文
- Findings: `none`

### SR47 UI 适用性参考

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-alignment/references/ui-design.md:21`（Mode/Source/Reason 声明、不从标题推断）、`:23`（稳定后派发+合并确认）；全英文
- Findings: `none`

### SR48 PLAN 编写参考

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-alignment/references/plan-authoring.md:14`（Design revision: N 由主会话按工具结果填写、UI Designer 不写 PRD/PLAN）；全英文
- Findings: `none`

### SR49 OpenPencil 技能

- Status: `passed`
- Evidence: `packages/core/resources/skills/workloom-openpencil/SKILL.md:1-20`（write boundary 仅 authoring、五 action 提交输入、stable views 工具物化）；全英文；skills.test 通过
- Findings: `none`

### SR50 资源清单登记

- Status: `passed`
- Evidence: `packages/core/src/resources-manifest.ts:57`（skills/workloom-openpencil/SKILL.md 登记）
- Findings: `none`

### SR51 prompt 组装测试

- Status: `passed`
- Evidence: `packages/core/test/prompt-compose.test.ts:1061-1071`（design.jsonl 只映射 ui-designer）、`:1077-1088`（首次派发豁免 plan 指针）、`:1101-1120`（revision 注入；复审轮补 versions/3 快照夹具与稳定视图判定对齐）；C5 运行 81/81 通过
- Findings: `none`

### SR52 契约资产测试

- Status: `passed`
- Evidence: `packages/core/test/contract-asset.test.ts:1095-1120`（CASE 模板资产覆盖 CASE_STRUCTURE 全部章节/字段/状态值，含 v2）；C5/C6 运行通过
- Findings: `none`

### SR53 纪律文本测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/discipline-text.test.ts:23,29`（六角色）、`:241-245`（ui-designer 纪律段关键句）
- Findings: `none`

### SR54 技能清单测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/skills.test.ts:153-161`（清单含 workloom-openpencil）、`:255-261`（资产可解析且写明边界）
- Findings: `none`

### SR55 凭据读写归一

- Status: `passed`
- Evidence: `packages/core/src/task/storage/read-write.ts:132-143`（normalizeTaskRecord 展开透传，旧记录缺 designRevision 读回语义不变；无清空凭据写口）
- Findings: `none`

### SR56 确认盖章

- Status: `passed`
- Evidence: `packages/core/src/task/state/confirm.ts:34`（withDesignRevision 追加摘要）、`:96-99,188-191`（凭据落 designRevision）；doc-review.ts:339-340,380-381（从当前 manifest 读 revision 盖章）；C4 探针回环盖章通过
- Findings: `none`

### SR57 文档评审就绪校验

- Status: `passed`
- Evidence: `packages/core/src/task/doc-review.ts:417-447`（collectDesignConfirmationBlockers：无小节/none 零行为、草稿 issue 直出、required/existing 叠加 collectConfirmationIssues）、`:432-439`（collectPrdBlockers=结构+设计确认态，review 与 confirm 共用）、`:300-305`（reviewAlign 接入）、`:335`（confirmPrdAlign 同一 blocker 集）、`:421-428`（reviewCase 传 designMode/manifestRevision）；P0 探针：required/existing 无 manifest 时 readyToConfirm=false、confirm 拒绝（case-evidence/p0-closure.log）
- Findings: `none`

### SR58 check 写口与版本比对

- Status: `passed`
- Evidence: `packages/core/src/task/task-ops.ts:568-573`（checkTask 从 manifest 盖章 designRevision 并追加摘要版本）；case-outcome 不可 force 为既有语义（task-ops.ts 既有硬门禁）
- Findings: `none`

### SR59 设计版本硬守卫

- Status: `passed`
- Evidence: `packages/core/src/task/state/guards.ts:271-293`（复审轮修复：manifest===null 时读 PRD 草稿，required/existing 拒绝、none/无小节/非设计放行；稳定视图经共享 readStableViewsPresent 判定）、`:323`（注册）、`:331-338`（FORCEABLE_GUARD_GATES 不含该键=硬守卫）、transitions.ts:65,68-73（挂 start 与 archive 边）；P0 探针：无 manifest 的 required 任务守卫拒绝（`design manifest is missing for design mode "required"`）、一致凭据放行、旧凭据拒绝、force 拒绝
- Findings: `none`

### SR60 迁移表与硬守卫键

- Status: `passed`
- Evidence: `packages/core/src/task/state/tracks.ts:31-38`（PLAN_REVIEW_EDGES 含 CLEAN→REVISING 新边）、transitions.ts:30,65（守卫键与 start 边挂载）；`clean→revising` 由 design-lifecycle.test.ts:142 钉住；三模式主线迁移表 diff 无其他改动
- Findings: `none`

### SR61 planReview 轨道回环

- Status: `passed`
- Evidence: `packages/core/src/task/state/tracks.ts:30-38`（revising→reviewing 回环与 clean→revising 均在合法边表）、`:83-102`（revising 轮数只记录不判定）；C4 探针 revise 后 phase 自动 clean→revising
- Findings: `none`

### SR62 设计生命周期测试

- Status: `passed`
- Evidence: `packages/core/test/design-lifecycle.test.ts:85,97,116,140,157,178`（两阶段分离/盖章/旧凭据+force 拒绝/PLAN 返工/派发硬校验/归档 inspect）；复审轮新增三个 P0 用例（required/existing 无 manifest 三路径拒绝、none 与无小节零变化、完整 manifest 一致放行）全绿；C4 运行 221/221 通过
- Findings: `none`

### SR63 状态机测试

- Status: `passed`
- Evidence: `packages/core/test/state-machine.test.ts:120,362-368,640-645`（planReview 相位与 revising 轮数断言，diff vs main 无放宽）；clean→revising 边与新守卫键断言实际位于 design-lifecycle.test.ts:116,142（SR62 覆盖）
- Findings: `case.md SR63 check 1 的归属文件偏差：本文件 diff 为空，新增断言在 design-lifecycle.test.ts，行为已验证`

### SR64 任务操作测试

- Status: `passed`
- Evidence: `packages/core/test/task-ops.test.ts`（align review/case review/既有门禁断言 diff 无放宽）；confirm/check 盖章与 force 拒绝断言实际位于 design-lifecycle.test.ts:97-139（SR62 覆盖）
- Findings: `case.md SR64 的归属文件偏差：本文件 diff 为空，盖章与 force 断言在 design-lifecycle.test.ts，行为已验证`

### SR65 CASE v2 模板

- Status: `passed`
- Evidence: `packages/core/resources/templates/case.md:2`（version: 2）、`:15`（## Design Baseline）、`:55-59`（Design screens/Runner/Selection reason/Target/Environment）；全英文；case-templates.test:29-34 钉住
- Findings: `none`

### SR66 CASE RESULT v2 模板

- Status: `passed`
- Evidence: `packages/core/resources/templates/case-result.md:2,6`（version: 2、designRevision front-matter）、`:34-40`（Design verification/Actual command/Exit code/Run report）；全英文；case-templates.test:40 钉住
- Findings: `none`

### SR67 CASE 结构解析

- Status: `passed`
- Evidence: `packages/core/src/task/case-structure.ts:56-58`（designMode/manifestRevision 选项）、`:390-408`（v1/v2 按 meta.version 解析、设计任务拒 v1、Design Baseline revision 一致性）；case.test:1173（v1 非设计通过/v1 设计拒绝）通过
- Findings: `none`

### SR68 CASE 结果门禁

- Status: `passed`
- Evidence: `packages/core/src/task/case-gates.ts:352-374`（RESULT designRevision 与 manifest/CASE/PRD/check 凭据一致、v2 字段集）、`:148`（case-evidence/coverage 路径限定）、`:388`（Run report 证据）；case.test:1190（revision 不一致/坏证据/blocked 拒绝）通过
- Findings: `none`

### SR69 init 模板刷新

- Status: `passed`
- Evidence: `packages/dsh-workloom/src/tooling/commands.ts:28,141`（init 调 ensureCaseTemplates 内容比对刷新）；C6 探针 v1 副本→init→v2→就绪守卫放行
- Findings: `none`

### SR70 core CASE 测试

- Status: `passed`
- Evidence: `packages/core/test/case.test.ts:438`（blocked 硬门禁）、`:1173`（v1 非设计通过/v1 设计拒绝）、`:1179`（v2 四平台结构夹具+缺 Runner/reason/environment 稳定 issue）、`:1190`（v2 RESULT 坏证据/blocked 拒绝）；C6 运行通过
- Findings: `none`

### SR71 模板副本测试

- Status: `passed`
- Evidence: `packages/core/test/case-templates.test.ts:26-150`（loader、缺失新建、一致跳过、不一致原子刷新、单文件补缺失、无 .workloom 报错）
- Findings: `none`

### SR72 DSH CASE 工具测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/case.test.ts:38,59`（schema 只留 review、review 投影无哈希字段）；v2 review 投影与版本映射断言实际位于 core case.test.ts:1173-1190（SR70 覆盖）
- Findings: `case.md SR72 的归属文件偏差：本文件 diff 为空，v2 断言在 core case.test.ts，行为已验证`

### SR73 DSH CASE 派发测试

- Status: `passed`
- Evidence: `packages/dsh-workloom/test/case-executor.test.ts:62-63`（模板指针行注入）、`:83-87`（副本缺失拒绝派发并提示 rerun workloom init）
- Findings: `none`

### SR74 中文 README

- Status: `passed`
- Evidence: `README.md:110,133,147`（六角色与 ui-designer 出场点）、`:249`（1.1 合并确认）、`:275`（两道确认+designRevision 盖章+force 不绕过）、`:329-331`（authoring/物化/adopt 与 CASE v2 init 刷新）；全中文；无五角色/第三确认/强制浏览器/CLI 运行时表述
- Findings: `none`

### SR75 英文 README

- Status: `passed`
- Evidence: `README.en.md:110,249,275,328-334`（与中文版逐条对应，含 AC4 人工 adopt 步骤边界）；全英文；C1 git diff --check 无空白问题（lint/build 全绿）
- Findings: `none`

### SR76 固定样例说明

- Status: `passed`
- Evidence: `packages/core/test/fixtures/design/README.md:7-8`（WF 字体来源/OFL/改名）、`:14`（0.17.0+公开 registry/whaticon 缺包）、`:16-21`（Node 22 复跑命令）
- Findings: `none`
## Runtime Results

### C1 标准验证与 dist 同步

- Status: `passed`
- Executed at: `2026-12-04T17:20:00+08:00`
- Actions:
  1. `$WT` 根依次运行 `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build`、`pnpm -r test`，各命令退出码均为 0（core 847 pass/0 fail，dsh-workloom 232 pass/0 fail）。
  2. 记录两包 dist 共 293 个文件 SHA-256，重跑 `pnpm -r build` 后重新计算并比对完全一致；`git status --short -- packages/core/dist packages/dsh-workloom/dist` 无输出。
  3. `node --test test/dist-dts.test.ts` 通过；从 core dist 动态导入设计引擎并用本地子集字体端到端渲染出 PNG（2346 字节、magic 137,80,78,71），`@open-pencil/core/io` 等子路径可解析。
- Observed: 四条标准验证命令 exit 0；第二次构建零差异；dist 与 src 同步且无未提交差异；dist 可解析 SDK 子路径并驱动包内 CanvasKit WASM 出图。附带证据：dist 字体覆盖门对子集外字符（探针）抛 FONT_NOT_COVERED，对子集内字符（设计）放行。
- Evidence:
  - `case-evidence/c1-lint.log`
  - `case-evidence/c1-typecheck.log`
  - `case-evidence/c1-build.log`
  - `case-evidence/c1-test.log`
  - `case-evidence/c1-dist-sync.log`
  - `case-evidence/c1-wasm.log`
- Findings: `none`

### C2 Node 22 固定样例复跑与离线证据

- Status: `passed`
- Executed at: `2026-12-04T16:56:00+08:00`
- Actions:
  1. `mise exec node@22 -- node --test test/design-openpencil.test.ts test/design-service.test.ts`（Node v22.23.5）。
  2. Node 22 PATH 下 `command -v openpencil`。
  3. 核对测试内网络 hook 与缺字负样本断言。
- Observed: 14/14 通过、exit 0：中英文、1440×900 与 390×844、COMPONENT/INSTANCE（componentId 指回）、空状态、tokens、节点 id 往返、缺字负样本由默认 missingGraphFontScripts 检出（strict 不启用）；`command -v openpencil` 退出码 1；测试在引擎加载前 hook fetch/http/https 并断言 net 为空（design-openpencil.test.ts:25-43,61），本次运行通过即零网络请求。
- Evidence:
  - `case-evidence/c2-node22-fixture.log`
- Findings: `none`

### C3 角色派发与设计授权端到端

- Status: `passed`
- Executed at: `2026-12-04T16:57:00+08:00`
- Actions:
  1. `node --test test/executor-roles.test.ts test/executor-tools.test.ts test/design-model.test.ts test/surface.test.ts`（core，60/60）。
  2. `node --test test/executor.test.ts test/design.test.ts`（dsh-workloom，136/136）。
  3. 运行 probes/c3-dispatch-authz.mjs：四模式草稿解析、角色×action 矩阵抽查、UI Designer 工具面检查。
- Observed: required（source 缺省 design/ui.fig）/existing/none 草稿解析正确；无 UI Design 小节报 DESIGN_MODE_MISSING（不从标题推断）。矩阵：ui-designer create 允许、frontend create 拒绝、checker revise 拒绝、main adopt 允许、main create 拒绝、researcher inspect 拒绝、未识别身份 DESIGN_UNKNOWN_IDENTITY、跨任务 DESIGN_CROSS_TASK、错误阶段 DESIGN_STAGE_REJECTED。UI Designer 工具面无 bash、含 workloom_design；旧五角色非设计 toolsAllow 与基线一致（executor.test 钉住）。
- Evidence:
  - `case-evidence/c3-tests.log`
  - `case-evidence/c3-probe.log`
  - `case-evidence/probes/c3-dispatch-authz.mjs`
- Findings: `none`

### C4 设计版本生命周期端到端

- Status: `passed`
- Executed at: `2026-12-04T16:58:00+08:00`
- Actions:
  1. `node --test test/design-lifecycle.test.ts test/design-service.test.ts test/task-ops.test.ts test/state-machine.test.ts test/task-store.test.ts test/prompt-compose.test.ts`（221/221，含三个新 P0 用例）。
  2. 运行 probes/c4-lifecycle.mjs：create(rev1)→confirm 盖章→revise(rev2)→旧凭据守卫与 force migrate 拒绝→自动 clean→revising→重新盖章放行；纯 export 不增版并恢复 design.md；并发 revise 只一成功；崩溃夹具 exit 7 后 inspect 仍 rev3、孤儿快照完整可清理；删 design.md 后 start 守卫拒绝、export 恢复。
  3. 同探针模拟四类失败：产物不完整（删 stable view）start 拒绝；引擎/字体/渲染失败（无 manifest）时调 review/confirm/start；builder 首次抛错后重试成功；PRD 改 none 后草稿解析通过、无 manifest 时守卫放行。
  4. 运行 probes/p0-closure.mjs 独立复核 P0 关闭：required/existing 无 manifest、完整 manifest 一致、none、无小节、旧凭据五场景。
- Observed: 回环、export、并发、崩溃恢复、重试与改 none 路径全部符合预期；四类失败均明确阻止——产物不完整由 stable views 守卫拒绝，设计缺失（引擎/字体/渲染失败的共同结果）时 review readyToConfirm=false（`no design manifest exists to confirm`）、confirm 拒绝、start 守卫拒绝（`design manifest is missing for design mode "required"`）；完整 manifest 且版本一致时三路径放行；none 与无 UI Design 小节零变化；旧凭据与 force 仍全拒。
- Evidence:
  - `case-evidence/c4-tests.log`
  - `case-evidence/c4-probe.log`
  - `case-evidence/p0-closure.log`
  - `case-evidence/probes/c4-lifecycle.mjs`
  - `case-evidence/probes/p0-closure.mjs`
- Findings: `none`

### C5 frontend 与 checker 同版本交接

- Status: `passed`
- Executed at: `2026-12-04T16:59:00+08:00`
- Actions:
  1. `node --test test/prompt-compose.test.ts test/contract-asset.test.ts`（core 81/81）与 `node --test test/discipline-text.test.ts test/skills.test.ts`（dsh 32/32）。
  2. 运行 probes/c5-handoff.mjs：manifest rev2、凭据 rev1 时分别调 frontend 新派发/reinject/checker execution/checker 增量续接；重新盖章后重试；检查注入文本。
- Observed: 凭据落后时四条派发路径全部拒绝（design version gate failed）；重新盖章到 rev2 后 frontend 派发放行；注入文本含 design/manifest.json 与 design.md 指针、提及 revision 2，不含 .fig 字节、base64 或场景树转储。
- Evidence:
  - `case-evidence/c5-tests.log`
  - `case-evidence/c5-probe.log`
  - `case-evidence/probes/c5-handoff.mjs`
- Findings: `none`

### C6 CASE v2 模板与跨平台证据结构

- Status: `passed`
- Executed at: `2026-12-04T17:00:00+08:00`
- Actions:
  1. `node --test test/case.test.ts test/case-templates.test.ts test/contract-asset.test.ts`（core 89/89）与 `node --test test/case.test.ts test/case-executor.test.ts`（dsh 4/4）。
  2. 运行探针：项目内置 v1 模板副本时就绪守卫拒绝并提示 init；ensureCaseTemplates 内容比对刷新两份副本为 v2；守卫随后放行。
- Observed: 测试覆盖 v1 非设计通过、v1 设计拒绝、v2 四平台（网页/APP/小程序/桌面）结构夹具（runner 开放字符串+理由/目标/环境/命令/退出码/case-evidence）、RESULT revision 不一致/坏证据/blocked 拒绝、副本过期拒绝派发；探针确认 v1 副本→init→v2→可派发连续路径。
- Evidence:
  - `case-evidence/c6-tests.log`
  - `case-evidence/c6-probe.log`
- Findings: `none`

### C7 人工：OpenPencil 桌面编辑与主会话 adopt

- Status: `passed`
- Executed at: `2026-12-04T17:15:00+08:00`
- Actions:
  1. 用户用 OpenPencil 桌面应用打开 SDK 生成的 `desktop-verify/ui.fig`，把 Badge 文本「待编辑」改为「已编辑」并保存（保存路径受桌面 fs scope 限制，改存 `~/Desktop/openpencil-verify/ui.fig`）；证据：open-edit-save.webp 截图与 readback.md。
  2. 主会话用 SDK 读回桌面保存的 .fig，确认 BadgeText 为「状态 Status: 已编辑」（readback.md）。
  3. Checker 运行 probes/c7-adopt.mjs：临时任务中经 core createDesignService 连续 adopt——编辑前版本（baseRevision=0→rev1）、编辑后版本（baseRevision=1→rev2），注入真实引擎 builder 从被 adopt 的 .fig 重渲染派生物；inspect 读回校验 BadgeText。
- Observed: adopt 机制全部符合预期——rev1/rev2 递增、manifest revision 同步、stable views 的 ui.fig 与对应源字节一致、rev1 快照不可变保留、previews 重渲染（4658 字节）；inspect 读回 rev2 BadgeText=「状态 Status: 已编辑」、rev1=「状态 Status: 待编辑」。代用说明：当前运行插件为旧版（无 workloom_design 工具），adopt 经工具内部同一 core createDesignService 驱动，工具授权矩阵已由 C3 覆盖；生产工具路径的字体供给缺口另见 Open issues 的 P0。
- Evidence:
  - `case-evidence/c7-desktop-adopt/open-edit-save.webp`
  - `case-evidence/c7-desktop-adopt/readback.md`
  - `case-evidence/c7-desktop-adopt/ui.edited.fig`
  - `case-evidence/c7-adopt.log`
  - `case-evidence/probes/c7-adopt.mjs`
- Findings: `none`

### C8 归档后设计可用性

- Status: `passed`
- Executed at: `2026-12-04T17:22:00+08:00`
- Actions:
  1. `node --test --test-name-pattern='归档' test/design-lifecycle.test.ts`（1/1 通过）。
  2. 在 `/tmp/wl-c8` 建临时仓库：adopt 真实 `.fig`（编辑前版本，保证归档文件可被桌面打开）建设计（rev1），moveTaskToArchive 整体归档，从归档路径 service.inspect 读取 manifest 并逐条校验路径引用。
  3. 桌面打开部分等待用户配合（归档 .fig 绝对路径见 Observed，仓库保留不清理）。
- Observed: 自动部分通过——归档后 inspect 返回 rev1，`design/manifest.json`、paths.fig/designDoc/previews/tokens/assets/snapshot 及快照内 manifest 共 8 项引用全部有效（allValid=true）。归档 .fig 绝对路径：`/tmp/wl-c8/.workloom/tasks/archive/2026-12/12-04-c8-archive-desktop-verify/design/ui.fig`（92,438 字节，真实 .fig）。人工部分已完成：用户用 OpenPencil 桌面应用打开该归档 .fig，正常打开且页面与文本完整（标题、正文、Badge 与图层齐全），证据 archive-open.webp 与 open.md。
- Evidence:
  - `case-evidence/c8-archive.log`
  - `case-evidence/c8-probe.log`
  - `case-evidence/c8-archive-desktop/archive-open.webp`
  - `case-evidence/c8-archive-desktop/open.md`
- Findings: `none`

## Coverage

- Status: `generated`
- Tool: `Node 内置覆盖率（node --test --experimental-test-coverage --test-reporter=lcov，Node v26.13.1，type stripping 直跑 TS）；仓库 .workloom/config.json 未配置 coverage 字段，按内置 typescript 默认 lcov 与 threshold 90（严格大于）`
- Command: `按 CASE 聚合命令：两包分别 node --experimental-test-coverage --test-reporter=lcov 输出 lcov-core.info 与 lcov-dsh-workloom.info，再经 packages/core/resources/scripts/task-diff-coverage.mjs（main...HEAD merge-base）计算交集`
- Overall lines: `3157/3417 (92.4%)`
- Raw reports:
  - `coverage/lcov-core.info`
  - `coverage/lcov-dsh-workloom.info`
  - `coverage/changed-lines.json`
  - `coverage/diff-coverage.json`

### Changed Files

| File | Changed lines covered/Total | Line coverage | Uncovered changed lines | Details |
| --- | --- | --- | --- | --- |
| `packages/core/src/dispatch/executor-roles.ts` | `7/7` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/dispatch/executor-tools.ts` | `38/38` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/index.ts` | `112/112` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/injection/local-prompts.ts` | `5/5` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/injection/prompt-compose.ts` | `50/52` | 96.2% | 225-226 | `coverage/diff-coverage.json` |
| `packages/core/src/injection/prompt-sections.ts` | `41/43` | 95.3% | 229-230 | `coverage/diff-coverage.json` |
| `packages/core/src/injection/session-context.ts` | `1/1` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/injection/surface.ts` | `24/24` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/resources-manifest.ts` | `1/1` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/case-gates.ts` | `52/63` | 82.5% | 322, 324-325, 357-358, 382-383, 386-387, 395-396 | `coverage/diff-coverage.json` |
| `packages/core/src/task/case-structure.ts` | `30/35` | 85.7% | 392, 408-409, 411-412 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/errors.ts` | `90/91` | 98.9% | 90 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/manifest.ts` | `99/107` | 92.5% | 53-54, 58-59, 61-62, 64-65 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/model.ts` | `296/296` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/openpencil-engine.ts` | `369/411` | 89.8% | 199-200, 219-220, 232-233, 244-245, 254-255, 264-265, 278-279, 286-287, 294-295, 314-315, 327-328, 332-336, 345-346, 357-358, 373-374, 377-378, 394-398, 403-404 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/openpencil-fonts.ts` | `152/161` | 94.4% | 73-77, 101-102, 131-132 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/policy.ts` | `110/114` | 96.5% | 109-112 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/prd.ts` | `152/164` | 92.7% | 101, 129-133, 157-162 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/service.ts` | `388/462` | 84.0% | 151, 165-171, 225-271, 303-304, 307-308, 333-334, 337-338, 376-380, 394-395, 424-425, 437-438 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/session.ts` | `76/83` | 91.6% | 55-57, 72-73, 75-76 | `coverage/diff-coverage.json` |
| `packages/core/src/task/design/store.ts` | `211/235` | 89.8% | 77-83, 186-190, 197-200, 224-229, 234-235 | `coverage/diff-coverage.json` |
| `packages/core/src/task/doc-review.ts` | `53/55` | 96.4% | 430-431 | `coverage/diff-coverage.json` |
| `packages/core/src/task/state/confirm.ts` | `12/12` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/state/guards.ts` | `52/64` | 81.2% | 272-273, 288-289, 292-293, 295-296, 310-313 | `coverage/diff-coverage.json` |
| `packages/core/src/task/state/tracks.ts` | `3/3` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/state/transitions.ts` | `7/7` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/storage/create.ts` | `5/5` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/storage/records.ts` | `7/7` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/core/src/task/task-ops.ts` | `5/5` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/dispatch/discipline-text.ts` | `22/22` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/dispatch/executor-dispatch.ts` | `85/91` | 93.4% | 83-84, 156-159 | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/dispatch/executor-guard.ts` | `71/77` | 92.2% | 129-130, 184-185, 231-232 | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/dispatch/executor-injection.ts` | `3/3` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/dispatch/executor.ts` | `15/17` | 88.2% | 596-597 | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/plugin.ts` | `2/2` | 100.0% | — | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/tooling/design-caller.ts` | `182/206` | 88.3% | 113-114, 118-126, 136-148 | `coverage/diff-coverage.json` |
| `packages/dsh-workloom/src/tooling/design.ts` | `329/336` | 97.9% | 182-183, 185-186, 188-189, 237 | `coverage/diff-coverage.json` |

### Exclusions

| Path | Reason |
| --- | --- |
| `packages/core/dist/` | `tsc 构建产物，由对应 src 的 SR 与 C1 的 dist 同步检查覆盖` |
| `packages/dsh-workloom/dist/` | `tsc 构建产物，由对应 src 的 SR 与 C1 的 dist 同步检查覆盖` |
| `packages/core/test/` | `测试代码与固定样例资产，由自身断言与标准验证覆盖` |
| `packages/dsh-workloom/test/` | `测试代码，由自身断言与标准验证覆盖` |
| `packages/core/resources/` | `workflow/skill/模板/迁移与交集脚本等文本资产及 CLI 薄壳，由 SR 与契约、迁移测试覆盖` |

### Collection Failure

`none`

## Standard Verification

| Command | Exit code | Evidence |
| --- | --- | --- |
| `pnpm lint` | 0 | `case-evidence/c1-lint.log` |
| `pnpm -r typecheck` | 0 | `case-evidence/c1-typecheck.log` |
| `pnpm -r build` | 0 | `case-evidence/c1-build.log` |
| `pnpm -r test` | 0 | `case-evidence/c1-test.log` |
| `node --test test/dist-dts.test.ts` | 0 | `case-evidence/c1-dist-sync.log` |
| `mise exec node@22 -- node --test test/design-openpencil.test.ts test/design-service.test.ts` | 0 | `case-evidence/c2-node22-fixture.log` |

## Resolved Findings

- `packages/core/src/task/state/tracks.ts:102 [P2] planReview 非法边错误文案未列出本任务新增的 clean->revising 合法边 — fixed: 文案改从 PLAN_REVIEW_EDGES 单源派生并提交 dfae14f（src+dist 同 commit），state-machine 与 design-lifecycle 50 测试全绿`
- `packages/core/src/task/state/guards.ts:285 [P2] 缺 manifest 拒绝文案冠词错误（a existing） — fixed: 改按 design mode 表述并提交 9405a3e（src+dist 同 commit），53 个相关测试全绿`
- `packages/core/src/task/doc-review.ts:296 [P0] PRD review/confirm/start 不阻止设计缺失（AC5/R9/R11） — fixed: 开发者提交 3941a0e 接入 collectConfirmationIssues 与草稿感知守卫；Checker 以 probes/p0-closure.mjs 六场景复核关闭（case-evidence/p0-closure.log），SR57 与 C4 转为 passed`
- `packages/dsh-workloom/src/tooling/design.ts:251 [P0] 生产工具路径无字体供给（create/revise/adopt 抛 INVALID_REQUEST） — fixed: 2979daf 生产工厂从任务 design/authoring/fonts 与 design/assets/fonts 递归读取本地字体，缺字体 fail loud 报 FONT_MISSING；Checker 独立实证：无字体 create 报 FONT_MISSING、置字体后生产形态 executeDesignAction create 成功（case-evidence/prod-tool-font-gap.log），不经 mock 的生产工厂 create/adopt 测试通过`
- `packages/core/src/task/design/openpencil-engine.ts:303 [P1] getNode 投影 characters 读不存在属性导致 inspect 拿不到文本 — fixed: c86537f 投影改读 node.text 并保留 characters 兜底；Checker 独立实证 JSX 与 .fig 往返后中文文本均可读回（case-evidence/p1-getnode-verify.log）`
- `case.md SR9/SR27/SR63/SR64/SR72 [P2] 五处 Checks 的归属文件与设计轮计划口径一致但与实现落点不同（凭据断言、R19 权限表、clean→revising 与守卫断言、盖章/force 断言、v2 投影断言实际位于 design-lifecycle.test.ts 与 design-caller.ts，目标文件 diff 为空） — fixed: 各 SR 证据按真实位置记录且行为均有测试钉住；case.md 已经用户确认、hash 锁定，文本修订留待下次 CASE 修订`

## Open issues

- none

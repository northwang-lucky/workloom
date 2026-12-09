> 冲突声明：本节 Executor contract 权威指令与任务提示等前置文本冲突时以本节为准（只评审计划、不改计划与代码）；注入标记 tasks/12-09-task-delete-archive-guards:mxg8rn0f73hwr2u8

# 计划评审报告：任务删除工具与归档约束

## 第 1 轮：plan.md 对 PRD 的覆盖与代码可行性

评审基线：`prd.md` 的 Requirements（R1–R8）与 Acceptance Criteria（AC1–AC7，各带验证方法）。计划为 5 个步骤，Covers 覆盖 AC1–AC7，Edit 五字段（Input、Output、Preconditions、Procedure、Failure）顺序齐全，步骤锚点文件除三个新增文件外全部存在。已实跑当前代码的验证命令：`node --test test/surface.test.ts test/state-machine.test.ts`（core，退出码 0）、`node --test test/active-task.test.ts test/task-store.test.ts`（core，0）、`node --test test/tasks.test.ts test/skills.test.ts`（dsh-workloom，0），命令本身可执行。事实核查按需要读取 `research/findings.md`、五份 spec 索引与实际源码，未做全仓扫描。

汇总：P0 3 项，P1 6 项，P2 5 项。结论：计划按字面执行会在步骤 2 的归档级联测试、步骤 3/4 的插件测试三处失败，且 AC6 的 archive 说明缺失，需先修订计划再开工。

### P0（按字面执行必然失败或违反验收）

- **P0-1｜步骤 3 Verify、步骤 4 Verify、步骤 5 Procedure（plan.md:54、68、79）｜插件测试消费 core 的 dist，而构建只在步骤 5**
  证据：`packages/dsh-workloom/node_modules/@workloom-ai/core` 是指向 `packages/core` 的软链，`packages/core/package.json` 的 `exports["."].import` 为 `./dist/index.js`；在插件目录执行 `import.meta.resolve('@workloom-ai/core')` 得到 `file://.../packages/core/dist/index.js`。`packages/dsh-workloom/test/tasks.test.ts:12` 与 `packages/dsh-workloom/src/tooling/tasks.ts:16-37` 都从该入口导入，而 `packages/core/dist/index.js:58,63` 目前没有删除函数与两个新工具名。步骤 3 改的是 core 的 `src/index.ts`、`src/injection/surface.ts`，其 Verify 直接跑插件 `node --test test/tasks.test.ts` 却没有 `pnpm -r build`，必然出现命名导出不存在的导入错误；步骤 4 的插件测试同理。`.workloom/spec/repo/deployment/index.md:8` 的变更循环要求先 `pnpm -r build` 再跑该包测试，步骤 5 才做构建，时序倒置。
  修复建议：在步骤 3 Verify、步骤 4 Verify 的插件测试命令前显式加入 `pnpm -r build`（或 `pnpm --dir packages/core build`），并在步骤 5 Procedure 保留"dist 与源码同次提交"和双向差集检查；也可把全量构建提前到步骤 3 之前并让后续步骤依赖它。

- **P0-2｜步骤 2 Procedure、Failure、Verify（plan.md:37-40，Covers: AC4）｜现有父任务级联测试直接归档子任务作夹具，硬守卫必使其失败**
  证据：`packages/core/test/task-ops.test.ts:1226-1308` 的用例"父任务归档级联：…已归档子跳过"在 1254-1263 行创建 `parent: fatherRel` 的 childB 后直接调用 `archiveTask(root, { taskRelPath: childBRel, autoCommit: false })` 并断言 `bArchErr === null`，再用 1281、1293-1297 行断言"已归档子跳过"与按名回退解析。步骤 2 把 `parent-archive-forbidden` 挂到全部 13 条 `to: STAGES.ARCHIVED` 边（`packages/core/src/task/state/transitions.ts:63-89` 实测 13 条），`archiveTaskInternal` 的 `evaluateTransition`（`packages/core/src/task/task-ops.ts:817-828`、`packages/core/src/task/state/migrate.ts:138-163`）会在目录移动前硬拒，该夹具必然报错，步骤 2 的 Verify 包含 `test/task-ops.test.ts`，因此必红。计划只写"父级联不受影响"，未列出这一 ripple 位点（级联实现本身确实不受影响，见 `task-ops.ts:756-800, 892-906`；受影响的是测试夹具）。
  修复建议：在步骤 2 Procedure 明确改造 `task-ops.test.ts:1254-1263` 的夹具，用 `moveTaskToArchive`/`writeTaskRecordToDir` 直接构造"已归档子任务"（或把场景改为父级联后再校验跳过语义），保留 1281、1293-1297 行的断言；并把该用例列入步骤 2 的测试用例清单，先跑 `task-ops.test.ts` 确认。

- **P0-3｜步骤 3 Output/Procedure、步骤 4 Target/Output（plan.md:49-52、59-66，Covers: AC6）｜AC6 要求改的 archive 说明没有任何步骤承接**
  证据：AC6 明确"两个删除工具和 archive 的说明与 README 中英文一致表达状态限制、永久删除和子任务归档禁令"，验证方法含 surface 测试。当前 `packages/core/src/injection/surface.ts:64-65` 的 `TOOL_DESCRIPTIONS.taskArchive` 是"requires a recorded check unless force is set"、98-99 行 `TOOL_SNIPPETS.taskArchive` 是"archive the completed task"，都不含父级联/force 无效的限制。步骤 3 对 surface 的动作只有"增加两个工具名、描述、snippet 和参数说明"，步骤 4 的 Target 不含 `surface.ts`，Procedure 只有"更新标准/轻量 workflow 与 finish 的归档说明；README 中英文补删除限制和父级联归档；contract/subtask/skills 测试钉住新句"。执行后 archive 说明仍暗示 force 可绕过，违反 AC6；`research/findings.md:189,193` 也点名这两处文案。
  修复建议：在步骤 3（或步骤 4）的 Target 增加 `packages/core/src/injection/surface.ts` 的 `TOOL_DESCRIPTIONS.taskArchive`、`TOOL_SNIPPETS.taskArchive`，Procedure 写明补"带 parent 的子任务不得直接归档，force 不可绕过，随父任务级联归档"，并在 `packages/core/test/surface.test.ts` 加短语断言，把该测试纳入步骤 3/4 的 Verify。

### P1（可行性风险或未采用的更合适做法）

- **P1-1｜步骤 1 Procedure、设计决策 8（plan.md:23、8，Covers: AC5）｜批内父子冲突排在"拒绝 children 非空"之后，且未给判定方法**
  证据：PRD 边界情形（`prd.md:52`）要求"批量同时包含父子任务时直接报告批内依赖冲突，不根据数组顺序决定是否成功"；`research/findings.md:112` 建议用"某项的 parent 等于另一项 relPath"双向比对。步骤 1 Procedure 的顺序是逐项检查状态、拒绝 children 非空、worktree、父引用，最后才"批量用 Set 拒绝重复并拒绝批内父子同时出现"，于是父+子同批时先以"含子任务"逐项拒绝，拿不到批内依赖冲突这一独立判定；"批内父子同时出现"也没说按什么字段比对。
  修复建议：Procedure 把批级去重与父子冲突提到逐项判定之前（或明确同批子项豁免 children 检查），规定按 `plan.parent === other.taskRelPath` 双向比对且给出独立错误文案与项目索引；新增"父+子同批两种顺序"测试用例。

- **P1-2｜步骤 1 Procedure"写回各父 children"（plan.md:23，Covers: AC3、AC5）｜同一父下多个子任务同批删除存在覆盖写风险**
  证据：`packages/core/src/task/storage/create.ts:338-344, 434-452` 把完整 relPath 追加进父 children，`packages/core/src/task/storage/read-write.ts:183-192` 的 `writeTaskRecord` 是整记录原子写。若每个删除计划保存预校验时的父记录快照并在写盘阶段各写一次，后一次写会把前一次已移除的子路径写回来，R3 与 AC3 的"父 children 不再包含该路径"在同一批量下失效。
  修复建议：Procedure 明确按父 relPath 分组，写盘阶段对每个父重新读取一次、一次性过滤本批全部子路径后写回一次；新增"两个兄弟子任务同批删除"测试用例，断言父 children 同时去掉两条路径。

- **P1-3｜步骤 1 Failure、设计决策 9、步骤 3 Output（plan.md:24、9、49，Covers: AC5）｜运行时部分失败回执字段与未处理项归因未定义**
  证据：`prd.md:55` 要求"报告已删除和未删除项目，不伪报恢复或整批回滚"，R5 要求"返回项目索引"，`research/findings.md:215` 把"回执字段由谁定义"列为开放问题 4。设计决策 9 只说"返回 deleted 与带索引 failures"，步骤 1 Failure 说"运行时失败停止后续项并返回已删除与失败索引"，但没有定义结果类型、索引与原因字段，也没说"停止后续项"后未执行项是否进入 failures；不写清楚就无法满足"报告未删除项目"。步骤 3 也未规定插件结果投影（`prd.md:15` 的"结果投影"）与 core 同形。
  修复建议：在步骤 1 Output/Procedure 写明按 code-style 的 `[err, result]` 命名元组与结果对象，例如 `{ deleted: string[], failures: { index, taskPath, reason }[] }`，规定父 children 写回/指针清理失败时该项如何归类；停止后续项时把未执行项按索引列入 failures 并标注原因；在 `test/task-delete.test.ts` 增加"删除中途失败"用例，步骤 3 的插件测试覆盖同形回执。

- **P1-4｜设计决策 9、步骤 3 Procedure（plan.md:9、51，Covers: AC1、AC2、AC5、AC6）｜主会话限制越过验收基线，且测试夹具形状未交代**
  证据：PRD 的 R1/R2、Scope、Alignment Decisions 都没要求主会话限制，`task.json` 的 `alignment.summary` 也没有；`research/findings.md:217` 把"两个删除工具是否限制主会话调用"列为开放问题 6，注明"需上层向用户确认后才能定稿实现"。计划直接定为"两个删除工具仅允许主会话调用"并要求"插件测试覆盖…子代理拒绝"，属于未记录的超范围决策。可行性上，`delegationDepthOf` 读 `agent.options.subagentDepth` 与 `agent.session.header.delegationDepth`（`node_modules/.pnpm/@deepseek-ai+dsh-subagent@0.2.2-rc.2_.../src/depth.ts:28-38`），而 `packages/dsh-workloom/test/tasks.test.ts:36-41` 的 `makeAgent` 没有 `options`，沿用该夹具跑新工具的成功执行测试会抛 TypeError；已有可用范式在 `packages/dsh-workloom/test/tasks.test.ts:192-209`（子代理夹具）与 `packages/dsh-workloom/test/case.test.ts:68-71`（主会话补 `options: {}`）。
  修复建议：在设计决策中写明该限制的确认来源（用户确认或对齐决策），或删掉限制与"子代理拒绝"测试回到 R1/R2；若保留，步骤 3 Procedure 写明 `agent !== undefined && delegationDepthOf(agent) > 0` 拒绝句式，并写明扩展 `makeAgent` 补 `options: { subagentDepth: 0 }`、子代理夹具补 `options: { subagentDepth: 1 }` 与 `session.header.delegationDepth`。

- **P1-5｜步骤 1 Input/Procedure、设计决策 7（plan.md:20、23、7，Covers: AC2）｜git 查询失败处置与异步时序未定义**
  证据：`packages/core/src/workspace/git-query.ts:402-406` 的 `gitWorktreeList` 是 async 且返回 `[GitCommandError|null, entries]`，`GitWorktreeEntry`（87-96 行）含 `path` 与已剥离 `refs/heads/` 的 `branch`；`prd.md:18` 要求"存在关联 worktree 的异常任务拒绝删除并提示先完成生命周期清理"。步骤 1 只写"结合 worktree_path 与 gitWorktreeList 检查路径/关联"，若把查询 err 当"无 worktree"吞掉，就会删掉实际有关联 worktree 的任务；`.workloom/spec/repo/code-style/index.md:12` 还要求门禁与受保护动作之间不留 await 间隙，计划未说明 `buildDeletePlans` 的异步形状与删除阶段的同步连续性。
  修复建议：Procedure 写明 `gitWorktreeList` 的 err 一律 fail loud 带索引拒绝，比较 `record.worktree_path` 与 `entries[].path`、`record.branch` 与 `entries[].branch`；明确 `branch` 非空但无注册 worktree 时"删除目录、保留分支"的放行判据，并规定所有 await 集中在预校验阶段、rmSync/父写回/指针清理连续同步执行；补"git 查询失败"与"branch-only"测试用例。

- **P1-6｜步骤 1 Edit/Verify、步骤 3 Procedure（plan.md:19-26、51-54，Covers: AC1、AC2、AC3、AC5）｜新测试文件只出现在 Target，用例清单与"空批次"归属缺失**
  证据：`packages/core/test/task-delete.test.ts` 是计划新增文件，但步骤 1 的 Procedure 只描述实现行为，没有列出必须写的测试用例；AC1/2/3/5 的验证方法分别点名"单删与指针测试、插件工具执行测试""删除条件参数化测试和批量零写入测试""父子引用一致性测试""批量删除编排测试"。另外"空批次必须拒绝"（`prd.md:51`、R2 的非空 `taskPaths`）只出现在步骤 3 的"非空由 core 校验"，而真正实现 core 校验的步骤 1 未承载该规则。按 `plan-authoring.md:38-41,46` 的条，读者不该替实现者做这些决定。
  修复建议：步骤 1 Procedure 增加"空数组直接拒绝"与测试用例清单（条件参数化含 in_progress/completed/archived/含子/带 worktree/缺失或越界/空批次、批内零写入、父缺失或引用异常、指针清理与非目标指针不变、重复与批内冲突、合法批量按输入返回、运行时部分失败），步骤 3 的"非空由 core 校验"与之一一对上，或给插件 schema 加 `minItems: 1`。

### P2（措辞不精确或引用不完整）

- **P2-1｜设计决策 6、步骤 1 Input/Procedure（plan.md:6、20、23）｜规范路径白名单只写在设计决策，Procedure 未绑定符号与检查项**
  证据：`packages/core/src/task/task-ops.ts:142-145` 的 `requireTaskRelPath` 只查非空，`packages/core/src/workspace/locate.js:81-88` 的 `insideWorkloom` 只挡越界，`packages/core/src/task/state/view.ts:249-253` 的 `isArchivePath` 判 `tasks/archive/`；`research/findings.md:33-46` 给出白名单细节。步骤 1 只写"先校验非空规范 tasks 路径并排除 archive"。
  修复建议：把"首段必须 tasks、第二段不得 archive、拒绝反斜杠/绝对路径/`.`/`..`、删除前 `existsSync(insideWorkloom(...))` 断言、canonical path 与父 children/指针精确匹配同形"写入步骤 1 Input/Procedure，并注明复用 `requireTaskRelPath`、`insideWorkloom`、`isArchivePath`。

- **P2-2｜步骤 3 Target/Procedure（plan.md:45、51）｜两处过时的工具计数注释未列入改动点**
  证据：`packages/core/src/injection/surface.ts:27` 写"十五个工具名（十二个任务工具…）"，`packages/dsh-workloom/src/tooling/tasks.ts:41-43` 写"注册十一个任务管理工具"；`research/findings.md:178` 已指出注释与实际注册数不符，新增两个工具后偏差更大。
  修复建议：步骤 3 Procedure 加一行"同步两处计数注释与步骤描述"，避免注释继续失真。

- **P2-3｜步骤 1 Target、步骤 3 Output/Procedure（plan.md:17、49、51）｜新编排函数的签名、结果类型与插件 schema 细节不完整**
  证据：`.workloom/spec/repo/code-style/index.md:9-10` 要求入参超过 3 个用 options 对象、错误返回用 `[err, result]` 命名元组、多返回用结果对象；现有范式是 `executeArchiveTask(cwd, params)`（`packages/core/src/task/task-ops.ts:1097-1125`）。步骤 3 说"插件数组 schema 使用 items=string，非空由 core 校验"，未提 `additionalProperties: false` 与 `minItems: 1`（`research/findings.md:180` 的建议），也未点名 `output` 沿用 `renderTask`（`packages/dsh-workloom/src/tooling/tasks.ts:231-248`）。步骤 3 Target 的"core index 的删除导出"不是符号名。
  修复建议：写明两个编排函数的入参/结果类型名与字段、插件 schema 的 `required`/`items`/`minItems`/`additionalProperties`，并把 Target 的"删除导出"改为具体导出名与导出类型。

- **P2-4｜步骤 4 标题/Output/Procedure（plan.md:56、63、65）｜运行资源的英文要求与短语断言形式未点明**
  证据：`.workloom/spec/repo/language/index.md:5-6` 要求 `packages/core/resources/` 下运行资源用英文、任务文档用中文；`.workloom/spec/repo/code-style/index.md:17` 的 absence-assertions 要求"不得含 X"断言用完整结构形式而非裸子串。步骤 4 标题写"中英文文档"，Output 写"文档一致说明…无恢复/force"，Procedure 说"钉住新句"，没有区分运行资源语种，也没说明"不暗示回收站/恢复、不暗示 force 可归档"这类否定断言的写法。
  修复建议：Procedure 明确三份运行资源（workflow.md、workflow-light.md、workloom-finish/SKILL.md）用英文改写，README.md 用中文、README.en.md 用英文；契约测试里的否定断言按完整结构形式（任务路径、指针行格式）书写，不用裸子串。

- **P2-5｜步骤 4 Target/Output（plan.md:59、63）｜`CHANGELOG.md 的 Unreleased` 不是现存锚点，版本归类结论未记录**
  证据：`CHANGELOG.md:1-14` 顶部是 `## [1.1.2] - 2026-12-08`，没有 Unreleased 段；`research/findings.md:218` 把"归 Unreleased 还是新 minor 版本"列为开放问题 7，两包版本均为 1.1.2。计划的 Target 像在指既有小节，Output 只说"CHANGELOG 记录两个删除工具和硬守卫"。
  修复建议：Target 改成"新增 `## [Unreleased]` 段"，在 Design decisions 记录版本归类结论，Procedure 写明条目措辞（两个删除工具、子任务归档硬守卫、永久删除不可恢复）。

### 四维结论

- Conformance：五字段顺序与 Covers 齐全，但步骤 1 的 Procedure 未承载测试用例清单、空批次规则和路径白名单细节，步骤 3/4 的 Verify 缺构建前置；按 `plan-authoring.md:46`，执行者仍需自行做多处决定。
- Fidelity：AC1–AC7 全部出现在 Covers；对齐决策的"仅未开始、无 force、整批预校验、父 children 同步、级联归档、不涉及 UI"均被承接。缺口是 AC6 的 archive 说明（P0-3）、主会话限制超出基线（P1-4）、CHANGELOG 版本归类与运行时回执字段两个开放问题无结论（P1-3、P2-5）。PRD 的 R/AC 编号与验证方法齐全，无格式缺口。
- Feasibility：锚点文件与符号全部存在且定位唯一（13 条归档边、GUARD_KEYS/GUARDS/FORCEABLE_GUARD_GATES、clearPointersToTask、gitWorktreeList、surface 四表、registerTaskTools、dist 镜像测试均核对），验证命令在当前代码退出码 0；`gitWorktreeList` 异步返回、core dist 被插件消费、级联测试的直归档夹具是三处已核实的时序/涟漪风险。
- Quality：分层（`core` 持规则、插件投影）、存储层新原语经 `storage/index.ts` 重导出、复用 `clearPointersToTask`/`gitWorktreeList`/`evaluateTransition` 硬守卫机制、不改父 `mode` 等既有边界都符合 spec；`pnpm lint`/`typecheck`/`build` 与 dist 同提交放在步骤 5，符合 deployment 规范。未采用的更合适做法主要是 schema 的 `minItems: 1`、批内父写回按父分组、git 查询 err 的 fail loud 处置。

### 需上层确认的开放问题（阻塞项）

1. 两个删除工具是否限制主会话调用：PRD 与对齐决策未要求，`research/findings.md:217` 列为开放问题 6；请确认后记入 Design decisions，或删除该限制（关联 P1-4）。
2. CHANGELOG 条目归 Unreleased 还是新 minor 版本：当前无 Unreleased 段，`research/findings.md:218` 列为开放问题 7（关联 P2-5）。
3. 批量运行时部分失败的回执字段与"停止后续项"的未处理项归因：`research/findings.md:215` 列为开放问题 4，PRD 只给"返回项目索引并如实报告"（关联 P1-3）。

## 第 2 轮：修订逐项复核（结论追加）

复核对象：修订后的 `plan.md`（85 行）。本轮 **无 P0、无 P1**，第 1 轮的 3 项 P0、6 项 P1、5 项 P2 全部关闭；第 1 轮列出的 3 个阻塞项也随之关闭（详见下表）。新增 4 项 P2，均为措辞或引用精度，不阻塞开工。已实跑复核命令（只读）：`pnpm --dir packages/core exec pwd` 退出码 0、`node --test packages/core/test/surface.test.ts packages/core/test/subtask-contract.test.ts`（仓库根）退出码 0、`cd packages/dsh-workloom && node --test test/tasks.test.ts test/skills.test.ts` 退出码 0。

### 逐项结论

| 复核项 | 结论 | 证据 |
| --- | --- | --- |
| 构建顺序 | 已修复 | 步骤 3、步骤 4 的 Verify 都以 `pnpm --dir packages/core build` 开头（`plan.md:57,71`），再跑插件测试；步骤 5 的 Verify 以 `pnpm -r build` 开头（`plan.md:85`）。`pnpm --dir` 会切换 cwd（实测 `exec pwd` 为 `packages/core`），`node --test packages/core/test/surface.test.ts` 这类根目录相对路径实测可执行。核心依据是插件包 `@workloom-ai/core` 软链与 `exports["."].import` 指向 `packages/core/dist/index.js`，`packages/dsh-workloom/test/tasks.test.ts:12` 与 `packages/dsh-workloom/src/tooling/tasks.ts:16-37` 都从 dist 取符号。步骤 1、2 的 Verify 只跑读 src 的 core 测试（`state-machine.test.ts:20`、`task-store.test.ts:29-44` 等均 import `../src/...`），不需要提前构建，顺序自洽。 |
| 旧归档夹具 | 已修复且可行 | 步骤 2 的 Target 点名 `packages/core/test/task-ops.test.ts:1226-1308`，Procedure 点名 1254-1263 改为 `moveTaskToArchive + writeTaskRecordToDir` 并保留跳过/按名回退断言（`plan.md:34,40`）。核查：`packages/core/src/task/storage/list-archive.ts:174-190` 的 `moveTaskToArchive` 会创建月份目录并整体 rename；`read-write.ts:199-205` 的 `writeTaskRecordToDir` 在目标目录写 task.json，满足 `task-ops.test.ts:1295-1297` 的存在性断言；`task-ops.ts:774-790` 的级联在子记录不可读时经 `findArchivedTaskPath` + `isArchivePath` 跳过，`findArchivedTaskPath`（`list-archive.ts:198-227`）按 basename 与去日期前缀两个候选匹配，所以夹具不再触发新硬守卫，且 `cascadedCleanups === 1`（1281-1282 行）仍成立。 |
| archive surface（AC6） | 已修复 | 步骤 3 的 Target 明确 `TOOL_DESCRIPTIONS.taskDelete/taskBatchDelete/taskArchive`、`TOOL_SNIPPETS.taskDelete/taskBatchDelete/taskArchive`、`PARAM_DESCRIPTIONS.taskPaths` 与 `:27` 计数注释（`plan.md:48`），Procedure 写"surface 增加删除工具并更新 taskArchive"并让 `surface.test.ts` 覆盖新句（`plan.md:54`），Failure 挡住"archive 仍暗示 force 可归档子任务"。`packages/core/test/surface.test.ts:41,50-56` 的参数文案非空与 `TOOL_SNIPPETS`/`TOOL_NAMES` 键集对齐会随新键生效，`TOOL_DESCRIPTIONS.taskArchive`（`surface.ts:64-65`）与 snippet（98-99 行）已有明确改动锚点。 |
| 批内冲突顺序 | 已修复 | 设计决策 8 与步骤 1 Procedure（`plan.md:8,26`）规定"批量先检查重复路径和批内父子关系，再逐项检查状态""批级去重和父子冲突先于逐项 children 检查"，并按 `plan.parent === other.taskRelPath` 双向判定、两种输入顺序返回同一冲突；测试用例清单含"两种父子顺序、重复路径"。父 children 存完整 relPath（`create.ts:338-344, 434-452`），该判定与顺序无关。 |
| 同父写回 | 已修复 | 设计决策 9 与步骤 1 Procedure（`plan.md:9,26`）规定"写盘阶段重新读取父记录，一次过滤本批实际删除的全部子路径后写回一次""按父重读并一次过滤实际删除子路径、写回一次"，测试清单含"兄弟子同批"。`writeTaskRecord`（`read-write.ts:183-192`）是整记录原子写，按父重读可避开快照覆盖，路径正确的做法。 |
| 运行时 deleted/failures/directoryDeleted | 已修复 | 设计决策 10（`plan.md:10`）给出 `[Error|null, ExecuteBatchDeleteTasksResult|null]`、`deleted: Array<{index, taskPath}>`、`failures: Array<{index, taskPath, reason, directoryDeleted}>`、"停止后续项""未执行项 reason=not attempted""目录已删但父写回或指针清理失败时 directoryDeleted=true"；步骤 1 Failure/Procedure 与步骤 3 Output/Procedure（`plan.md:27,26,52,54`）把回执形状、err=null 语义、插件同形投影和测试用例都补齐。符合 `prd.md:55` 与 R5，也符合 code-style 的 `[err, result]` 与结果对象规则。 |
| 权限基线 | 已修复，且评审自纠 | 设计决策 11（`plan.md:11`）"删除权限沿用 archive，不新增主会话限制"，步骤 3 不再出现 delegationDepth 或子代理拒绝测试，回到 PRD R1/R2 与对齐决策。**第 1 轮 P2-3 建议的 `minItems: 1` 不成立**：宿主 `JsonSchemaNode`（`@deepseek-ai/dsh-tools` 的 `lib/types/json-schema.d.ts:1-45`）只收 `type/oneOf/properties/required/additionalProperties/items/enum/const/description/title/default/examples`，并注明"Unsupported or misplaced keywords reject rather than being accepted without enforcement"；`ArrayValueSchemaSpec`（`lib/types/schema.d.ts:41-44`）也只有 `type/items`。计划"不使用宿主不支持的 minItems，非空由 core 校验"与代码一致。 |
| git 错误与 await 边界 | 已修复 | 设计决策 7、8 与步骤 1 Procedure（`plan.md:7,8,26`）规定 `gitWorktreeList` 查询错误一律 fail loud、带索引拒绝，`path/branch` 命中拒绝、branch-only 放行、"所有异步读取集中在预校验阶段，目录删除、父写回和指针清理阶段不再插入 await"、"全部 await 结束后同步执行删除…"。核查 `git-query.ts:402-406`（async、`[GitCommandError|null, entries]`）、`GitWorktreeEntry`（87-96 行，branch 已剥离 `refs/heads/`）、`clearPointersToTask`/`writeTaskRecord` 均为同步实现，符合 `.workloom/spec/repo/code-style/index.md:12` 的门禁—动作无 await 间隙要求。 |
| 完整测试、schema、文档 | 已修复 | 步骤 1 Procedure（`plan.md:26`）列出完整用例：空批次、缺失/越界/归档路径、in_progress/completed/archived、含子、worktree、git 查询失败、branch-only、父缺失/引用异常、两种父子顺序、重复路径、合法批量、兄弟子同批、指针精确清理、运行时 deleted/failures/directoryDeleted 与未执行项；步骤 3 Procedure（`plan.md:54`）明确 `required=[taskPath]`/`required=[taskPaths]`、`items=string`、根 `additionalProperties=false`、不写 minItems/force/reason、`renderTask` 与 `isConcurrencySafe`、新工具追加在现有注册后保持 `registered[0]=create`（该假设由 `tasks.test.ts:49-56` 的 `setupCreateTool` 钉住）；步骤 4 Output/Procedure（`plan.md:66,68`）明确运行资源全英文、README.md 中文/README.en.md 英文、否定断言用完整结构、不改 states/步骤集合/协议版本（符合 `.workloom/spec/repo/workflow/index.md:8` 的 asset-version-bump）。 |
| 文档与 dist | 已修复 | 步骤 4 Target（`plan.md:62`）覆盖 workflow.md 的 1.4/3.1/norms、workflow-light.md 3.1、finish SKILL.md、README 中英文、CHANGELOG、三份契约测试；`packages/core/package.json` 的 `files` 含 `resources`，`packages/core/dist/resources` 不存在，`skills.test.ts:240-258` 直接读 `../../core/resources/...` 源文件，所以运行资源改动不依赖 dist。步骤 5（`plan.md:76-85`）把 `pnpm -r build`、`lint`、`typecheck`、双包全量测试、`ls` 查 4 个新产物、dist-mirror 双向差集、`git status --short` 与 `git diff --name-only` 串起来；`tsconfig.base.json` 的 `declaration: true` 与 core `tsconfig.json` 的 `rootDir: src`/`outDir: dist` 保证 `dist/task/delete.js`、`.d.ts`、`dist/task/storage/delete.js`、`.d.ts` 四个路径正确，`.workloom/spec/repo/deployment/index.md:6-8` 的同 commit 重建纪律由"由主会话提交"承接。 |
| 归档硬守卫（13 条边） | 维持通过 | 步骤 2（`plan.md:34,40`）仍点名 `GUARD_KEYS`、`TRANSITIONS`、`guardParentArchiveForbidden`、`GUARDS`、`FORCEABLE_GUARD_GATES`，"加入全部归档边且不加入 force 白名单"；实测 `transitions.ts:63-89` 有 13 条 `to: STAGES.ARCHIVED`，`migrate.ts:140-163` 的 `hard guards cannot be bypassed with force` 保证 force 无效，`task-ops.ts:817-828` 的干跑先于目录移动。 |

### 阻塞项关闭情况

1. 主会话限制：设计决策 11 明确沿用 archive 权限、不新增限制，与 PRD 基线一致，无需上层确认。
2. CHANGELOG 版本归类：设计决策 13 明确"在已发布版本前新建 `## [Unreleased]` 和 `### Added`，不新建版本号、不改包版本"，结论已入计划。
3. 运行时回执字段：设计决策 10 与步骤 1/3 已定义 `deleted`/`failures`/`directoryDeleted`/`not attempted`，结论已入计划。

### 本轮新增 P2（不阻塞）

- **P2-R2-1｜步骤 2 Procedure（plan.md:40）｜物理夹具的两个必要细节未写**
  `packages/core/test/task-ops.test.ts:21-37` 当前只从 `../src/task/task-ops.ts`、`../src/task/state/index.ts`、`../src/index.ts` 导入，`../src/index.ts` 不导出 `moveTaskToArchive`/`writeTaskRecordToDir`/`archiveRelPathOf`，而 `packages/core/src/task/storage/index.ts:15-31` 三者都导出；`archiveRelPathOf(record.name, now)`（`list-archive.ts:160-162`）用去日期前缀的任务名生成归档目录名，正好匹配 `findArchivedTaskPath` 的第二个候选。
  修复建议：在步骤 2 Procedure 补"从 `../src/task/storage/index.ts` 引入 `moveTaskToArchive`、`writeTaskRecordToDir`、`archiveRelPathOf`，用 `archiveRelPathOf(childB.name, now)` 计算归档相对路径"，避免执行者自行选错导入口或目录名。

- **P2-R2-2｜步骤 4 Target（plan.md:62）｜`CHANGELOG.md:1-13` 前新建 Unreleased 的锚点区间含糊**
  `CHANGELOG.md:1` 是 `# Changelog`、第 3 行是说明文字、第 5 行才是 `## [1.1.2] - 2026-12-08`；"1-13 前"按字面会插到 H1 之前，而设计决策 13 说的是"已发布版本前"。
  修复建议：把 Target 改为"`CHANGELOG.md:5` 的 `## [1.1.2]` 条目前（H1 与说明文字之后）新建 `## [Unreleased]` 与 `### Added`"。

- **P2-R2-3｜步骤 1 Failure（plan.md:27）｜`taskPaths[index]` 措辞只适用于批量**
  `ExecuteDeleteTaskParams`（`plan.md:20`）对应单删，参数名是 `taskPath`，没有 `taskPaths` 数组；"预校验问题返回带 taskPaths[index] 的英文 err"会让单删错误文案的锚点不清。
  修复建议：Failure 拆成两句——批量预校验错误带 `taskPaths[index]`，单删错误带 `taskPath` 与 `ERR_PREFIX.taskTool` 前缀；说明两者都返回 err 且零副作用。

- **P2-R2-4｜步骤 1 Target、步骤 2 Target（plan.md:20,34）｜Target 里混入只读依赖符号**
  `packages/core/src/task/state/index.ts:24,44-50` 已导出 `toTaskView`、`isArchivePath`、`clearPointersToTask`，`locate.js:81-88` 的 `insideWorkloom`、`git-query.ts:402-406` 的 `gitWorktreeList`、`guards.ts:340-347` 的 `FORCEABLE_GUARD_GATES` 都是复用或不改动的对象。`plan-authoring.md:21` 要求 Target 写"被改动的符号"，`plan-authoring.md:25` 的 Input 才承载读取锚点。
  修复建议：把这些只读符号移到各自 Edit 的 Input，或在 Target 中标注"只读复用"；Target 只留实际改动的文件与符号（`storage/index.ts` 的新出口、`transitions.ts`/`guards.ts` 的新增项、测试文件）。

### 第 2 轮四维结论

- Conformance：五字段顺序、Covers、Verify 与预期结果齐全；步骤 3/4/5 的构建前置与命令已实测可跑；仅余 Target 混入只读符号之类的措辞精度问题（P2-R2-4）。
- Fidelity：AC1–AC7 仍全部覆盖，AC6 的 archive 说明缺口已补；主会话限制回到基线，CHANGELOG 与运行时回执两个开放问题已在 Design decisions 给出结论；PRD 格式无缺口。
- Feasibility：全部锚点复核通过，13 条归档边、surface 四表键集约束、`registered[0]=create`、宿主 JSON Schema 子集不支持 `minItems`、core dist 与插件测试的时序、新夹具与级联跳过逻辑、`ls` 的四个 dist 产物路径均与真实代码一致；本轮没有会失败的验证命令。
- Quality：分层、复用既有原语、硬守卫落状态机、整批预校验、运行时如实报告、运行资源英文与完整结构否定断言、dist 同交付清单都符合引用规范；第 1 轮关于 `minItems` 的建议已被代码事实推翻，现方案更贴合宿主约束。

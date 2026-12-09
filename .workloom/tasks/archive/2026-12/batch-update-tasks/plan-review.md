tasks/12-09-batch-update-tasks:mxg8p6q9mi92apdj — 冲突声明（只说一次）：执行契约要求只评审计划、不改实现代码且写入仅限 `.workloom/`，与会话常驻的「按 prd/plan 直接实现、写完自行验证」规范相冲突，本轮以执行契约为准。

## 第 1 轮评审

评审基线：`prd.md` 的 Requirements（R1–R8）与 Acceptance Criteria（AC1–AC5，五条均带验证方法，编号齐全）；`plan.md` 的 4 个步骤与 5 条 Design decisions；调研报告 `research/batch-update-impact.md`；`implement.jsonl` / `check.jsonl` 列出的 5 份 spec。四维度逐项核对：Conformance（五个协议字段顺序齐全、AC 覆盖、验证命令可跑）、Fidelity（Covers 覆盖 AC1–AC5，无编号或验证方法缺口）、Feasibility（逐个查真实文件与符号）、Quality（spec 合规与既有工具复用）。

已做的机械核对（一次成批完成）：24 个锚点文件全部存在；`PRIORITY_SET`（`records.ts:92`）、`requireTaskRecord`（`read-write.ts:78`）、`writeTaskRecord`（`:183`）、surface 四张表（`surface.ts:28/47/81/111`）、`registerTaskTools`（`tasks.ts:46`）等符号唯一可定位；`node --test test/surface.test.ts`、`test/contract-asset.test.ts`、`test/task-store.test.ts test/task-ops.test.ts`、`packages/dsh-workloom/test/tasks.test.ts` 与 `pnpm --dir` 形式均可运行且当前为绿；`pnpm -r typecheck` 当前为绿。计划中尚未出现的 `batch-update.ts`、`test/batch-update.test.ts`、`batchUpdateTaskTool` 属新建符号，与既有 `xxxTaskTool` 命名范式一致，不算悬空锚点。

### 分级发现

#### P0-1 步骤 2、3、4 的验证命令按计划写法必然失败：插件侧消费的是 core 的 dist

- 维度：Conformance、Feasibility；并触及 `repo/deployment` 规范。
- 计划锚点：`plan.md:39`（步骤 2 Verify）、`plan.md:53`（步骤 3 Verify）、`plan.md:64`（步骤 4 Procedure）、`plan.md:66`（步骤 4 Verify）、`plan.md:35`（步骤 2 Preconditions）。
- 事实：`packages/dsh-workloom/src/tooling/tasks.ts:19-40` 从 `@workloom-ai/core` 取值导出与 `TOOL_NAMES`/`TOOL_DESCRIPTIONS`/`PARAM_DESCRIPTIONS`；`packages/core/package.json` 的 `main`/`exports` 指向 `dist/index.js` 与 `dist/index.d.ts`；`packages/dsh-workloom/test/tasks.test.ts:12-13` 也是从 `@workloom-ai/core` 加 `../src/tooling/tasks.ts`。当前 `packages/core/dist/index.js` 与 `dist/injection/surface.js` 没有任何 batch 相关导出。步骤 2 新增的 `executeBatchUpdateTasks` 与 `TOOL_NAMES.taskBatchUpdate` 只在 `src/` 里，插件测试与插件 `tsc --noEmit` 都会读到旧 dist：ESM 具名导入缺失会在链接期报错，注册名变成 `undefined`，按名查找工具的测试失败。步骤 4 的 Verify 又把 `pnpm -r typecheck` 放在 `pnpm -r build` 之前，`dist/index.d.ts` 未更新时插件类型检查同样先失败，根本走不到重建 dist。`repo/deployment/index.md:6-8` 要求每次 src 改动都同 commit 重建 dist，验证循环里也需要先 build。
- 修复建议：在步骤 2 的 Preconditions 与 Verify 中先跑 `pnpm --dir packages/core build`（或 `pnpm -r build`），再跑插件 `node --test test/tasks.test.ts`；步骤 3 的 Verify 同样补上该 build（或把插件测试集中到已 build 之后）；步骤 4 的 Verify 顺序改为 `pnpm -r build && pnpm lint && pnpm -r typecheck && ...`，并在 Procedure 里写明「每次 src 改动后先重建双包 dist，再跑类型检查与测试，dist 与源码同次提交」。

#### P1-1 「仅复制声明字段并逐个 writeTaskRecord」没钉住写回的记录对象，可能整份丢失生命周期字段

- 维度：Conformance、Fidelity（R5、AC1）。
- 计划锚点：`plan.md:20`（步骤 1 Output）、`plan.md:22`（步骤 1 Procedure）、`plan.md:23`（步骤 1 Failure）。
- 事实：`read-write.ts:183-192` 的 `writeTaskRecord` 只把传入的 `record` 序列化后原子写，不读旧文件；`requireTaskRecord`（`:78-101`）才会在读时经 `normalizeTaskRecord`（`:112-163`）补默认值；`serializeTask`（`:211-223`）只剔除运行时的 `taskRelPath`。若把「仅复制声明字段」实现成用六个字段构造新记录再写，`status`/`stage`/`hooks`/`check`/`alignment`/`children`/`overrides`/`autonomyLog` 等全部消失，直接违反 R5 与 AC1；`repo/domain-module/index.md:11-13` 还要求历史字段写回时原样保留。
- 修复建议：Procedure 明确写「预校验阶段对每一项 `requireTaskRecord` 取完整记录对象，写入阶段只在该对象上覆盖六个声明字段，以规范路径调用 `writeTaskRecord`；禁止用六个字段另造记录」。同时写明归一带来的新增默认键（`alignment: null` 等）属既有读时语义，R5 与 AC1 按「值不变」核对，不按文件逐字节不变核对。

#### P1-2 成功结果与错误结果的形状没钉住，R6 的「更新后的任务视图」可能被实现成路径列表

- 维度：Conformance、Fidelity（R6、AC1）、Quality（`repo/code-style` 的 errors 条）。
- 计划锚点：`plan.md:20`、`:23`、`:36`（步骤 2 Procedure）、`:34`（步骤 2 Output）。
- 事实：步骤 1 Output 只说「成功后按输入顺序返回 updated」，步骤 2 只说测试覆盖「返回顺序」与「core 公共导出与 surface 键对齐」，没有规定 `updated` 每项要带 `TaskView`。`state/view.ts:102` 的 `toTaskView` 可对内存记录直接映射，`task-ops.ts:299-310` 的 `ExecuteSetAutonomyResult` 用 `{ taskRelPath, task: TaskView }` 作范式；调研报告第 112 行也建议了同类形状。另外 `repo/code-style/index.md:10` 要求错误用 `err` 在首位的命名元组、多返回值用结果对象，而计划未写 `executeBatchUpdateTasks` 的返回签名，也未写插件如何按 `createTaskTool`（`tasks.ts:324-346`）的范式 `throw err`。运行时部分失败时究竟是 `[null, { updated, failures }]` 还是返回 `err`，也没有定，若返回 `err` 会丢掉「已修改项目」（PRD Edge Case 第 51 行）。
- 修复建议：在步骤 1 Output/Procedure 里钉住签名 `[Error | null, ExecuteBatchUpdateTasksResult | null]`，结果对象含按输入顺序的 `updated`（每项 `{ taskRelPath, task: TaskView }`，视图由 `toTaskView` 生成）与运行时 `failures`（`index` + `message`）；明确运行时部分失败走 `err === null` 的结果对象，预校验失败走带 `updates[index]` 的 `err`；步骤 2 写清插件 `throw err ?? ...` 与 `ERR_PREFIX.taskTool` 前缀，并让测试检查 `task` 视图存在与顺序。

#### P1-3 步骤 2 未写全宿主注册必填项，也未指定注册插入位置，会撞到既有插件测试

- 维度：Conformance、Feasibility、Quality。
- 计划锚点：`plan.md:34`（步骤 2 Output）、`plan.md:36`（步骤 2 Procedure）、`plan.md:37`（步骤 2 Failure）。
- 事实：宿主 `tools.register` 要求 `output` 为对象且 `output.render` 是函数，否则注册期抛错（`packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/lib/index.js:433-444`）；现有 12 个工具统一写 `output: { schema: { type:'object', additionalProperties:true }, render: renderTask }` 与 `isConcurrencySafe: () => true`（`tasks.ts:75-77` 等）。步骤 2 只写了 `type=array + items=object` 和两层 `additionalProperties=false`，没有 `output`/`render`、`isConcurrencySafe`，也没写根 `required: ['updates']` 与元素 `required: ['taskPath']`，而 R1 要求 `updates` 非空、每项用 `taskPath` 定位。另外 `packages/dsh-workloom/test/tasks.test.ts:49-55` 用 `registered[0]` 当 create 工具，且 `:277` 再次取 `registered[0]`；新工具若注册在最前面，既有测试会变红。
- 修复建议：Procedure 列出完整注册形状（`output`/`render: renderTask`、`isConcurrencySafe`、根与元素的 `required`、`items.properties` 只列 7 个键）；写明新工具追加在 `registerTaskTools` 现有注册之后，保持 `registered[0]` 为 create。

#### P1-4 步骤 1 把 `PRIORITY_SET` 与 storage 分文件当输入，违反 storage 唯一入口与私有符号约定

- 维度：Quality、Feasibility（`repo/code-style` 的 private 条、模块内注释约定）。
- 计划锚点：`plan.md:16`（步骤 1 Target）、`plan.md:19`（步骤 1 Input）。
- 事实：`records.ts:9-12` 明确写 `PRIORITY_SET` 是「仅供 storage 内部消费的符号」，不进对外重导出面；`packages/core/src/task/storage/index.ts:10-11` 规定「task/ 外代码与 task/ 内同级文件一律经本入口导入，不直接引用子目录内分文件」，而 `PRIORITY_SET` 不在该入口的导出清单里。`requireTaskRecord`、`writeTaskRecord` 已由 `storage/index.ts:15-22` 导出，`isArchivePath` 已由 `state/index.ts:24` 导出，`TaskPriority` 甚至已由 `packages/core/src/index.ts:158` 公开。计划的 Target/Input 点名 `storage/records.ts`、`storage/read-write.ts`、`state/view.ts` 的分文件，容易被实现者直接引用。`insideWorkloom` 所在的 `packages/core/src/workspace/locate.js`（配 `locate.d.ts`）也没进 Target，虽然 Input 提了这个符号。
- 修复建议：把 Target 改为 `storage/index.ts` / `state/index.ts` / `workspace/locate.js` 的入口符号；`priority` 校验复用公开的 `TaskPriority`（`Object.values(TaskPriority)`）或在 Target 中明确写出「经 `storage/index.ts` 补导出 `PRIORITY_SET`」这一步，不要从分文件直引；同时把 `locate.js` 补进 Target。

#### P1-5 未钉住运行资源与错误文案的英文纪律

- 维度：Quality（`repo/language/index.md:5`）、Fidelity（R7）。
- 计划锚点：`plan.md:23`（步骤 1 Failure）、`plan.md:36`（步骤 2 Procedure）、`plan.md:50`（步骤 3 Procedure）。
- 事实：`repo/language/index.md:5` 要求一切面向 agent 或随包分发的文本用英文；调研报告第 150 行也明确工具描述、参数描述、错误文案一律英文。计划只在步骤 3 写「两份 README 增加同义的说明」「 CHANGELOG 放 Unreleased Added」，步骤 2 只说「说明整批预校验、永久字段白名单及 title 不同步 PRD H1」，没有规定 `TOOL_DESCRIPTIONS.taskBatchUpdate`、`TOOL_SNIPPETS.taskBatchUpdate`、`PARAM_DESCRIPTIONS.updates` 以及 `updates[index]`、`failures[].message` 的语言；步骤 3 又说「插件测试钉住工具描述」，若按中文句式钉住，会直接违反该 spec。
- 修复建议：步骤 2 写明新增 surface 文案与 core 错误文案用英文，并可列出英文关键短语（例如 six allowed fields、pre-validated batch、title does not update prd.md H1、read-only archive）；步骤 3 说明 README.md 用中文、README.en.md 用英文、工具描述测试按英文关键句核对。

#### P2-1 三条验收路径缺专门用例：运行时部分失败、旧 completed 活跃记录、零写入核对方法

- 维度：Conformance、Fidelity（PRD Edge Cases 第 48–52 行、AC1、AC3）。
- 计划锚点：`plan.md:20`、`:22`、`:23`、`:25`（步骤 1 Verify）。
- 事实：设计决定 3、4 与步骤 1 的 Output/Failure 已经把「旧 completed 按活跃路径处理」「运行时返回 updated 与 failures、不伪报回滚」写对，但 Procedure 与 Verify 没要求对应的测试夹具。已核实这些夹具可行：`state/view.ts:181` 会把无 `stage` 的 `status=completed` 兼容读成 `archived`，而计划用原始 `status` 放行正好绕开；`file-atomic.js:27-41` 先写同目录临时文件再 rename，因此把第二个任务目录设为只读即可稳定触发运行时写失败；`isArchivePath`（`view.ts:250-253`）只对首段 `tasks`、次段 `archive` 生效，别名与名称含 archive 的普通任务可以分别构造。AC3 还写明「比较修改前文件内容」，计划的 Failure 只写「所有 task.json 值保持不变」，未写核对方法。
- 修复建议：在步骤 1 Procedure/Verify 里列出参数化用例：(a) `./tasks/archive/...`、`tasks//archive/...`、`tasks/../tasks/archive/...` 全批拒绝，`tasks/12-09-archive-notes` 允许；(b) 无 `stage`、`status=completed` 的活跃任务可改资料且状态不变；(c) 两项批次中第二项目录只读，核对 `updated` 只有第一项、`failures` 带 `index=1`、第一项文件已变、无回滚声明；(d) 预校验失败前后读取所有 `task.json` 全文比对，且错误文案含 `updates[index]`。

#### P2-2 `updates` 自身的类型与非空守卫没写进 Procedure

- 维度：Conformance、Fidelity（R1）。
- 计划锚点：`plan.md:20`（Output 的「非空 updates 批量入口」）、`plan.md:22`。
- 事实：Output 提到非空 `updates`，Procedure 却从「逐项」开始；`validateUpdateEntry` 只处理空资料项。R1 要求接收非空数组，若 `updates` 是对象或空数组，计划没有规定拒绝方式与错误前缀。
- 修复建议：Procedure 补一条守卫：`updates` 必须是数组且长度大于 0，否则返回带 `ERR_PREFIX.taskTool` 前缀的明确错误（无项目索引），并纳入步骤 1 的参数化测试。

#### P2-3 surface 四张表与数量注释的同步要求写得含糊

- 维度：Conformance、Quality。
- 计划锚点：`plan.md:30`（步骤 2 Target）、`plan.md:36`。
- 事实：Target 列了四张表，Procedure 却只写「surface 增加 `taskBatchUpdate` 和 `updates` 描述」。`surface.test.ts:50-56` 要求 `TOOL_SNIPPETS` 与 `TOOL_NAMES` 键集合完全相等，新增键必然让该测试变红（调研报告第 132 行）；`surface.ts:27` 的数量注释「十五个工具名（十二个任务工具 + …）」与 `tasks.ts:42` 的「注册十一个任务管理工具」（实际已有 12 个）也需要同步，调研报告第 122 行已点名前者。另 `PARAM_DESCRIPTIONS` 目前没有 `assignee`/`notes`/`scope` 三个键（`:111-203`），元素 schema 若沿用「每个属性引用 PARAM_DESCRIPTIONS」的惯例，需要新增描述键。
- 修复建议：Procedure 逐表写清：`TOOL_NAMES` / `TOOL_DESCRIPTIONS` / `TOOL_SNIPPETS` 各加 `taskBatchUpdate`，`PARAM_DESCRIPTIONS` 补 `updates` 与三个缺失字段描述；同步 `surface.ts:27` 和 `tasks.ts:42` 的数量注释；Failure 补上「任一表缺键或 snippet 与名称不齐，surface.test.ts 与插件 schema 测试变红」。

#### P2-4 步骤 3 的两个文档锚点在现文件中并不存在

- 维度：Feasibility、Conformance（锚点唯一可定位）。
- 计划锚点：`plan.md:44`（步骤 3 Target）、`plan.md:50`。
- 事实：`CHANGELOG.md` 顶部是 `## [1.1.2] - 2026-12-08`，全文没有 `Unreleased` 段；`README.md` 没有「第一阶段任务管理说明」这一节，接近的是 `README.md:243` 的 `### 第一阶段：计划`（`README.en.md:242` 为 `### Phase one: planning`），内容是 1.0–1.4 的工作流步骤清单，并非任务资料维护说明。此外仓库惯例是只在 `chore(release)` 提交里改 CHANGELOG（调研报告第 142、148 行），而 PRD Scope 第 16 行明确要求改，属于需要按 PRD 覆盖惯例的情形。
- 修复建议：Target 改为「`CHANGELOG.md` 新建 `## [Unreleased]` / `### Added` 段」，并给出两份 README 新增小节的准确标题或插入位置（如「工作流程」章节下新增资料维护小节）；说明「PRD Scope 要求改 CHANGELOG，故不沿用只在发布提交改的惯例」。

#### P2-5 两个内部辅助函数的可见性未交代

- 维度：Quality（`repo/code-style/index.md:14` private 条）、Conformance。
- 计划锚点：`plan.md:16`。
- 事实：Target 把 `normalizeActiveTaskPath`、`validateUpdateEntry` 与公开入口并列；若它们只被 `batch-update.ts` 内部使用，按 private 规范不应导出，仓库也用「唯一入口 + 只重导出」的子包范式（`storage/index.ts:10-12`）。计划没说是否需要从测试直接导入这两个函数。
- 修复建议：标注这两个函数为模块内私有，测试经 `executeBatchUpdateTasks` 覆盖其行为；若确需单测直连，则写明导出理由与测试文件导入路径。

#### P2-6 文档测试的否定式检查需遵守 absence-assertions 规范

- 维度：Quality（`repo/code-style/index.md:17`）。
- 计划锚点：`plan.md:50`、`:51`（步骤 3 Failure 的「暗示可改生命周期时，文档契约测试失败」）。
- 事实：Procedure 写的是「正向断言」，Failure 却带否定式语义；该 spec 要求对注入或生成文本做「不得含 X」检查时使用完整结构形式，不用裸子串。README 属于开发者文档，但若测试用 `doesNotMatch` 检查「不得出现生命周期字段可改」的措辞，容易与共享句式冲突。
- 修复建议：文档测试保持正向检查（六字段清单、生命周期限制、归档只读、失败零写入、title 只改任务记录）；若必须加否定式检查，按 spec 用完整结构形式并按语言分别限定检查范围。

### 已核实符合的重点项

- 平铺 `updates`：`plan.md:5` 的 `taskPath` + 六字段平铺与 R1/R2 一致；步骤 2 的元素 schema 也按平铺写，未引入 `fields` 嵌套。
- core 强制白名单：`plan.md:22` 的 `validateUpdateEntry` 拒绝额外键，`:36` 的「插件透传、不自行过滤字段」与 `:37` 的「schema 只作模型提示」符合架构规范与宿主事实（`dsh-tools/lib/index.js:433-444` 只校验 `output.schema`，裸 `parameters` 只做投影）。
- 路径规范化与归档别名：`plan.md:6`、`:22` 的「先归一再判归档、只拒绝实际 `tasks/archive/`」能修掉调研实测的 `./`、`//`、`..` 绕过，也符合 PRD Edge Case 第 50 行「名称含 archive 的普通任务不受影响」；`insideWorkloom`（`locate.js:81-88`）与 `isArchivePath`（`view.ts:250-253`）可实现该归一。
- 旧 completed 活跃记录：`plan.md:7`、`:22` 用原始 `status` 而非 `view.status`/`stage` 判定，避开 `view.ts:141-147`、`:181` 的两个兼容读坑，符合 PRD Assumptions 第 23 行。
- 整批零写入、运行时部分失败：`plan.md:8`、`:22`、`:23` 采用「读全部 → 全量校验 → 逐项写」且 `requireTaskRecord` 只读；运行时「记录 index/message 并停止后续写入、不伪报回滚」与 PRD 第 24、51 行一致；`writeFileAtomic`（`file-atomic.js:27-41`）保证单文件原子、多文件无事务。
- title 不同步 PRD H1：`plan.md:9`、`:36`、`:50` 明确「只改 task.json、不同步 prd.md H1」并在说明中交代；`create.ts:221-227` 与 `prd-structure.ts:310-316`（见调研报告）表明不会触发结构门禁，只是标题与 H1 不一致的产品取舍。
- 文档测试与 dist：步骤 3 覆盖两份 README、CHANGELOG 与文档/描述检查，步骤 4 覆盖 `dist-mirror.test.ts` 双向差集、`dist-dts.test.ts` 与双包全量测试；已核实 `tsconfig.base.json` 开 `declaration`、`pnpm -r build` 会为新 TS 模块生成 `dist/task/batch-update.js` 与 `.d.ts`，`dist-mirror.test.ts` 会把新产物纳入集合。
- 其余：五个协议字段在四步中顺序齐全；Covers 行覆盖 AC1–AC5；`TOOL_NAMES`/`TOOL_DESCRIPTIONS`/`TOOL_SNIPPETS`/`PARAM_DESCRIPTIONS` 与 `packages/core/src/index.ts:296-310` 的导出范式真实存在；`repo/architecture` 的「插件薄投影」与「权限不新增主会话限制」一致（`tasks.ts:423-434` 的主会话硬拒只用于内容确认类工具）；PRD 的 R/AC 编号与验证方法无格式缺口。

### 阻塞项

无未决问题。上述发现均可按修复建议由主会话在计划侧直接处理，不需要用户补充决策。

## 第 2 轮复核（第 1 轮修订后）

重新读取修订后的 `plan.md`（68 行），按主会话列出的九项逐项复核，并回查真实代码与命令；本轮仍未改动计划、PRD 与任何代码文件，只追加本报告。结论：**第 1 轮的 1 个 P0、5 个 P1 全部消除，6 个 P2 全部有对应修订；本轮无新增 P0/P1，新增 5 个 P2（措辞与落点精度），不构成实施阻塞。**

### 逐项复核结论

| 复核项 | 结论 | 依据 |
| --- | --- | --- |
| core build 先于插件测试/typecheck | 已修订 | `plan.md:40` 步骤 2 Verify 先 `pnpm --dir packages/core build`，再跑 core 测试与 `cd packages/dsh-workloom && node --test test/tasks.test.ts`；`:50` Preconditions 写「core dist 已重建」，`:54` 步骤 3 Verify 同样先 build；`:65`、`:68` 步骤 4 把 `pnpm -r build` 放在 `pnpm -r typecheck` 之前。已实测 `pnpm --dir` 形式可用、从仓库根 `node --test packages/core/test/...` 可跑（84 项通过）、插件测试基线 15 项通过；插件测试导入 `../src/tooling/tasks.ts`（`tasks.test.ts:13`），core 依赖才走 `dist/index.js`。为避免改动 dist，本轮没有实际执行 build。 |
| 完整记录写回 | 已修订 | `plan.md:8` 新增设计决定「保留每项完整 TaskRecord，只在该完整对象上覆盖声明字段，禁止用六字段另造记录」；`:23` Procedure 写明 `requireTaskRecord` 读取并保留完整记录后逐个 `writeTaskRecord`。与 `read-write.ts:78-101`、`:183-192`、`:211-223` 的实际语义一致；`:8` 的「新增默认键沿用既有读时语义，验收按字段值不变判断」符合 `repo/domain-module/index.md:11-13`。 |
| updated TaskView / failures 与 err 元组 | 已修订 | `plan.md:9` 钉住 `[null, { updated, failures }]`、`updated` 每项 `{ taskRelPath, task: TaskView }`、`failures` 含 index/message；`:21` Output 钉住 `[Error \| null, ExecuteBatchUpdateTasksResult \| null]` 与 `updates[index]`；`:23` 写「经 `toTaskView` 生成 updated」与运行时 `[null,{updated,failures}]`；`:37` 写插件 `err` 非空时 `throw err`，否则返回结果。已核实 `toTaskView`（`state/view.ts:102`）可由 `state/index.ts:24` 引入且对内存记录零额外读盘，`ExecuteSetAutonomyResult`（`task-ops.ts:299-310`）可作结果对象范式。 |
| 完整注册字段和注册顺序 | 已修订 | `plan.md:37` 逐项写明 `required=[updates]`、元素 `required=[taskPath]`、`items.properties` 只列 7 键、两层 `additionalProperties=false`、`output.schema` 开放对象、`render=renderTask`、`isConcurrencySafe=true`、追加注册保持 `registered[0]=create`。宿主要求 `output.render` 为函数（`dsh-tools/lib/index.js:433-444`）、`tasks.test.ts:52` 与 `:277` 取 `registered[0]`，这两处风险已被覆盖；唯一精度问题见本轮 P2-1。 |
| 公开入口与英文文案 | 已修订 | `plan.md:17` Target 改为 `storage/index.ts` 的 `requireTaskRecord`/`writeTaskRecord`/`TaskPriority`、`state/index.ts` 的 `isArchivePath`/`toTaskView`、`workspace/locate.js` 的 `insideWorkloom`，`:20` Input 用 `Object.values(TaskPriority)`。已核实 `storage/index.ts:14-22`、`state/index.ts:24`、`locate.js:81` 确实导出这些符号，`TaskPriority` 也由 `core/src/index.ts:158` 公开。`:10`、`:24`、`:37`、`:51` 钉住英文运行资源与错误文案，符合 `repo/language/index.md:5`。 |
| 专项测试 | 已修订 | `plan.md:23` 列出别名拒绝、archive 名称普通任务放行、无 stage 活跃 completed 可改、空 updates/空资料项/禁止字段、预校验前后全文一致，以及第二项目录只读时 `updated` 仅第一项、`failures index=1`、不回滚。可行性已核实：`file-atomic.js:27-41` 的同目录临时文件会被只读目录拦下；`task-store.test.ts:1765-1783` 已有 `chmodSync(dir, 0o555)` 并恢复 `0o755` 的同款夹具；`view.ts:181` 的兼容读坑仍被「原始 status」口径绕开。 |
| 文档真实锚点 | 基本修订，仍有落点精度问题 | `plan.md:45` 改为 `README.md:243`、`README.en.md:242`、`CHANGELOG.md:1-13` 与新节标题，`:48`、`:51` 说明 PRD 要求改 CHANGELOG、不动已发布 1.1.2、分语言正向断言、否定式检查只许完整结构（对应第 1 轮 P2-6）。已核实三个文件与行号存在，`packages/dsh-workloom/dist/tooling/tasks.d.ts` 也存在；但插入位置措辞见本轮 P2-2、P2-3。 |
| 私有辅助函数 | 已修订 | `plan.md:6` 明确 `normalizeActiveTaskPath` 与 `validateUpdateEntry` 模块私有、测试只经公开入口覆盖；`:17` Target 也标注「私有」，符合 `repo/code-style/index.md:14`。 |
| dist 命令 | 已修订 | `plan.md:63` 把「同 commit」改为「dist 与源码进入同一交付清单，由主会话提交」，既守 `repo/deployment/index.md:6-8` 又不让执行器自行提交；`:65`、`:68` 的 build 顺序、`ls` 新 js/d.ts、`dist-mirror` 双向差集与 `git diff --name-only` 检查齐全。已核实 `tsconfig.base.json` 开 `declaration`，`pnpm -r build` 会产出 `dist/task/batch-update.js` 与 `.d.ts`；唯一缺口见本轮 P2-4。 |

### 本轮新增发现

#### P2-1 `isConcurrencySafe=true` 应写成函数形式

- 维度：Quality、Conformance（措辞精度）。计划锚点：`plan.md:37`。
- 事实：现有 12 个工具一律写 `isConcurrencySafe: () => true`（`tasks.ts:76` 等）；宿主 `dsh-tools/lib/pipeline.js:286-288` 会把它当函数调用 `tool.isConcurrencySafe(exec.arguments)`，裸 `true` 会抛错并被 fail-closed 成 exclusive，行为与既有工具不一致，虽然不崩溃。
- 修复建议：改为 `isConcurrencySafe: () => true`。

#### P2-2 CHANGELOG 新节的插入位置写成了「1-13 行前」

- 维度：Conformance、Quality。计划锚点：`plan.md:45`。
- 事实：`CHANGELOG.md:1` 是 `# Changelog`、`:3` 是格式说明、`:5` 才是 `## [1.1.2] - 2026-12-08`。「`CHANGELOG.md:1-13` 前新建」按字面会把 `## [Unreleased]` 放到文档标题之上，破坏 Keep a Changelog 结构；`plan.md:51` 又要求「不修改已发布 1.1.2 内容」，与含 `:13` 的范围表述容易混淆。
- 修复建议：写成「在 `CHANGELOG.md:3` 说明段之后、`:5` 的 `## [1.1.2]` 之前插入 `## [Unreleased]` 与 `### Added`」。

#### P2-3 两个 README 新小节的落点打断工作流章节叙述

- 维度：Quality。计划锚点：`plan.md:45`、`:51`。
- 事实：`README.md:243` 与 `README.en.md:242` 分别是 `### 第一阶段：计划` / `### Phase one: planning`，其上是 Mermaid 流程图（`README.md` 至 `:241`、`README.en.md` 至 `:240`），其下是 1.0–3.1 的阶段清单。把 `### 任务资料维护` / `### Task metadata maintenance` 插在流程图与阶段清单之间，会把「工作流程」章节的步骤叙述切断。两份 README 的 `## 目录`（`:7-15`）只列 `##` 级标题，因此新增 `###` 不需要改目录；但两个新标题不同义于同一锚点，分语言正向断言需按各自标题定位。
- 修复建议：把新小节移到 `### 任务拆分`（`README.md:277`）/`### Task splitting`（`README.en.md:276`）之后，或另设 `##` 级小节并同步目录；在 `:51` 写明 contract-asset 分别按中英文标题定位后再做正向检查。

#### P2-4 `git diff --name-only` 看不到未跟踪的新 dist 文件

- 维度：Conformance、Quality（`repo/deployment/index.md:6`）。计划锚点：`plan.md:65`、`:68`。
- 事实：`dist` 虽已入库，但首次生成的 `packages/core/dist/task/batch-update.js`、`.d.ts` 与 `.js.map` 在提交前是未跟踪文件，`git diff --name-only` 只列已跟踪文件的改动，因此「只允许本任务文件」与「产物缺失/残留」的核对不完整（`:68` 的 `ls` 只覆盖 `.js` 与 `.d.ts`，不覆盖残留集合）。
- 修复建议：把核对命令写成 `git status --porcelain`（必要时与 `git diff --name-only` 并用），并明确清单中允许出现的新 dist 文件与 `.js.map` 文件。

#### P2-5 新测试文件未写明 HOME 隔离与权限恢复，也漏了入参类型名

- 维度：Quality、Feasibility（测试夹具）。计划锚点：`plan.md:17`、`:23`、`:35`。
- 事实：`packages/core/test/batch-update.test.ts` 是新建测试；若它调用 `createTask` 建夹具，core 三层配置会读 `$HOME/.workloom/config`，现有同类测试都先重定向 `HOME`/`TMPDIR`（`task-store.test.ts:49-54`、`task-ops.test.ts:48-53`），并在 `config.local.json` 关掉 worktree（`task-store.test.ts:58-73`）。`:23` 的只读目录用例也需要像 `task-store.test.ts:1778` 那样恢复 `0o755` 再清理。另外 `:35` 说导出「参数/结果类型」，但 `:17` Target 只列 `ExecuteBatchUpdateTasksResult`，没有入参类型名。
- 修复建议：`:23` 补一句「复用 core 测试的 isolatedHome 与 config.local.json 夹具，只读目录用例在 finally 前恢复权限」；`:17` 补上入参类型（如 `ExecuteBatchUpdateTasksParams`），与 `:35` 对齐。

### 第 2 轮阻塞项

无未决问题，也没有需要用户拍板的开放问题。5 个 P2 均为措辞或落点精度，可由主会话直接修订；修订后的计划已具备可执行的实施条件。

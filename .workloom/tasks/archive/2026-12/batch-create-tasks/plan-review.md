Injection marker: tasks/12-09-batch-create-tasks:mxg8o0gimr21rjc3 ｜ 冲突声明（一次）：任务提示只要求「PRD 覆盖 + 代码可行性」两维评审，Executor contract 要求按 Conformance/Fidelity/Feasibility/Quality 四维度逐项审查且写入仅限 `.workloom/`；本节权威，本报告按四维执行，未改动 plan.md、prd.md 与任何代码文件。

# 计划评审报告：批量创建任务工具

## 第 1 轮评审

### 审查范围与取证

- 基线：`prd.md` 的 Requirements（R1–R7）与 Acceptance Criteria（AC1–AC5，均带验证方法），并核对 Alignment Decisions、Edge Cases and Failure Paths、`task.json` 的 alignment 摘要。
- 计划：`plan.md` 的 4 个 Design decisions 与 4 个 Steps，逐项核对 Covers / Target / Edit 五字段 / Verify。
- 规范：`.workloom/spec/repo/` 下 code-style、architecture（含 layering/dependency）、domain-module、language、deployment。
- 调研：`.workloom/tasks/12-09-batch-create-tasks/research/01-batch-create-impact.md`（消费者清单、宿主 schema 子集、hooks 与跨日边界事实）。
- 实码核对：`packages/core/src/task/storage/create.ts`（尤其 377–460）、`storage/index.ts`、`task/task-ops.ts`（150–287）、`injection/surface.ts`（27–203）、`src/index.ts`（300–310、477–481）、`packages/dsh-workloom/src/tooling/tasks.ts`（1–346）、`test/tasks.test.ts`（49–56）、`resources/workflow/workflow.md:72`、`subtask-contract.test.ts`、`contract-asset.test.ts`、`dist-mirror.test.ts`、`dist-dts.test.ts`、`README.md:277-279`、`README.en.md:276-278`、`CHANGELOG.md:1-13`、宿主 `node_modules/@deepseek-ai/dsh-tools/src/json-schema.ts:76-86`。
- 验证命令实跑（当前代码，均退出码 0）：`node --test test/task-store.test.ts test/task-ops.test.ts`（127 pass）、`node --test test/surface.test.ts`（34 pass）、`node --test test/tasks.test.ts`（15 pass）；`pnpm --dir packages/core exec node --version` 与 `pnpm --dir packages/dsh-workloom exec node --version` 均可执行，故步骤 4 的 `pnpm --dir … test` 形式可用。`node v26.13.1` 原生支持 TS 剥离，步骤级 `node --test` 命令形式成立。
- 已确认的正面事实：Covers 行覆盖全部 AC1–AC5；四个 Edit 均按 Input、Output、Preconditions、Procedure、Failure 顺序写全；Verify 均给出命令与预期退出码；计划无完整实现代码（无 after-code）；整批预校验、零写入、parent 必须为已存在任务、不走 `setActiveTask`、不做跨目录回滚、不设批次上限、插件仅做 schema/结果投影、双包 dist 同 commit 等对齐决策均被 Design decisions 与 Steps 承接；研究报告的 6 个未决问题在 Design decisions 中都有对应取向（含固定时间基准与 parent 必须已存在）。

### 结论

- P0：0 项。P1：6 项。P2：5 项。
- 计划总体方向正确，校验复用（prepare/write 拆分 + `normalizeCreateTaskParams`）与「批量走存储层」的选择符合架构与 code-style 规范，且优于研究报告建议的「批量层重复调 `createTask`」方案（后者会在写盘阶段重复校验）。
- 主要风险集中在三处：错误索引与插件抛错契约、AC3 成功路径的指针断言、数组 items schema 与宿主子集的落地细节。按 workflow.md:70 的处置纪律，P0 必须解决，P1 需修复或记录理由，P2 全部修复后才能进入 converged。

### P1 发现

#### P1-1 预校验失败的「带项目索引」契约在归一阶段断裂，插件抛错路径未写明

- 维度：Conformance / Fidelity（AC2、R3）。
- 计划锚点：`plan.md:22`（步骤 1 Procedure）、`plan.md:23`（步骤 1 Failure）、`plan.md:36`（步骤 2 Procedure）、`plan.md:37`（步骤 2 Failure）、`plan.md:8`（Design decision 4）。
- 事实：AC2 要求六种失败（含**非法 package**）「均返回带项目索引的错误」。计划只在步骤 1 Failure 把 `tasks[index]` 挂在存储层 `createTasks` 上，Design decision 4 只说预校验失败返回 `[err, null]`。但 `normalizeCreateTaskParams` 从 `executeCreateInternal` 抽出，其 `package` 必填与 `resolveCreateMode`/`resolveCreateAutonomy` 值域报错发生在 `packages/core/src/task/task-ops.ts:212-219,261-287`，实际由 `batch-create.ts` 逐项调用；步骤 2 的 Procedure/Failure 未规定在这一层包装 `tasks[index]`，也未规定插件如何处置 `[err, null]`。既有写法是抛错（`packages/dsh-workloom/src/tooling/tasks.ts:337-339`），而步骤 2 只说「返回 core 结果」。
- 风险：按计划字面执行，非法 package、非法 mode/autonomy、非对象项、额外项字段等归一阶段错误可能不带索引，AC2 无法验收；插件也可能把 `[err, null]` 当成结果返回而掩盖错误。
- 修复建议：在步骤 2 Procedure 明确「逐项归一与非空/项类型校验的任一失败，统一包装为 `tasks[index]: <原错误文本>` 后返回 `[err, null]`（可参照 research:152 增加结构化索引字段以便程序判定），再进入 `createTasks`；插件沿用 `tasks.ts:337-339` 的抛错写法，把 err 交给宿主通道；步骤 2 Failure 增列「索引不得丢失，插件不得静默丢字段或吞掉 err」。

#### P1-2 AC3 成功路径缺少「已有活跃任务 + 顶层批量创建」的指针断言

- 维度：Conformance / Fidelity（AC3、R5）。
- 计划锚点：`plan.md:15`（步骤 1 Covers AC3）、`plan.md:29`（步骤 2 Covers AC3）、`plan.md:36`（步骤 2 Procedure 的测试描述）、`plan.md:7`（Design decision 3）。
- 事实：AC3 的验证方法是「读取会话指针并运行断言」，场景是**批量创建成功的顶层任务**。Design decision 3 与步骤 2 Procedure 的「全程不读 contextKey 写指针」给出了实现层的保证，但步骤 1 的 Edit 完全没提活跃指针，步骤 2 的测试描述只写「全部预校验失败零 hooks/零指针变化」（失败路径）与「合法创建」，没有成功路径的指针断言。可直接照抄的现存口径在 `packages/core/test/task-ops.test.ts:1082-1107`（`resolveActiveTask` 前后对比），计划未指向它。
- 风险：Covers 声明覆盖 AC3，但没有任何 Edit 描述 AC3 要求的测试行为；Checker 会拿不到 AC3 的红绿证据，且「顶层任务不抢指针」这一最关键的差异点可能只靠实现推断而不被测试钉住。
- 修复建议：步骤 2 Procedure 增加用例「已有活跃任务的会话下批量创建两个顶层任务，创建前后 `resolveActiveTask` 完全一致，且工具结果不含指针写入」，并注明复用 `task-ops.test.ts:1082-1107` 的取指针口径；步骤 1 Failure 补一句「createTasks 不触碰会话指针」；把该用例写进 `test/batch-create.test.ts` 与 `test/tasks.test.ts` 的测试清单。

#### P1-3 固定时间基准的传递机制不明，跨零点批次的派生路径预检可能失真

- 维度：Feasibility / Quality（任务重点「固定时间」，PRD Assumptions 与 research 未决问题 6）。
- 计划锚点：`plan.md:6`（Design decision 2）、`plan.md:22`（步骤 1 Procedure）。
- 事实：步骤 1 Procedure 同时写「prepareTaskCreation 返回…与固定 now」和「createTasks … 使用同一 now 和 reservedSlugs/reservedPaths 预检」，但没说共享 now 如何传入。当前 `packages/core/src/task/storage/create.ts:395` 是「单次取 now」放在 `createTaskInternal` 内部；若把该函数写前部分原样抽成 prepare，每项 prepare 会各自 `new Date()`，与「同一 now」矛盾。目录名 `${formatMonthDay(now)}-${slug}`（`:396`）使跨零点批次的两项同 slug 落到不同 `MM-DD`，`reservedPaths` 基于各自 now 计算就查不出这类冲突。
- 风险：Design decision 明确采用固定时间基准，但步骤层没有可执行机制，执行者按现状抽取会退化成逐项取时间，批内派生路径冲突预检在边界时点失效。
- 修复建议：步骤 1 Procedure 写明「createTasks 一次性取 `now`，经选项对象传给每项 prepareTaskCreation，单任务路径由 createTask 自行取一次后同样传入；`dirName`、`taskRelPath`、reservedPaths 与 task.createdAt 全部由该 `now` 派生」；按 code-style `params` 规则，prepare 的入参超过 3 个时用 `<PascalCase函数名>Params` 形式的对象封装（含 `now`、`reservedSlugs`、`reservedPaths`），并在 Edit 中给出该选项对象名。

#### P1-4 数组 items schema 的字段、枚举与描述未落地，宿主子集关键字白名单写窄了

- 维度：Feasibility / Fidelity（AC4、R1、R6；任务重点「宿主数组 schema 子集」）。
- 计划锚点：`plan.md:9`（Design decision 5）、`plan.md:30`（步骤 2 Target）、`plan.md:36`（步骤 2 Procedure）、`plan.md:34`（步骤 2 Output）。
- 事实：AC4 要求「工具 schema 包含全部单任务字段，说明包含整批预校验和活跃任务不变规则」，AC4 验证方法点名 surface、插件 schema 与文档契约测试。步骤 2 只说「插件注册数组 items schema」与「surface 增加 taskBatchCreate 与 tasks 参数描述」，没有规定 `items.properties` 必须复刻 `packages/dsh-workloom/src/tooling/tasks.ts:55-70` 的八个字段（含 `MODES`/`AUTONOMY` 枚举与 `PARAM_DESCRIPTIONS` 描述常量），也没要求 `TOOL_DESCRIPTIONS.taskBatchCreate`、`TOOL_SNIPPETS.taskBatchCreate`、`PARAM_DESCRIPTIONS.tasks` 的文案写明整批预校验与活跃任务不变。Design decision 5 把宿主支持关键字限定为 `type/properties/required/items/additionalProperties`，而宿主 `CONSTRAINT_KEYWORDS` 还含 `enum`/`const`、`ANNOTATION_KEYWORDS` 含 `description`（`node_modules/@deepseek-ai/dsh-tools/src/json-schema.ts:76-86`）；`description` 是承载 R6 说明的必需项，`enum` 是复刻单任务字段的必需项。`TOOL_SNIPPETS` 与 `TOOL_NAMES` 键集相等由 `packages/core/test/surface.test.ts:50-56` 强制。
- 风险：字面按 Design decision 5 执行会漏掉 `enum` 与 `description`，AC4 的 schema/说明断言无法通过；字段不齐则 R1 的「每项支持单任务创建已有字段」不成立。
- 修复建议：Design decision 5 改为「只使用宿主子集内的 `type/properties/required/items/enum/additionalProperties` 与 `description` 注解，不用 `minItems`，非空数组与项类型由 core 校验」；步骤 2 Procedure 明确「`items` 为 object，`properties` 逐字段复刻 create 的八字段并复用 `PARAM_DESCRIPTIONS`、`MODES`、`AUTONOMY`，`required` 为 `['title','package']`，`additionalProperties: false`；顶层 `required` 为 `['tasks']`」；同时写明四张表的新键文案必须包含整批预校验、parent 必须已存在、活跃任务不变三条规则。

#### P1-5 新工具注册顺序未约束，与 `registered[0]` 消费者冲突

- 维度：Feasibility / Quality（code-style 的 red-green-expectations，AC1/AC4 的插件测试）。
- 计划锚点：`plan.md:30`（步骤 2 Target 的 `registerTaskTools`）、`plan.md:36`（步骤 2 Procedure）、`plan.md:39`（步骤 2 Verify）。
- 事实：`packages/dsh-workloom/test/tasks.test.ts:49-56` 的 `setupCreateTool()` 用 `registered[0]` 取 create 工具并断言 `def.name === 'workloom_task_create'`；研究报告 `:136` 与 `:156` 明确警示「新增工具若插在 create 之前会打乱这个索引」。`registerTaskTools` 目前按序注册 12 个任务工具（`packages/dsh-workloom/src/tooling/tasks.ts:46-286`）。计划没有说明新工具注册位置，也没有把该测试消费者列入 Target 或 Procedure。
- 风险：执行者若把 `workloom_task_batch_create` 注册在 create 之前，`registered[0]` 断言与后续多个既有测试立刻变红，步骤 2/3 的 Verify 命令（`node --test test/tasks.test.ts`）直接非零，属于按计划执行即可触发的可行性风险。
- 修复建议：步骤 2 Procedure 明确「新工具注册追加在 `registerTaskTools` 现有 12 个 `tools.register` 之后，保持 `registered[0]` 仍为 `workloom_task_create`」，或改为按 name 查找并同步修订 `setupCreateTool`；把 `test/tasks.test.ts:49-56` 与研究报告 `:134-136` 的消费者清单写进步骤 2 的 Input/Target，作为红绿清单依据。

#### P1-6 步骤 3 的 `CHANGELOG.md` 的 Unreleased 段不存在

- 维度：Feasibility（锚点定位）/ Conformance（Target 需锚到真实文件与位置）。
- 计划锚点：`plan.md:44`（步骤 3 Target）、`plan.md:50`（步骤 3 Procedure）。
- 事实：`CHANGELOG.md:1-13` 以 `## [1.1.2] - 2026-12-08` 起始，全文件没有 `## [Unreleased]` 段；研究报告 `:143` 只说「按 Keep a Changelog 分节，新增功能走 `### Added`」。Target 写成「`CHANGELOG.md` 的 Unreleased」，指向一个当前不存在的锚点；Procedure 只说「CHANGELOG 记录新工具」，未写明新建段。
- 风险：锚点无法在当前代码中唯一定位；执行者可能把新条目插进已发布版本 1.1.2 的 `### Added`，破坏 Keep a Changelog 分节与 R7 的文档同步要求。
- 修复建议：Target 改为 `CHANGELOG.md:1-13`（或 `:1-5`），Procedure 明确「新建 `## [Unreleased]` 段并在其下 `### Added` 增一条 `workloom_task_batch_create` 说明，不改动已发布的 1.1.2 段」。

### P2 发现

#### P2-1 步骤 1 的 Input 行号上限少一行

- 维度：Conformance（锚点精确性）。
- 计划锚点：`plan.md:19`（`Input: createTaskInternal:377-459`）。
- 事实：`packages/core/src/task/storage/create.ts:377` 起的函数体止于 `:460`（`:459` 是 `return { taskRelPath, task }` 的下一行注释前，`:460` 才是闭合花括号）。
- 修复建议：改为 `createTaskInternal:377-460`。

#### P2-2 工具数量注释这一消费者未进入任何步骤的 Target/Procedure

- 维度：Quality（code-style `red-green-expectations` 的「计数形式措辞变体」）/ Conformance。
- 计划锚点：`plan.md:30`（步骤 2 Target 的 surface 四张表与 tasks.ts）、`plan.md:44`（步骤 3 Target）、`plan.md:47`（步骤 3 Input 仅泛指「逐字 pin 消费者清单」）。
- 事实：`packages/core/src/injection/surface.ts:27` 写「十五个工具名（十二个任务工具 + …）」，`packages/dsh-workloom/src/tooling/tasks.ts:6` 写「十一个工具的编排」、`:42-43` 写「注册十一个任务管理工具」，且后者与实际的 12 个已经不符；研究报告 `:134-135` 明确列为需订正项，`:155` 列入改动点清单。新增第 16 个工具后这些中文计数注释会继续失真。
- 修复建议：把这三处注释加入步骤 2/3 的 Target，并在 Procedure 写明「按新工具数量订正计数注释，枚举计数措辞变体（含括注中的任务工具计数）」，避免只改英文工具名表而漏掉中文计数句。

#### P2-3 AC2 的六类失败与 PRD Edge Cases 未逐项落到测试行为，Failure 漏写「不执行 hooks」

- 维度：Fidelity / Conformance（AC2、R3 与 Edge Cases）。
- 计划锚点：`plan.md:23`（步骤 1 Failure）、`plan.md:36`（步骤 2 Procedure 的测试描述）。
- 事实：AC2 点名六类失败并要求「任务目录和 hooks 计数保持原样」；PRD Edge Cases 另点名「title 派生 slug 与另一项显式 slug 冲突」「子任务/顶层都不抢活跃任务」「不产生临时文件残留或半写入 task.json」。步骤 2 用「全部预校验失败零 hooks/零指针变化」「合法创建」「部分运行时失败回执」概括，未逐个列出；步骤 1 Failure 未写「不执行 hooks」（只在 `plan.md:8` 的 Design decision 4 出现）。研究报告 `:93` 已把批内三类新检查列清。
- 修复建议：步骤 1/2 的 Procedure 逐项列出用例名与预期（空批次、非法 package、非法 slug、批内同 slug、派生 slug 撞显式 slug、批内同派生路径、现有目录冲突、非法 parent、每项零 hooks、指针不变、运行时已完成 results + 失败 index、无临时文件残留）；步骤 1 Failure 补「预校验失败不执行 hooks」。

#### P2-4 `normalizeCreateTaskParams` 的导出边界与 `executeBatchCreateTasks` 的签名/结果形状未写明

- 维度：Conformance（Procedure 行为不完整）/ Feasibility（符号可见性）。
- 计划锚点：`plan.md:30`（步骤 2 Target）、`plan.md:36`（步骤 2 Procedure）、`plan.md:34`（步骤 2 Output）。
- 事实：`resolveCreateMode`/`resolveCreateAutonomy` 当前是 `task-ops.ts` 私有函数（`:261`、`:278`），`executeCreateTask` 三参含 `contextKey`；`batch-create.ts` 是 `src/task/` 下的新文件，按 architecture/layering 与 `storage/index.ts:10-11` 的约定，同子包内可直引 `./task-ops.ts`，但被复用的归一函数必须显式导出，否则计划中的「供单/批量复用」无法实现。Output 只说「批量结果含 results/failures」，未固定字段名与每项 `taskRelPath`/`task`/`nextStepNote` 形状（R4 要求逐项返回这三项），也未说明 `executeBatchCreateTasks` 是否接收 `contextKey`（应与 Design decision 3 一致：不接收）。
- 修复建议：步骤 2 Procedure 写明「`task-ops.ts` 导出 `normalizeCreateTaskParams`，`batch-create.ts` 经 `./task-ops.ts` 同子包直引；`executeBatchCreateTasks(cwd, params)` 不含 `contextKey`；结果类型固定为 `{ results: Array<{ taskRelPath, task, nextStepNote }>, failures: Array<{ index, message }> }`，`nextStepNote` 复用 `TASK_CREATE_NOTE`/`TASK_CREATE_LIGHT_NOTE` 的 mode 分档（`task-ops.ts:249-252`）」，并在 Target 标注 core index 需导出该结果类型。

#### P2-5 步骤 4 的产物检查、diff 范围与「同次提交」缺可验证命令与纪律边界

- 维度：Conformance（可验证的验证命令）/ Quality（deployment 规范）。
- 计划锚点：`plan.md:58`（步骤 4 Target）、`plan.md:64`（步骤 4 Procedure）、`plan.md:66`（步骤 4 Verify）。
- 事实：Procedure 要求「检查新模块 js/d.ts 产物、dist 双向差集和 git diff 范围；dist 与源码同次提交」，但 Verify 只有 `pnpm lint && pnpm -r typecheck && pnpm -r build && pnpm --dir packages/core test && pnpm --dir packages/dsh-workloom test`；`packages/core/test/dist-mirror.test.ts:35-48` 与 `packages/dsh-workloom/test/dist-mirror.test.ts:44-58` 只比对 `.js` 集合，`packages/core/test/dist-dts.test.ts:20-34` 只守手写 `.d.ts` 锚点，新模块的生成 `.d.ts`（`tsconfig.base.json` 开启 declaration）没有对应检查命令。另外执行器常驻纪律是「不提交、不推送」，`.workloom/spec/repo/deployment/index.md:6` 的「同 commit 重建并提交」是交付纪律，Procedure 未点明由谁执行。
- 修复建议：步骤 4 Verify 增列产物存在性命令（例如 `ls packages/core/dist/task/batch-create.{js,d.ts} packages/dsh-workloom/dist/tooling/tasks.d.ts`）与 `git diff --name-only` 的范围核对及预期结果（仅本任务源码、资源、文档、测试与双包 dist）；Procedure 把「同次提交」表述为「dist 与源码进入同一交付清单，由主会话提交，执行器不提交」，避免与执行器纪律冲突。

### 其他说明

- 未发现 PRD 格式缺口：Requirements 有 R1–R7 编号，AC1–AC5 均带「验证方法」，AC 与 R 的覆盖映射完整；Alignment Decisions 六条均被计划承接；未发现超出 Scope 的批量启动/确认/归档或单任务字段、hooks、默认模式语义改动。
- 计划中不含完整实现代码或新文件全文，符合 workflow.md:68 的 Authoring bar；四个 Edit 的五个协议字段顺序正确且均非空，无需写 `none`。
- 无无法自行判定的缺口，本轮无阻塞项需要主会话汇总给用户。

## 第 2 轮复核（第 1 轮 11 项处置结果）

### 复核方式

- 读取修订后的 `plan.md`（mtime 22:57，第 1 轮为 22:43），逐项对照第 1 轮发现的计划锚点与实码。`prd.md`（22:28）、`create.ts`、`tasks.ts`、`CHANGELOG.md` 的 mtime 未变，`git diff --name-only` 当前为 0 行；本轮未改动计划、PRD 或任何代码文件。
- 复核实码锚点：`create.ts:377/395/460`、`test/tasks.test.ts:49-56`、`surface.ts:27`、`tasks.ts:6,42`、`CHANGELOG.md:1-13`、宿主 `json-schema.ts:76-86`（`enum` 属 CONSTRAINT_KEYWORDS，`description` 属 ANNOTATION_KEYWORDS）；`packages/dsh-workloom/dist/tooling/tasks.d.ts` 存在，`dist/task/batch-create.js|d.ts` 属实现后产物，当前不存在属预期。

### 逐项结论

| 第 1 轮发现 | 修订锚点 | 复核结论 |
| --- | --- | --- |
| P1-1 错误索引/插件抛错 | `plan.md:8,23,36,37` | 已修订。归一、项类型、额外字段、预校验各阶段统一包装为 `tasks[index]: <原错误>` 并返回 `[err, null]`；步骤 2 Procedure 写明「任一错误包装 tasks[index] 并返回 [err,null]」、Failure 写明「插件抛 err 且不吞字段」，与 `packages/dsh-workloom/src/tooling/tasks.ts:337-339` 既有抛错写法一致；步骤 1 Failure 保留「带 tasks[index] 的 err，零写入、零 hooks、零指针变化」。AC2 六类失败与 R3 的「可判定错误」有着落。 |
| P1-2 成功路径活跃指针 | `plan.md:23,34,36` | 已修订。步骤 2 Procedure 新增「已有活跃会话成功创建两个顶层任务前后 resolveActiveTask 完全一致」，与 `packages/core/test/task-ops.test.ts:1082-1107` 的取指针口径一致；Output 固定 `executeBatchCreateTasks(cwd, params)` 不含 contextKey，步骤 1 Failure 补「createTasks 不含任何会话指针写口」；失败路径的「零指针变化」仍在。AC3 验证方法「读取会话指针并运行断言」已有对应行为。 |
| P1-3 固定 now 传参 | `plan.md:6,16,20,22` | 已修订。Design decision 2 与步骤 1 Procedure 明确「createTasks 入口只取一次 now」，`PrepareTaskCreationParams` 对象承载 params、now、reservedSlugs、reservedPaths；单任务 `createTask` 也取一次 now 并走同一 prepare；目录、taskRelPath、预留路径与 createdAt 从同一 now 派生。`PrepareTaskCreationParams` 命名符合 code-style 的 `<PascalCase函数名>Params` 规则，跨零点派生路径不再各自取时，原先矛盾消除。 |
| P1-4 完整 items schema | `plan.md:9,33,34,36,50` | 已修订。Design decision 5 的关键字白名单补为 type/properties/required/items/enum/additionalProperties 与 description 注解，并保留「不用 minItems、非空与项类型由 core 校验」，与宿主 `json-schema.ts:76-86` 相符；步骤 2 Procedure 固定 items 为 object、八字段复刻、复用 PARAM_DESCRIPTIONS/MODES/AUTONOMY、`required=[title,package]`、`additionalProperties=false`、顶层 `required=[tasks]`；surface 新键写明整批预校验、parent 已存在、活跃任务不变；步骤 3 Procedure 补「插件测试检查描述和完整数组 schema」。AC4 的 schema 与说明要求可验收。 |
| P1-5 注册顺序 | `plan.md:30,33,34,36,37` | 已修订。Input 明列 `test/tasks.test.ts:49-56` 的 `registered[0]` 消费者，Target 纳入 `setupCreateTool` 测试；Procedure 要求「新注册追加在现有任务工具之后，保持 registered[0]=create」，Output 声明「既有 create 注册顺序不变」，Failure 明令「新工具不得插在 create 前」。原先会让步骤 2/3 Verify 变红的风险已排除。 |
| P1-6 新建 Unreleased | `plan.md:44,48,50,51` | 已修订。Target 改为 `CHANGELOG.md:1-13` 的「新 Unreleased 段」（该锚点现为插入位置，实测文件从 `## [1.1.2]` 起始）；Procedure 明确「在 CHANGELOG 已发布 1.1.2 前新建 `## [Unreleased]` + `### Added`，只加本工具条目」，Failure 拦「条目写入已发布版本」。锚点可唯一定位，Keep a Changelog 分节不会被破坏。 |
| P2-1 行号上限 | `plan.md:19` | 已修订为 `createTaskInternal:377-460`，与 `create.ts:377` 起、`:460` 闭合花括号一致。 |
| P2-2 计数注释 | `plan.md:30,36,47` | 已修订。`surface.ts:27` 与 `tasks.ts:6,42` 进入步骤 2 Target，步骤 3 Input 纳入「计数措辞」，Procedure 写「计数注释按新实际数量订正」。覆盖研究报告 `:134-135,155` 的计数形式措辞变体，符合 code-style red-green-expectations 的消费者枚举要求。 |
| P2-3 测试清单 | `plan.md:22,23,36,50` | 已修订。步骤 1 Procedure 逐项列出空批次、非法 package、非法 slug、批内同 slug、派生 slug 撞显式 slug、同派生路径、现有目录、非法 parent、零 hooks、零指针变化、无临时文件、运行时 results+失败 index；Failure 补「零 hooks」与「不留半写入 task.json」；步骤 2 补成功路径指针断言与部分失败回执，步骤 3 补插件 schema 断言。AC2 与 PRD Edge Cases 均可逐项验收。 |
| P2-4 导出与结果类型 | `plan.md:30,34,36` | 已修订。Procedure 明确「task-ops.ts 导出 normalizeCreateTaskParams 供 batch-create.ts 同子包直引，executeCreateInternal 也复用」「core index 导出函数和参数/结果类型」；Target 列入 `ExecuteBatchCreateTasksParams`、`ExecuteBatchCreateTasksResult`；Output 固定 `{ results: Array<{taskRelPath, task, nextStepNote}>, failures: Array<{index, message}> }` 与不含 contextKey 的签名，nextStepNote 复用 `TASK_CREATE_NOTE`/`TASK_CREATE_LIGHT_NOTE`。导出边界符合 architecture/layering 的同子包直引约定。 |
| P2-5 产物命令与提交边界 | `plan.md:62,64,65,67` | 已修订。Verify 追加 `ls` 检查三个产物路径（`dist/task/batch-create.js|d.ts` 与 `dist/tooling/tasks.d.ts`，与 core tsconfig 的 rootDir/outDir 一致）；Procedure 写明用 dist-mirror 查双向差集、用 `git diff --name-only` 限定范围；Output 明确「dist 和源码进入同一交付清单，由主会话提交，执行器不提交」，Failure 拦「diff 出现任务外文件」。与 deployment 规范及执行器不提交纪律不再冲突。 |

### 复核后的整体结论

- 第 1 轮 6 个 P1、5 个 P2 全部处置到位；本轮新增发现 0 项（P0 0、P1 0、P2 0），无阻塞项需要主会话汇总给用户。
- 四维复核：Conformance 上四个 Edit 仍按 Input/Output/Preconditions/Procedure/Failure 顺序写全，Target 锚到真实文件与符号，Verify 命令与预期结果齐备且无完整实现代码；Fidelity 上 Covers 仍覆盖 AC1–AC5，对齐决策与 Scope 边界未漂移，PRD 的 R/AC 编号与验证方法无缺口；Feasibility 上新增锚点均可定位（含 `CHANGELOG.md:1-13` 与 `test/tasks.test.ts:49-56`），宿主关键字与 `registered[0]` 消费者已对齐；Quality 上复用 prepare/write 拆分与同子包直引，符合 code-style、architecture、domain-module、language 与 deployment 规范。
- 计划具备进入实现阶段的条件；后续代码评审由 Checker 负责。

### 非阻塞观察（不构成新发现，不需要再修订）

- `git diff --name-only` 只列已跟踪改动：实测当前为 0 行，本任务的新源码、新测试与新增 dist 文件都是未跟踪文件，不会出现在结果里。步骤 4 若要完整核对交付范围，建议同时看 `git status --short`；`ls`、dist-mirror 与步骤级测试已经覆盖产物本身，不影响 AC5。
- `plan.md:51` 的 Failure 把「条目写入已发布版本」表述为「契约测试失败」，但 `contract-asset.test.ts` 与 `subtask-contract.test.ts` 只读取 `resources/workflow/workflow.md`，不读 CHANGELOG。该条更宜写成「文档检查失败/停止交付」；属措辞粒度，Procedure 的「只加本工具条目」与「已发布 1.1.2 前新建」已给出实际约束，不影响 AC4。

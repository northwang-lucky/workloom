tasks/12-09-batch-update-tasks:mxg89y6qkkw1dayu

# 批量修改任务工具：代码实现影响面调研

调研报告，供任务 `12-09-batch-update-tasks` 的实现者直接消费。协议冲突声明（只说一次）：执行契约要求“先读 plan.md 再行动”，但本任务目录只有 `prd.md`，没有 `plan.md`（目录清单：`.workloom/tasks/12-09-batch-update-tasks/`）；因此按角色例外，改以 `prd.md` 的 Goal / Scope / Requirements / Acceptance Criteria 四节作为研究框架。

> Scope: `packages/core/src/task/**`（storage / state / task-ops）、`packages/core/src/injection/surface.ts`、`packages/core/src/index.ts`、`packages/dsh-workloom/src/tooling/tasks.ts`、双包测试与 `dist` 纪律、`README.md` / `README.en.md` / `CHANGELOG.md`、宿主 `dsh-tools` 的 schema 处理。
> Format: `##` 标题写本节一句话结论；每条结论锚定 `path:line`（相对仓库根）；关键代码以围栏块摘录；无锚点的结论标注 unverified 并保留在本报告中。

## 六个资料字段在 task.json 里有明确落点，写入面只有一条原子写口。

`TaskRecord` 的六个字段全部是 task.json 顶层字段，写入只经 `writeTaskRecord`（临时文件 + rename 原子替换）。

| 主题 | 事实（含锚点） |
| --- | --- |
| 字段落点 | `title`/`description`/`priority`/`assignee`/`scope`/`notes` 都是 `TaskRecord` 顶层属性 — `packages/core/src/task/storage/records.ts:231`、`:232`、`:236`、`:240`、`:248`、`:253`（接口整体 `records.ts:228-276`） |
| 字段语义 | `priority` 落盘原值为字符串，取值域 P0/P1/P2/P3 — `packages/core/src/task/storage/records.ts:55-58`、`:81-86` |
| 缺省值 | create 侧缺省：`description:''`、`priority:P2`、`assignee:''`、`scope:''`、`notes:''` — `packages/core/src/task/storage/create.ts:167`、`:169`、`:173`、`:182`、`:187`；`DEFAULT_PRIORITY = P2` 见 `packages/core/src/task/storage/records.ts:89` |
| 写口唯一 | `writeTaskRecord(root, taskRelPath, record)` → `writeFileAtomic` — `packages/core/src/task/storage/read-write.ts:183-192`；原子写实现见 `packages/core/src/workspace/file-atomic.js:27-41` |
| 落盘形状 | 序列化用 2 空格缩进并剔除运行时附带的 `taskRelPath` — `packages/core/src/task/storage/read-write.ts:211-223` |

```ts
// packages/core/src/task/storage/read-write.ts:183-192
export function writeTaskRecord(
  root: string,
  taskRelPath: string,
  record: TaskRecordWithPath | TaskRecord,
): void {
  writeFileAtomic(
    join(insideWorkloom(root, taskRelPath), FILE_NAMES.taskJson),
    serializeTask(record),
  )
}
```

- 写回前记录必过 `normalizeTaskRecord`：补 `hooks`/`check`/`alignment`/`planConfirmation`/`case`/`overrides`/`dispatches`/`parent`/`children`/`autonomyLog` 默认值，并显式 `delete record.subtasks` — `packages/core/src/task/storage/read-write.ts:112-163`（删除语句在 `:132-133`）。
- 结论：**“只修改声明字段”在值语义成立，但文件形状会被归一**。老任务被批量改一次资料后，task.json 会多出 `alignment: null`、`planConfirmation: null`、`autonomyLog: []` 等键。PRD R5 的断言应按“值不变”写，不要按“文件逐字节不变”写。
- 结论：**改 `title` 不会同步 prd.md 的 H1**。create 用 `task.title` 生成骨架 H1 — `packages/core/src/task/storage/create.ts:221-227`；结构门禁只要求 H1 存在、不要求与 task.json 一致 — `packages/core/src/task/prd-structure.ts:310-316`。因此不会因此触发门禁失败，但会出现 title 与 prd.md H1 漂移（需在工具说明里交代，或明确不联动）。

## core 与 schema 双层都必须自查额外字段，因为宿主不保证执行嵌套 additionalProperties。

schema 层用 `additionalProperties: false` 表达“允许字段白名单”，但它只是给模型看的提示；真正的闸门必须在 core。

| 主题 | 事实（含锚点） |
| --- | --- |
| 现有 schema 形状 | 每个任务工具都是裸 JSON Schema（`type/properties/required/additionalProperties`），根层 `additionalProperties: false` — `packages/dsh-workloom/src/tooling/tasks.ts:52-74`（create）、`:82-91`（start）、`:241-247`（archive） |
| 宿主注册期校验 | `tools.register` 只对 `output.schema` 调 `assertSupportedJsonSchema`，对入参 `parameters` 不做 schema 校验 — `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/lib/index.js:433-444` |
| 入参校验路径 | 入参校验只存在于 `defineTool` / `validateArgs` 这条 DSL 路径（`parameterSchemaSpecToJsonSchema` + `validateJsonSchemaValue`）— `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/lib/index.js:266-330`；本插件走的是裸 schema register，不进这条路径 |
| 入参 schema 的真实用途 | 裸 schema 的 `parameters` 只被 `projectToolSchema` 投影给模型 — `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/lib/index.js:366-374` |
| 关键词子集 | 宿主支持的 JSON Schema 关键词含 `items`（数组可带元素 schema）— `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/lib/types/json-schema.js:209` |

- 结论：PRD 的风险判断成立 —— “额外字段被薄适配层静默吞掉”。实现要求：
  1. schema 层：根对象与 `updates` 的元素对象都写 `additionalProperties: false`，元素属性只列 `taskPath` + 六个资料字段（模型可见的契约）。
  2. core 层：`executeBatchUpdateTasks` 内对每项做键白名单检查，出现 `stage` / `alignment` / `children` / `status` / `mode` 等未声明键即拒绝该项并让整批零写入。**core 这层是唯一强制闸门**，schema 只是提示。
- 结论：本仓库目前**没有任何带数组参数的工具**（`type: 'array'` 在 `packages/dsh-workloom/src/` 与 `packages/core/src/` 内零命中），批量工具是第一个；schema 写法无先例可抄，需按宿主支持的关键词子集手写并靠插件测试钉住。

## 整批预校验可以做到真正零写入，但状态与路径判定必须绕开兼容读的两个坑。

预校验顺序应是“读全部记录 → 全量校验 → 再逐个写”，这样输入错误阶段不碰任何文件。

| 主题 | 事实（含锚点） |
| --- | --- |
| 读记录 | `requireTaskRecord` 读 task.json；缺失抛 `task.json missing`，损坏抛解析错误 — `packages/core/src/task/storage/read-write.ts:78-101`（缺失分支 `:85`） |
| 路径越界防护 | `insideWorkloom` 只保证解析结果不越出 `.workloom`，越界抛错 — `packages/core/src/workspace/locate.js:81-88` |
| 归档判定 | `isArchivePath` 只认“首段 = tasks 且次段 = archive” — `packages/core/src/task/state/view.ts:250-253` |
| 状态判定 | `statusOfStage`：`archived` 与 `completed` 都映射为 `completed` — `packages/core/src/task/state/view.ts:141-147` |
| 阶段推导 | 落盘 `stage` 命中新枚举时优先；否则 `status === 'completed'` 或归档路径读作 `archived` — `packages/core/src/task/state/view.ts:174-199`（关键行 `:181`） |
| 完成态落盘 | `migrateTask` 同一次落盘写 `status` 与 `stage` — `packages/core/src/task/state/migrate.ts:226-227`；`STAGES.COMPLETED='completed'`、`STAGES.ARCHIVED='archived'` — `packages/core/src/task/state/values.ts:30-39` |

实测（用仓库当前 dist 跑的探针，不是推断）：

```text
"tasks/archive/2026-12/foo"      => inside: <root>/.workloom/tasks/archive/2026-12/foo   isArchivePath: true
"./tasks/archive/2026-12/foo"     => inside: <root>/.workloom/tasks/archive/2026-12/foo   isArchivePath: false
"tasks/../tasks/archive/2026-12/foo" => inside: <root>/.workloom/tasks/archive/2026-12/foo isArchivePath: false
"tasks/../../etc/passwd"         => inside: THROW: workloom: path escapes .workloom directory
"/abs/path"                      => inside: THROW: workloom: path escapes .workloom directory
```

- 结论（**必须处理**）：`isArchivePath` 对别名敏感。`./tasks/archive/...` 与 `tasks/../tasks/archive/...` 经 `insideWorkloom` 解析后确实落在归档区，但 `isArchivePath` 判为 false。批量工具必须先对 taskPath 做路径归一（`join`/`resolve` 语义）再判归档，或直接对解析后的绝对路径判归档区，否则 PRD 的“归档路径不得通过别名或相对路径绕过”会被绕过。
- 结论（**必须处理**）：区分“completed-not-archived”和“archived”不能看 `view.status`（两者都是 `completed` — `packages/core/src/task/state/view.ts:141-147`），必须看原始记录的 `stage`（`completed` vs `archived`）或路径是否在归档区。
- 推论（**边界行为，需实现者确认**）：老任务（无 `stage` 字段且 `status=completed`）按兼容读规则被读作 `archived` — `packages/core/src/task/state/view.ts:181`，因此这类任务会被判为归档只读。若 PRD 要求“completed-not-archived 可改资料”，就得改成按 `status === 'completed'` 且路径非归档来放行，而不是按 `stage`。
- 结论：批内重复的 `taskPath` 直接拒绝，不做数组合并（PRD Edge Case），校验发生在任何写之前。

## 副作用面很窄：批量改资料天然不触发 hooks、不动活跃指针，但必须避免活跃任务回退。

| 主题 | 事实（含锚点） |
| --- | --- |
| hooks 执行点 | `runTaskHooks` 只在 create / start / finish / archive 四处被调 — `packages/core/src/task/storage/create.ts:453`、`packages/core/src/task/task-ops.ts:457`、`:706`、`:918`；实现见 `packages/core/src/task/storage/list-archive.ts:45-56` |
| 活跃指针写入点 | `setActiveTask` — `packages/core/src/task/state/pointers.ts:60` 起；编排层只在 create（`packages/core/src/task/task-ops.ts:245`）与 start（`packages/core/src/task/task-ops.ts:453`）调用 |
| 路径解析两种语义 | `resolveTaskRelPath` 缺省回退活跃任务 — `packages/core/src/task/task-ops.ts:112-132`；`requireTaskRelPath` 必填不回退 — `packages/core/src/task/task-ops.ts:142-145` |
| 子代理工具面 | 插件注册的工具不进执行器默认白名单，只能靠 `tools.includes` 补入 — `packages/core/src/dispatch/executor-tools.ts:8-11`、`:86-88` |
| 主会话专属写法 | align / case / planreview 按 `delegationDepthOf(agent) > 0` 硬拒绝 — `packages/dsh-workloom/src/tooling/tasks.ts:423-434`、`:455-473`、`:480-505` |

- 结论：批量改资料只要**不调用** `runTaskHooks` 与 `setActiveTask`，就天然满足 R6 的“不触发 hooks / 不改活跃指针”。写 task.json 不会触发任何 hook。
- 结论：批量工具的 `taskPath` 必须显式给定，因此要用 `requireTaskRelPath` 语义而不是 `resolveTaskRelPath` — `packages/core/src/task/task-ops.ts:142-145`；否则“漏传 taskPath”会意外落到当前活跃任务。
- 结论（**未在 PRD 中出现，需实现者拍板**）：PRD 没有说批量改资料是否限主会话。参考面：改资料属于例行维护（与 create/start/check/autonomy 同级，均不限制），而内容确认类工具才限制主会话 — `packages/dsh-workloom/src/tooling/tasks.ts:423-434`。

## 结果形状可沿用既有 execute* 约定，但批量结果的渲染体积会随批大小线性增长。

| 主题 | 事实（含锚点） |
| --- | --- |
| create 结果形状 | `{ taskRelPath, task, nextStepNote }` — `packages/core/src/task/task-ops.ts:171-177`、返回处 `:249-252` |
| list 结果形状 | `{ tasks: TaskSummary[] }` — `packages/core/src/task/task-ops.ts:1299-1327` |
| autonomy 结果形状 | `{ taskRelPath, task }`（`task` 为 `TaskView`）— `packages/core/src/task/task-ops.ts:299-310`、`:325` |
| 视图形状 | `TaskView` = 原始记录 + 映射后的 `status`/`mode`/`stage`/`casePhase`/`planReview`/`autonomy` — `packages/core/src/task/state/view.ts:46-61`、映射函数 `:102-120` |
| 错误元组约定 | 编排层统一返回 `[err, result]`，`err` 在首位 — `packages/core/src/task/task-ops.ts:189`、`:314-315`、`:1309-1325` |
| 错误前缀 | 编排层用 `ERR_PREFIX.taskTool`（`'workloom task tool'`）— `packages/core/src/injection/surface.ts:206-211`；存储层用 `'workloom task'` — `packages/core/src/task/storage/records.ts:21` |
| 渲染投影 | 任务工具统一 `renderTask`：把整个结果 JSON 序列化成单块文本 — `packages/core/src/injection/surface.ts:510-513` |
| 输出 schema | 现有任务工具统一 `output: { schema: { type: 'object', additionalProperties: true }, render: renderTask }` — `packages/dsh-workloom/src/tooling/tasks.ts:75`、`:93`、`:119`、`:275` |

- 建议形状（unverified，属建议而非事实）：`{ updated: [{ taskRelPath, task }], updatedCount }`，`updated` 严格按输入顺序，与 R6 对齐；`task` 用 `TaskView`（含映射后的 status/stage），调用方可直接看到状态未变。
- 结论：`renderTask` 是整体 JSON 序列化 — `packages/core/src/injection/surface.ts:510-513`，批次越大模型看到的文本越长。若担心体积，可在 `updated` 里只放 `taskRelPath` + 变更后的六个字段，但这会偏离“返回更新后的任务视图”（R6）。
- 结论：PRD R4 要求“返回项目索引和原因”。现有错误文案范式是单行 `前缀: 说明`（例如 `packages/core/src/task/task-ops.ts:96-99`），因此索引建议写成 `updates[2]: ...` 这类前缀，并在错误里带上项目索引。
- 结论：`output.schema` 现有约定是开放对象（`additionalProperties: true`）— `packages/dsh-workloom/src/tooling/tasks.ts:75`；若要为批量结果写更严的输出 schema，属于新增约定，需要额外决定。

## 影响面清单：新增工具要同时改 core 契约面、插件注册面、测试面与 dist。

| 序号 | 改动点 | 锚点 |
| --- | --- | --- |
| 1 | core surface 四张表新增工具名/描述/snippet/参数描述 | `packages/core/src/injection/surface.ts:28-44`（TOOL_NAMES）、`:47-74`（TOOL_DESCRIPTIONS）、`:81-108`（TOOL_SNIPPETS）、`:111-203`（PARAM_DESCRIPTIONS） |
| 2 | surface 的工具数量注释要改（现写“十五个工具名（十二个任务工具…）”） | `packages/core/src/injection/surface.ts:27` |
| 3 | core 公共入口重导出新的 `execute*` 与类型 | `packages/core/src/index.ts:296-310`、`:476-481` |
| 4 | core 新模块落点 | `packages/core/src/task/task-ops.ts` 已 1341 行（超过仓库 600 行拆分线，见 `.workloom/spec/repo/code-style/index.md:8`），建议新建 `packages/core/src/task/<新子包>/`，按 `packages/core/src/task/storage/index.ts:1-12` 的“唯一入口 + 只重导出”范式组织 |
| 5 | 插件注册新工具（现 12 个注册点） | `packages/dsh-workloom/src/tooling/tasks.ts:46-286`（注册点 `:49`、`:80`、`:98`、`:124`、`:142`、`:158`、`:177`、`:194`、`:215`、`:231`、`:250`、`:271`） |
| 6 | 插件侧参数提取薄适配 | `packages/dsh-workloom/src/tooling/tasks.ts:298-321`（`taskPathOf`/`boolOf`/`stringOf`/`coverageWaiverOf`）与工具函数范式 `:324-346` |
| 7 | core 测试 | `packages/core/test/task-store.test.ts` 提供 `makeRoot` 夹具与 `readTaskJson` 辅助 — `packages/core/test/task-store.test.ts:58-73`、`:81`；生命周期测试落点 `packages/core/test/task-ops.test.ts` |
| 8 | 插件测试 | `packages/dsh-workloom/test/tasks.test.ts:24-47`（`makeCtx`/`makeAgent`/`readTaskJson`）与按 name 查注册的范式 `:77-79` |
| 9 | surface 契约测试 | `packages/core/test/surface.test.ts:50-56`（TOOL_SNIPPETS 与 TOOL_NAMES 键对齐）、`:58-65`（单工具契约范式） |
| 10 | dist 同步 | `packages/core/test/dist-mirror.test.ts:35-49`、`packages/dsh-workloom/test/dist-mirror.test.ts`（src 与 dist 文件集镜像双向断言）；纪律见 `.workloom/spec/repo/deployment/index.md:6-8` |

- 结论：**新增工具名会直接让 `packages/core/test/surface.test.ts:50-56` 变红**，因为该测试断言 `TOOL_SNIPPETS` 与 `TOOL_NAMES` 键集合完全相等。surface 四张表必须同时加键。
- 结论：core 的 `src/task/` 下没有手写 `.d.ts` 锚点（手写锚点只剩 `workspace/`、`dispatch/`、`injection/` 的过渡模块 — `packages/core/test/dist-dts.test.ts:4-17`），所以新增 TypeScript 文件由 tsc 生成 `.d.ts`，不需要动 `scripts/copy-domain-dts.mjs`。
- 结论：验证命令按 `AGENTS.md` 的“常用验证命令”一节：`pnpm lint`、`pnpm -r typecheck`、`pnpm -r build`、`cd packages/core && pnpm test`、`cd packages/dsh-workloom && pnpm test`；dist 需同 commit 提交（`.workloom/spec/repo/deployment/index.md:6`）。

## 文档消费者比预期少：README 完全不列任务工具，CHANGELOG 按仓库惯例只在发布提交改。

| 主题 | 事实（含锚点） |
| --- | --- |
| README 无工具名 | `grep -n "workloom_task" README.md README.en.md` 零命中；README 的章节结构里也没有“工具”一节（`##` 标题清单见 `README.md:7-410`） |
| README 提到的是入口 | README 只介绍 slash 命令与 skill — `README.md:70-71`、`:313-320` |
| CHANGELOG 惯例 | `CHANGELOG.md` 最近 7 次改动全部来自 `chore(release)` 提交（`git log --oneline -- CHANGELOG.md`：`2688cc6`、`b996148`、`bf42821`、`1f0e1fb`、`bee542c`、`c182e65`、`505ecad`），feature 提交不改 CHANGELOG |
| 新增工具的历史范式 | `workloom_task_merge` 的提交 `3f4add6` 改了 surface、core `index.ts`、`task-ops.ts`、插件 `tooling/tasks.ts`、dist 与测试，并改了 `packages/core/resources/workflow/workflow.md`，**未改** README 与 CHANGELOG |
| 工作流契约里的工具提及 | `packages/core/resources/workflow/workflow.md:17`、`:25`、`:26`、`:42`、`:70`、`:72`、`:74`、`:92`、`:112`、`:119`、`:126` 按场景点名任务工具 |
| 语言分工 | 仓库内运行时文案（工具描述、错误消息、workflow 资产）用英文；任务文档与源码注释用中文 — `.workloom/spec/repo/language/index.md:5-6` |

- 结论：PRD R7/AC4 说的“README 中英文一致”在本仓库没有现成落点可抄（README 不列任务工具）。要么在 README 中英文各加一小节介绍该批量资料维护工具，要么在任务结论里明确“README 无工具清单，故不涉及”。这需要实现者与 lead 拍板（见未决问题 1）。
- 结论：PRD Scope 里列了 CHANGELOG，但仓库惯例是发布提交统一改（`chore(release)` 提交才动 `CHANGELOG.md`）。本任务照惯例可不改；若 PRD 坚持要改，应新增一个版本小节或 Unreleased 段（见未决问题 2）。
- 结论：`packages/core/resources/workflow/workflow.md` 是模型运行契约，按场景点名工具。批量改资料不是工作流步骤，历史范式（`3f4add6`）是改了 workflow.md 的对应步骤；本任务可不改，但若希望模型知道该工具存在，需在 workflow.md 合适位置加一句英文。
- 结论：**工具描述、参数描述、错误文案一律英文**（`.workloom/spec/repo/language/index.md:5`），工具名 `workloom_task_batch_update` 与字段名沿用英文。

## 预校验的“零写入”承诺与运行时异常的边界要按 PRD 原文写清，不要过度承诺。

- PRD 原文：整批预校验保证输入错误零写入；运行时文件系统异常按实际写入结果报告，不承诺跨文件事务回滚 — `.workloom/tasks/12-09-batch-update-tasks/prd.md:24`；Edge Case 要求“运行时写入中途失败时，返回已修改与失败项目；不得伪报整批回滚” — `.workloom/tasks/12-09-batch-update-tasks/prd.md:51`。
- 结论：技术底座支持这个口径。单文件写是原子的（临时文件 + rename — `packages/core/src/workspace/file-atomic.js:27-41`），但多个 task.json 之间没有事务；因此实现应“逐项写、遇错停下、返回已写与失败索引”，与 PRD 一致。
- 结论：预校验阶段要读全部目标 task.json（`requireTaskRecord` — `packages/core/src/task/storage/read-write.ts:78-101`），校验项至少含：键白名单、字段类型与取值（title 非空字符串、priority ∈ P0/P1/P2/P3、其余为字符串）、路径存在、路径非归档、路径合法、批内 `taskPath` 不重复、状态允许（planning / in_progress / completed-not-archived）。
- 结论：`priority` 的合法值集合已有单源 `PRIORITY_SET` — `packages/core/src/task/storage/records.ts:92`，创建侧校验范式见 `packages/core/src/task/storage/create.ts:466-470`；`title` 非空校验范式见 `packages/core/src/task/task-ops.ts:529-530`（check 的 summary 非空）。

## 未决问题（阻塞项，实现前需 lead 或用户确认）

1. **README 中英文如何落地**：README 全文不列任务工具（`README.md`、`README.en.md` 零命中），PRD R7/AC4 要求“README 中英文一致表达允许字段”。选项：(a) 中英文各加一节介绍本工具；(b) 明确 README 不涉及并在验收里改口径。— unverified：需求文档未给出具体落点。
2. **CHANGELOG 是否在本任务修改**：PRD Scope 列了 CHANGELOG，但仓库惯例是 `chore(release)` 提交才改（`git log -- CHANGELOG.md` 全部为发布提交）。请确认按惯例不改，还是新增版本段。— unverified：任务文档与仓库惯例冲突。
3. **批次项的参数形状**：`updates` 每项是「`taskPath` + 六个字段平铺」，还是「`taskPath` + `fields` 对象」？PRD R1/R2 读起来是平铺，但 AC2 的“空 patch”措辞更像嵌套。需要确认 schema 形状（影响 R2 的键白名单实现与错误文案）。— unverified：`.workloom/tasks/12-09-batch-update-tasks/prd.md:29-31` 与 `:41` 措辞不一致。
4. **completed-not-archived 的判定口径**：按原始 `stage` 判定（`completed` 放行）会让「无 stage 字段的旧 completed 任务」被判为归档只读（`packages/core/src/task/state/view.ts:181`）。请确认旧任务是否也要可改，或明确接受旧任务不可改。— unverified：需求只说“completed-not-archived 任务可以修改资料”（`.workloom/tasks/12-09-batch-update-tasks/prd.md:23`），未界定旧任务。
5. **归档路径的判定口径**：只禁 `tasks/archive/**`，还是禁任何含 `archive` 段的路径？PRD Edge Case 写“归档路径和包含 archive 的路径不得通过别名或相对路径绕过”（`.workloom/tasks/12-09-batch-update-tasks/prd.md:50`），若按字面执行，正常任务目录名里含 `archive`（如 `tasks/12-09-archive-notes`）也会被拒。— unverified：需求措辞有歧义。
6. **是否限制主会话调用**：PRD 未提。参考面：内容确认类工具按 delegation depth 硬拒（`packages/dsh-workloom/src/tooling/tasks.ts:423-434`），例行维护类工具不限。批量改资料属于哪一类需要确认。— unverified：需求未涉及。
7. **工具名与参数名的最终拼写**：PRD 给的 `workloom_task_batch_update` 与 `updates` 数组名需落到 `TOOL_NAMES`/`TOOL_SNIPPETS`/`PARAM_DESCRIPTIONS` 三处逐字一致（键名也要一致，`packages/core/test/surface.test.ts:50-56` 断言键对齐）。— 需 lead 确认最终命名后实现者再动 surface。

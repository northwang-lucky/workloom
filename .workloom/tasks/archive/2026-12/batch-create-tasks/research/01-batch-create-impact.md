Injection marker: tasks/12-09-batch-create-tasks:mxg89y6o3rd75ncx

执行契约冲突声明（声明一次）：执行契约要求「先读 plan.md 再行动」，但本任务仍在 planning 阶段，任务目录下只有 `prd.md`、`task.json` 与三个空 jsonl，没有 `plan.md`，因此以 `prd.md` 的 Goal / Scope / Requirements / Acceptance Criteria 作为调研框架，直接读源码取证。任务提示要求「不要修改实现代码」，与常驻规范「直接实现」冲突；本报告按任务提示执行——只写 `.workloom/` 下的调研文件，不动任何实现代码。

# 批量创建任务工具：代码实现影响面

Research report for task `tasks/12-09-batch-create-tasks`。本文件是只读调研产物，实施者按文件逐条定位改动点。

> 范围：`packages/core/src/task`（storage/create、storage/list-archive、storage/records、storage/read-write、task-ops、state/pointers）、`packages/core/src/injection/surface.ts`、`packages/core/src/workspace`（locate、file-atomic、config-load）、`packages/core/resources/workflow/workflow.md`、`packages/dsh-workloom/src/tooling/tasks.ts`、`packages/dsh-workloom/src/plugin.ts`、两包 `test/`、`README.md` / `README.en.md` / `CHANGELOG.md`，以及宿主 `@deepseek-ai/dsh-tools@0.2.2-rc.2` 的 JSON Schema 子集实现。
> 格式：`##` 小节标题每节一句话结论；每条结论带 `path:line` 锚点（相对仓库根）；关键代码用围栏块引用；无锚点的结论标注 unverified。

## 单任务创建的校验全部内嵌在一个私有函数里，批量预校验要复用同一套规则就必须先把它抽出来

| 主题 | 事实（带锚点） |
| --- | --- |
| 校验宿主 | `createTaskInternal` 是唯一的创建校验点，slug 派生、slug 形态、parent 归一与存在性、priority/mode/autonomy 值域、活跃树 slug 唯一、目录冲突、package 成员校验全部在同一个函数体内顺序执行 — `packages/core/src/task/storage/create.ts:377-433` |
| 公开面 | 存储层只导出 `createTask`（返回 `[err, result]` 命名元组），不暴露任何校验片段 — `packages/core/src/task/storage/create.ts:360-369`、`packages/core/src/task/storage/index.ts:23` |
| 校验前置 | 文件头注释明确「校验全部前置于任何写盘，失败即零部分状态」 — `packages/core/src/task/storage/create.ts:7-8` |
| 校验顺序 | ① slug 派生与空值（`:381-389`）→ ② `assertValidSlug`（`:390`）→ ③ parent 归一与路径推导（`:393-403`）→ ④ priority/mode/autonomy 断言（`:404-406`）→ ⑤ parent 校验（`:407-409`）→ ⑥ 活跃树 slug 唯一（`:411`）→ ⑦ 目录冲突（`:413-415`）→ ⑧ package 成员校验（`:423-433`）→ ⑨ 写盘（`:443-448`） |
| 编排层校验 | `executeCreateInternal` 在调存储层之前还有一层：`package` 非空必填（`:212-217`）、mode 值域（`:261-270`）、autonomy 值域（`:278-287`）、空串参数不下传（`:225-232`） — `packages/core/src/task/task-ops.ts:204-233` |
| 两套前缀 | 编排层错误前缀是 `workloom task tool`（`packages/core/src/injection/surface.ts:208`），存储层是 `workloom task`（`packages/core/src/task/storage/records.ts:21`）；mode/autonomy 在编排层先抛，所以实际对外文案是编排层那套 |
| PRD 风险对应 | PRD「单任务创建的内部校验与批量预校验形成两套规则」正是这段代码的现状 — `.workloom/tasks/12-09-batch-create-tasks/prd.md:55` |

结论：批量入口不能自己重写一份校验清单。最小改法是把 `createTaskInternal` 的前半段（从 slug 派生到 package 成员校验）抽成一个「解析 + 校验」函数，返回 `{ slug, parentRelPath, dirName, taskRelPath, mode, autonomy }`，让单任务路径与批量预校验路径共用它，两边规则同源。

```ts
// packages/core/src/task/storage/create.ts:381-415（现有校验骨架，实施时按此切分）
  const hasExplicitSlug = params.slug !== undefined && params.slug !== null
  const slug = hasExplicitSlug ? String(params.slug) : slugify(params.title)
  if (slug.length === 0) { /* ... 抛错 ... */ }
  assertValidSlug(slug, hasExplicitSlug)
  const parentRelPath = normalizeParentRelPath(params.parent)
  const now = new Date()
  const dirName = `${formatMonthDay(now)}-${slug}`
  const taskRelPath =
    parentRelPath !== null
      ? join(parentRelPath, DIR_NAMES.subtasks, dirName)
      : join(DIR_NAMES.tasks, dirName)
  const taskDir = insideWorkloom(projectRoot, taskRelPath)
  assertPriority(params.priority)
  assertTaskMode(params.mode)
  assertAutonomy(params.autonomy)
  if (parentRelPath !== null) {
    validateParent(projectRoot, parentRelPath, taskRelPath)
  }
  assertSlugUniqueActiveTree(projectRoot, slug)
  if (existsSync(taskDir)) {
    throw new Error(`${ERR_PREFIX}: task directory already exists: ${taskRelPath}`)
  }
```

## 批量入口只要走存储层 createTask 就天然不动会话指针，走 executeCreateTask 一定会抢指针

| 主题 | 事实（带锚点） |
| --- | --- |
| 指针唯一写入点 | 创建路径上唯一的 `setActiveTask` 调用在 `executeCreateInternal`，且只在「没有 parent」时执行 — `packages/core/src/task/task-ops.ts:237-247` |
| 存储层不碰指针 | `createTask` 的签名只有 `(root, params)`，没有 contextKey，文件头也写明「会话指针绑定归编排层（executeCreateTask），存储层不消费 contextKey」 — `packages/core/src/task/storage/create.ts:353-369`、`packages/core/src/task/storage/create.ts:8` |
| 指针实现 | 指针文件为 `.workloom/.runtime/sessions/<contextKey>.json`，内容 `{ current_task, last_seen_at }`；contextKey 只允许字母数字下划线连字符 — `packages/core/src/task/state/pointers.ts:22-45`、`packages/core/src/task/state/pointers.ts:221-228` |
| 指针读取 | `resolveActiveTask` 读不到指针返回 `[null, null]`；指针指向的目录已删时会清掉指针文件再返回 null — `packages/core/src/task/state/pointers.ts:96-131` |
| 另一处写指针 | `startTask` 在迁移成功后写指针 — `packages/core/src/task/task-ops.ts:452-455`；批量创建不启动任务，不触发这一处 |
| 会话键来源 | 适配层用 `dsh_<agentId>` 组装 contextKey — `packages/dsh-workloom/src/tooling/tasks.ts:294-296` |

结论（R5 的实现方式）：批量编排函数直接调用存储层 `createTask`，不经过 `executeCreateTask`，就完全不会触碰指针文件；批量路径也不需要传 contextKey。

```ts
// packages/core/src/task/task-ops.ts:237-247（唯一会抢指针的分支，批量路径要避开）
  // 会话指针绑定在编排层（存储层不消费 contextKey）：创建成功后激活会话任务；
  // 带 parent 的子任务创建不抢指针（编排现场保持在父任务上，主会话自行切换）。
  const found = findWorkloomRoot(cwd)
  if (found === null) {
    throw new Error(`${ERR_PREFIX.taskTool}: no .workloom directory found from cwd: ${cwd}`)
  }
  const hasParent = typeof params.parent === 'string' && params.parent !== ''
  if (!hasParent) {
    const [ptrErr] = setActiveTask(found.root, contextKey, result.taskRelPath)
    if (ptrErr) throw ptrErr
  }
```

补充事实：单任务创建对「带 parent 不抢指针」已有明确语义与测试 — `packages/core/src/task/task-ops.ts:243-247`、`packages/core/test/task-ops.test.ts:1082-1107`。批量场景比这更严格：连顶层任务也不能抢，PRD R5 明确「包括全部项目为顶层任务时」 — `.workloom/tasks/12-09-batch-create-tasks/prd.md:33`。

## 批内 slug 与派生路径冲突在现有校验链里查不出来，必须在批量层新增检查

| 主题 | 事实（带锚点） |
| --- | --- |
| 唯一性口径 | `assertSlugUniqueActiveTree` 递归扫描磁盘上的 `tasks/` 活跃区（跳过 `archive` 目录），目录名去掉 `MM-DD-` 前缀后与 slug 相等即冲突 — `packages/core/src/task/storage/create.ts:297-317` |
| 口径是全树 | 扫描会进入 `subtasks/` 层，因此子任务 slug 与顶层任务 slug 也不能重名 — `packages/core/src/task/storage/create.ts:313` 递归调用 `walk(join(dir, entry.name))` |
| 查不到批内 | 批内两项在磁盘上都还不存在，`assertSlugUniqueActiveTree` 对两项都判为不冲突；第一项建目录后，第二项才在运行时撞上「slug already exists in active tree」 — `packages/core/src/task/storage/create.ts:410-411`、`packages/core/src/task/storage/create.ts:308-312` |
| 派生 slug | 标题派生 slug：全小写、非字母数字转连字符、去首尾连字符、截断 40 字符 — `packages/core/src/task/storage/create.ts:72-78`；显式 slug 另需 kebab-case 且不超过 40 字符，超长报错不截断 — `packages/core/src/task/storage/create.ts:91-103` |
| 日期前缀禁令 | 显式与派生 slug 都禁止自带 `MM-DD` 前缀 — `packages/core/src/task/storage/create.ts:62`、`packages/core/src/task/storage/create.ts:104-110` |
| 路径来源 | 顶层落 `tasks/<MM-DD>-<slug>`，带 parent 落 `<parent>/subtasks/<MM-DD>-<slug>`；父路径接受 `tasks/<id>` 或 `<id>` 两种写法 — `packages/core/src/task/storage/create.ts:246-250`、`packages/core/src/task/storage/create.ts:396-402` |

结论：批量预校验至少要补三条现有链路没有的检查——① 两项解析出的 slug 相同（含「一项显式 slug 与另一项标题派生 slug 相同」，PRD 的 Edge Case 明确点名这一条，`.workloom/tasks/12-09-batch-create-tasks/prd.md:48`）；② 两项解析出的 `taskRelPath` 相同；③ 两项 slug 与磁盘活跃树已有 slug 冲突（复用 `assertSlugUniqueActiveTree` 的口径即可）。

## hooks 在写盘之后执行且失败只告警，批量的部分失败语义由这一层继承

| 主题 | 事实（带锚点） |
| --- | --- |
| hooks 时机 | `after_create` hooks 在 task.json / prd.md / 三个 jsonl 全部写完之后才跑 — `packages/core/src/task/storage/create.ts:443-458` |
| hooks 失败语义 | 单条 hook 失败只收集为 WARNING，不抛错、不影响创建结果 — `packages/core/src/task/storage/list-archive.ts:45-58`；告警统一走 `console.warn` — `packages/core/src/task/storage/list-archive.ts:82-86` |
| hooks 环境 | hook 以 `/bin/sh -c` 执行，工作目录是项目根，注入 `TASK_JSON_PATH` 指向该任务的 task.json — `packages/core/src/task/storage/list-archive.ts:67-76`、`packages/core/src/task/storage/read-write.ts:39` |
| hooks 来源 | 每条新任务的 hooks 字段从配置播种（`config.hooks.afterCreate` 等） — `packages/core/src/task/storage/create.ts:205-210` |
| 配置来源 | hooks 是项目层字段（全局层出现即报错），键名为 `after_create` 等 — `packages/core/src/workspace/config-load.ts:58`、`packages/core/src/workspace/config-load.ts:327-332` |
| 父子联动 | 带 parent 的任务创建成功后写回父任务（children 追加、mode 归一为 parent）；父写回失败抛错且不回滚子任务 — `packages/core/src/task/storage/create.ts:331-351`、`packages/core/src/task/storage/create.ts:449-452` |

结论：R3「预校验失败不执行 hooks」在结构上自动成立——hooks 在写盘之后，只要预校验阶段不写盘就不会触发。运行时段失败时，前 k-1 项的 hooks 已经执行过，第 k 项的 hooks 不会执行，批量结果必须如实报告「已完成项 + 失败项索引」，不得声称整批回滚（PRD 已明确 `.workloom/tasks/12-09-batch-create-tasks/prd.md:50`）。

一个必须知道的边界：task.json 是原子写（临时文件 + rename，失败清理临时文件），但 prd.md 与三个 jsonl 是普通 `writeFileSync` — `packages/core/src/workspace/file-atomic.js:27-45`、`packages/core/src/task/storage/read-write.ts:185-207`、`packages/core/src/task/storage/create.ts:443-448`。所以单任务写到一半失败会留下「有 task.json、缺 prd.md」的目录，批量继承这一行为；PRD 的 Edge Case 只要求「不产生临时文件残留或半写入 task.json」，这一条当前满足（`.workloom/tasks/12-09-batch-create-tasks/prd.md:51`）。

## 插件侧要新增工具注册，surface 四张表必须同步，宿主 JSON Schema 子集不认 minItems

| 主题 | 事实（带锚点） |
| --- | --- |
| 工具名表 | `TOOL_NAMES` 当前 15 个工具（12 个任务工具 + executor + step + design），键与 `TOOL_SNIPPETS` 严格对齐，由单测钉住 — `packages/core/src/injection/surface.ts:27-44`、`packages/core/test/surface.test.ts:50-56` |
| 描述表 | `TOOL_DESCRIPTIONS` 逐工具一段英文描述 — `packages/core/src/injection/surface.ts:47-74` |
| 参数描述表 | `PARAM_DESCRIPTIONS` 逐参数一段英文描述，工具注册面直接引用常量 — `packages/core/src/injection/surface.ts:111-203`、`packages/dsh-workloom/src/tooling/tasks.ts:55-70` |
| 注册面 | 任务工具注册在 `registerTaskTools`，每个工具一份 `parameters` + `output` + `execute` — `packages/dsh-workloom/src/tooling/tasks.ts:46-286` |
| 输出投影 | 任务工具统一 `output: { schema: { type: 'object', additionalProperties: true }, render: renderTask }`，`renderTask` 把整个值 JSON 序列化 — `packages/dsh-workloom/src/tooling/tasks.ts:75`、`packages/core/src/injection/surface.ts:510-513` |
| 参数抽取风格 | 适配层逐字段做类型兜底（`stringOf` / `boolOf`），不假设宿主已做校验 — `packages/dsh-workloom/src/tooling/tasks.ts:298-321`、`packages/dsh-workloom/src/tooling/tasks.ts:324-346` |
| 宿主 schema 子集 | 宿主只认 `type/oneOf/properties/required/additionalProperties/items/enum/const` 加 `description/title/default/examples`；出现其他关键字直接抛 `JsonSchemaError` — `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/src/json-schema.ts:76-86`、`packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/src/json-schema.ts:257-266` |
| 子集断言时机 | `register` 时只对 `output.schema` 做子集断言，`parameters` 是 `Record<string, unknown>` 原样透传给模型，不做断言 — `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/src/index.ts:136`、`packages/dsh-workloom/node_modules/@deepseek-ai/dsh-llm/src/types.ts:517-528` |
| 数组子集 | 宿主 schema 节点支持 `items`，`validateJsonSchemaValue` 也实现了数组分支 — `packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/src/json-schema.ts:42`、`packages/dsh-workloom/node_modules/@deepseek-ai/dsh-tools/src/json-schema.ts:588-600` |
| 仓内先例 | 本仓所有工具 schema 至今没有出现过数组类型参数（`grep "type: 'array'"` 在两个包的 src 下零命中） — 无锚点补充事实，检索范围 `packages/core/src`、`packages/dsh-workloom/src` |

结论（R1 与 R3 的实现方式）：schema 写成 `tasks: { type: 'array', items: { type: 'object', properties: {...}, required: ['title','package'], additionalProperties: false } }` 是安全的；但「非空数组」「每项是对象」不能靠 `minItems` 表达——宿主子集不认这个关键字，写进 `parameters` 虽然不会在注册时抛错（`parameters` 不做子集断言），但模型侧与 `validateJsonSchemaValue` 都不消费它，所以这两条必须由 core 显式校验并报带索引的错误。

## 工具名、snippet、文档与测试的消费者清单，改一处要同步这些地方

| 消费者 | 事实（带锚点） |
| --- | --- |
| surface 键对齐单测 | `TOOL_SNIPPETS` 与 `TOOL_NAMES` 键集合必须完全相等，否则 `packages/core/test/surface.test.ts:50-56` 直接红 |
| 名称唯一性单测 | 所有工具名非空且互不重复 — `packages/core/test/surface.test.ts:28-35` |
| 描述非空单测 | `TOOL_DESCRIPTIONS` 与 `PARAM_DESCRIPTIONS` 每个值非空 — `packages/core/test/surface.test.ts:37-48` |
| 注册面计数注释 | 适配层文件头写「注册十一个任务管理工具」，实际已注册 12 个（漏了 merge），新增后需一并订正 — `packages/dsh-workloom/src/tooling/tasks.ts:6`、`packages/dsh-workloom/src/tooling/tasks.ts:42-43` |
| 工具名数量注释 | surface 注释写「十五个工具名（十二个任务工具 + …）」，新增后要改 — `packages/core/src/injection/surface.ts:27` |
| 插件 schema 测试 | `packages/dsh-workloom/test/tasks.test.ts:49-73` 用 `registered[0]` 取 create 工具定义；新增工具若插在 create 之前会打乱这个索引 |
| 核心编排测试 | 指针分流用例在 `packages/core/test/task-ops.test.ts:1082-1107`，可直接照抄出 AC3 的指针不变用例 |
| 核心存储测试 | 创建相关用例集中在 `packages/core/test/task-ops.test.ts`（create 段 `:97-232`、`:401-450`、`:992-1015`） |
| 工作流契约 | 契约原文第 1.4 步写着「create the subtasks one by one with `workloom_task_create`」，是批量创建最自然的落点 — `packages/core/resources/workflow/workflow.md:72` |
| 契约版本握手 | workflow.md 的 front-matter `version` 必须与 `WORKFLOW_PROTOCOL_VERSION` 相等，两者同改或同不改；纯文案改动不必动版本 — `packages/core/resources/workflow/workflow.md:2`、`packages/core/src/injection/protocol.js:13`、`packages/core/test/protocol.test.ts:38` |
| 契约短语守护 | 子任务拆分相关短语由 `packages/core/test/subtask-contract.test.ts` 全文断言，改写第 1.4 步文案时要确认这些短语仍在 |
| README | 中英文 README 都不列工具清单；批量创建的自然落点是「任务拆分」小节 — `README.md:277-279`、`README.en.md:276-278` |
| CHANGELOG | 按 Keep a Changelog 分节，新增功能走 `### Added` — `CHANGELOG.md:1-13` |
| 执行器禁调清单 | 注入给子代理的禁令用通配符 `workloom_task_*`，新工具自动被覆盖，无需改动 — `packages/core/src/injection/session-context.ts:101` |
| 产物同步 | `packages/core/dist/` 与 `packages/dsh-workloom/dist/` 入库，src 改动必须同 commit 重建；`dist-mirror.test.ts` 断言 src 与 dist 文件集合镜像相等 — `.workloom/spec/repo/deployment/index.md:6`、`packages/core/test/dist-mirror.test.ts:35-48` |

## 实施者可以照做的改动点清单（以下为建议，未在代码中验证）

1. core 新增一个「解析 + 校验」函数（建议放在 `packages/core/src/task/storage/create.ts`，与 `assertValidSlug` / `validateParent` / `assertSlugUniqueActiveTree` 同文件同层），返回 `{ slug, parentRelPath, dirName, taskRelPath, mode, autonomy }`；`createTaskInternal` 改为调用它，单任务行为逐字不变。
2. core 新增批量编排函数（建议放 `packages/core/src/task/task-ops.ts`，与 `executeCreateTask` 同层）：先对全部项目跑同一个「解析 + 校验」函数，再用同一份解析结果做批内 slug / 路径去重；全部通过后按输入顺序调 `createTask`（存储层），全程不调 `setActiveTask`。
3. 批量结果建议形状：`{ results: [{ taskRelPath, task, nextStepNote }] }`，其中 `nextStepNote` 复用 `TASK_CREATE_NOTE` / `TASK_CREATE_LIGHT_NOTE` 的分档规则 — `packages/core/src/task/task-ops.ts:249-252`、`packages/core/src/injection/surface.ts:314-322`。
4. 错误形状建议：批量层把每项的原始错误包一层并带索引（例如 `tasks[2]: workloom task: slug must be kebab-case ...`），同时把失败项索引放进返回体的可判定字段，而不是只拼进消息文本。
5. surface 四张表各加一个键：`TOOL_NAMES.taskBatchCreate`、`TOOL_DESCRIPTIONS.taskBatchCreate`、`TOOL_SNIPPETS.taskBatchCreate`、`PARAM_DESCRIPTIONS.tasks`（数组项字段可复用现有 title/package/slug/priority/description/parent/mode/autonomy 描述常量）。
6. 适配层在 `registerTaskTools` 里注册新工具，`parameters` 只用宿主子集内的关键字；数组非空与项类型校验放在 core。
7. 文档：workflow.md 第 1.4 步与 README 中英文「任务拆分」小节各加一句批量创建说明；CHANGELOG 加 `### Added` 条目；订正 `packages/dsh-workloom/src/tooling/tasks.ts:6,42` 与 `packages/core/src/injection/surface.ts:27` 的工具数量注释。
8. 测试：core 加批量编排测试（空批次、非法 package、非法 slug、批内重复、目录冲突、非法 parent、hooks 计数不变、指针不变），适配层加 schema 与执行测试（注意 `registered[0]` 索引依赖，见 `packages/dsh-workloom/test/tasks.test.ts:49-56`）。

## 未决问题（阻塞项，需要主会话汇总给用户）

1. 批内父子任务：PRD R2 要求「parent 存在性」校验，而 `validateParent` 直接读磁盘上的父任务 task.json — `packages/core/src/task/storage/create.ts:263-287`。若某一项的 `parent` 指向同一批次里另一项，预校验阶段父任务尚未建目录，必然报「parent task not found」。需要确认：批量是否允许「批内父子」，还是要求 parent 必须是已存在的任务。
2. 批次规模上限：PRD 未规定。是否需要限制单项数量（例如上限 50）以免单次写入过大，需要用户裁定。
3. 运行时部分失败的对外形状：PRD 只说「返回已完成项目和失败项目索引」，未规定是「抛错 + 消息里带索引」还是「工具返回体里带 failedIndex 字段」。工具层失败一律走抛错（`packages/dsh-workloom/src/tooling/tasks.ts:337-339` 是既有写法），需要确认是否沿用抛错。
4. 批量入口是否允许子代理调用：单任务 create 没有 delegation depth 限制，注入层的禁令靠 `workloom_task_*` 通配符覆盖 — `packages/core/src/injection/session-context.ts:101`。默认按「与单任务一致，不加限制」实现，需要确认。
5. `mode: "parent"` 的容器任务在批量里的位置：容器任务被指向为 parent 时，父任务 mode 会被归一为 parent 并写回 task.json — `packages/core/src/task/storage/create.ts:342`。批量里既有容器又有子项时的顺序要求，PRD 未写明。
6. 跨日边界：派生目录名带 `MM-DD`，跨零点创建时同 slug 两项会落到不同目录 — `packages/core/src/task/storage/create.ts:396`。是否需要在同一批次内固定一个时间基准，需要用户裁定。

> Injection marker: tasks/12-09-task-delete-archive-guards:mxg89y6r5mzuyu7k

# 任务删除与 parent 归档禁令：源码事实报告

> Scope: prd 的 Goal/Scope/Requirements/Acceptance Criteria；core 的 task storage、state、task-ops、workspace 路径与 git 查询；dsh-workloom 工具注册；surface 文案；README 中英文、CHANGELOG、workflow 资产；双包测试与 dist 守卫。路径相对 workloom 仓库根。
> Format: `##` 标题是一句话结论；每个事实用 `path:line` 定位；关键代码放围栏块；推断和未验证项显式标注。任务目录目前没有 `plan.md`（任务处于 planning 阶段），研究框架取自 prd 的四个小节。
> 冲突：本段权威指令与任务提示一致，无需声明冲突。

## 当前代码没有任何任务删除入口，新增能力要分落在存储层与编排层

| Topic | Fact (with anchor) |
| --- | --- |
| 编排层工具 | `task-ops.ts` 承载 create/start/check/complete/merge/finish/archive/list/autonomy 编排，没有 delete — `packages/core/src/task/task-ops.ts:960-1341` |
| core 对外导出 | `src/index.ts` 导出的 `execute*` 集合里没有删除函数 — `packages/core/src/index.ts:297-310` |
| 存储层导出 | `storage/index.ts` 只有读取、创建、列举、归档物理移动，没有删除原语 — `packages/core/src/task/storage/index.ts:14-31` |
| 工具注册 | 插件注册了 12 个任务工具，没有删除工具 — `packages/dsh-workloom/src/tooling/tasks.ts:46-286` |
| 文件体量 | `task-ops.ts` 已有 1341 行；规范要求超过 600 行时拆分 — `packages/core/src/task/task-ops.ts:1341`、`.workloom/spec/repo/code-style/index.md:7` |

已验证事实：新工具属于 core 逻辑，插件只做投影，这是仓库分层要求 — `.workloom/spec/repo/architecture/index.md:6-7`。

建议（基于事实的推断，非需求原文）：删除原语放进 `packages/core/src/task/storage/` 新文件，经 `storage/index.ts` 重导出；批量编排与工具编排放进 `packages/core/src/task/` 新文件，避免继续加厚 `task-ops.ts`。

```ts
// packages/core/src/index.ts:297-310
export {
  requireWorkloomCwd, resolveTaskRelPath,
  executeCreateTask, executeStartTask, executeCheckTask,
  executeCompleteTask, executeMergeTask, executeFinishTask,
  executeArchiveTask, executeListTasks, executeSetAutonomy, setAutonomy,
} from './task/task-ops.ts'
```

## 路径安全只有 .workloom 边界，删除必须自建 tasks/ 白名单并拒绝归档区

| Topic | Fact (with anchor) |
| --- | --- |
| 越界防护 | `insideWorkloom` 用 `resolve` 后判断前缀，挡住 `../` 与绝对路径 — `packages/core/src/workspace/locate.js:81-88` |
| 路径入口 | `requireTaskRelPath` 只校验非空字符串，不做路径白名单 — `packages/core/src/task/task-ops.ts:142-145` |
| 记录读取 | `requireTaskRecord` 把 taskRelPath 拼进 `insideWorkloom` 再读 task.json — `packages/core/src/task/storage/read-write.ts:78-80` |
| 归档区判定 | `isArchivePath` 按 `tasks/archive/` 分段判定 — `packages/core/src/task/state/view.ts:249-253` |
| 嵌套布局 | 子任务落在 `tasks/<父>/subtasks/<MM-DD-slug>`，父 children 存完整相对路径 — `packages/core/src/task/storage/create.ts:391-402`、`packages/core/src/task/storage/create.ts:434-452` |
| parent 归一化 | `normalizeParentRelPath` 只给 parent 参数补 `tasks/` 前缀，taskPath 没有同样的归一化 — `packages/core/src/task/storage/create.ts:239-250` |

已验证事实：archive 要求 taskPath 是相对 `.workloom` 的路径，不归一化也不回退活跃任务 — `packages/core/src/task/task-ops.ts:1081-1088`、`packages/core/src/task/task-ops.ts:1103`、`packages/core/src/task/task-ops.ts:142-145`、`packages/dsh-workloom/src/tooling/tasks.ts:231-248`。

建议（基于事实的推断，非需求原文）：删除入口复用 `requireTaskRelPath`，再自建白名单：`split(/[\\/]+/)` 后首段必须 `tasks`、第二段不得 `archive`、任一段不得是 `..` 或 `.`、拒绝反斜杠与绝对路径。目录删除前先 `existsSync(insideWorkloom(root, taskRelPath))` 校验存在，避免误删空路径。

## “未开始”要同时看存储 status 与兼容读 stage，只看 status 会放宽条件

| Topic | Fact (with anchor) |
| --- | --- |
| 状态值域 | `TaskStatusValue` 三值，模板任务默认 planning — `packages/core/src/task/storage/records.ts:48-52`、`packages/core/src/task/storage/records.ts:72-76` |
| start 判据 | `startTask` 只要求 `view.status === planning` — `packages/core/src/task/task-ops.ts:401-409` |
| stage 优先 | `deriveStage` 先看存储 stage，命中新枚举就直接采用，再回退 status 推导 — `packages/core/src/task/state/view.ts:174-189` |
| planning 推导 | status=planning 且无有效 stage 时，按 alignment 是否存在推导 aligning 或 planning — `packages/core/src/task/state/view.ts:187-189` |
| prd 定义 | “未开始”指 status 为 planning 且主线 stage 为 aligning 或 planning — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:22` |

已验证事实：存在 status=planning 但 stage=implementing 的存储样本会被兼容读成 implementing，因此单看 status 不足 — `packages/core/src/task/state/view.ts:179-189`。

```ts
// packages/core/src/task/state/view.ts:179-189
const raw = record.stage
if (raw !== undefined && STAGE_VALUES.has(raw)) return raw as TaskStageValue
if (record.status === 'completed' || isArchivePath(taskRelPath)) return STAGES.ARCHIVED
if (record.status !== 'planning' && record.status !== 'in_progress') {
  throw new Error(`${ERR_PREFIX}: unmapped status value: ${taskRelPath}: ${JSON.stringify(record.status)}`)
}
if (record.status === 'planning') {
  return record.alignment === null ? STAGES.ALIGNING : STAGES.PLANNING
}
```

建议（基于事实的推断，非需求原文）：可删条件写成 `record.status === TaskStatus.PLANNING && (view.stage === STAGES.ALIGNING || view.stage === STAGES.PLANNING)`，再叠加无子任务、无 worktree、非归档区三条。

## 父子引用是双向字段，删除子任务必须原子回写父 children 并拒绝异常引用

| Topic | Fact (with anchor) |
| --- | --- |
| 数据形状 | `TaskRecord` 同时有 `parent: string | null` 与 `children: string[]` — `packages/core/src/task/storage/records.ts:242-247` |
| 旧数据兜底 | 读取归一化把缺字段补成 parent=null、children=[] — `packages/core/src/task/storage/read-write.ts:154-156` |
| 创建联动 | 子任务创建成功后把完整 relPath 追加到父 children，并把父 mode 归一为 parent，一次写回 — `packages/core/src/task/storage/create.ts:434-452`、`packages/core/src/task/storage/create.ts:322-351` |
| 父校验 | `validateParent` 依次查存在性、自引用、状态（completed 拒绝），路径越界由读口抛错 — `packages/core/src/task/storage/create.ts:252-287` |
| 级联读取 | 父归档时深度优先遍历 children，子记录不可读就按名回退归档区，两路都不可读则阻断 — `packages/core/src/task/task-ops.ts:756-800` |
| 子任务归档守卫 | `guardChildrenArchived` 用 children 检查所有子是否已归档 — `packages/core/src/task/state/guards.ts:232-248` |
| 原子写 | `writeTaskRecord` 走 file-atomic 临时文件加 rename — `packages/core/src/task/storage/read-write.ts:176-192` |

已验证事实：父 children 里的路径是创建时写入的完整 taskRelPath，不是裸 slug — `packages/core/src/task/storage/create.ts:397-402`、`packages/core/src/task/storage/create.ts:338-344`。

建议（基于事实的推断，非需求原文）：删除带 parent 的子任务时，先用 `readTaskRecord(root, child.parent)` 读父记录，校验父 children 含该子 relPath，再删除子目录并写回过滤后的 children；父不可读或引用不一致一律拒绝且子目录保持存在。父 children 清空后 mode 不会被任何现有代码归一回 standard，这是历史行为，不要在本任务顺手改。

```ts
// packages/core/src/task/storage/create.ts:338-344
if (!parent.children.includes(childRelPath)) {
  parent.children.push(childRelPath)
}
// parent 认定双路的写路径：被指向的父任务 mode 归一为 parent（旧值 full 一并升级）。
parent.mode = PARENT_MODE_VALUE
```

## 批量删除要照搬现有“守卫干跑先于写盘”的两段式，并在写盘前拒批内父子冲突

| Topic | Fact (with anchor) |
| --- | --- |
| 需求 | 批量整批预校验，任一失败时零删除、零父任务修改、零指针变化，返回项目索引 — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:34` |
| 边界 | 空批次、重复路径、绝对路径、越界片段必须拒绝；批内父子同时删除不看数组顺序 — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:49-52` |
| 既有范式 | start/complete/archive 都先 `evaluateTransition` 干跑，再动 worktree 或目录 — `packages/core/src/task/task-ops.ts:418-421`、`packages/core/src/task/task-ops.ts:662-664`、`packages/core/src/task/task-ops.ts:820-828` |
| 创建范式 | create 把校验全部放在任何 mkdirSync 之前 — `packages/core/src/task/storage/create.ts:379-380`、`packages/core/src/task/storage/create.ts:404-415` |
| 干跑实现 | `evaluateTransition` 不写盘，只查表跑守卫并汇总拒绝理由 — `packages/core/src/task/state/migrate.ts:99-118` |
| 运行期失败 | 删除中途失败要如实报告已删与未删，不承诺回滚 — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:55` |
| 门禁时序 | 规范要求门禁判定与受保护动作之间不留 await 间隙 — `.workloom/spec/repo/code-style/index.md:12` |

建议（基于事实的推断，非需求原文）：先对全部 taskPath 做去重与路径校验，再逐项生成“删除计划”（记录、view、父记录、父 children 目标、worktree 判据），全部通过后才进入删除阶段；重复路径用 Set 拒绝，批内父子冲突用“某项的 parent 等于另一项 relPath”双向比对，与顺序无关。运行时异常按索引逐项报告，不要把部分失败说成整批回滚。

## 会话指针清理已有精确匹配函数，删除成功后按同一 relPath 清掉所有会话

| Topic | Fact (with anchor) |
| --- | --- |
| 清理函数 | `clearPointersToTask` 遍历 sessions 目录，删除 current_task 精确等于目标 relPath 的指针，损坏文件跳过 — `packages/core/src/task/state/pointers.ts:162-185` |
| 指针格式 | `.workloom/.runtime/sessions/<contextKey>.json`，字段 current_task 与 last_seen_at — `packages/core/src/task/state/pointers.ts:21-45` |
| contextKey 校验 | 只收字母数字、下划线、连字符，防路径注入 — `packages/core/src/task/state/pointers.ts:36-37`、`packages/core/src/task/state/pointers.ts:221-228` |
| 写入规范 | 创建与 start 写入的 relPath 来自 canonical taskRelPath（tasks/ 开头） — `packages/core/src/task/task-ops.ts:237-247`、`packages/core/src/task/task-ops.ts:452-455` |
| finish 区别 | `finishTask` 只清当前 contextKey 的指针 — `packages/core/src/task/task-ops.ts:687-712` |
| archive 先例 | 归档在移动与状态写入后清目标指针，再清级联子任务指针 — `packages/core/src/task/task-ops.ts:911-917` |

已验证事实：R4 要的“所有指向该任务的指针”对应 `clearPointersToTask`，不是 `clearActiveTask` — `packages/core/src/task/state/pointers.ts:168-185`、`packages/core/src/task/state/pointers.ts:75-88`。

建议（基于事实的推断，非需求原文）：单删在目录删除成功后调用一次；批量删除只在预校验通过后、按实际删除成功的项调用；预校验失败路径不得触碰任何指针。

## worktree 拒绝可复用 worktree_path 字段与现成 git 查询面，且要在删目录前 fail loud

| Topic | Fact (with anchor) |
| --- | --- |
| 关联字段 | `TaskRecord.worktree_path` 与 branch/base_branch 是记录字段 — `packages/core/src/task/storage/records.ts:241-251` |
| 空值判据 | `cleanupTaskWorktree` 把 worktree_path 为空视作无 worktree 直接跳过 — `packages/core/src/workspace/worktree-lifecycle.ts:348-356` |
| 创建时机 | start 成功且非 parent 任务才创建 worktree 并回填三字段 — `packages/core/src/task/task-ops.ts:422-442` |
| git 查询面 | `gitWorktreeList` 与同步版 `gitWorktreeListSync` 已存在并返回路径与分支 — `packages/core/src/workspace/git-query.ts:303-319`、`packages/core/src/workspace/git-query.ts:398-406` |
| 已导入 | `task-ops.ts` 已 import `gitBranchExists`、`gitWorktreeList` 等 — `packages/core/src/task/task-ops.ts:25-33` |
| 归档先例 | 归档在不可逆的 rename 前清理 worktree，脏 worktree 直接拒绝且没有 force 旁路 — `packages/core/src/task/task-ops.ts:841-848`、`packages/core/src/workspace/worktree-lifecycle.ts:361-383` |
| 需求 | 存在关联 worktree 的异常任务拒绝删除并提示先做生命周期清理 — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:18` |

建议（基于事实的推断，非需求原文）：预校验阶段判定 `record.worktree_path !== ''`，再用 `gitWorktreeList` 比对注册路径或分支；命中即抛可判定错误，文案指向先完成归档/清理生命周期。判定放在任何 rmSync 之前；branch 非空但无注册 worktree 是否也算关联，见开放问题。

## parent 归档禁令应做成状态机硬守卫，挂在全部 13 条归档边上才不会被 force 绕过

| Topic | Fact (with anchor) |
| --- | --- |
| 归档边数量 | 迁移表共 25 条边，其中到 archived 的 13 条覆盖三模式 — `packages/core/src/task/state/transitions.ts:63-89` |
| 守卫键域 | `GUARD_KEYS` 是迁移表与守卫注册表的共用键域 — `packages/core/src/task/state/transitions.ts:15-34` |
| 守卫注册 | `GUARDS` 把键映射到实现函数，调用方按键求值 — `packages/core/src/task/state/guards.ts:317-333`、`packages/core/src/task/state/guards.ts:349-362` |
| force 机制 | 只有 `FORCEABLE_GUARD_GATES` 里的守卫可被 force 豁免；不在表内就是硬守卫 — `packages/core/src/task/state/guards.ts:335-347`、`packages/core/src/task/state/migrate.ts:140-163` |
| 归档调用点 | `archiveTaskInternal` 用 `evaluateTransition(..., ARCHIVED, forceOpts)` 干跑，失败即中止 — `packages/core/src/task/task-ops.ts:817-828` |
| 视图可见 | `TaskView` 继承原始记录的 parent 字段，守卫可直接读 — `packages/core/src/task/state/view.ts:42-61`、`packages/core/src/task/storage/records.ts:246` |
| 级联不受影响 | 父归档的级联只清理子 worktree 与目录整树搬迁，不调用子任务的 archiveTask — `packages/core/src/task/task-ops.ts:756-800`、`packages/core/src/task/task-ops.ts:892-906` |
| completed 仍放行 | complete 走 `STAGES.COMPLETED`，子任务可以停留在完成未归档状态 — `packages/core/src/task/task-ops.ts:647-677`、`packages/core/src/task/state/transitions.ts:67`、`packages/core/src/task/state/transitions.ts:76` |

已验证事实：硬守卫被拦时错误消息带 “hard guards cannot be bypassed with force”，且 `evaluateTransition` 返回 error，归档在移动目录前就停止 — `packages/core/src/task/state/migrate.ts:152-163`、`packages/core/src/task/task-ops.ts:823-828`。

```ts
// packages/core/src/task/state/migrate.ts:140-144
const item = {
  key,
  reason: reason ?? guardErr.message,
  forceable: FORCEABLE_GUARD_GATES[key] !== undefined,
}
```

建议（基于事实的推断，非需求原文）：新增一个守卫键（命名见开放问题），实现为 `view.parent === null ? GUARD_PASS : guardReject(...)`，加到 13 条 `to: STAGES.ARCHIVED` 边上，**不要**加进 `FORCEABLE_GUARD_GATES`。只改 `archiveTaskInternal` 的前置判断会漏掉直接调 `migrateTask(..., to: 'archived')` 的调用方，AC4 点名状态机测试，所以守卫应落在状态机。

## 插件要新增两个工具并把名称、描述、速览、参数说明四处文案同步补齐

| Topic | Fact (with anchor) |
| --- | --- |
| 注册位置 | `registerTaskTools` 一处集中注册所有任务工具，插件入口直接调用它 — `packages/dsh-workloom/src/tooling/tasks.ts:46-286`、`packages/dsh-workloom/src/plugin.ts:118-124` |
| archive 注册范式 | taskPath 必填，force/reason 可选，`additionalProperties: false`，output 用 renderTask — `packages/dsh-workloom/src/tooling/tasks.ts:231-248` |
| 执行范式 | 工具函数从 args 取 cwd 与 contextKey，调 core 后抛错或返回 plain object — `packages/dsh-workloom/src/tooling/tasks.ts:288-321`、`packages/dsh-workloom/src/tooling/tasks.ts:518-532` |
| 文案四处 | `TOOL_NAMES`、`TOOL_DESCRIPTIONS`、`TOOL_SNIPPETS`、`PARAM_DESCRIPTIONS` 是同一工具的四张表 — `packages/core/src/injection/surface.ts:27-44`、`packages/core/src/injection/surface.ts:46-74`、`packages/core/src/injection/surface.ts:81-108`、`packages/core/src/injection/surface.ts:110-203` |
| 对外导出 | 四张表与 renderTask 从 core 根导出供插件引用 — `packages/core/src/index.ts:330-358` |
| 计数注释 | 插件注释写“十一个工具”但实际注册 12 个；surface 注释写“十五个工具名（十二个任务工具）” — `packages/dsh-workloom/src/tooling/tasks.ts:41-43`、`packages/core/src/injection/surface.ts:27` |

建议（基于事实的推断，非需求原文）：单删 schema 用必填 `taskPath: string`；批量用必填 `taskPaths: string[]` 并设 `minItems: 1`，`additionalProperties: false`；两者都不放 force/reason 字段，避免暗示支持强制删除 `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:17`。新增 `executeDeleteTask`/`executeBatchDeleteTask` 并从 `src/index.ts` 导出，再在 tasks.ts 新增两个注册项。顺手修正两处过时的工具计数注释。是否限制主会话调用见开放问题。

## 文档改动点集中在 README 第三阶段、CHANGELOG 与归档工具描述

| Topic | Fact (with anchor) |
| --- | --- |
| README 中文 | 第三阶段只有“3.1 归档”一句，没有工具清单 — `README.md:267-269` |
| README 英文 | 英文版同样是 3.1 Archive 单句 — `README.en.md:266-268` |
| CHANGELOG | 当前最新版本 1.1.2，分 Added/Changed/Fixed，包版本同为 1.1.2 — `CHANGELOG.md:1-14`、`packages/core/package.json:3`、`packages/dsh-workloom/package.json:3` |
| archive 描述 | 工具描述与速览只说需要 check，没有子任务归档禁令 — `packages/core/src/injection/surface.ts:64-65`、`packages/core/src/injection/surface.ts:98-99` |
| 工作流资产 | workflow 与轻量 workflow 的收尾段、finish skill 都写了归档门禁 — `packages/core/resources/workflow/workflow.md:126`、`packages/core/resources/workflow/workflow-light.md:43`、`packages/core/resources/skills/workloom-finish/SKILL.md:14`、`packages/core/resources/skills/workloom-finish/SKILL.md:19` |
| 任务拆分段 | README 中英文都写“容器任务最后做整体验收和归档”，正好是禁令的自然落点 — `README.md:277-279`、`README.en.md:276-278` |

建议（基于事实的推断，非需求原文）：在 README 中英文第三阶段补一小段“误建或未开始的 planning 任务可永久删除，不提供回收站或恢复；带子任务的父任务与已开始任务不能删；带 parent 的子任务不能单独归档，force 也不行”。同步改写 `TOOL_DESCRIPTIONS.taskArchive`、`TOOL_SNIPPETS.taskArchive`，并在 CHANGELOG 新增条目。

## 测试的引用方分布在状态机、编排、存储、surface、插件 schema 与 dist 镜像六处

| Topic | Fact (with anchor) |
| --- | --- |
| 迁移表骨架 | 测试钉住 25 条边与“守卫键都在 GUARD_KEYS 内” — `packages/core/test/state-machine.test.ts:130-159`、`packages/core/test/state-machine.test.ts:162-166` |
| 硬守卫范例 | 已有 force 不能绕硬守卫的测试写法 — `packages/core/test/state-machine.test.ts:500-513` |
| 编排测试夹具 | `makeRoot` 关闭 worktree，隔离 HOME/TMPDIR — `packages/core/test/task-ops.test.ts:45-68` |
| 存储测试 | archive 与指针清理已有测试，子任务协议另有文档短语校验 — `packages/core/test/task-store.test.ts:388-400`、`packages/core/test/active-task.test.ts:101-115`、`packages/core/test/subtask-contract.test.ts:63-71` |
| surface 文案约定 | `TOOL_SNIPPETS` 键集必须与 `TOOL_NAMES` 完全一致；archive taskPath 必填已有校验 — `packages/core/test/surface.test.ts:50-56`、`packages/core/test/surface.test.ts:252-255` |
| 插件 schema | `makeCtx` 捕获注册定义，archive schema 校验 taskPath 必填 — `packages/dsh-workloom/test/tasks.test.ts:23-33`、`packages/dsh-workloom/test/tasks.test.ts:211-220` |
| dist 守卫 | 两包都有 src 与 dist 文件集合相等测试 — `packages/core/test/dist-mirror.test.ts:35-50`、`packages/dsh-workloom/test/dist-mirror.test.ts:2-7`、`packages/dsh-workloom/test/dist-mirror.test.ts:23-30` |
| 校验命令 | `pnpm lint`、`pnpm -r typecheck`、`pnpm -r build` 加受影响包测试 — `.workloom/spec/repo/code-style/verify.md:5-6` |

建议（基于事实的推断，非需求原文）：按 AC 补测试：条件参数化与批量零写入、父 children 一致性、指针清理、worktree 拒绝、子任务归档 force 仍拒、插件 schema、surface 键对齐、README 文案。新增源文件后必须同 commit 重建双包 dist，否则镜像测试会红。

## 以下八个开放问题未验证，需上层向用户确认后才能定稿实现

1. 单删的 taskPath 是否接受裸 ID（不带 `tasks/` 前缀）。archive 现状要求完整相对路径且不归一化 — `packages/core/src/task/task-ops.ts:142-145`；prd 只写“显式 taskPath” — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:30`。两种口径会影响与父 children 的精确匹配。
2. 父 children 不含待删子 relPath 时，是“引用异常一律拒绝”，还是只删子目录并忽略不一致。prd R3 说“引用异常时拒绝删除”，但没有给出异常集合 — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:32`。
3. worktree 拒绝的判据边界：只看 `worktree_path`，还是也要看 `git worktree list` 命中；branch 非空但无注册 worktree 是否拒绝 — `packages/core/src/workspace/worktree-lifecycle.ts:353-356`、`packages/core/src/workspace/git-query.ts:402-406`。
4. 批量运行期部分失败的回执字段由谁定义。prd 只要求返回项目索引并如实报告 — `.workloom/tasks/12-09-task-delete-archive-guards/prd.md:34`、`.workloom/tasks/12-09-task-delete-archive-guards/prd.md:55`。
5. 新归档硬守卫的键名没有团队约定；可选 `parent-none`、`no-parent` 等，需定名后同步 `GUARD_KEYS`、`GUARDS` 与测试 — `packages/core/src/task/state/transitions.ts:16-31`。
6. 两个删除工具是否限制主会话调用。align/case/merge 有委派深度硬拒绝，archive 没有；prd 未提 — `packages/dsh-workloom/src/tooling/tasks.ts:396-417`、`packages/core/src/task/task-ops.ts:1097-1125`。
7. CHANGELOG 条目归 Unreleased 还是新 minor 版本；当前两包版本都是 1.1.2 — `CHANGELOG.md:5`、`packages/core/package.json:3`。
8. README 是否只改第三阶段，还是也要改“任务拆分”段与 workflow 资产。prd R7 点名 README 中英文，但 README 现状没有工具清单 — `README.md:267-279`、`packages/core/resources/workflow/workflow.md:126`。

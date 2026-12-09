Injection marker: tasks/12-09-semi-design-confirmation:mxg4h2ni03dn4ww6

# semi 自治度调整：确认链路与设计确认的影响面代码事实

Research report for task `tasks/12-09-semi-design-confirmation`。本文件是只读调研产物，实施者按文件逐条定位改动点。

> 执行契约冲突说明（声明一次）：执行契约要求「先读 plan.md 再行动」，但本任务处于 planning 阶段，任务目录下不存在 `plan.md`（只有 `prd.md`、`task.json` 与三个 jsonl 空日志），因此以 `prd.md` 的 Goal/Scope/Requirements/Acceptance Criteria 为调研框架，并直接读源码取证。任务提示要求「不修改实现代码」，与执行契约「直接实现」的常驻规范冲突，本报告按任务提示执行——只写 `.workloom/` 下的调研文件，不动任何实现代码。

> 范围：`packages/core/src`（task/state、task/doc-review、task/design、task/storage、workspace、injection）、`packages/core/resources`（workflow 契约与 skills 资源）、`packages/dsh-workloom/src`（工具注册与注入）、`packages/*/test`、`README.md`/`README.en.md`/`CHANGELOG.md`。
> 格式：`##` 小节标题每节一句话结论；每条结论带 `path:line` 锚点（相对仓库根）；关键代码用围栏块引用；无锚点的结论标注 unverified。

## 自治度只有三档值域、切换只写 autonomy 与 autonomyLog，不重写既有确认记录

| 主题 | 事实（带锚点） |
| --- | --- |
| 值域单源 | `AUTONOMY = { MANUAL: 'manual', SEMI: 'semi', AUTO: 'auto' }` — `packages/core/src/task/state/values.ts:69-73` |
| 兼容读 | 缺省读作 manual；未映射值报可判定错误 `unmapped autonomy value` — `packages/core/src/task/state/view.ts:240-247` |
| 切换语义 | `setAutonomy` 只改 `record.autonomy` 并向 `autonomyLog` 追加 `{at, from, to}`，**不触碰** `alignment`/`planConfirmation` — `packages/core/src/task/task-ops.ts:339-358` |
| 创建时自治度 | `createTask` 入参 `autonomy` 缺省 manual，非法值 fail loud — `packages/core/src/task/task-ops.ts:278-287`；落盘见 `packages/core/src/task/storage/create.ts:202` |
| 切换工具入参 | `workloom_task_autonomy` 的 `autonomy` 枚举三值、必填 — `packages/dsh-workloom/src/tooling/tasks.ts:250-269` |

R7（切换不重写已发生的确认）在实现层天然成立：切换只写两个字段，确认记录在切换路径上没有任何写口。

```ts
// packages/core/src/task/task-ops.ts:351-356
    record.autonomy = autonomy
    record.autonomyLog = [
      ...(Array.isArray(record.autonomyLog) ? record.autonomyLog : []),
      { at: new Date().toISOString(), from: view.autonomy, to: autonomy },
    ]
    writeTaskRecord(projectRoot, taskRelPath, record)
```

## PRD 确认当前按 autonomy=auto 自动记录，semi 仍走人工分支——R1 的改动点就在这两个分支

| 主题 | 事实（带锚点） |
| --- | --- |
| 状态机写口 | `confirmPrd` 判定 `auto = view.autonomy === AUTONOMY.AUTO`，auto 走 `buildAutoConfirmSummary('PRD', ...)` + `source='auto'`；其余（manual/semi）必须给非空 summary，否则抛 `alignment credential requires a non-empty summary` — `packages/core/src/task/state/confirm.ts:80-92` |
| 自动摘要文案 | `"{target} confirmation auto-recorded (autonomy: {autonomy}; source: auto) — no manual confirmation round under this autonomy setting"` — `packages/core/src/task/state/confirm.ts:46-51` |
| 凭据字段 | 落盘 `{passedAt, summary, source, autonomy, designRevision?}`，`designRevision` 仅在入参给出时写入 — `packages/core/src/task/state/confirm.ts:94-100` |
| 服务层入参 | `confirmPrdAlign` 只在 `view.autonomy === AUTONOMY.AUTO` 时不传 summary，semi/manual 走 `requireConfirmSummary` 拒绝空摘要 — `packages/core/src/task/doc-review.ts:343-347`、`packages/core/src/task/doc-review.ts:406-415` |
| 阶段推进 | `confirmPrd` 在 aligning 时经迁移表推进到 planning，走的守卫只有 `prd-confirmed`（即「`alignment !== null`」） — `packages/core/src/task/state/confirm.ts:102-123`、`packages/core/src/task/state/transitions.ts:64`、`packages/core/src/task/state/guards.ts:78-81` |

R1 要把 semi 并入自动分支，改动面最小是两个 `auto` 判定：`packages/core/src/task/state/confirm.ts:80` 与 `packages/core/src/task/doc-review.ts:345`。PRD 的 Edge Case「semi 非设计任务调用 PRD confirm 时无需摘要；系统忽略人工摘要入参并写入标准自动摘要」正对应这两处。

```ts
// packages/core/src/task/state/confirm.ts:80-92
    const auto = view.autonomy === AUTONOMY.AUTO
    let summary: string
    let source: ConfirmSource
    if (auto) {
      summary = buildAutoConfirmSummary('PRD', view.autonomy)
      source = 'auto'
    } else {
      summary = typeof entry.summary === 'string' ? entry.summary.trim() : ''
      if (summary === '') {
        throw new Error(`${ERR_PREFIX}: alignment credential requires a non-empty summary`)
      }
      source = 'user'
    }
```

## PLAN 确认已经是「非 manual 即自动」，R2 无需改动

| 主题 | 事实（带锚点） |
| --- | --- |
| 状态机写口 | `confirmPlan` 判定 `auto = view.autonomy !== AUTONOMY.MANUAL`，semi/auto 自动记录，manual 要求非空 summary — `packages/core/src/task/state/confirm.ts:173-185` |
| 服务层入参 | `confirmPlanAlign` 只在 `view.autonomy === AUTONOMY.MANUAL` 时要求 summary — `packages/core/src/task/doc-review.ts:384-388` |
| 顺序前置 | PLAN 确认要求 PRD 已确认，否则报 `plan confirmation requires a confirmed PRD` — `packages/core/src/task/state/confirm.ts:159-164` |
| 评审门禁 | `plan-review-clean` 守卫与 autonomy 无关，评审轨道非 clean 一律硬拦且不可 force — `packages/core/src/task/state/confirm.ts:166-172`、`packages/core/src/task/state/guards.ts:95-102` |

## 设计确认当前没有独立记录：它寄生在 PRD 确认里，靠 designRevision 盖章体现

| 主题 | 事实（带锚点） |
| --- | --- |
| 合并语义（文档） | 「用户一次确认同时提交 PRD 正文与设计预览，不存在第三道固定内容确认」 — `packages/core/resources/workflow/workflow.md:38`、`packages/core/resources/skills/workloom-alignment/references/ui-design.md:23` |
| 合并语义（代码） | PRD 的内容 blocker = 结构问题 + 设计确认态问题，confirm 与 review 共用同一集合 `collectPrdBlockers` — `packages/core/src/task/doc-review.ts:443-449` |
| 设计态判定 | 只有 PRD 声明 `## UI Design` 且 mode 为 `required`/`existing` 时才做产物校验；`none` 与无该小节零行为 — `packages/core/src/task/doc-review.ts:422-440` |
| 产物与版本校验 | `collectConfirmationIssues` 要求 manifest 存在、PRD 声明正整数 revision 且与 manifest 一致、stable views 齐全、ownerSession 规则成立 — `packages/core/src/task/design/prd.ts:112-163` |
| 版本盖章 | PRD/PLAN 确认时把当前 manifest revision 写进 `entry.designRevision`，摘要追加 `Design revision: N` — `packages/core/src/task/doc-review.ts:346-347`、`packages/core/src/task/state/confirm.ts:31-35` |
| 设计改版副作用 | 可见 revise 在 PLAN 已确认且轨道 clean 时把 planReview 推回 revising — `packages/core/src/task/design/service.ts:181-189` |

结论：现状**没有**任何字段承载「用户确认了设计稿」这一事实。`alignment.designRevision` 同时承担「PRD 内容已确认」和「设计稿已确认」两个含义，这正是 PRD 里「拆分后确认来源与版本均可审计」要解开的耦合点。

## 独立设计确认记录的最小连贯设计：新增一条 task.json 凭据，并接到四处消费点

以下为建议方案，锚点只覆盖「现状事实」，方案本身标 unverified。

最小连贯的形状是新增一条与 `alignment`/`planConfirmation` 同形的凭据（例如 `task.json.designConfirmation`），字段沿用现成的四元组 `passedAt / summary / source / autonomy` 加一个 `designRevision`：

- 现成同形凭据类型可直接照抄：`TaskAlignmentRecord`、`TaskPlanConfirmationRecord` — `packages/core/src/task/storage/records.ts:126-151`
- 现成审计字段语义可直接复用：`source: 'user' | 'auto'` + `autonomy` 快照 — `packages/core/src/task/storage/records.ts:132-134`、`packages/core/src/task/storage/records.ts:146-148`
- 新凭据必须落 `TaskRecord` 顶层字段（否则 view 取不到） — `packages/core/src/task/storage/records.ts:261-264`
- 新凭据必须在兼容读归一里补 null 默认（否则历史 task.json 解析炸掉） — `packages/core/src/task/storage/read-write.ts:142-143`
- 新建任务的初值必须是 null（对齐 create 的 alignment/planConfirmation 初值写法） — `packages/core/src/task/storage/create.ts:193-197`

需要接到四处消费点：

1. **写口**：新增与 `confirmPrd`/`confirmPlan` 同形的窄写口（`packages/core/src/task/state/confirm.ts:65-129` 与 `143-198` 是唯二落凭据的地方），并从 `packages/core/src/task/state/index.ts:43` 导出。
2. **编排层**：`workloom_task_align` 的 target 需要第三种取值。当前 target 只有 `prd`/`plan` 两值，schema 枚举在 `packages/dsh-workloom/src/tooling/tasks.ts:166`，取值归一在 `packages/dsh-workloom/src/tooling/tasks.ts:438`，core 侧归一在 `packages/core/src/task/doc-review.ts:276`。
3. **版本守卫**：`guardDesignVersionReady` 现在只比对 PRD 与 PLAN 两类凭据的 `designRevision` 与 `manifest.revision`，新凭据必须一并纳入 — `packages/core/src/task/state/guards.ts:297-313`。
4. **阶段门禁**：`aligning → planning` 只有 `prd-confirmed` 守卫（只看 `alignment !== null`）。R4 要求「设计确认完成后才能自动记录 PRD」，所以「PRD 自动记录前必须有有效设计确认」这道门禁要么落在编排层（`confirmPrdAlign`，`packages/core/src/task/doc-review.ts:325-359`），要么新增一个守卫键并挂到 `packages/core/src/task/state/transitions.ts:64` 的边上。

## designRevision 守卫是三处共用的硬门禁，改动会波及派发与 RESULT 校验

| 主题 | 事实（带锚点） |
| --- | --- |
| 守卫本体 | `guardDesignVersionReady`：manifest 缺失时按草稿声明拦；否则要求 stable views 齐全、ownerSession 规则成立、PRD/PLAN 的 typed `designRevision` 与 manifest 一致、已有 check 凭据的 revision 也一致 — `packages/core/src/task/state/guards.ts:265-315` |
| 不可 force | 该守卫不在 `FORCEABLE_GUARD_GATES` 表内，因此 force 绕不过 — `packages/core/src/task/state/guards.ts:340-347` |
| 挂载边 | 挂在 `planning → implementing` 与四条归档边上 — `packages/core/src/task/state/transitions.ts:65`、`:68-73` |
| 派发硬校验 | frontend-developer / checker 派发（新派、reinject、增量续接）都走同一守卫，失败即抛 `design version gate failed` — `packages/core/src/injection/prompt-compose.ts:217-234`、`packages/core/src/injection/prompt-compose.ts:262` |
| RESULT 一致性 | CASE 结果门禁要求 RESULT 的 `designRevision` 与 manifest、CASE、PRD、check 凭据一致 — `packages/core/src/task/case-gates.ts:354-372` |
| 现有版本字段 | `designRevision` 目前出现在 `TaskCheckRecord`、`TaskAlignmentRecord`、`TaskPlanConfirmationRecord` 三处 — `packages/core/src/task/storage/records.ts:119`、`:136`、`:150` |

R6（改版后旧设计确认不放行）落到代码上，就是把新设计确认凭据的 `designRevision` 接入 `packages/core/src/task/state/guards.ts:297-313` 的同一处比对。

## 历史任务读取是「归一补默认」单点，新字段缺省读 null 即可，不会让 task.json 解析失败

| 主题 | 事实（带锚点） |
| --- | --- |
| 归一单点 | `normalizeTaskRecord` 负责补默认值；`alignment`/`planConfirmation` 缺省补 null，其余历史字段原样透传 — `packages/core/src/task/storage/read-write.ts:112-163` |
| 视图映射 | `toTaskView` 是纯函数映射；`alignment === null` 决定旧 planning 任务读作 aligning 还是 planning — `packages/core/src/task/state/view.ts:102-120`、`packages/core/src/task/state/view.ts:187-189` |
| 阶段推导 | 自动记录的 PRD 依然写 `alignment`，因此 aligning → planning 的推导对 semi 自动记录同样成立 — `packages/core/src/task/state/view.ts:187-189` |
| 归档任务 | 归档任务在 doctor 里不追溯确认完整性 — `packages/core/src/workspace/doctor-check-rules.ts:222` |

PRD 的 Edge Case「历史任务中缺少新设计确认字段时，读取与诊断逻辑必须给出明确处理规则，不得导致 task.json 无法解析」的落点就是 `packages/core/src/task/storage/read-write.ts:142-143` 旁边加一行归一。

## doctor 的确认完整性检查当前把 semi 列为「必须有人工 PRD」，R9 要求反转这一条

| 主题 | 事实（带锚点） |
| --- | --- |
| 检查入口 | `checkConfirmCompleteness`（doctor 六类检查之一） — `packages/core/src/workspace/doctor-check-rules.ts:219-304` |
| 现状判定 | 缺 PRD 确认记录时告警的条件是 `view.mode !== LIGHT && (autonomy === 'manual' || autonomy === 'semi') && 阶段已过对齐期` — `packages/core/src/workspace/doctor-check-rules.ts:226-244` |
| 审计快照检查 | `source === 'auto'` 但缺 `autonomy` 快照时报 `Auto confirmation missing autonomy snapshot` — `packages/core/src/workspace/doctor-check-rules.ts:263-282` |
| 评审轨道矛盾态 | PLAN 已确认但 planReview 不是 none/clean 时报 issue — `packages/core/src/workspace/doctor-check-rules.ts:284-301` |
| 检查器模块说明 | 头部注释同样写着「manual/semi 过了对齐期必须有 PRD 确认记录」 — `packages/core/src/workspace/doctor-check-rules.ts:13-15`、`:211-215` |

R9 的三条子要求对应：①「不再把缺人工 PRD 的 semi 判为异常」→ 改 `packages/core/src/workspace/doctor-check-rules.ts:229` 的判定（semi 的 PRD 由自动记录提供，不该因「缺人工 PRD」告警）；②「自动记录缺审计快照仍报告」→ 现有 `packages/core/src/workspace/doctor-check-rules.ts:263-282` 保持并把新设计确认凭据纳入扫描范围；③「识别设计确认版本不一致」→ 需要新增一条比对（当前 doctor 完全不读 manifest/设计版本，见 `packages/core/src/workspace/doctor-check-rules.ts:219-304` 全文无 design 相关字样）。

## 工具 schema、注入文案与资源文档里共 20 处引用点需要改口径，其中 2 处直接写着「semi 的 PRD 保持人工」

| 位置 | 现状描述 | 锚点 |
| --- | --- | --- |
| 工具注册描述（autonomy 工具） | 「semi auto-records the PLAN confirmation once the plan review track is clean」 | `packages/core/src/injection/surface.ts:68` |
| 参数描述（autonomy） | 「"semi" (the PRD confirmation stays human, the PLAN confirmation is auto-recorded ...)」 | `packages/core/src/injection/surface.ts:137` |
| 工具注册描述（align） | 只描述 PRD/PLAN 两个确认对象 | `packages/core/src/injection/surface.ts:57-58` |
| 工具 snippet（align） | `workloom_task_align(action, taskPath?, target?, summary?)` | `packages/core/src/injection/surface.ts:91-92` |
| 参数描述（target） | 「prd (default) confirms the PRD content; plan confirms ...」 | `packages/core/src/injection/surface.ts:148-150` |
| 参数描述（summary） | 「required by action=confirm」——新语义下 semi 下 PRD 不再必填 | `packages/core/src/injection/surface.ts:151-153` |
| 工具注册描述（start） | 「gated on a filled prd.md, recorded PRD and PLAN content confirmations」 | `packages/core/src/injection/surface.ts:50` |
| 工具 schema（target 枚举） | `enum: ['prd', 'plan']` | `packages/dsh-workloom/src/tooling/tasks.ts:166` |
| 工具参数映射 | `typed.target === 'plan' ? 'plan' : typed.target === 'prd' ? 'prd' : undefined` | `packages/dsh-workloom/src/tooling/tasks.ts:438` |
| 会话注入（活跃任务行） | 注入行展示 `autonomy: ${view.autonomy}`，不展开三档语义 | `packages/core/src/injection/session-context.ts:296-297` |

资源文档（README 与 workflow 契约、skill）：

| 位置 | 现状描述 | 锚点 |
| --- | --- | --- |
| README 中文 | 「semi 档只自动记录 PLAN，auto 档两道都自动记录」 | `README.md:275` |
| README 英文 | 「semi auto-records the PLAN only」 | `README.en.md:274` |
| README 中文（设计版本说明） | 「设计任务的两道凭据会带上当前 manifest 的 designRevision」 | `README.md:273` |
| workflow 契约 1.1 | 「present the prd.md content to the user and ask them to confirm it」；并声明「只有两道固定确认」 | `packages/core/resources/workflow/workflow.md:42`、`:52`、`:175` |
| workflow 契约 1.4 | 「This step holds the PLAN content confirmation, the second and last fixed content confirmation」 | `packages/core/resources/workflow/workflow.md:66`、`:74-75` |
| workflow 契约 1.1（UI 分支） | 「The user confirms the PRD content and the key design preview together in the same confirmation — there is no third fixed content confirmation」 | `packages/core/resources/workflow/workflow.md:38` |
| workflow 契约（自治度条） | 只说「每条确认记录带 source 与自治度快照」，没说三档各自动什么 | `packages/core/resources/workflow/workflow.md:173` |
| workloom-alignment SKILL | 「semi keeps the PRD confirmation human and lets the PLAN confirmation be auto-recorded」 | `packages/core/resources/skills/workloom-alignment/SKILL.md:95` |
| workloom-alignment SKILL（收敛协议） | 步骤 5-6 硬编码「present to the user → confirm with summary」 | `packages/core/resources/skills/workloom-alignment/SKILL.md:88-89`、`:93`、`:99`、`:105` |
| ui-design 参考 | 「The user confirms the PRD content and the key design preview in the same confirmation」 | `packages/core/resources/skills/workloom-alignment/references/ui-design.md:23` |

R8/AC6 要求「所有对外说明均不再描述 semi 的 PRD 保持人工，且明确唯一人工项是设计任务的设计稿确认」。上面两张表就是完整清单：代码与工具面 10 行、资源与 README 10 行，共 20 处引用点；其中直接写着旧口径的是 `packages/core/src/injection/surface.ts:68`、`packages/core/src/injection/surface.ts:137`、`packages/core/resources/skills/workloom-alignment/SKILL.md:95`、`README.md:275`、`README.en.md:274` 五处。

## workloom_task_align 的目标与调用时序：只有 review/confirm 两个动作、两个 target，调用方是主会话

| 主题 | 事实（带锚点） |
| --- | --- |
| 工具面 | `workloom_task_align` 注册参数为 `action`(review/confirm)、`taskPath`、`target`(prd/plan)、`summary`，`additionalProperties: false` — `packages/dsh-workloom/src/tooling/tasks.ts:158-175` |
| 动作语义 | `action` 非 `'confirm'` 一律按 review 处理（不报错） — `packages/dsh-workloom/src/tooling/tasks.ts:436` |
| 调用方限制 | 子代理（delegationDepth > 0）调用直接拒绝，文案是「the PRD/PLAN content confirmations are user decisions」 — `packages/dsh-workloom/src/tooling/tasks.ts:423-434` |
| core 编排入口 | `executeAlignTask` → `executeAlignInternal`：读任务视图 → 归一 target（缺省 prd）→ review 走 `reviewAlign`，confirm 分流到 `confirmPrdAlign`/`confirmPlanAlign` — `packages/core/src/task/doc-review.ts:262-283` |
| review 只读 | `reviewAlign` 只读，返回内容快照、结构诊断、`readyToConfirm` 与现有两条确认记录，零写盘 — `packages/core/src/task/doc-review.ts:289-319` |
| confirm 顺序 | PRD confirm：读 PRD → 收集全部 blocker → 非空才写；PLAN confirm：读 PLAN → 结构校验 → 顺序前置（PRD 已确认）由窄写口硬校验 — `packages/core/src/task/doc-review.ts:325-359`、`:365-400` |
| 时序约束（状态机） | PLAN 确认必须在 PRD 确认之后；PRD 确认在 aligning 阶段推进到 planning — `packages/core/src/task/state/confirm.ts:102-123`、`:158-164` |

R4 的时序要求「设计确认 → 自动记录 PRD」在现有编排里没有位置：当前 confirm 分流只按 target 走两条路，没有「设计」这一路。要么给 align 加第三个 target，要么在 PRD confirm 之前引入独立的设计确认写口并在 `confirmPrdAlign` 里硬拦。

## 需要更新的测试清单（按改动点归类，全部为既有文件，无新增测试文件）

| 改动点 | 需要更新的既有测试 | 锚点 |
| --- | --- | --- |
| semi 的 PRD 自动记录 | 「确认迁移：auto 的 PRD 确认自动记录；manual/semi 的 PRD 确认要求人工 summary」 | `packages/core/test/state-machine.test.ts:713-746` |
| semi 的 PRD 自动记录（light 场景） | 「planReview 守卫：light 模式豁免」里 semi 仍需 summary | `packages/core/test/state-machine.test.ts:663-680` |
| plan-review-clean 与 autonomy 无关 | 「planReview 守卫：auto 与 semi 同样要求 clean」 | `packages/core/test/state-machine.test.ts:682-711` |
| 凭据字段集 | 「confirmPrd：planning 写入确认记录」断言 `Object.keys(alignment)` 恰为四字段 | `packages/core/test/task-store.test.ts:1825-1860`、`:1838-1840` |
| 凭据字段集（PLAN） | 「confirmPlan：PRD 已确认且评审轨道 clean 后写入 PLAN 确认」 | `packages/core/test/task-store.test.ts:1937-1965` |
| 凭据字段集（start 门禁样本） | 断言 alignment/planConfirmation 的键集合 | `packages/core/test/task-store.test.ts:1073-1074` |
| align confirm 编排 | 「align confirm：校验失败零写入、结构通过即落确认记录（无哈希入参）」 | `packages/core/test/task-ops.test.ts:697-760` |
| align confirm target=plan | 「align confirm target=plan：PRD 已确认后写入 planConfirmation」 | `packages/core/test/task-ops.test.ts:885-958` |
| 自治度切换不重写确认 | 「executeSetAutonomy：三值互切换带时间戳留痕，同值幂等，非法值 fail loud」 | `packages/core/test/task-ops.test.ts:97-137` |
| doctor 确认完整性 | 「确认完整性：manual 缺确认却过 planning 报 issue；确认齐备零 issue」 | `packages/core/test/doctor.test.ts:316-352` |
| doctor 审计快照 | 「确认完整性：自动记录缺 autonomy 快照、PLAN 已确认但评审轨道未 clean 均报 issue」 | `packages/core/test/doctor.test.ts:354-387` |
| doctor 版本不一致（新增断言） | 同一文件内补：设计确认版本与 manifest 不一致时报告 | `packages/core/test/doctor.test.ts:219-304`（规则所在模块） |
| 设计版本守卫 | 「revise 后仅改文档：旧凭据与 force:true 都不得绕过 design-version-ready」 | `packages/core/test/design-lifecycle.test.ts:117-139` |
| 设计确认态三路径 | 「P0：required/existing/none 与无 UI Design 小节」三条路径探针 | `packages/core/test/design-lifecycle.test.ts:259-343` |
| 设计确认态与凭据盖章 | 「create 后写 revision 1 再 confirm：三类凭据带 designRevision」 | `packages/core/test/design-lifecycle.test.ts:98-115` |
| 工具 schema | 「create 工具 schema 含 mode 与 autonomy」「workloom_task_autonomy 工具」 | `packages/dsh-workloom/test/tasks.test.ts:246-323` |
| 工具文案契约 | 「taskAlign 工具：名称/描述/snippet/参数描述齐全且指向内容确认」 | `packages/core/test/surface.test.ts:294-317` |
| skill 资源解析 | 「workloom-alignment 资产可解析」 | `packages/dsh-workloom/test/skills.test.ts:257-278` |
| workflow 契约资源 | 「assets 的 workflow.md 可被 parseContract 解析」等 | `packages/core/test/contract-asset.test.ts:17-30` |
| dist 同提交 | 「src 源文件集合与 dist 的 .js 集合镜像相等」 | `packages/core/test/dist-mirror.test.ts:35-49`、`packages/dsh-workloom/test/dist-mirror.test.ts:44-58` |

补充事实：core 的 `package.json` 测试脚本先 build 后测，所以 `dist` 必须与源码同 commit 重建（`packages/core/test/dist-mirror.test.ts:3-6` 的模块注释说明了这一时序）。`packages/core/dist/` 与 `packages/dsh-workloom/dist/` 均已入库，本次改动必须同 commit 重建（`packages/core/dist/injection/surface.d.ts:53`、`:100` 里就有旧的 semi 描述文案）。

## 实施顺序建议（依赖推导，非源码事实）

以下顺序由上文锚点推导，属建议，标 unverified：

1. 先在 core 加设计确认凭据（存储类型 → 兼容读归一 → 视图 → 窄写口 → 编排层 target），让数据结构落地。
2. 再把 semi 的 PRD 自动记录（`packages/core/src/task/state/confirm.ts:80` + `packages/core/src/task/doc-review.ts:345`）与设计前置门禁接上。
3. 然后扩展 `guardDesignVersionReady`（`packages/core/src/task/state/guards.ts:297-313`）与 doctor 规则（`packages/core/src/workspace/doctor-check-rules.ts:219-304`）。
4. 最后统一对外文案（surface.ts、tasks.ts、workflow.md、SKILL.md、ui-design.md、README 中英文、CHANGELOG）并重建两个包的 `dist`。

## 阻塞性开放问题

1. **新设计确认走哪个工具入口**——给 `workloom_task_align` 加第三个 `target`（如 `design`），还是新增独立工具？前者要改 schema 枚举（`packages/dsh-workloom/src/tooling/tasks.ts:166`）、参数归一（`:438`）、core 侧 target 归一（`packages/core/src/task/doc-review.ts:276`）与 `AlignTarget` 类型（`:53`）；后者要新增工具名、注册面与 surface 契约。PRD 未指定，unverified。
2. **设计确认记录的字段名与存放位置**——新增 `task.json.designConfirmation` 顶层字段，还是复用 `meta`？PRD 只要求「独立于自动 PRD/PLAN 凭据留下可审计记录」，未指定字段名，unverified。
3. **「设计确认完成后才能自动记录 PRD」的门禁落在哪一层**——编排层（`confirmPrdAlign`）硬拦，还是新增守卫键挂到 `aligning → planning` 边（`packages/core/src/task/state/transitions.ts:64`）？两者对「零写入」与错误文案的呈现不同，unverified。
4. **manual 档下设计确认是否也必须独立留痕**——PRD 只说 semi 档的设计任务保留设计稿人工确认，manual 档原本就是 PRD+设计合并一次确认。拆分后 manual 档是否也要拆成两条记录，PRD 未明确，unverified。
5. **doctor 的「设计确认版本不一致」如何取得 manifest 版本**——`checkConfirmCompleteness` 当前只拿到任务节点（`packages/core/src/workspace/doctor-check-rules.ts:219`），不读 design 目录；新增检查需要引入 `readManifest`（`packages/core/src/task/design/manifest.ts:79-83`）并决定任务目录定位方式，unverified。
6. **`plan.md` 产物缺失**——本任务尚无 plan.md，实施前需要主会话补齐，否则实施者只能以 prd.md 为准（本文档已按此执行）。

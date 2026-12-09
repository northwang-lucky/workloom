/**
 * dsh-workloom 任务工具单测：create 工具 schema 含 parent 且 createTaskTool 透传到 core，
 * 子任务落盘 parent 字段并联动父 children（真实 core 集成）。
 * 测试依赖 dist（test 脚本先 build 再跑 node --test）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  AUTONOMY,
  createTask,
  MODES,
  PARAM_DESCRIPTIONS,
  resolveActiveTask,
  setActiveTask,
  TOOL_DESCRIPTIONS,
  TOOL_NAMES,
} from '@workloom-ai/core'
import { registerTaskTools } from '../src/tooling/tasks.ts'

// 测试隔离：core 三层配置的全局层读 $HOME/.workloom/config（调用链无 homeDir
// 注入缝）；本机真实全局配置会泄漏进单测（历史遗留字段即抛解析错误）。重定向
// HOME 与 TMPDIR 到隔离目录使全局层恒为空（与 executor.test.ts / core
// task-store.test.ts 同口径）。
const isolatedHome = mkdtempSync(join(tmpdir(), 'workloom-dsh-tasks-home-'))
process.env.HOME = isolatedHome
process.env.TMPDIR = isolatedHome

/** 构造模拟 tools 注册环境，捕获所有注册的工具定义。 */
function makeCtx() {
  const registered = []
  const tools = {
    register(def) {
      registered.push(def)
      return () => {}
    },
  }
  return { ctx: { tools }, registered }
}

/** 构造模拟 agent（仅 id 与 cwd 被 createTaskTool 读取）。 */
function makeAgent(root) {
  return {
    id: 'parent-1',
    session: { header: { cwd: root } },
  }
}

/** 读取任务目录下的 task.json（目录相对 .workloom）。 */
function readTaskJson(root, taskRelPath) {
  return JSON.parse(readFileSync(join(root, '.workloom', taskRelPath, 'task.json'), 'utf8'))
}

/** 注册任务工具并返回 create 工具定义（六个工具中第一个注册的）。 */
function setupCreateTool() {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered[0]
  assert.ok(def, 'create tool must be registered')
  assert.equal(def.name, 'workloom_task_create')
  return def
}

test('create 工具 schema 含 parent（type string，描述引用 PARAM_DESCRIPTIONS.parent，且非必填）', () => {
  const def = setupCreateTool()
  const props = def.parameters.properties
  assert.equal(props.parent.type, 'string')
  assert.equal(props.parent.description, PARAM_DESCRIPTIONS.parent)
  assert.ok(!def.parameters.required.includes('parent'), 'parent must be optional')
})

test('create 工具 schema：package 必填（type string，描述引用 PARAM_DESCRIPTIONS.package）', () => {
  const def = setupCreateTool()
  const props = def.parameters.properties
  assert.equal(props.package.type, 'string')
  assert.equal(props.package.description, PARAM_DESCRIPTIONS.package)
  assert.ok(def.parameters.required.includes('package'), 'package must be required')
  assert.ok(def.parameters.required.includes('title'), 'title must be required')
})

test('check 工具 schema 不再含 phase/required（2.2 check 单一凭据）', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_check')
  assert.ok(def, 'check tool must be registered')
  const props = def.parameters.properties
  assert.ok(!('phase' in props), 'check tool must not declare phase')
  assert.ok(!('required' in props), 'check tool must not declare required')
  assert.equal(props.summary.description, PARAM_DESCRIPTIONS.summary)
  const waiver = props.coverageWaiver
  assert.equal(waiver.type, 'object')
  assert.deepEqual(waiver.required, ['reason'])
  assert.equal(waiver.additionalProperties, false)
  assert.equal(waiver.properties.reason.type, 'string')
  assert.equal(waiver.properties.reason.description, PARAM_DESCRIPTIONS.coverageWaiver)
})

test('check 工具透传 coverageWaiver 到 core：无指纹 RESULT 以 codeFingerprint 错误拒绝，缺省则照常写凭据', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-check-waiver-'))
  const rel = 'tasks/waiver-probe'
  const taskDir = join(root, '.workloom', rel)
  mkdirSync(taskDir, { recursive: true })
  // 轻量任务且 CASE 不启用：不带豁免时 check 直接写凭据，便于对照出豁免参数确实到达 core。
  writeFileSync(
    join(taskDir, 'task.json'),
    JSON.stringify({
      title: 'Waiver Probe',
      status: 'in_progress',
      mode: 'light',
      case: { required: false, designSession: null },
      children: [],
      dispatches: [],
      worktree_path: '',
      check: null,
      overrides: [],
      hooks: { after_create: [], after_start: [], after_finish: [], after_archive: [] },
    }),
  )
  try {
    const { ctx, registered } = makeCtx()
    registerTaskTools(ctx)
    const def = registered.find((entry) => entry.name === 'workloom_task_check')
    assert.ok(def, 'check tool must be registered')
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    await assert.rejects(
      () => def.execute({ summary: 'probe', taskPath: rel, coverageWaiver: { reason: 'reviewed' } }, exec),
      /codeFingerprint/,
    )
    assert.equal(readTaskJson(root, rel).check, null, '拒绝时不写凭据')
    const result = await def.execute({ summary: 'probe', taskPath: rel }, exec)
    assert.equal(result.taskRelPath, rel)
    assert.equal(readTaskJson(root, rel).check.summary, 'probe')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('align 工具 schema：action 必填枚举 review/confirm；target 可选枚举 prd/plan/design；无哈希参数', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_align')
  assert.ok(def, 'align tool must be registered')
  const props = def.parameters.properties
  assert.deepEqual(props.action.enum, ['review', 'confirm'])
  assert.ok(def.parameters.required.includes('action'), 'action must be required')
  assert.equal(props.action.description, PARAM_DESCRIPTIONS.action)
  // review 诊断契约：调用方须知道 review 返回结构问题与 ready 状态，confirm 记录内容确认
  assert.match(props.action.description, /structural issues/)
  assert.match(props.action.description, /readyToConfirm/)
  assert.match(props.action.description, /confirm records the content confirmation/)
  // target 参数：可选枚举 prd/plan/design，描述引用 core 常量
  assert.deepEqual(props.target.enum, ['prd', 'plan', 'design'])
  assert.ok(!def.parameters.required.includes('target'), 'target must be optional')
  assert.equal(props.target.description, PARAM_DESCRIPTIONS.target)
  assert.equal(props.summary.description, PARAM_DESCRIPTIONS.alignmentSummary)
  // 完整结构缺席断言：哈希参数不再存在
  assert.equal('expectedPrdHash' in props, false, 'expectedPrdHash must be removed from the align schema')
  assert.equal('expectedCaseHash' in props, false)
  for (const key of Object.keys(props)) {
    assert.ok(!/hash/i.test(key), `align schema 参数不得含 hash：${key}`)
    assert.ok(!props[key].description.includes('SHA-256'), `align schema 描述不得提 SHA-256：${key}`)
  }
})

test('align 工具主会话限制：子代理（delegationDepth>0）调用被拒绝', async () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_align')
  assert.ok(def, 'align tool must be registered')
  const exec = {
    agent: {
      id: 'child-1',
      options: { subagentDepth: 1 },
      session: { header: { cwd: '/tmp', delegationDepth: 1 } },
    },
    signal: new AbortController().signal,
  }
  await assert.rejects(
    () => def.execute({ action: 'review' }, exec),
    (error) => {
      assert.match(error.message, /only be called from the main session/)
      // 限制文案覆盖三个目标：PRD/PLAN/design 均由用户决定。
      assert.match(error.message, /PRD\/PLAN\/design confirmations are user decisions/)
      return true
    },
  )
})

test('planreview 工具 schema：phase 必填枚举 revising/clean；taskPath 可选；additionalProperties false', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_planreview')
  assert.ok(def, 'planreview tool must be registered')
  const props = def.parameters.properties
  assert.deepEqual(props.phase.enum, ['revising', 'clean'])
  assert.ok(def.parameters.required.includes('phase'), 'phase must be required')
  assert.equal(props.phase.description, PARAM_DESCRIPTIONS.planReviewPhase)
  assert.equal(props.taskPath.description, PARAM_DESCRIPTIONS.taskPath)
  assert.ok(!def.parameters.required.includes('taskPath'), 'taskPath must be optional')
  assert.equal(def.parameters.additionalProperties, false)
})

test('planreview 工具主会话限制：子代理（delegationDepth>0）调用被拒绝', async () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_planreview')
  assert.ok(def, 'planreview tool must be registered')
  const exec = {
    agent: {
      id: 'child-1',
      options: { subagentDepth: 1 },
      session: { header: { cwd: '/tmp', delegationDepth: 1 } },
    },
    signal: new AbortController().signal,
  }
  await assert.rejects(
    () => def.execute({ phase: 'clean' }, exec),
    /only be called from the main session/,
  )
})

test('archive 工具 schema：taskPath 必填且描述引用 PARAM_DESCRIPTIONS.taskPathRequired', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_archive')
  assert.ok(def, 'archive tool must be registered')
  assert.ok(def.parameters.required.includes('taskPath'), 'taskPath must be required')
  assert.equal(
    def.parameters.properties.taskPath.description,
    PARAM_DESCRIPTIONS.taskPathRequired,
  )
})

test('createTaskTool 透传 parent：子任务落盘 parent 字段且父 children 联动', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-tasks-'))
  mkdirSync(join(root, '.workloom'))
  // 种子 packages（package 归属校验需要声明的键）。
  writeFileSync(join(root, '.workloom', 'config.json'), JSON.stringify({ packages: { repo: { path: '.' } } }))
  try {
    const [, parent] = await createTask(root, { title: 'Parent', package: 'repo' })
    assert.ok(parent)
    const def = setupCreateTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    // 缺省不传 parent：透传 undefined，任务无父。
    const plain = await def.execute({ title: 'Plain', package: 'repo' }, exec)
    assert.equal(readTaskJson(root, plain.taskRelPath).parent, null)
    // 带 parent 创建子任务：透传 core，子任务 parent 落盘、父 children 追加。
    const child = await def.execute({ title: 'Child', package: 'repo', parent: parent.taskRelPath }, exec)
    assert.equal(readTaskJson(root, child.taskRelPath).parent, parent.taskRelPath)
    const parentTask = readTaskJson(root, parent.taskRelPath)
    assert.ok(parentTask.children.includes(child.taskRelPath))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('create 工具 schema 含 mode（可选，枚举三值 light/standard/parent）与 autonomy（可选，枚举三值）', () => {
  const def = setupCreateTool()
  const props = def.parameters.properties
  assert.equal(props.mode.type, 'string')
  assert.deepEqual(props.mode.enum, ['light', 'standard', 'parent'])
  assert.equal(props.mode.description, PARAM_DESCRIPTIONS.mode)
  assert.ok(!def.parameters.required.includes('mode'), 'mode must be optional')
  assert.equal(props.autonomy.type, 'string')
  assert.deepEqual(props.autonomy.enum, ['manual', 'semi', 'auto'])
  assert.equal(props.autonomy.description, PARAM_DESCRIPTIONS.autonomy)
  assert.ok(!def.parameters.required.includes('autonomy'), 'autonomy must be optional')
})

test('workloom_task_autonomy 工具：schema 必填 autonomy 枚举三值；execute 切换留痕带时间戳', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-autonomy-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.json'),
    JSON.stringify({ packages: { repo: { path: '.' } } }),
  )
  try {
    const { ctx, registered } = makeCtx()
    registerTaskTools(ctx)
    const def = registered.find((entry) => entry.name === 'workloom_task_autonomy')
    assert.ok(def, 'autonomy tool must be registered')
    const props = def.parameters.properties
    assert.deepEqual(props.autonomy.enum, ['manual', 'semi', 'auto'])
    assert.ok(def.parameters.required.includes('autonomy'), 'autonomy must be required')
    assert.equal(props.autonomy.description, PARAM_DESCRIPTIONS.autonomy)
    assert.equal(props.taskPath.description, PARAM_DESCRIPTIONS.taskPath)
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const createDef = registered[0]
    // 三值切换夹具显式 manual 起步（新建默认已是 semi）。
    const created = await createDef.execute(
      { title: 'Autonomy Demo', package: 'repo', autonomy: 'manual' }, exec,
    )
    assert.equal(readTaskJson(root, created.taskRelPath).autonomy, 'manual')
    // 三值互切均允许，切换记录带时间戳（taskPath 缺省回退活跃任务）。
    const result = await def.execute({ autonomy: 'semi' }, exec)
    assert.equal(result.taskRelPath, created.taskRelPath)
    assert.equal(result.task.autonomy, 'semi')
    const saved = readTaskJson(root, created.taskRelPath)
    assert.equal(saved.autonomy, 'semi')
    assert.equal(saved.autonomyLog.length, 1)
    assert.equal(saved.autonomyLog[0].from, 'manual')
    assert.equal(saved.autonomyLog[0].to, 'semi')
    assert.ok(!Number.isNaN(Date.parse(saved.autonomyLog[0].at)))
    // 再切 auto：留痕追加；同值切换幂等不追加。
    await def.execute({ autonomy: 'auto', taskPath: created.taskRelPath }, exec)
    await def.execute({ autonomy: 'auto', taskPath: created.taskRelPath }, exec)
    const after = readTaskJson(root, created.taskRelPath)
    assert.equal(after.autonomy, 'auto')
    assert.equal(after.autonomyLog.length, 2)
    // 非法值 fail loud（可判定错误）。
    await assert.rejects(
      def.execute({ autonomy: 'turbo', taskPath: created.taskRelPath }, exec),
      /invalid autonomy/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTaskTool 透传 autonomy：缺省/空串落 semi，指定值直落', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-create-autonomy-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.json'),
    JSON.stringify({ packages: { repo: { path: '.' } } }),
  )
  try {
    const def = setupCreateTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const std = await def.execute({ title: 'Std Autonomy', package: 'repo' }, exec)
    assert.equal(readTaskJson(root, std.taskRelPath).autonomy, 'semi')
    const blank = await def.execute({ title: 'Blank Autonomy', package: 'repo', autonomy: '' }, exec)
    assert.equal(readTaskJson(root, blank.taskRelPath).autonomy, 'semi')
    const manual = await def.execute({ title: 'Manual Task', package: 'repo', autonomy: 'manual' }, exec)
    assert.equal(readTaskJson(root, manual.taskRelPath).autonomy, 'manual')
    const auto = await def.execute({ title: 'Auto Task', package: 'repo', autonomy: 'auto' }, exec)
    assert.equal(readTaskJson(root, auto.taskRelPath).autonomy, 'auto')
    await assert.rejects(
      def.execute({ title: 'Bad Autonomy', package: 'repo', autonomy: 'turbo' }, exec),
      /invalid autonomy/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTaskTool 透传 mode：light 任务落 task.json，缺省 standard', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-tasks-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.json'),
    JSON.stringify({ packages: { repo: { path: '.' } } }),
  )
  try {
    const def = setupCreateTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const light = await def.execute({ title: 'Light', package: 'repo', mode: 'light' }, exec)
    assert.equal(readTaskJson(root, light.taskRelPath).mode, 'light')
    const std = await def.execute({ title: 'Std', package: 'repo' }, exec)
    assert.equal(readTaskJson(root, std.taskRelPath).mode, 'standard')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/* ---------------- S13：complete 工具注册 ---------------- */

test('complete 工具注册存在：name/description 引 surface 常量，taskPath/force/reason 可选', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  const def = registered.find((entry) => entry.name === 'workloom_task_complete')
  assert.ok(def, 'complete tool must be registered')
  const props = def.parameters.properties
  assert.equal(props.taskPath.type, 'string')
  assert.equal(props.taskPath.description, PARAM_DESCRIPTIONS.taskPath)
  assert.equal(props.force.type, 'boolean')
  assert.equal(props.reason.type, 'string')
  assert.deepEqual(def.parameters.required, [])
  assert.equal(def.parameters.additionalProperties, false)
})

/** 注册任务工具并返回批量创建工具定义（排在批量修改之前，create 仍是首个）。 */
function setupBatchTool() {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  assert.equal(registered[0].name, 'workloom_task_create', 'create 必须仍是首个注册工具')
  const def = registered.find((entry) => entry.name === TOOL_NAMES.taskBatchCreate)
  assert.ok(def, 'batch create tool must be registered')
  assert.ok(registered.indexOf(def) < registered.length - 1, '批量创建须在批量修改之前')
  return def
}

/** 创建带 packages 的临时项目根。 */
function makeRepoRoot(config = { packages: { repo: { path: '.' } } }) {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-batch-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(join(root, '.workloom', 'config.json'), JSON.stringify(config))
  return root
}

test('batch_create 工具注册在现有任务之后，schema 完整复刻数组与八字段', () => {
  const def = setupBatchTool()
  assert.equal(def.name, 'workloom_task_batch_create')
  assert.equal(def.description, TOOL_DESCRIPTIONS.taskBatchCreate)
  assert.match(def.description, /validated before any write/)
  assert.match(def.description, /active task is never changed/)
  assert.equal(def.parameters.type, 'object')
  assert.deepEqual(def.parameters.required, ['tasks'])
  assert.equal(def.parameters.additionalProperties, false)
  const tasks = def.parameters.properties.tasks
  assert.equal(tasks.type, 'array')
  assert.equal(tasks.description, PARAM_DESCRIPTIONS.tasks)
  assert.ok(!('minItems' in tasks), '宿主 schema 子集不支持 minItems')
  assert.equal(tasks.items.type, 'object')
  assert.deepEqual(Object.keys(tasks.items.properties).sort(), [
    'autonomy', 'description', 'mode', 'package', 'parent', 'priority', 'slug', 'title',
  ])
  assert.deepEqual(tasks.items.required, ['title', 'package'])
  assert.equal(tasks.items.additionalProperties, false)
  assert.equal(tasks.items.properties.title.description, PARAM_DESCRIPTIONS.title)
  assert.equal(tasks.items.properties.package.description, PARAM_DESCRIPTIONS.package)
  assert.deepEqual(tasks.items.properties.mode.enum, [MODES.LIGHT, MODES.STANDARD, MODES.PARENT])
  assert.deepEqual(tasks.items.properties.autonomy.enum, [AUTONOMY.MANUAL, AUTONOMY.SEMI, AUTONOMY.AUTO])
})

test('batch_create 工具创建两个顶层任务，活跃任务不变且附下一步指引', async () => {
  const root = makeRepoRoot()
  try {
    const [, seed] = await createTask(root, { title: 'Keeper', package: 'repo' })
    setActiveTask(root, 'dsh_batch_test', seed.taskRelPath)
    const def = setupBatchTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const result = await def.execute(
      {
        tasks: [
          { title: 'Plugin Batch One', package: 'repo' },
          { title: 'Plugin Batch Two', package: 'repo', mode: 'light' },
        ],
      },
      exec,
    )
    assert.equal(result.results.length, 2)
    assert.deepEqual(result.failures, [])
    assert.match(result.results[0].taskRelPath, /plugin-batch-one/)
    assert.match(result.results[1].taskRelPath, /plugin-batch-two/)
    assert.ok(result.results[0].nextStepNote)
    assert.notEqual(result.results[0].nextStepNote, result.results[1].nextStepNote)
    const [ptrErr, active] = resolveActiveTask(root, 'dsh_batch_test')
    assert.equal(ptrErr, null)
    assert.equal(active, seed.taskRelPath)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('batch_update 工具在删除工具之前，schema 只列 taskPath 与六个资料字段', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  assert.equal(registered[0].name, 'workloom_task_create', 'create 必须仍是首个注册工具')
  const def = registered.find((entry) => entry.name === TOOL_NAMES.taskBatchUpdate)
  assert.ok(def, 'batch update tool must be registered')
  assert.equal(registered[registered.length - 3].name, TOOL_NAMES.taskBatchUpdate)
  assert.equal(registered[registered.length - 2].name, TOOL_NAMES.taskDelete)
  assert.equal(registered[registered.length - 1].name, TOOL_NAMES.taskBatchDelete)
  assert.equal(def.description, TOOL_DESCRIPTIONS.taskBatchUpdate)
  assert.match(def.description, /six allowed fields/)
  assert.match(def.description, /read-only archive/)
  assert.match(def.description, /pre-validated/i)
  assert.match(def.description, /prd\.md H1/)
  assert.equal(def.parameters.type, 'object')
  assert.deepEqual(def.parameters.required, ['updates'])
  assert.equal(def.parameters.additionalProperties, false)
  assert.deepEqual(Object.keys(def.parameters.properties), ['updates'])
  const updates = def.parameters.properties.updates
  assert.equal(updates.type, 'array')
  assert.equal(updates.description, PARAM_DESCRIPTIONS.updates)
  assert.ok(!('minItems' in updates), '宿主 schema 子集不支持 minItems')
  assert.equal(updates.items.type, 'object')
  assert.deepEqual(Object.keys(updates.items.properties).sort(), [
    'assignee', 'description', 'notes', 'priority', 'scope', 'taskPath', 'title',
  ])
  assert.deepEqual(updates.items.required, ['taskPath'])
  assert.equal(updates.items.additionalProperties, false)
  const props = updates.items.properties
  assert.equal(props.taskPath.description, PARAM_DESCRIPTIONS.taskPathRequired)
  assert.equal(props.title.description, PARAM_DESCRIPTIONS.title)
  assert.equal(props.description.description, PARAM_DESCRIPTIONS.description)
  assert.equal(props.priority.description, PARAM_DESCRIPTIONS.priority)
  assert.equal(props.assignee.description, PARAM_DESCRIPTIONS.assignee)
  assert.equal(props.notes.description, PARAM_DESCRIPTIONS.notes)
  assert.equal(props.scope.description, PARAM_DESCRIPTIONS.scope)
  assert.equal(def.output.schema.additionalProperties, true)
  assert.equal(typeof def.output.render, 'function')
  assert.equal(def.isConcurrencySafe(), true)
})

test('batch_update 工具透传 updates：两项按序写回且活跃任务不变，额外字段由 core 拒绝', async () => {
  const root = makeRepoRoot()
  try {
    const [, seed] = await createTask(root, { title: 'Batch Update Seed', package: 'repo' })
    const [, second] = await createTask(root, { title: 'Batch Update Second', package: 'repo' })
    setActiveTask(root, 'dsh_batch_update_test', seed.taskRelPath)
    const [, activeBefore] = resolveActiveTask(root, 'dsh_batch_update_test')
    const { ctx, registered } = makeCtx()
    registerTaskTools(ctx)
    const def = registered.find((entry) => entry.name === TOOL_NAMES.taskBatchUpdate)
    assert.ok(def)
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const result = await def.execute(
      {
        updates: [
          { taskPath: seed.taskRelPath, title: 'Plugin Updated', notes: 'from plugin' },
          { taskPath: second.taskRelPath, description: 'second updated', scope: 'plugin' },
        ],
      },
      exec,
    )
    assert.equal(result.updated.length, 2)
    assert.equal(result.updated[0].taskRelPath, seed.taskRelPath)
    assert.equal(result.updated[1].taskRelPath, second.taskRelPath)
    assert.equal(result.updated[0].task.title, 'Plugin Updated')
    assert.equal(result.updated[1].task.description, 'second updated')
    assert.deepEqual(result.failures, [])
    assert.equal(readTaskJson(root, seed.taskRelPath).notes, 'from plugin')
    assert.equal(readTaskJson(root, second.taskRelPath).scope, 'plugin')
    const [, activeAfter] = resolveActiveTask(root, 'dsh_batch_update_test')
    assert.equal(activeAfter, activeBefore)
    const beforeReject = readTaskJson(root, seed.taskRelPath)
    await assert.rejects(
      () => def.execute({ updates: [{ taskPath: seed.taskRelPath, stage: 'archived' }] }, exec),
      /updates\[0\]:.*unknown field/,
    )
    assert.deepEqual(readTaskJson(root, seed.taskRelPath), beforeReject)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('batch_create 工具预校验失败抛带 tasks[index] 的错误且零写入', async () => {
  const root = makeRepoRoot()
  try {
    const def = setupBatchTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    await assert.rejects(
      () =>
        def.execute(
          { tasks: [{ title: 'Good', package: 'repo' }, { title: 'Bad', package: 'unknown' }] },
          exec,
        ),
      /tasks\[1\]:/,
    )
    assert.equal(existsSync(join(root, '.workloom', 'tasks')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('batch_create 工具每项执行 after_create hooks', async () => {
  const root = makeRepoRoot({
    packages: { repo: { path: '.' } },
    hooks: { after_create: ['echo batch-hook >> hook.txt'] },
  })
  try {
    const def = setupBatchTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    await def.execute(
      {
        tasks: [
          { title: 'Hook One', package: 'repo' },
          { title: 'Hook Two', package: 'repo' },
        ],
      },
      exec,
    )
    const log = readFileSync(join(root, 'hook.txt'), 'utf8')
    assert.equal(log.trim().split('\n').length, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('batch_create 工具部分失败回执保留已完成项与失败项索引', async () => {
  const root = makeRepoRoot()
  try {
    const [, parent] = await createTask(root, { title: 'Runtime Parent', package: 'repo' })
    // 让子任务落位祖先成为普通文件：预校验查不到，写盘阶段 mkdirSync 才失败。
    writeFileSync(join(root, '.workloom', parent.taskRelPath, 'subtasks'), 'not a directory\n')
    const def = setupBatchTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const result = await def.execute(
      {
        tasks: [
          { title: 'Done First', package: 'repo' },
          { title: 'Fails Child', package: 'repo', parent: parent.taskRelPath },
        ],
      },
      exec,
    )
    assert.equal(result.results.length, 1)
    assert.deepEqual(result.failures.map((f) => f.index), [1])
    assert.ok(result.failures[0].message.length > 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('batch_create 工具不吞额外字段：core 拒绝并返回 tasks[index] 错误', async () => {
  const root = makeRepoRoot()
  try {
    const def = setupBatchTool()
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    await assert.rejects(
      () => def.execute({ tasks: [{ title: 'Good', package: 'repo', surprise: 1 }] }, exec),
      /tasks\[0\]:.*unknown field/,
    )
    assert.equal(existsSync(join(root, '.workloom', 'tasks')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** 删除工具专用根：关闭 worktree 并初始化 git（core 预校验会查询 worktree 列表）。 */
function makeDeleteRoot() {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-delete-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )
  execFileSync('git', ['init', '-q'], { cwd: root, stdio: 'pipe' })
  execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: root, stdio: 'pipe' })
  execFileSync('git', ['config', 'user.name', 't'], { cwd: root, stdio: 'pipe' })
  execFileSync('git', ['commit', '--allow-empty', '-q', '-m', 'init'], { cwd: root, stdio: 'pipe' })
  return root
}

/** 写入一份可直接读取的 planning 任务记录。 */
function writePlanningTask(root, taskRelPath, overrides = {}) {
  const name = taskRelPath.split('/').pop()
  const record = {
    id: name,
    name,
    title: name,
    description: '',
    status: 'planning',
    priority: 'P2',
    creator: '',
    assignee: '',
    package: null,
    branch: '',
    base_branch: '',
    createdAt: new Date().toISOString(),
    completedAt: null,
    parent: null,
    children: [],
    scope: '',
    commit: '',
    pr_url: '',
    worktree_path: '',
    relatedFiles: [],
    notes: '',
    meta: {},
    check: null,
    case: null,
    alignment: null,
    planConfirmation: null,
    designConfirmation: null,
    overrides: [],
    stage: 'planning',
    dispatches: [],
    hooks: { after_create: [], after_start: [], after_finish: [], after_archive: [] },
    ...overrides,
  }
  const dir = join(root, '.workloom', taskRelPath)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'task.json'), `${JSON.stringify(record, null, 2)}\n`)
}

test('delete/batch_delete 工具 schema：必填路径、无 force/reason、根 additionalProperties=false', () => {
  const { ctx, registered } = makeCtx()
  registerTaskTools(ctx)
  assert.equal(registered[0].name, 'workloom_task_create')
  const single = registered.find((entry) => entry.name === TOOL_NAMES.taskDelete)
  assert.ok(single, 'delete tool must be registered')
  assert.equal(single.parameters.properties.taskPath.description, PARAM_DESCRIPTIONS.taskPathRequired)
  assert.deepEqual(single.parameters.required, ['taskPath'])
  assert.equal(single.parameters.additionalProperties, false)
  assert.ok(!('force' in single.parameters.properties))
  assert.ok(!('reason' in single.parameters.properties))
  const batch = registered.find((entry) => entry.name === TOOL_NAMES.taskBatchDelete)
  assert.ok(batch, 'batch_delete tool must be registered')
  assert.equal(batch.parameters.properties.taskPaths.type, 'array')
  assert.equal(batch.parameters.properties.taskPaths.items.type, 'string')
  assert.equal(batch.parameters.properties.taskPaths.description, PARAM_DESCRIPTIONS.taskPaths)
  assert.deepEqual(batch.parameters.required, ['taskPaths'])
  assert.equal(batch.parameters.additionalProperties, false)
  assert.ok(!('minItems' in batch.parameters.properties.taskPaths))
  assert.ok(!('force' in batch.parameters.properties))
  assert.ok(!('reason' in batch.parameters.properties))
})

test('delete 工具执行：合法任务返回 core 同形 deleted/failures，非法路径异常透传', async () => {
  const root = makeDeleteRoot()
  try {
    const taskPath = 'tasks/12-09-gone'
    writePlanningTask(root, taskPath)
    const { ctx, registered } = makeCtx()
    registerTaskTools(ctx)
    const def = registered.find((entry) => entry.name === TOOL_NAMES.taskDelete)
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const result = await def.execute({ taskPath }, exec)
    assert.deepEqual(result, { deleted: [{ index: 0, taskPath }], failures: [] })
    assert.equal(existsSync(join(root, '.workloom', taskPath)), false)
    await assert.rejects(
      () => def.execute({ taskPath: 'tasks/archive/2026-12/old' }, exec),
      /archive tasks cannot be deleted/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('batch_delete 工具执行：运行时部分失败回执与 core 同形', async () => {
  const root = makeDeleteRoot()
  const parentPath = 'tasks/12-09-p'
  const child = 'tasks/12-09-p/subtasks/12-09-c'
  const other = 'tasks/12-09-other'
  writePlanningTask(root, parentPath, { children: [child] })
  writePlanningTask(root, child, { parent: parentPath })
  writePlanningTask(root, other)
  // 父目录只读：子目录可删、父 task.json 写回失败，后续项 not attempted。
  chmodSync(join(root, '.workloom', parentPath), 0o500)
  try {
    const { ctx, registered } = makeCtx()
    registerTaskTools(ctx)
    const def = registered.find((entry) => entry.name === TOOL_NAMES.taskBatchDelete)
    const exec = { agent: makeAgent(root), signal: new AbortController().signal }
    const result = await def.execute({ taskPaths: [child, other] }, exec)
    assert.deepEqual(result.deleted, [])
    assert.equal(result.failures.length, 2)
    assert.equal(result.failures[0].directoryDeleted, true)
    assert.equal(result.failures[1].reason, 'not attempted')
    assert.equal(existsSync(join(root, '.workloom', child)), false)
    assert.equal(existsSync(join(root, '.workloom', other)), true)
  } finally {
    chmodSync(join(root, '.workloom', parentPath), 0o700)
    rmSync(root, { recursive: true, force: true })
  }
})

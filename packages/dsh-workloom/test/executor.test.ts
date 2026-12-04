/**
 * executor 模块单测：continuable 后台派发（startActivation）、续用（sendMessage
 * 同一会话）、派发终态回填与 receipt 行。
 * 测试依赖 dist（test 脚本先 build 再跑 node --test）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  ensureCaseTemplates,
  loadCaseResultTemplateText,
  loadCaseTemplateText,
  PARAM_DESCRIPTIONS,
  TOOL_NAMES,
} from '@workloom-ai/core'
import { registerExecutor } from '../src/dispatch/executor.ts'
import {
  assertAllowListNonEmpty,
  assertRequiredTools,
  buildAllowFilter,
  hasLspTooling,
  NATIVE_TOOLS,
  ROLE_DEFAULT_INCLUDES,
  ROLE_NATIVE_TOOLS,
} from '../src/dispatch/executor-dispatch.ts'
import {
  createWriteGuardState,
  rebuildWriteGuardChildIds,
  rebuildDesignGuardChildren,
  registerWriteGuardChild,
  registerDesignGuardChild,
  confinedWriteGuard,
} from '../src/dispatch/executor-guard.ts'
import {
  createToolfaceIndex,
  rebuildToolfaceIndex,
  registerToolface,
  releaseToolface,
} from '../src/dispatch/executor-toolface.ts'

// 测试隔离：core 三层配置解析的全局层读 $HOME/.workloom/config（executor 链路内部
// 调 loadConfig(root)，无 homeDir 注入缝）；本机真实全局配置（如机器级
// subagent_profiles）会泄漏进单测，污染 agentOptions/receipt/工具白名单断言。
// 重定向 HOME 到临时目录使全局层恒为空——与 core config.test.js 的 homeDir 注入
// 同口径（os.homedir() 每次读取 $HOME，无缓存，文件级覆盖对全文件生效）。
const ISOLATED_HOME = mkdtempSync(join(tmpdir(), 'workloom-dsh-exe-home-'))
process.env.HOME = ISOLATED_HOME

/** DSH 原生委派类工具候选名（与实现的 deny 清单候选集一致；测试自给自足）。 */
const NATIVE_DELEGATION_CANDIDATES = [
  'subagent',
  'subagent_with_model',
  'subagent_fork',
  'list_agents',
  'send_message',
  'interrupt_agent',
  'ralph',
  'workflow',
  'ralph-loop',
]

/** 构造最小可工作的 workloom 项目根（含 config.json）。 */
function makeProject(configDoc = {}) {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-exe-'))
  const workloomDir = join(root, '.workloom')
  mkdirSync(workloomDir)
  writeFileSync(join(workloomDir, 'config.json'), JSON.stringify(configDoc))
  // 创建最小任务目录使 buildExecutorPrompt 不报错
  const tasksDir = join(workloomDir, 'tasks')
  mkdirSync(tasksDir)
  const taskDir = join(tasksDir, 'test-task')
  mkdirSync(taskDir)
  writeFileSync(
    join(taskDir, 'task.json'),
    JSON.stringify({ status: 'planning', title: 'Test', slug: 'test-task', priority: 'P2' }),
  )
  writeFileSync(join(taskDir, 'prd.md'), '# PRD\n')
  writeFileSync(join(taskDir, 'plan.md'), '# Plan\n')
  // checker 派发前只读守卫要求模板副本就绪：夹具先经 core ensureCaseTemplates 播种。
  const caseTemplate = loadCaseTemplateText()
  const caseResultTemplate = loadCaseResultTemplateText()
  assert.ok(caseTemplate !== null && caseResultTemplate !== null)
  const [seedErr] = ensureCaseTemplates({ root, caseTemplate, caseResultTemplate })
  assert.equal(seedErr, null)
  return root
}

/** 构造模拟 agent（parent，仅 id 与 cwd 被 executor 读取；requestHeader 可选注入模拟主模型快照）。 */
function makeAgent(root, requestHeader) {
  return {
    id: 'parent-1',
    session: {
      header: { cwd: root },
      ...(requestHeader !== undefined ? { requestHeader } : {}),
    },
  }
}

/** 构造会话事件（模拟 DSH SessionEvent 最小形状：type/seq/time/data）。 */
function makeEvent(type, data) {
  return { type, seq: 0, time: Date.now(), data }
}

/** turn/start 事件（settle 错误捕获用例构造事件载荷用）。 */
function makeTurnStart(turn = 1) {
  return makeEvent('turn/start', { turn })
}

/** turn/end 事件（settle 错误捕获用例构造事件载荷用）。 */
function makeTurnEnd(kind, turn = 1, extra = {}) {
  return makeEvent('turn/end', { turn, reason: { kind, ...extra } })
}

/**
 * 构造模拟 ctx（捕获注册的工具、continuable 派发/续用调用与守卫注册）。
 * ctx.subagents 仅提供 sendMessage（DSH 0.1.2-rc.1 唯一续用接缝，无 followup）。
 */
function makeCtx(overrides = {}) {
  const registered = []
  const startCalls = []
  const sendMessageCalls = []
  const listeners = []
  const guardRegistrations = []
  const schemasScopes = []
  // 子代理工具面收窄记录：agent/created 命中白名单时由监听器调用 restrict。
  const restrictCalls = []
  // 子代理侧 schemas 的调用实参：必须是 agent 作用域，无参调用会退化成全局视图。
  const toolfaceSchemaScopes = []

  /**
   * 模拟宿主在子代理创建完成时同步发布 agent/created。
   * 监听器拿到的 agent 提供最小面：id、会话 cwd 与工具服务（schemas/restrict）。
   * @param childId 子代理 id（生产代码预分配的 reservedChildId）
   */
  function announceChildAgent(childId) {
    const created = listeners.filter((entry) => entry.event === 'agent/created')
    if (created.length === 0) return
    const visible =
      overrides.childVisibleTools ??
      overrides.visibleTools ??
      [...Object.values(TOOL_NAMES), ...NATIVE_DELEGATION_CANDIDATES, 'write', 'edit']
    const childAgent = {
      id: childId,
      session: { header: { cwd: overrides.childCwd ?? '/tmp/workloom-child' } },
      ctx: {
        tools: {
          schemas: (scope) => {
          toolfaceSchemaScopes.push(scope)
          return visible.map((name) => ({ name }))
        },
          restrict: (filter) => {
            restrictCalls.push({ childId, filter })
            return () => {}
          },
        },
      },
    }
    for (const { listener } of created) {
      listener({ agent: childAgent, source: overrides.childSource ?? 'startup' })
    }
  }

  const tools = {
    register(def) {
      registered.push(def)
      return () => {}
    },
    // 运行时可见工具名：默认 9 个 workloom 工具 + 全部委派候选 + 常规工具
    // （模拟真实宿主注册面）；用例可经 overrides.visibleTools 自定义。
    // scope 入参记录到 schemasScopes：生产代码必须传父代理作用域（原生
    // 工具挂 agent-plane，无参全局视图枚举不到）。
    schemas(scope) {
      schemasScopes.push(scope)
      const names =
        overrides.visibleTools === undefined
          ? [...Object.values(TOOL_NAMES), ...NATIVE_DELEGATION_CANDIDATES, 'write', 'edit']
          : overrides.visibleTools
      return names.map((name) => ({ name }))
    },
    // research write/edit 守卫注册面：捕获注册的守卫函数供用例直接调用断言。
    guard(guardFn) {
      guardRegistrations.push(guardFn)
      return () => {}
    },
  }

  const subagents = {
    // 会话级 running 枚举（DSH 原生 listDescendants 接缝）：用例可经 overrides.listDescendants
    // 注入 mock 返回值（SubagentListEntry 形状：kind/activity/id/label）；默认空集合。
    async listDescendants() {
      if (overrides.listDescendants !== undefined) return overrides.listDescendants()
      return []
    },
    // continuable 派发：resolve 即返回 durable childId。
    // 用例可经 overrides.startContinuableDelay 注入延迟（Promise），模拟派发
    // 挂起期间 in-flight 竞态窗口（并发闸测试依赖此时序）。
    // 时序对齐真实宿主：子代理创建完成时同步发布 agent/created（早于本调用返回），
    // 且子代理身份是调用方预分配的 spec.childId；返回给生产代码的 id 仍用
    // child-N，让依赖短 id 的既有断言保持稳定。
    async startActivation(spec) {
      // 先记录尝试实参再判定 reject：失败用例经 overrides.startReject 注入上游拒绝。
      startCalls.push(spec)
      if (overrides.startReject !== undefined) throw overrides.startReject
      const childId = `child-${startCalls.length}`
      if (overrides.startContinuableDelay !== undefined) {
        await overrides.startContinuableDelay
      }
      if (overrides.skipAgentCreated !== true) {
        announceChildAgent(spec.childId ?? childId)
      }
      return { childId }
    },
    // 续用：sendMessage（DSH 0.1.2-rc.1 唯一接缝）——sender 为 parent，options 仅含 signal。
    // 用例可经 overrides.sendMessageReject 注入上游 reject（adjacency/权限校验）。
    async sendMessage(sender, targetId, content, options) {
      sendMessageCalls.push({ sender, targetId, content, options })
      if (overrides.sendMessageReject !== undefined) throw overrides.sendMessageReject
      return `msg-${sendMessageCalls.length}`
    },
  }

  const ctx = {
    tools,
    subagents,
    // 事件注册面（registerExecutor 经 registerDispatchSettlement 注册 subagent/end 监听；
    // 测试经 listeners 手动触发终态回填）。
    on: (event, listener) => {
      listeners.push({ event, listener })
      return () => {}
    },
  }
  return {
    ctx,
    registered,
    startCalls,
    sendMessageCalls,
    listeners,
    guardRegistrations,
    schemasScopes,
    restrictCalls,
    toolfaceSchemaScopes,
  }
}

/** 注册 executor 并返回 { execute, 各调用记录 }。 */
function setupExecutor(overrides = {}) {
  const made = makeCtx(overrides)
  registerExecutor(made.ctx)
  const def = made.registered[0]
  assert.ok(def, 'executor tool must be registered')
  return {
    execute: def.execute.bind(def),
    registered: made.registered,
    startCalls: made.startCalls,
    sendMessageCalls: made.sendMessageCalls,
    listeners: made.listeners,
    guardRegistrations: made.guardRegistrations,
    schemasScopes: made.schemasScopes,
    restrictCalls: made.restrictCalls,
    toolfaceSchemaScopes: made.toolfaceSchemaScopes,
  }
}

/**
 * 常用执行参数（taskPath/title 固定，减少样板）。
 * 参数面只有后台派发语义：不再有 foreground 键。
 */
function execArgs(extra = {}) {
  return {
    role: 'developer',
    prompt: 'test',
    taskPath: 'tasks/test-task',
    title: 'executor test',
    ...extra,
  }
}

/** 触发已注册的 subagent/end 监听（slice 3 事件接缝：按 info.id 回填）。 */
function emitSubagentEnd(setup, info) {
  const entry = setup.listeners.find((l) => l.event === 'subagent/end')
  assert.ok(entry, 'subagent/end listener must be registered')
  entry.listener(info)
}

/** 触发已注册的 session/event 监听（终态错误捕获接缝：session + event 双参）。 */
function emitSessionEvent(setup, session, event) {
  const entry = setup.listeners.find((l) => l.event === 'session/event')
  assert.ok(entry, 'session/event listener must be registered')
  entry.listener(session, event)
}

test('agentOptions 携带 provider+model（带前缀时）', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs(), { agent: parent, signal: new AbortController().signal })
    assert.equal(startCalls.length, 1)
    const opts = startCalls[0].agentOptions
    assert.equal(opts.provider, 'deepseek-official')
    assert.equal(opts.model, 'deepseek-v4-flash')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('agentOptions 仅 model（裸 id，无 provider）', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { researcher: { model: 'deepseek-v4-flash' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ role: 'researcher' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const opts = startCalls[0].agentOptions
    assert.equal(opts.provider, undefined)
    assert.equal(opts.model, 'deepseek-v4-flash')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('agentOptions 为 undefined（无 model 配置）', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ role: 'checker' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    assert.equal(startCalls[0].agentOptions, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s1: 派发走 startActivation（delivery: parent），返回 durable childId + receipt', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const signal = new AbortController().signal
    const result = await execute(execArgs({ title: 'continuable dispatch test' }), {
      agent: parent,
      signal,
    })
    // seam：调用的是 startActivation（mock 未实现外部 start，误调用会 TypeError）
    assert.equal(startCalls.length, 1)
    const spec = startCalls[0]
    assert.equal(spec.provider, 'spawn')
    assert.equal(spec.label, '[Developer] continuable dispatch test')
    assert.equal(spec.maxDepth, 1)
    assert.equal(spec.signal, signal)
    assert.equal(spec.parent, parent)
    assert.equal(spec.prompt.length, 1)
    assert.equal(spec.prompt[0].type, 'text')
    assert.ok(spec.prompt[0].text.includes('Active task:'), 'prompt must inline the task')
    assert.deepEqual(spec.agentOptions, {
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash',
    })
    // 后台派发：返回 durable childId（沿用会话 id，可在后续续用中复用）+ receipt。
    assert.equal(result.kind, 'background')
    assert.equal(result.childId, 'child-1')
    assert.ok(result.receipt.includes('[workloom executor]'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2: 续用走 sendMessage 进入同一会话（session id 不变）', async () => {
  const root = makeProject()
  try {
    const { execute, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    // 第一轮：新派发
    const first = await execute(execArgs({ prompt: 'round 1', title: 'reuse test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const childId = first.childId
    // 第二轮：续用（'latest' → dispatches 中同 kind 最近一次的 childId）
    const second = await execute(
      execArgs({ prompt: 'round 2', title: 'reuse test', continue_executor: 'latest' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(sendMessageCalls.length, 1)
    // mock sendMessage 断言同一 session id 收到下一指令（消息 FIFO 由 DSH inbox 保证）
    assert.equal(sendMessageCalls[0].targetId, childId, 'sendMessage must target the same session id')
    assert.equal(sendMessageCalls[0].sender, parent)
    assert.equal(sendMessageCalls[0].content.length, 1)
    assert.equal(sendMessageCalls[0].content[0].type, 'text')
    assert.ok(sendMessageCalls[0].content[0].text.includes('round 2'))
    // 续用轮结果：同一 childId（会话未变）+ 后台 receipt 标 (reused)。
    assert.equal(second.childId, childId, 'reused run must keep the same session id')
    assert.ok(second.receipt.includes('(reused)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- sendMessage 新接缝（DSH 0.1.2-rc.1，PRD AC1/AC2） ----------

test('s2-sendMessage: 续用走 sendMessage 进入同一会话（sender 为 parent、options 仅含 signal）', async () => {
  const root = makeProject()
  try {
    // 红灯测试：mock ctx.subagents 仅提供 sendMessage、无 followup 方法（对接 DSH 0.1.2-rc.1 新接缝）。
    const { execute, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    // 第一轮：新派发
    const first = await execute(execArgs({ prompt: 'round 1', title: 'sendMessage reuse test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const childId = first.childId
    // 第二轮：续用（'latest' → dispatches 中同 kind 最近一次的 childId）
    const second = await execute(
      execArgs({ prompt: 'round 2', title: 'sendMessage reuse test', continue_executor: 'latest' }),
      { agent: parent, signal: new AbortController().signal },
    )
    // AC1：续用路径调用 sendMessage 且参数形状正确
    assert.equal(sendMessageCalls.length, 1, 'continue must call sendMessage exactly once')
    // sender 为 parent agent
    assert.equal(sendMessageCalls[0].sender, parent, 'sendMessage sender must be the parent agent')
    // targetId 为 childId（同一 durable 会话）
    assert.equal(sendMessageCalls[0].targetId, childId, 'sendMessage targetId must be the child session id')
    // content 为文本块
    assert.equal(sendMessageCalls[0].content.length, 1)
    assert.equal(sendMessageCalls[0].content[0].type, 'text')
    assert.ok(sendMessageCalls[0].content[0].text.includes('round 2'))
    // options 仅含 signal（无 source 字段——新接缝不再传 source: { kind: 'user' }）
    assert.deepEqual(Object.keys(sendMessageCalls[0].options), ['signal'], 'sendMessage options must only contain signal')
    // 续用轮结果：同一 childId（会话未变）+ 后台 receipt 标 (reused)。
    assert.equal(second.childId, childId, 'reused run must keep the same session id')
    assert.ok(second.receipt.includes('(reused)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2-sendMessage-fork: adjacency reject（belongs to another parent session）转译为引导文案且 isError', async () => {
  const root = makeProject()
  try {
    // AC2：sendMessage 被 DSH parent 严格校验拒绝（fork 分身场景）→ 转译为引导文案。
    const { execute, sendMessageCalls } = setupExecutor({
      sendMessage: true,
      sendMessageReject: new Error('executor child session belongs to another parent session'),
    })
    const parent = makeAgent(root)
    // 第一轮：新派发（dispatches 记录 child-1，供续用定位）。
    await execute(execArgs({ prompt: 'round 1', title: 'fork sendMessage test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 第二轮：continue_executor='latest' 定位到 child-1 后，sendMessage 被上游拒绝——
    // 工具结果是 design §4.2 的引导文案且保持 isError 语义（抛错，由 DSH 转失败）。
    await assert.rejects(
      execute(
        execArgs({ prompt: 'round 2', title: 'fork sendMessage test', continue_executor: 'latest' }),
        { agent: parent, signal: new AbortController().signal },
      ),
      /Cannot continue the recorded executor: it belongs to the session that dispatched it, not this one \(typically because the current session is a fork\)\. Dispatch a fresh executor instead, carrying the needed context in the prompt\./,
    )
    // 上游拒绝只发生一次（不重试）。
    assert.equal(sendMessageCalls.length, 1, 'sendMessage must be attempted exactly once')
    // 拒绝轮不落 dispatches 记录：源会话的记录保持可续用，不被失败续用污染。
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches.length, 1, 'rejected sendMessage must not record a dispatch')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2-sendMessage-passthrough: 非 fork 拒绝原样透传（不套引导文案）', async () => {
  const root = makeProject()
  try {
    // 转译只认 parent 校验拒绝片段，其余接续失败必须原样抛出（fail loud 不加工）。
    const upstream = new Error('executor child session is busy')
    const { execute } = setupExecutor({ sendMessage: true, sendMessageReject: upstream })
    const parent = makeAgent(root)
    await execute(execArgs({ prompt: 'round 1', title: 'sendMessage passthrough test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    await assert.rejects(
      execute(
        execArgs({
          prompt: 'round 2',
          title: 'sendMessage passthrough test',
          continue_executor: 'latest',
        }),
        { agent: parent, signal: new AbortController().signal },
      ),
      (error) => error === upstream,
      'non-fork sendMessage rejection must propagate unchanged',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('派发成功：task.json dispatches 记录 { kind, at, title, childId }', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(
      { role: 'frontend-developer', prompt: 'test', taskPath: 'tasks/test-task', title: 'ui impl' },
      { agent: parent, signal: new AbortController().signal },
    )
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches.length, 1)
    assert.equal(task.dispatches[0].kind, 'frontend-developer')
    assert.equal(task.dispatches[0].title, 'ui impl')
    assert.equal(task.dispatches[0].childId, 'child-1')
    assert.ok(!Number.isNaN(Date.parse(task.dispatches[0].at)))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt 行出现在返回 receipt 尾部（来源标注正确，无 effort 段）', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash' } } }] })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'receipt config test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.receipt
    assert.ok(text.includes('[workloom executor]'))
    assert.ok(text.includes('deepseek-official/deepseek-v4-flash'))
    assert.ok(text.includes('(config: fallback)'))
    assert.ok(!text.includes('effort:'), 'DSH receipt must not render the effort segment')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt 行：param 来源标注正确', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'param-provider/param-model' } } }] })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({ model: 'param-provider/param-model', title: 'receipt param test' }),
      { agent: parent, signal: new AbortController().signal },
    )
    const text = result.receipt
    assert.ok(text.includes('param-provider/param-model'))
    assert.ok(text.includes('(param)'))
    assert.ok(!text.includes('effort:'), 'DSH receipt must not render the effort segment')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s6: 续用轮 receipt 追加 (reused)，新派发轮不标注', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    const first = await execute(execArgs({ title: 'reuse receipt test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.ok(!first.receipt.includes('(reused)'), 'fresh dispatch must not mark reuse')
    const second = await execute(
      execArgs({ title: 'reuse receipt test', continue_executor: 'latest' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.ok(second.receipt.includes('(reused)'), 'reused turn must mark (reused)')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt 行：新派发含注入统计四元组（KB 一位小数；计数来自 buildExecutorPrompt stats）', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'injection stats dispatch test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.receipt
    // 注入字节口径 = 派发给子代理的 prompt 文本长度（KB = bytes / 1024 一位小数）。
    const built = startCalls[0].prompt[0].text
    assert.equal(startCalls.length, 1)
    assert.equal(typeof built, 'string')
    const kb = (Buffer.byteLength(built, 'utf8') / 1024).toFixed(1)
    // makeProject 只写 prd/plan 两个 artifact（无 jsonl）：implement 不内联
    // artifact（内联 0），两个文件均走指针行（pointed 2）、截断 0、索引 0。
    assert.ok(
      text.includes(`; injection: ${kb}KB, 0 inlined, 0 truncated, 0 indexed`),
      'new dispatch receipt must carry the injection 4-tuple',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt 行：续用轮 reinject: true 恢复全量注入（统计同新派发口径）', async () => {
  const root = makeProject()
  try {
    const { execute, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    // 第一轮：新派发；第二轮：续用（'latest'）+ reinject 全量重注入。
    await execute(execArgs({ prompt: 'round 1', title: 'reinject stats reuse test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const second = await execute(
      execArgs({
        prompt: 'round 2',
        title: 'reinject stats reuse test',
        continue_executor: 'latest',
        reinject: true,
      }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(sendMessageCalls.length, 1)
    // reinject 续用注入字节口径 = 投递给同一会话的全量 prompt 文本长度。
    const built = sendMessageCalls[0].content[0].text
    assert.equal(typeof built, 'string')
    assert.ok(built.includes('Active task:'), 'reinject must restore the full prompt')
    const kb = (Buffer.byteLength(built, 'utf8') / 1024).toFixed(1)
    assert.ok(
      second.receipt.includes(`; injection: ${kb}KB, 0 inlined, 0 truncated, 0 indexed`),
      'reinject receipt must carry the full injection 4-tuple',
    )
    assert.ok(second.receipt.includes('(reused)'), 'reused turn must still mark (reused)')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s3-inc: 续接默认只发增量指令（sendMessage 内容 = 参数 prompt，不含全量注入），receipt 统计如实反映', async () => {
  const root = makeProject()
  try {
    const { execute, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ prompt: 'round 1', title: 'incremental continue test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const second = await execute(
      execArgs({
        prompt: 'round 2 incremental only',
        title: 'incremental continue test',
        continue_executor: 'latest',
      }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(sendMessageCalls.length, 1)
    // 续接默认只发增量指令：sendMessage 内容 = 参数 prompt，不复述全量上下文。
    assert.equal(sendMessageCalls[0].content[0].text, 'round 2 incremental only')
    assert.ok(
      !sendMessageCalls[0].content[0].text.includes('Active task:'),
      'incremental continue must not re-inject the full prompt',
    )
    // receipt 注入统计如实反映实际发送内容：KB 为增量体积、内联/截断/索引为 0。
    const kb = (Buffer.byteLength('round 2 incremental only', 'utf8') / 1024).toFixed(1)
    assert.ok(
      second.receipt.includes(`; injection: ${kb}KB, 0 inlined, 0 truncated, 0 indexed`),
      'incremental receipt must carry the incremental 4-tuple',
    )
    assert.ok(
      second.receipt.includes('(reused)'),
      'incremental turn must still mark (reused)',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s3-inc-bg: 后台续接同样只发增量指令且返回增量 receipt', async () => {
  const root = makeProject()
  try {
    const { execute, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ prompt: 'round 1', title: 'incremental bg continue test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const second = await execute(
      execArgs({
        prompt: 'round 2 increment',
        title: 'incremental bg continue test',
        continue_executor: 'latest',
      }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(sendMessageCalls.length, 1)
    assert.equal(sendMessageCalls[0].content[0].text, 'round 2 increment')
    assert.equal(second.kind, 'background')
    assert.equal(second.childId, 'child-1')
    const kb = (Buffer.byteLength('round 2 increment', 'utf8') / 1024).toFixed(1)
    assert.ok(
      second.receipt.includes(`; injection: ${kb}KB, 0 inlined, 0 truncated, 0 indexed`),
      'background incremental receipt must carry the incremental 4-tuple',
    )
    assert.ok(second.receipt.includes('(reused)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt 行：无配置时显示 default 来源（无 effort 段）', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ role: 'checker' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.receipt
    assert.ok(text.includes('<parent session>'))
    assert.ok(text.includes('(default)'))
    assert.ok(!text.includes('effort:'), 'no effort config must omit the effort segment')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('主模型 provider/model 为空串：whenMain 按取不到跳过，回退兜底条目', async () => {
  const root = makeProject({
    subagent_profiles: [
      {
        whenMain: 'deepseek-official/deepseek-v4-flash',
        roles: { developer: { model: 'profile-provider/profile-model' } },
      },
      { roles: { developer: { model: 'fallback-provider/fallback-model' } } },
    ],
  })
  try {
    const { execute, startCalls } = setupExecutor()
    // requestHeader 快照的 provider/model 均为空串：readMainModel 返回 undefined
    // （空串拼出的 "/" 会在 core 匹配时抛错，按无值处理），whenMain 条目跳过
    // 不 fail loud，生效值回退无 whenMain 的兜底条目（receipt 标 fallback）。
    const parent = makeAgent(root, () => ({ config: { provider: '', model: '' } }))
    const result = await execute(execArgs({ title: 'empty main model test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const opts = startCalls[0].agentOptions
    assert.equal(opts.provider, 'fallback-provider')
    assert.equal(opts.model, 'fallback-model')
    const text = result.receipt
    assert.ok(text.includes('fallback-provider/fallback-model'))
    assert.ok(text.includes('(config: fallback)'))
    assert.ok(!text.includes('profile-provider'), 'whenMain entry must not take effect')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('label 组装：五角色均为 [<RoleLabel>] <task title>（title 缺省回退）', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const cases = [
      ['researcher', 'Researcher'],
      ['developer', 'Developer'],
      ['checker', 'Checker'],
      ['frontend-developer', 'Frontend Developer'],
      ['judger', 'Judger'],
    ]
    for (const [role, roleLabel] of cases) {
      // title 缺省（undefined）：回退 task title「Test」
      await execute(execArgs({ role, title: undefined }), {
        agent: parent,
        signal: new AbortController().signal,
      })
      assert.equal(startCalls[startCalls.length - 1].label, `[${roleLabel}] Test`)
    }
    assert.equal(startCalls.length, 5)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('label 回退：task title 空白时回退 workloom-<role>（连字符）', async () => {
  const root = makeProject()
  try {
    writeFileSync(
      join(root, '.workloom/tasks/test-task/task.json'),
      JSON.stringify({ status: 'planning', title: '   ', slug: 'test-task', priority: 'P2' }),
    )
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: undefined }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls[0].label, 'workloom-developer')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('label 回退：readTask 失败时回退 workloom-<role>（连字符）', async () => {
  const root = makeProject()
  try {
    // task.json 损坏：readTask 报错，但 buildExecutorPrompt 只读 md/jsonl，不受影响。
    writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), '{ not json')
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ role: 'researcher', title: undefined }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls[0].label, 'workloom-researcher')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('label 组装：title 传入时五角色均为 [<RoleLabel>] <title>', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const cases = [
      ['researcher', 'Researcher'],
      ['developer', 'Developer'],
      ['checker', 'Checker'],
      ['frontend-developer', 'Frontend Developer'],
      ['judger', 'Judger'],
    ]
    for (const [role, roleLabel] of cases) {
      await execute(execArgs({ role, title: 'fix executor label prefix' }), {
        agent: parent,
        signal: new AbortController().signal,
      })
      assert.equal(
        startCalls[startCalls.length - 1].label,
        `[${roleLabel}] fix executor label prefix`,
      )
    }
    assert.equal(startCalls.length, 5)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('label 回退：title 为空白字符串时走缺省 task title 路径', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: '   ' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls[0].label, '[Developer] Test')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('label 组装：title 传入时不依赖 readTask（task.json 损坏仍可用）', async () => {
  const root = makeProject()
  try {
    writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), '{ not json')
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'semantic title wins' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls[0].label, '[Developer] semantic title wins')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('参数面：title schema 必填（required + minLength 1）且描述引用 titleExecutor', () => {
  const { registered } = setupExecutor()
  const params = registered[0].parameters
  const props = params.properties
  assert.ok(params.required.includes('title'), 'title must be in required')
  assert.equal(props.title.type, 'string')
  assert.equal(props.title.minLength, 1)
  assert.equal(props.title.description, PARAM_DESCRIPTIONS.titleExecutor)
})

test('参数面：role schema 六新值 enum、无 kind 参数、required=[role,prompt,title]、additionalProperties 拒 kind（AC4）', () => {
  const { registered } = setupExecutor()
  const params = registered[0].parameters
  const props = params.properties
  // kind 参数退役：属性面无 kind，additionalProperties:false 使传 kind 被拒（fail loud）。
  assert.equal(props.kind, undefined, 'legacy kind parameter must be gone from the schema')
  assert.equal(params.additionalProperties, false, 'unknown params (including legacy kind) must be rejected')
  // role 参数：六新值 enum（schema 层拒绝旧值），描述引用 PARAM_DESCRIPTIONS.role。
  assert.equal(props.role.type, 'string')
  assert.deepEqual(props.role.enum, [
    'researcher',
    'developer',
    'frontend-developer',
    'checker',
    'judger',
    'ui-designer',
  ])
  assert.equal(props.role.description, PARAM_DESCRIPTIONS.role)
  assert.deepEqual(params.required, ['role', 'prompt', 'title'])
})

test('参数面：force/reason schema 描述引用 PARAM_DESCRIPTIONS', () => {
  const { registered } = setupExecutor()
  const props = registered[0].parameters.properties
  assert.equal(props.force.type, 'boolean')
  assert.equal(props.force.description, PARAM_DESCRIPTIONS.forceExecutor)
  assert.equal(props.reason.type, 'string')
  assert.equal(props.reason.description, PARAM_DESCRIPTIONS.reasonExecutor)
})

test('参数面：schema 恢复可选 effort 参数（描述引用 PARAM_DESCRIPTIONS.effort）', () => {
  const { registered } = setupExecutor()
  const params = registered[0].parameters
  const props = params.properties
  assert.equal(props.effort.type, 'string')
  assert.equal(props.effort.description, PARAM_DESCRIPTIONS.effort)
  assert.ok(!params.required.includes('effort'), 'effort must be optional')
})

test('参数面：continue_executor schema 可选，描述引用 PARAM_DESCRIPTIONS.continueExecutor', () => {
  const { registered } = setupExecutor()
  const params = registered[0].parameters
  const props = params.properties
  assert.equal(props.continue_executor.type, 'string')
  assert.equal(props.continue_executor.description, PARAM_DESCRIPTIONS.continueExecutor)
  assert.ok(!params.required.includes('continue_executor'), 'continue_executor must be optional')
})

test('参数面：schema 不含 foreground（unknown 参数由 additionalProperties: false 拒绝）', () => {
  const { registered } = setupExecutor()
  const params = registered[0].parameters
  assert.equal(
    Object.prototype.hasOwnProperty.call(params.properties, 'foreground'),
    false,
    'foreground 必须随前台链路从参数面删除',
  )
  assert.equal(
    params.additionalProperties,
    false,
    '未知参数必须被拒而不是静默忽略',
  )
})

test('effort 配置生效：profile roles 条目 effort 进入 reasoningEffort，receipt 标 (config)', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'max' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'effort config test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const opts = startCalls[0].agentOptions
    assert.equal(opts.provider, 'deepseek-official')
    assert.equal(opts.model, 'deepseek-v4-flash')
    assert.equal(opts.reasoningEffort, 'max')
    const text = result.receipt
    assert.ok(text.includes('effort: max (config: fallback)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('effort 单独生效：无 model 配置时 agentOptions 仅含 reasoningEffort', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { effort: 'max' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'effort only test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const opts = startCalls[0].agentOptions
    assert.equal(opts.provider, undefined)
    assert.equal(opts.model, undefined)
    assert.equal(opts.reasoningEffort, 'max')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('effort 参数优先：显式 effort 生效并标 (param)（与配置一致时无冲突）', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'effort param test', effort: 'high' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const opts = startCalls[0].agentOptions
    assert.equal(opts.provider, 'deepseek-official')
    assert.equal(opts.model, 'deepseek-v4-flash')
    assert.equal(opts.reasoningEffort, 'high')
    const text = result.receipt
    assert.ok(text.includes('effort: high (param)'))
    assert.ok(!text.includes('effort: high (config)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('effort 冲突无 force：返回提示（含 effort 维度）且不派发', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { effort: 'high' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'effort conflict test', effort: 'max' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.output[0].text
    assert.equal(startCalls.length, 0)
    assert.ok(
      text.includes(
        'workloom executor: explicit parameters conflict with subagent_profiles.developer config:',
      ),
    )
    assert.ok(text.includes('effort: config "high" (config: fallback), passed "max"'))
    assert.ok(text.includes('force: true with a non-empty reason'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('effort 冲突 + force + reason：放行派发、overrides 记录 executor_model_effort', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { effort: 'high' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({
        title: 'effort forced test',
        effort: 'max',
        force: true,
        reason: 'user wants max effort for this dispatch',
      }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(startCalls.length, 1)
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.overrides.length, 1)
    assert.equal(task.overrides[0].gate, 'executor_model_effort')
    assert.equal(task.overrides[0].tool, 'workloom_execute')
    assert.equal(task.overrides[0].reason, 'user wants max effort for this dispatch')
    const text = result.receipt
    assert.ok(text.endsWith('(forced)'))
    assert.ok(text.includes('effort: max (param'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('非法 effort 档位：派发时 fail loud（assertEffort 文案）', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { effort: 'high' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await assert.rejects(
      execute(execArgs({ title: 'invalid effort test', effort: 'ultra' }), {
        agent: parent,
        signal: new AbortController().signal,
      }),
      /invalid effort: ultra/,
    )
    assert.equal(startCalls.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('冲突无 force：model 冲突返回提示且不派发（未传 effort 参数，无 effort 冲突）', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({ title: 'conflict no force test', model: 'deepseek-official/deepseek-v4-pro' }),
      { agent: parent, signal: new AbortController().signal },
    )
    const text = result.output[0].text
    assert.equal(startCalls.length, 0)
    assert.ok(
      text.includes(
        'workloom executor: explicit parameters conflict with subagent_profiles.developer config:',
      ),
    )
    assert.ok(
      text.includes(
        'model: config "deepseek-official/deepseek-v4-flash" (config: fallback), passed "deepseek-official/deepseek-v4-pro"',
      ),
    )
    assert.ok(
      !text.includes('effort: config'),
      'no effort param passed: the notice carries only the model conflict',
    )
    assert.ok(text.includes('force: true with a non-empty reason'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('冲突 + force 缺 reason：抛错', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await assert.rejects(
      execute(
        execArgs({
          title: 'conflict force test',
          model: 'deepseek-official/deepseek-v4-pro',
          force: true,
        }),
        { agent: parent, signal: new AbortController().signal },
      ),
      /force: true requires a non-empty reason/,
    )
    assert.equal(startCalls.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('冲突 + force + reason：放行派发、overrides 写入、receipt 带 (forced)', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }] })
  try {
    // 配置含 effort 但工具只传 model（未传 effort 参数）：effort 不参与冲突，force 仅因 model 冲突。
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({
        title: 'conflict forced test',
        model: 'deepseek-official/deepseek-v4-pro',
        force: true,
        reason: 'user asked to use the pro model',
      }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(startCalls.length, 1)
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.overrides.length, 1)
    assert.equal(task.overrides[0].gate, 'executor_model_effort')
    assert.equal(task.overrides[0].tool, 'workloom_execute')
    assert.equal(task.overrides[0].reason, 'user asked to use the pro model')
    // 派发审计同样落盘：force 放行后仍记录一次成功派发（含 childId）。
    assert.equal(task.dispatches.length, 1)
    assert.equal(task.dispatches[0].kind, 'developer')
    assert.equal(task.dispatches[0].childId, 'child-1')
    const text = result.receipt
    assert.ok(text.endsWith('(forced)'))
    assert.ok(text.includes('deepseek-official/deepseek-v4-pro'))
    assert.ok(text.includes('(param)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('无冲突（归一化等价）：正常派发且无 (forced) 标注', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }] })
  try {
    // 工具只传等价 model（不传 effort）：无 model/effort 冲突，正常派发（无 (forced) 标注）。
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({ title: 'no conflict test', model: 'deepseek-official/deepseek-v4-flash' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(startCalls.length, 1)
    const text = result.receipt
    assert.ok(!text.includes('(forced)'))
    assert.ok(text.includes('(param)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工具白名单：默认 = 原生候选 ∩ 可见集（未知名不入 allow），经 agent/created 施加', async () => {
  const root = makeProject()
  try {
    // 运行时可见工具集：workloom 工具 + 部分委派候选 + 常规工具 + lsp（默认不授）。
    const visible = [
      ...Object.values(TOOL_NAMES),
      'subagent',
      'subagent_with_model',
      'ralph',
      'write',
      'edit',
      'lsp_diagnostics',
    ]
    const { execute, startCalls, schemasScopes, restrictCalls, toolfaceSchemaScopes } = setupExecutor({ visibleTools: visible })
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'toolfilter allow test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    // 可见集求交源必须是父代理作用域视图（回归断言：冒烟实证无参全局视图
    // 枚举不到 agent-plane 原生工具，会把基集整个丢出 allow）。
    assert.equal(schemasScopes.length, 1)
    assert.equal(schemasScopes[0], parent)
    // allow = 原生候选 ∩ 可见集：只有 write/edit 可见且原生；workloom 工具/委派候选
    // /lsp_* 不入 allow（默认白名单不授编排/交互/任务工具）。
    const expectedAllow = [...NATIVE_TOOLS].filter((name) => visible.includes(name))
    assert.deepEqual(expectedAllow, ['write', 'edit'])
    // 白名单经 agent/created 施加到子代理：restrict 收到求交后的清单。
    assert.equal(restrictCalls.length, 1, 'agent/created must apply the whitelist once')
    // 求交必须用子代理自己的作用域视图：无参调用会退化为全局视图，把 agent 层注册的
    // 原生工具全部判成不可见（回归：曾导致子代理只剩 lsp_* 工具）。
    assert.equal(toolfaceSchemaScopes.length, 1, 'whitelist intersection must read one scoped view')
    assert.ok(toolfaceSchemaScopes[0] !== undefined, 'scoped view must name the agent, never global')
    assert.deepEqual(restrictCalls[0].filter, { allow: expectedAllow })
    // 请求体不再携带 toolFilter：DSH 0.2.1 取消该通道。
    assert.equal(startCalls[0].toolFilter, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工具白名单：config tools.includes 补入 lsp_* 前缀模式（可见集求交）', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { tools: { includes: ['lsp_*'] } } } }],
  })
  try {
    const visible = [...Object.values(TOOL_NAMES), 'write', 'edit', 'lsp_diagnostics', 'lsp_symbols']
    const { execute, startCalls, restrictCalls } = setupExecutor({ visibleTools: visible })
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'toolfilter include lsp test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    assert.deepEqual(restrictCalls[0].filter, {
      allow: ['write', 'edit', 'lsp_diagnostics', 'lsp_symbols'],
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工具白名单：config tools.excludes 移除原生工具；未知名静默忽略', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { tools: { excludes: ['bash', 'nonexistent'] } } } }],
  })
  try {
    // 可见集含 bash（原生候选）与 write/edit。
    const visible = [...Object.values(TOOL_NAMES), 'write', 'edit', 'bash']
    const { execute, startCalls, restrictCalls } = setupExecutor({ visibleTools: visible })
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'toolfilter exclude test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    // bash 被 excludes 移除；未知名 nonexistent 静默忽略。
    assert.deepEqual(restrictCalls[0].filter, { allow: ['write', 'edit'] })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt 行：新派发含 `, K tools allowed`（K = 实际下发 allow 集大小）', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls, restrictCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'tools allowed receipt test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    // 默认可见集下 allow = ['write','edit']（仅这两个原生候选可见）。
    assert.deepEqual(restrictCalls[0].filter, { allow: ['write', 'edit'] })
    assert.ok(
      result.receipt.includes(', 2 tools allowed'),
      'receipt must append ", K tools allowed" on the injection line',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-dispatch 拆分面：allow 成形与空清单兜底可直接导入且与工具路径一致', () => {
  // 模块拆分 seam：工具路径经由本模块组装 allow 与校验 capability，直接断言导出面
  // 与行为，防止拆分后 executor.ts 静默内联回退。
  const visible = new Set([
    ...Object.values(TOOL_NAMES),
    'subagent',
    'subagent_with_model',
    'ralph',
    'write',
    'edit',
    'lsp_diagnostics',
  ])
  // allow = 原生候选 ∩ 可见集（未知名/编排/任务工具不入 allow）。
  const filter = buildAllowFilter(visible)
  assert.deepEqual(filter, { allow: ['write', 'edit'] })
  // 未知名/非原生名（含 lsp_* 未配置）不进入 allow。
  assert.ok(!filter.allow.includes('subagent'))
  assert.ok(!filter.allow.includes('lsp_diagnostics'))
  // hasLspTooling 按 allow 集判定：含 lsp_ 前缀工具才具备 LSP 工具面。
  assert.equal(hasLspTooling(filter.allow), false)
  assert.equal(hasLspTooling(['write', 'edit', 'lsp_diagnostics']), true)
  // 空清单兜底：配置与运行时工具面完全错配时 fail loud，不派发无工具面的子代理。
  assert.doesNotThrow(() => assertAllowListNonEmpty(filter.allow))
  assert.throws(
    () => assertAllowListNonEmpty([]),
    /tool whitelist is empty/,
  )
})

test('s4: 跨角色续用被拒（返回提示，不派发不 sendMessage）', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    // 两个角色的派发记录（child-1: developer、child-2: checker）。
    await execute(execArgs({ title: 'impl round' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    await execute(execArgs({ role: 'checker', title: 'check round' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // developer 续用 checker 会话（显式 childId）：同角色校验拒绝。
    const result = await execute(
      execArgs({ title: 'cross kind reuse', continue_executor: 'child-2' }),
      { agent: parent, signal: new AbortController().signal },
    )
    const text = result.output[0].text
    assert.ok(text.includes('cross-role reuse rejected'), 'must return a clear reuse rejection')
    assert.ok(text.includes('checker'), 'notice must name the recorded role')
    assert.equal(startCalls.length, 2, 'no new dispatch for a rejected reuse')
    assert.equal(sendMessageCalls.length, 0, 'sendMessage must not fire for a rejected reuse')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续用定位：无同角色记录（latest）返回明确提示不派发', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ role: 'researcher', continue_executor: 'latest' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.output[0].text
    assert.ok(text.includes('no previous researcher executor dispatch'), 'must explain the miss')
    assert.equal(startCalls.length, 0)
    assert.equal(sendMessageCalls.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续用定位：旧记录缺 childId（latest）返回明确提示不报错', async () => {
  const root = makeProject()
  try {
    // 预置一条旧格式派发记录（无 childId 字段）：latest 定位失败返回提示。
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    task.dispatches = [
      { kind: 'implement', at: new Date().toISOString(), title: 'legacy dispatch' },
    ]
    writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), JSON.stringify(task))
    const { execute, startCalls, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ continue_executor: 'latest' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.output[0].text
    assert.ok(text.includes('no previous developer executor dispatch'), 'must explain the miss')
    assert.equal(startCalls.length, 0)
    assert.equal(sendMessageCalls.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续用定位：显式 childId 不在 dispatches 中返回明确提示不派发', async () => {
  const root = makeProject()
  try {
    const { execute, startCalls, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ continue_executor: 'session-unknown' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const text = result.output[0].text
    assert.ok(text.includes('session-unknown'), 'notice must echo the requested id')
    assert.equal(startCalls.length, 0)
    assert.equal(sendMessageCalls.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续用被上游拒绝（belongs to another parent session，fork 场景）：返回引导文案且 isError', async () => {
  const root = makeProject()
  try {
    // 模拟 fork 分身接续源会话派发的 executor：sendMessage 被 DSH parent 严格校验拒绝
    // （research/current-state.md 的 session-35cb4f6a 实证）。
    const { execute, sendMessageCalls } = setupExecutor({
      sendMessage: true,
      sendMessageReject: new Error('executor child session belongs to another parent session'),
    })
    const parent = makeAgent(root)
    // 第一轮：新派发（dispatches 记录 child-1，供续用定位）。
    await execute(execArgs({ prompt: 'round 1', title: 'fork continue test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 第二轮：continue_executor='latest' 定位到 child-1 后，sendMessage 被上游拒绝——
    // 工具结果是 design §4.2 的引导文案且保持 isError 语义（抛错，由 DSH 转失败）。
    await assert.rejects(
      execute(
        execArgs({ prompt: 'round 2', title: 'fork continue test', continue_executor: 'latest' }),
        { agent: parent, signal: new AbortController().signal },
      ),
      /Cannot continue the recorded executor: it belongs to the session that dispatched it, not this one \(typically because the current session is a fork\)\. Dispatch a fresh executor instead, carrying the needed context in the prompt\./,
    )
    // 上游拒绝只发生一次（不重试）。
    assert.equal(sendMessageCalls.length, 1, 'sendMessage must be attempted exactly once')
    // 拒绝轮不落 dispatches 记录：源会话的记录保持可续用，不被失败续用污染。
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches.length, 1, 'rejected sendMessage must not record a dispatch')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续用被上游以其他原因拒绝：原样透传上游错误（不套 fork 引导文案）', async () => {
  const root = makeProject()
  try {
    // 转译只认 parent 校验拒绝片段，其余接续失败必须原样抛出（fail loud 不加工）。
    const upstream = new Error('executor child session is busy')
    const { execute } = setupExecutor({ sendMessage: true, sendMessageReject: upstream })
    const parent = makeAgent(root)
    await execute(execArgs({ prompt: 'round 1', title: 'continue passthrough test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    await assert.rejects(
      execute(
        execArgs({
          prompt: 'round 2',
          title: 'continue passthrough test',
          continue_executor: 'latest',
        }),
        { agent: parent, signal: new AbortController().signal },
      ),
      (error) => error === upstream,
      'non-fork sendMessage rejection must propagate unchanged',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** 写入本机片段文件（目录自动创建）。 */
function writeLocalFragment(root, name, body) {
  const dir = join(root, '.workloom', 'prompts.local')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, name), body)
}

test('本机片段：首条 prompt 注入 Local directives 段（all 前、专属后，无条件注入）', async () => {
  const root = makeProject()
  writeLocalFragment(root, 'all.md', 'ALL RULES')
  writeLocalFragment(root, 'implement.md', 'Run lsp_diagnostics in the final pass.')
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'local prompts test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const text = startCalls[0].prompt[0].text
    const taskPromptAt = text.indexOf('## Task prompt')
    const localAt = text.indexOf('## Local directives')
    const contractAt = text.indexOf('## Executor contract')
    assert.ok(localAt !== -1, 'local directives section must be injected')
    assert.ok(
      taskPromptAt !== -1 && taskPromptAt < contractAt && localAt < taskPromptAt,
      'local directives must sit before the task prompt and before the authoritative contract',
    )
    // 合成顺序：all.md 在前、kind 专属在后。
    const section = text.slice(localAt, contractAt)
    assert.ok(section.includes('ALL RULES'), 'all.md rules must be injected')
    assert.ok(
      section.indexOf('ALL RULES') < section.indexOf('Run lsp_diagnostics'),
      'all.md rules must precede the kind-specific rules',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('本机片段：未知 .md 文件名 fail loud（派发中断）', async () => {
  const root = makeProject()
  writeLocalFragment(root, 'weird.md', 'Unknown target fragment.')
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await assert.rejects(
      execute(execArgs({ title: 'unknown fragment test' }), {
        agent: parent,
        signal: new AbortController().signal,
      }),
      /unknown prompt file/,
    )
    assert.ok(true, 'dispatch must fail loud on the unknown fragment filename')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('本机片段：项目共享层（prompts/）与本机层（prompts.local/）叠加注入', async () => {
  const root = makeProject()
  const sharedDir = join(root, '.workloom', 'prompts')
  mkdirSync(sharedDir, { recursive: true })
  writeFileSync(join(sharedDir, 'all.md'), 'SHARED ALL RULES')
  writeLocalFragment(root, 'implement.md', 'LOCAL IMPLEMENT RULES')
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'shared local test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const text = startCalls[0].prompt[0].text
    const localAt = text.indexOf('## Local directives')
    const contractAt = text.indexOf('## Executor contract')
    const section = text.slice(localAt, contractAt)
    assert.ok(section.includes('SHARED ALL RULES'), 'shared-layer all.md must be injected')
    assert.ok(section.includes('LOCAL IMPLEMENT RULES'), 'local-layer fragment must be injected')
    assert.ok(
      section.indexOf('SHARED ALL RULES') < section.indexOf('LOCAL IMPLEMENT RULES'),
      'shared all must precede local kind-specific fragment',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** LSP 主基线句（与 core 纪律段一致，contract 定稿压缩版，测试自给自足）。 */
const LSP_BASELINE_SENTENCE =
  'When LSP tooling is available, use it first: symbol outlines and signatures for structure, ' +
  'completions for members, server-side rename and code actions for edits, ' +
  'diagnostics in the verification pass.'

test('S4 hasLspTooling：可见集含 lsp_ 前缀工具判定具备 LSP 工具面，否则不具', async () => {
  assert.equal(hasLspTooling([]), false, 'empty tool set has no LSP')
  assert.equal(hasLspTooling(['read', 'bash', 'edit', 'write']), false, 'non-LSP tools only')
  assert.equal(hasLspTooling(['read', 'lsp_diagnostics', 'edit']), true, 'lsp_ tool present')
  assert.equal(hasLspTooling(['lsp_symbols']), true, 'lsp_symbols alone counts')
})

test('S4 交付时过滤：allow 集无 LSP 工具时首条 prompt 不含纪律段 LSP 句，含时保留', async () => {
  const root = makeProject()
  try {
    // 无 LSP 工具（默认可见集 + 默认 allow）：纪律段剔除 LSP 基线句
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'lsp filter off test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const noLspText = startCalls[0].prompt[0].text
    assert.ok(
      !noLspText.includes(LSP_BASELINE_SENTENCE),
      'dispatch without LSP tooling must drop the LSP discipline sentence',
    )
    // 含 LSP 工具：需要 config tools.includes 把 lsp_* 补入 allow（默认白名单不授 lsp）。
    const lspRoot = makeProject({
      subagent_profiles: [{ roles: { developer: { tools: { includes: ['lsp_*'] } } } }],
    })
    try {
      const {
        execute: execLsp,
        startCalls: lspCalls,
        restrictCalls: lspRestrictCalls,
      } = setupExecutor({
        visibleTools: [...Object.values(TOOL_NAMES), 'write', 'edit', 'lsp_diagnostics'],
      })
      await execLsp(execArgs({ title: 'lsp filter on test' }), {
        agent: makeAgent(lspRoot),
        signal: new AbortController().signal,
      })
      assert.deepEqual(lspRestrictCalls[0].filter, {
        allow: ['write', 'edit', 'lsp_diagnostics'],
      })
      const lspText = lspCalls[0].prompt[0].text
      assert.ok(
        lspText.includes(LSP_BASELINE_SENTENCE),
        'dispatch with LSP tooling in the allow list must keep the LSP discipline sentence',
      )
    } finally {
      rmSync(lspRoot, { recursive: true, force: true })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s1-bg: 后台派发立即返回（不等 turn 结算），返回 {kind, childId, receipt}', async () => {
  const root = makeProject({ subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash' } } }] })
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'background dispatch test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // seam：startActivation 仍被调用（后台也是派发），但不等 turn 结算。
    assert.equal(startCalls.length, 1)
    assert.equal(result.kind, 'background')
    assert.equal(result.childId, 'child-1', 'background must return the child session id')
    // receipt 完整：model/effort + 注入四元组（注入统计派发前已就绪）。
    const built = startCalls[0].prompt[0].text
    const kb = (Buffer.byteLength(built, 'utf8') / 1024).toFixed(1)
    assert.ok(result.receipt.includes('deepseek-official/deepseek-v4-flash'))
    assert.ok(
      result.receipt.includes(`; injection: ${kb}KB, 0 inlined, 0 truncated, 0 indexed`),
      'background receipt must carry the injection 4-tuple',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2-settle: 派发初写 running；subagent/end 按 info.id 回填 completed（不用 runId）', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle completed test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 派发初写即 status: running（主会话不参与终态回填）。
    let task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'running')
    assert.equal(task.dispatches[0].childId, 'child-1')
    // 手动 emit completed 终态：按 info.id 关联（runId 每 epoch 随机，不可用）。
    emitSubagentEnd(setup, { runId: 'random-epoch-1', id: 'child-1', stopReason: 'completed' })
    task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'completed')
    assert.equal(task.dispatches[0].error, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2-settle-fail: turn/end error 捕获 → 结算以真实错误整体替换（<message> (<code>)）', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle failed test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 会话事件面先落 turn/end error（真实 DSH：reason.error 结构化 message+code），
    // subagent/end 结算时消费登记，整体替换泛化文案。
    emitSessionEvent(
      setup,
      { id: 'child-1' },
      makeTurnEnd('error', 1, {
        error: { message: 'provider rejected the request', code: 'UNKNOWN_MODEL' },
      }),
    )
    emitSubagentEnd(setup, { runId: 'epoch-2', id: 'child-1', stopReason: 'error' })
    await settleHooks()
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'failed')
    // 真实错误单行渲染整体替换泛化摘要；UNKNOWN_MODEL 命中白名单且无 fallback 链：
    // 结算收口在 error 行尾追加 failover 穷尽文案后缀（步骤 11 行为）。
    assert.ok(
      task.dispatches[0].error.startsWith('provider rejected the request (UNKNOWN_MODEL)'),
      `real error line must lead, got: ${task.dispatches[0].error}`,
    )
    assert.ok(
      task.dispatches[0].error.includes('the fallback chain is exhausted after 1 attempt(s)'),
      `exhausted notice must be appended for whitelisted codes without a chain, got: ${task.dispatches[0].error}`,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2-settle-other: refusal/max-tokens 等 stopReason 同样回填 failed + 摘要', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle refusal test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    emitSubagentEnd(setup, { runId: 'epoch-3', id: 'child-1', stopReason: 'refusal' })
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'failed')
    assert.equal(task.dispatches[0].error, 'the executor declined the task')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s2-settle-ghost: 未知 childId 的 subagent/end 不落盘（no-op，不误伤 running 记录）', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle ghost test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    emitSubagentEnd(setup, { runId: 'epoch-4', id: 'ghost-session', stopReason: 'error' })
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'running', 'unknown child must not be touched')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 终态错误捕获与落账（executor-settle.ts，design §4） ----------

test('s2-settle-fallback: stopReason=error 但登记缺失 → 回退泛化文案 + WARNING（不阻塞结算）', async (t) => {
  const root = makeProject()
  try {
    const warn = t.mock.method(console, 'warn', () => {})
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle fallback test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 无任何 turn/end error 事件：结算回退既有泛化文案，并记一条 WARNING。
    emitSubagentEnd(setup, { runId: 'epoch-5', id: 'child-1', stopReason: 'error' })
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'failed')
    assert.equal(task.dispatches[0].error, 'the executor failed before it finished')
    assert.equal(warn.mock.callCount(), 1)
    assert.match(String(warn.mock.calls[0].arguments[0]), /no captured turn\/end error/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s3-error-latest: 覆盖式取最近一次 turn/end error；非 error 轮不清、登记外/非 turn/end 忽略', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle latest test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 第一次 error 落登记 → 中间 completed 轮不清理 → 第二次 error 覆盖（取最近）。
    emitSessionEvent(
      setup,
      { id: 'child-1' },
      makeTurnEnd('error', 1, { error: { message: 'first failure', code: 'E1' } }),
    )
    emitSessionEvent(setup, { id: 'child-1' }, makeTurnEnd('completed', 2))
    emitSessionEvent(
      setup,
      { id: 'child-1' },
      makeTurnEnd('error', 3, { error: { message: 'second failure', code: 'E2' } }),
    )
    // 登记表外 childId 与 非 turn/end 事件：一律忽略（不污染登记）。
    emitSessionEvent(
      setup,
      { id: 'ghost-session' },
      makeTurnEnd('error', 1, { error: { message: 'ghost failure', code: 'GHOST' } }),
    )
    emitSessionEvent(setup, { id: 'child-1' }, makeTurnStart(4))
    emitSubagentEnd(setup, { runId: 'epoch-6', id: 'child-1', stopReason: 'error' })
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'failed')
    assert.equal(task.dispatches[0].error, 'second failure (E2)')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s3-error-truncate: 真实错误压成单行，超 200 字符截断并追加 …', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle truncate test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const longMessage = 'x'.repeat(250)
    emitSessionEvent(
      setup,
      { id: 'child-1' },
      makeTurnEnd('error', 1, { error: { message: longMessage, code: 'E' } }),
    )
    emitSubagentEnd(setup, { runId: 'epoch-7', id: 'child-1', stopReason: 'error' })
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches[0].status, 'failed')
    // <message> (<code>) = 255 字符，截断到前 200 字符加 …。
    assert.equal(task.dispatches[0].error, `${'x'.repeat(200)}…`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('s3-extract: 真实错误提取纯函数（message+code 合并、换行压行、解码失败回退 null）', async () => {
  const { extractTurnErrorText } = await import('../src/dispatch/executor-settle.ts')
  assert.equal(
    extractTurnErrorText({
      kind: 'error',
      error: { message: 'provider quota exceeded', code: 'RATE_LIMITED' },
    }),
    'provider quota exceeded (RATE_LIMITED)',
  )
  // 换行折叠为单行（dispatches.error 按行展示，注入与审计可读）。
  assert.equal(
    extractTurnErrorText({ kind: 'error', error: { message: 'line1\nline2', code: 'E' } }),
    'line1 line2 (E)',
  )
  // 解码失败（字段缺失 / 形状不符 / 非 error 终态）：返回 null，由结算回退泛化文案。
  assert.equal(extractTurnErrorText({ kind: 'error', error: { message: 'missing code' } }), null)
  assert.equal(extractTurnErrorText({ kind: 'error', error: { code: 'NO_MESSAGE' } }), null)
  assert.equal(extractTurnErrorText({ kind: 'error', error: 'plain string' }), null)
  assert.equal(extractTurnErrorText({ kind: 'error' }), null)
  assert.equal(extractTurnErrorText({ kind: 'completed' }), null)
  assert.equal(extractTurnErrorText(null), null)
})

test('s3-listener-guard: session/event 监听器内部异常只告警不冒泡', async (t) => {
  const root = makeProject()
  try {
    const warn = t.mock.method(console, 'warn', () => {})
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'settle guard test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 事件字段访问抛错（模拟异常载荷）：监听器同步边界只告警，不向事件流冒泡。
    const boomEvent = {
      get type() {
        throw new Error('boom payload')
      },
    }
    assert.doesNotThrow(() => emitSessionEvent(setup, { id: 'child-1' }, boomEvent))
    assert.equal(warn.mock.callCount(), 1)
    assert.match(String(warn.mock.calls[0].arguments[0]), /failed to capture turn\/end error/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 受限写执行器守卫（executor-guard.ts，WRITE_GUARDED_KINDS） ----------

/** 构造最小可工作的项目根（仅含 .workloom 目录，守卫根解析用）。 */
function makeGuardRoot() {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dsh-guard-'))
  mkdirSync(join(root, '.workloom'), { recursive: true })
  return root
}

test('executor-guard：rebuildWriteGuardChildIds 从任务 task.json dispatches 重建（排除 archive）', () => {
  const root = makeGuardRoot()
  try {
    const tasksDir = join(root, '.workloom', 'tasks')
    // 两个普通任务目录：含 researcher/developer 派发记录与缺 childId 的 researcher。
    mkdirSync(join(tasksDir, 't1'), { recursive: true })
    writeFileSync(
      join(tasksDir, 't1', 'task.json'),
      JSON.stringify({
        dispatches: [
          { kind: 'researcher', childId: 'res-1' },
          { kind: 'developer', childId: 'impl-1' },
          { kind: 'judger', childId: 'rev-1' },
          { kind: 'researcher' },
        ],
      }),
    )
    mkdirSync(join(tasksDir, 't2'), { recursive: true })
    writeFileSync(
      join(tasksDir, 't2', 'task.json'),
      JSON.stringify({ dispatches: [{ kind: 'researcher', childId: 'res-2' }] }),
    )
    // archive 目录下的任务排除（不区分活跃/已结算，但归档不重建）。
    mkdirSync(join(tasksDir, 'archive', '2026-09', 't3'), { recursive: true })
    writeFileSync(
      join(tasksDir, 'archive', '2026-09', 't3', 'task.json'),
      JSON.stringify({ dispatches: [{ kind: 'researcher', childId: 'archived-res' }] }),
    )
    const ids = rebuildWriteGuardChildIds(root)
    assert.deepEqual([...ids].sort(), ['res-1', 'res-2', 'rev-1'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-guard：重启后新派发先登记时先重建再加入新 id（防空集占位毒化）', () => {
  const root = makeGuardRoot()
  try {
    const tasksDir = join(root, '.workloom', 'tasks')
    // 重启前的派发记录（历史旧值 research 兼容用例：经兼容读归一识别为
    // researcher 受守卫身份，AC8）：旧子会话 childId 落在 task.json。
    mkdirSync(join(tasksDir, 't1'), { recursive: true })
    writeFileSync(
      join(tasksDir, 't1', 'task.json'),
      JSON.stringify({ dispatches: [{ kind: 'research', childId: 'res-old' }] }),
    )
    // 重启后新派发先到：登记路径集合缺失时须先重建再加入新 id，
    // 否则仅含新 id 的集合占位后懒重建永不触发（旧子会话失守）。
    const state = createWriteGuardState()
    registerWriteGuardChild(state, root, 'res-new')
    assert.deepEqual([...state.byRoot.get(root)].sort(), ['res-new', 'res-old'])
    // 毒化场景闭环：旧值记录的子会话越界 write 仍被守卫拒绝。
    const guard = confinedWriteGuard(state)
    const denied = guard({
      name: 'write',
      arguments: { file_path: '/tmp/escape.md' },
      agent: { id: 'res-old', session: { header: { cwd: root } } },
    })
    assert.ok(typeof denied === 'string', 'pre-restart research child must still be guarded')
    assert.match(denied, /denied/i)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-guard：confinedWriteGuard 拒绝越界 write/edit、放行域内与非受守卫角色', () => {
  const root = makeGuardRoot()
  try {
    const state = createWriteGuardState()
    registerWriteGuardChild(state, root, 'res-child')
    const guard = confinedWriteGuard(state)
    const child = (name, filePath) => ({
      name,
      arguments: filePath !== undefined ? { file_path: filePath } : {},
      agent: { id: 'res-child', session: { header: { cwd: root } } },
    })
    // 越界 write：拒绝（英文，含路径与允许域）。
    const denied = guard(child('write', '/tmp/escape.txt'))
    assert.ok(typeof denied === 'string', 'out-of-domain write must be denied')
    assert.match(denied, /denied/i)
    assert.match(denied, /\.workloom/)
    assert.match(denied, /escape\.txt/)
    // 越界 edit（相对路径逃逸）：同样拒绝。
    assert.ok(typeof guard(child('edit', '../outside.md')) === 'string')
    // 域内 write/edit：放行。
    assert.equal(guard(child('write', '.workloom/tasks/a.md')), undefined)
    assert.equal(guard(child('edit', '.workloom/config.json')), undefined)
    // 非 write/edit 工具：放行。
    assert.equal(guard(child('bash', undefined)), undefined)
    // 非受守卫角色子代理：放行。
    assert.equal(
      guard({
        name: 'write',
        arguments: { file_path: '/tmp/escape.txt' },
        agent: { id: 'other', session: { header: { cwd: root } } },
      }),
      undefined,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-guard 接线：researcher 派发登记子会话 id，守卫拒绝越界 write、放行域内', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(
      execArgs({ role: 'researcher', title: 'guard integration test' }),
      { agent: parent, signal: new AbortController().signal },
    )
    // 插件激活时守卫注册一次（mock 捕获）。
    assert.equal(setup.guardRegistrations.length, 1)
    const guard = setup.guardRegistrations[0]
    const researchChild = { id: 'child-1', session: { header: { cwd: root } } }
    // researcher 子会话越界 write：拒绝（英文）。
    const denied = guard({
      name: 'write',
      arguments: { file_path: '/tmp/escape.md' },
      agent: researchChild,
    })
    assert.ok(typeof denied === 'string')
    assert.match(denied, /denied/)
    // researcher 子会话域内 write：放行。
    assert.equal(
      guard({
        name: 'write',
        arguments: { file_path: '.workloom/tasks/test-task/x.md' },
        agent: researchChild,
      }),
      undefined,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-guard 接线：judger 派发登记子会话 id，守卫拒绝越界 write、放行域内', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(
      execArgs({ role: 'judger', title: 'review guard integration test' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(setup.guardRegistrations.length, 1)
    const guard = setup.guardRegistrations[0]
    const reviewChild = { id: 'child-1', session: { header: { cwd: root } } }
    // judger 子会话越界 write：拒绝（英文）。
    const denied = guard({
      name: 'write',
      arguments: { file_path: '/tmp/escape.md' },
      agent: reviewChild,
    })
    assert.ok(typeof denied === 'string', 'review child out-of-domain write must be denied')
    assert.match(denied, /denied/)
    // judger 子会话域内 write（审查报告路径）：放行。
    assert.equal(
      guard({
        name: 'write',
        arguments: { file_path: '.workloom/tasks/test-task/plan-review.md' },
        agent: reviewChild,
      }),
      undefined,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-guard 接线：仅受守卫角色派发登记（developer 派发不登记，越界 write 放行）', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ title: 'guard impl only test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const guard = setup.guardRegistrations[0]
    assert.equal(
      guard({
        name: 'write',
        arguments: { file_path: '/tmp/escape.md' },
        agent: { id: 'child-1', session: { header: { cwd: root } } },
      }),
      undefined,
      'non-researcher child must not be guarded',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 续派模型治理（design §8，阶段三） ----------

/** 读取任务当前派发记录（断言辅助；无 dispatches 字段视为空数组）。 */
function readDispatches(root) {
  const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
  return task.dispatches ?? []
}

test('续派 + model 同传：fail loud 拒绝（相同值也拒；无登记/结算副作用）', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash' } } }],
  })
  try {
    const { execute, startCalls, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    // 新派一轮（dispatches 留 child-1 供续用定位）。
    await execute(execArgs({ title: 'spawn for reject test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    // 续派同传相同 model：一律拒绝（含相同值），不产生新派发记录。
    await assert.rejects(
      execute(
        execArgs({
          title: 'rejected continue',
          continue_executor: 'latest',
          model: 'deepseek-official/deepseek-v4-flash',
        }),
        { agent: parent, signal: new AbortController().signal },
      ),
      /cannot be combined with model\/effort/,
    )
    assert.equal(sendMessageCalls.length, 0, 'rejected continue must not send a message')
    assert.equal(readDispatches(root).length, 1, 'rejected continue must not record a dispatch')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续派 + effort 同传：fail loud 拒绝（不产生登记副作用）', async () => {
  const root = makeProject()
  try {
    const { execute, sendMessageCalls } = setupExecutor()
    const parent = makeAgent(root)
    await assert.rejects(
      execute(
        execArgs({ title: 'reject effort', continue_executor: 'latest', effort: 'high' }),
        { agent: parent, signal: new AbortController().signal },
      ),
      /cannot be combined with model\/effort/,
    )
    assert.equal(sendMessageCalls.length, 0)
    assert.equal(readDispatches(root).length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('新派记录落绑定：param 来源标注与生效值写入 dispatches', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }],
  })
  try {
    // param 来源：显式 model + 与配置归一化等价（无冲突），记录标 param。
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(
      execArgs({
        title: 'param binding',
        model: 'deepseek-official/deepseek-v4-flash',
        effort: 'high',
      }),
      { agent: parent, signal: new AbortController().signal },
    )
    const records = readDispatches(root)
    assert.equal(records[0].model, 'deepseek-official/deepseek-v4-flash')
    assert.equal(records[0].effort, 'high')
    assert.equal(records[0].modelSource, 'param')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('新派记录落绑定：whenMain 来源标注（主模型命中 profile）', async () => {
  const root = makeProject({
    subagent_profiles: [
      {
        whenMain: 'deepseek-official/deepseek-v4-flash',
        roles: { developer: { model: 'kimi-coding/k3', effort: 'high' } },
      },
    ],
  })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root, () => ({
      config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
    }))
    await execute(execArgs({ title: 'whenMain binding' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const records = readDispatches(root)
    assert.equal(records[0].model, 'kimi-coding/k3')
    assert.equal(records[0].effort, 'high')
    assert.equal(records[0].modelSource, 'whenMain')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('新派记录落绑定：inherit 且主模型不可读 → modelSource inherit（model 不落值）', async () => {
  const root = makeProject()
  try {
    // makeAgent 不带 requestHeader：readMainModel 返回 undefined，无可落快照。
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'inherit binding' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const records = readDispatches(root)
    assert.equal(records[0].modelSource, 'inherit')
    assert.equal(records[0].model, undefined)
    assert.equal(records[0].effort, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('新派记录落绑定：fallback 来源标注（无 whenMain 的 profile 兜底条目命中）', async () => {
  const root = makeProject({
    subagent_profiles: [
      { roles: { developer: { model: 'kimi-coding/k3', effort: 'medium' } } },
    ],
  })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'fallback binding' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const records = readDispatches(root)
    assert.equal(records[0].model, 'kimi-coding/k3')
    assert.equal(records[0].effort, 'medium')
    assert.equal(records[0].modelSource, 'fallback')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('新派记录落绑定：inherit 时 model 落主会话模型快照（modelSource inherit）', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    // 无配置但主模型可读：子会话继承主模型，记录落 spawn 时刻的绑定值。
    const parent = makeAgent(root, () => ({
      config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
    }))
    await execute(execArgs({ title: 'inherit snapshot binding' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const records = readDispatches(root)
    assert.equal(records[0].model, 'deepseek-official/deepseek-v4-flash')
    assert.equal(records[0].modelSource, 'inherit')
    assert.equal(records[0].effort, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续派轮记录沿用 childId 首次绑定：modelSource 记 spawn', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }],
  })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    // 第一轮：新派（dispatches[0] 绑定兜底 profile 配置生效值）。
    await execute(execArgs({ title: 'spawn round' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 第二轮：续派（dispatches[1] 沿用 childId 首次绑定的 model/effort，modelSource: spawn）。
    await execute(
      execArgs({ title: 'sendMessage round', continue_executor: 'latest' }),
      { agent: parent, signal: new AbortController().signal },
    )
    const records = readDispatches(root)
    assert.equal(records.length, 2)
    assert.equal(records[1].childId, records[0].childId)
    assert.equal(records[1].model, records[0].model)
    assert.equal(records[1].effort, records[0].effort)
    assert.equal(records[1].modelSource, 'spawn')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续派回执：展示 spawn 绑定值 (spawn binding)；不再回显当前配置来源', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' } } }],
  })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    // 第一轮新派：回执标 (config: fallback)（兜底 profile 条目命中）。
    const first = await execute(execArgs({ title: 'receipt spawn round' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.ok(first.receipt.includes('deepseek-official/deepseek-v4-flash'))
    assert.ok(first.receipt.includes('(config: fallback)'))
    // 第二轮续派：回执展示 spawn 绑定（值来自首次派发记录），不再显示 (config…) 与 (reused) 外的来源。
    const second = await execute(
      execArgs({ title: 'receipt sendMessage round', continue_executor: 'latest' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.ok(
      second.receipt.includes('deepseek-official/deepseek-v4-flash (spawn binding)'),
      'sendMessage receipt must show the spawn binding',
    )
    assert.ok(second.receipt.includes('(reused)'), 'reused marker must stay')
    assert.ok(
      !second.receipt.includes('(config: fallback)'),
      'sendMessage receipt must not echo the current config source',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('续派回执：spawn 记录缺绑定 → 显示 (unrecorded spawn binding)', async () => {
  const root = makeProject()
  try {
    // 预置一条旧格式派发记录（无 model/effort/modelSource），childId 供续用定位。
    const taskPath = join(root, '.workloom/tasks/test-task/task.json')
    const task = JSON.parse(readFileSync(taskPath, 'utf8'))
    task.dispatches = [
      { kind: 'implement', at: new Date().toISOString(), title: 'legacy spawn', childId: 'child-1' },
    ]
    writeFileSync(taskPath, JSON.stringify(task))
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({ title: 'unrecorded binding sendMessage', continue_executor: 'latest' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.ok(
      result.receipt.includes('(unrecorded spawn binding)'),
      'sendMessage receipt must say the spawn binding is unrecorded',
    )
    // 续派轮记录本身 modelSource 仍记 spawn（值缺省不炸）。
    const records = readDispatches(root)
    assert.equal(records.length, 2)
    assert.equal(records[1].modelSource, 'spawn')
    assert.equal(records[1].model, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** 写入 in_progress 任务（带旧遗留 prdHash 字段的确认记录，读时容忍）。 */
function writeConfirmedTask(root) {
  writeFileSync(
    join(root, '.workloom/tasks/test-task/task.json'),
    JSON.stringify({
      id: 'test-task',
      name: 'test-task',
      title: 'Test',
      slug: 'test-task',
      priority: 'P2',
      status: 'in_progress',
      alignment: { passedAt: '2026-09-01T00:00:00Z', summary: 'converged' },
    }),
  )
}

test('确认后修改 prd 不再阻断派发（无哈希失效判定，无 stale override）', async () => {
  const root = makeProject({})
  // 置 in_progress 与已确认记录；prd.md 在确认后被修改也不再参与判定
  writeConfirmedTask(root)
  writeFileSync(
    join(root, '.workloom/tasks/test-task/prd.md'),
    '# Changed\n\nprd edited after confirmation.\n',
  )
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'dispatch after change' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1, '确认后的 prd 修改不得阻断派发')
    const task = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.deepEqual(task.overrides, [], '不得留 stale_alignment override')
    assert.ok(result.receipt.length > 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('旧凭据遗留 prdHash 字段不驱动任何派发行为', async () => {
  const root = makeProject({})
  writeFileSync(
    join(root, '.workloom/tasks/test-task/task.json'),
    JSON.stringify({
      id: 'test-task',
      name: 'test-task',
      title: 'Test',
      slug: 'test-task',
      priority: 'P2',
      status: 'in_progress',
      alignment: { passedAt: '2026-09-01T00:00:00Z', summary: 'converged', prdHash: 'deadbeef' },
    }),
  )
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'legacy hash tolerated' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1, '旧 prdHash 字段不参与新判断')
    const task = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    const gates = (task.overrides ?? []).map((o) => o.gate)
    assert.ok(!gates.includes('stale_alignment'), 'stale_alignment 门禁已删除')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 派发门禁收敛状态机守卫（light-dispatch，经 evaluateGuard 查询） ----------

/** 把测试任务改成 light 模式（其余字段保留最小形状）。 */
function writeLightTask(root) {
  writeFileSync(
    join(root, '.workloom/tasks/test-task/task.json'),
    JSON.stringify({
      id: 'test-task',
      name: 'test-task',
      title: 'Test',
      slug: 'test-task',
      priority: 'P2',
      status: 'in_progress',
      mode: 'light',
    }),
  )
}

test('light 派发门禁：light 任务拒绝所有角色（提示主会话包办，不 spawn）', async () => {
  const root = makeProject({})
  writeLightTask(root)
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    for (const role of ['researcher', 'developer', 'checker', 'frontend-developer']) {
      const result = await execute(execArgs({ role, title: `light ${role}` }), {
        agent: parent,
        signal: new AbortController().signal,
      })
      const text = result.output[0].text
      assert.match(text, /light task/, `${role}: rejection must name light tasks`)
      assert.match(text, /main session/, `${role}: rejection must explain main-session ownership`)
      assert.ok(
        text.includes('force: true with a non-empty reason'),
        `${role}: rejection must carry the force guidance`,
      )
    }
    assert.equal(startCalls.length, 0, 'light 任务不得 spawn 任何执行器')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('light 派发门禁 force：带 reason 放行并记录 light_dispatch override', async () => {
  const root = makeProject({})
  writeLightTask(root)
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'light forced', force: true, reason: 'user asked to dispatch anyway' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1, 'force 放行应 spawn 执行器')
    const task = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.equal(task.overrides.length, 1)
    assert.equal(task.overrides[0].gate, 'light_dispatch')
    assert.equal(task.overrides[0].tool, 'workloom_execute')
    assert.equal(task.overrides[0].reason, 'user asked to dispatch anyway')
    assert.equal(task.dispatches.length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('light 派发门禁 force 缺 reason：拒绝且不 spawn、不留痕', async () => {
  const root = makeProject({})
  writeLightTask(root)
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await assert.rejects(
      () =>
        execute(execArgs({ title: 'light forced no reason', force: true }), {
          agent: parent,
          signal: new AbortController().signal,
        }),
      /non-empty reason/,
    )
    assert.equal(startCalls.length, 0)
    const task = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.equal(task.overrides, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('light 派发门禁：full 任务（缺 mode 归一化 full）不受影响', async () => {
  const root = makeProject({})
  try {
    const { execute, startCalls } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'full dispatch' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1)
    const task = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.deepEqual(task.overrides, [], 'full 任务派发不写 override')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 循环 settle 回归（对齐 Pi 缺陷 6 修复 f5080a6） ----------

test('循环 settle：同 childId 两条 running 一次 end 全部回填 completed', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    // 第一轮：新派发，创建第一条 running 记录并注册 childId → pendingByChildId
    await setup.execute(execArgs({ prompt: 'round 1', title: 'loop settle completed' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const task1 = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.equal(task1.dispatches.length, 1)
    assert.equal(task1.dispatches[0].status, 'running')
    const childId = task1.dispatches[0].childId
    // 手动注入第二条 running 记录（模拟 steering 续用追加的同 childId 第二条）
    task1.dispatches.push({
      kind: 'developer',
      title: 'steer round',
      childId,
      status: 'running',
      at: new Date().toISOString(),
    })
    writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), JSON.stringify(task1))
    // 触发 subagent/end：一次 end 应循环 settle 全部 running 条目
    emitSubagentEnd(setup, { id: childId, stopReason: 'completed' })
    const task2 = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.equal(task2.dispatches.length, 2)
    assert.ok(
      task2.dispatches.every((d) => d.status === 'completed'),
      'all dispatches must be settled to completed',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('循环 settle：同 childId 两条 running 一次 end 全部回填 failed', async () => {
  const root = makeProject()
  try {
    const setup = setupExecutor()
    const parent = makeAgent(root)
    await setup.execute(execArgs({ prompt: 'round 1', title: 'loop settle failed' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    const task1 = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    const childId = task1.dispatches[0].childId
    // 手动注入第二条 running 记录
    task1.dispatches.push({
      kind: 'developer',
      title: 'steer round',
      childId,
      status: 'running',
      at: new Date().toISOString(),
    })
    writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), JSON.stringify(task1))
    // 触发 subagent/end（error 终态）：一次 end 应循环 settle 全部 running 条目为 failed
    emitSubagentEnd(setup, { id: childId, stopReason: 'error' })
    const task2 = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.equal(task2.dispatches.length, 2)
    assert.ok(
      task2.dispatches.every((d) => d.status === 'failed'),
      'all dispatches must be settled to failed',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 并发容量闸（R3 派发入口闸） ----------

/** 构造 listDescendants 返回的 running 直子级条目（SubagentDescendantListEntry 最小形状）。 */
function makeRunningChild(childId, roleLabel) {
  return { kind: 'child', id: childId, parentId: 'parent-session', depth: 1, activity: 'running', mode: 'continuable', label: `[${roleLabel}] t` }
}

/**
 * 在 task.json 预写 running dispatches（供 collectRunningExecutors 读取 childId→role
 * 映射与 model），并返回各 childId 对应的 roleLabel 文案（构造 listDescendants mock 用）。
 * entries 可带 model（轮换占用统计的二级来源夹具）。
 */
function seedRunningDispatches(root, entries) {
  const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
  task.dispatches = entries.map(({ childId, kind, model }) => ({
    kind,
    childId,
    title: 'seed',
    status: 'running',
    at: new Date().toISOString(),
    ...(model !== undefined ? { model } : {}),
  }))
  writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), JSON.stringify(task))
}

test('capacity: 全局达限拒绝（2 running / 显式 limit 2）并返回 at capacity 回执文案', async () => {
  // 新缺省全局闸 = 0（不限），此处显式配置 2 以保留「撞全局闸」路径的用例语义。
  const root = makeProject({ executor: { max_concurrent: 2 } })
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer' },
      { childId: 'child-b', kind: 'researcher' },
    ])
    const { execute, startCalls } = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Research'),
      ],
    })
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'capacity global reject test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 拒绝：不 spawn、不写 dispatches、返回 at capacity 文案（全局闸 2/2）。
    assert.equal(startCalls.length, 0, 'at capacity must not spawn')
    assert.match(result.output[0].text, /at capacity \(2\/2\)/)
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    assert.equal(task.dispatches.length, 2, 'rejected dispatch must not append a new record')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: 全局显式 0 = 不限（多 running 仍放行）', async () => {
  const root = makeProject({ executor: { max_concurrent: 0 } })
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer' },
      { childId: 'child-b', kind: 'researcher' },
      { childId: 'child-c', kind: 'checker' },
    ])
    const { execute, startCalls } = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Research'),
        makeRunningChild('child-c', 'Check'),
      ],
    })
    const parent = makeAgent(root)
    await execute(execArgs({ title: 'capacity unlimited test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1, 'global limit 0 must allow dispatch')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: 角色闸达限拒绝（role 2/2）并返回角色层回执文案', async () => {
  const root = makeProject({
    executor: { max_concurrent: 0 },
    subagent_profiles: [
      { roles: { developer: { model: 'deepseek-official/deepseek-v4-flash', max_concurrent: 2 } } },
    ],
  })
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer' },
      { childId: 'child-b', kind: 'developer' },
    ])
    const { execute, startCalls } = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Developer'),
      ],
    })
    const parent = makeAgent(root)
    const result = await execute(execArgs({ title: 'capacity kind reject test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 0, 'role at capacity must not spawn')
    // 新回执格式：全局闸 0（不限）→ 省略 global 段，只报角色计数。
    assert.equal(result.output[0].text, 'developer role at capacity (2/2)')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: 缺省配置（全局 0 不限、每角色 3）——同角色 3 running 拒第 4 笔、不同角色放行', async () => {
  // 不写任何并发配置：新缺省 = 全局 0（不限）+ 每角色 3（AC1）。
  const root = makeProject()
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer' },
      { childId: 'child-b', kind: 'developer' },
      { childId: 'child-c', kind: 'developer' },
      { childId: 'child-d', kind: 'researcher' },
    ])
    const { execute, startCalls } = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Developer'),
        makeRunningChild('child-c', 'Developer'),
        makeRunningChild('child-d', 'Researcher'),
      ],
    })
    const parent = makeAgent(root)
    // 全局在途 4（> 旧缺省 2）但全局缺省 0 = 不限；researcher 1/3 → 放行（不同角色不挤占）。
    const allowResult = await execute(execArgs({ role: 'researcher', title: 'default capacity allow test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(
      startCalls.length,
      1,
      `default global 0 must allow researcher dispatch, got: ${JSON.stringify(allowResult)}`,
    )
    // developer 已 3/3 → 第 4 笔同角色拒绝，回执省略 global 段（AC4）。
    const rejectResult = await execute(execArgs({ title: 'default capacity reject test' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(startCalls.length, 1, 'default role limit 3 must not spawn')
    assert.equal(rejectResult.output[0].text, 'developer role at capacity (3/3)')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: 续用不误占槽（排除目标 childId 后未达限 → 放行）', async () => {
  // 显式全局闸 2（新缺省 0 下保留原「达限」对照语义）：1 个 running（即续用目标
  // child-a），排除后 running=0 → 放行。
  const root = makeProject({ executor: { max_concurrent: 2 } })
  try {
    seedRunningDispatches(root, [{ childId: 'child-a', kind: 'developer' }])
    const { execute, sendMessageCalls } = setupExecutor({
      listDescendants: async () => [makeRunningChild('child-a', 'Developer')],
    })
    const parent = makeAgent(root)
    await execute(
      execArgs({ title: 'capacity continue no double count test', continue_executor: 'child-a' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(sendMessageCalls.length, 1, 'continue must not be blocked by its own slot')
    assert.equal(sendMessageCalls[0].targetId, 'child-a')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: 续用目标之外达限 → 续用被拒（排除目标后其余 2/2）', async () => {
  // 显式全局闸 2（新缺省 0 下保留原「达限」语义）：排除 child-a 后 running 集合
  // = [child-b, child-c] = 2 → 达限拒绝。
  const root = makeProject({ executor: { max_concurrent: 2 } })
  try {
    // child-a 为续用目标（需在 dispatches 中定位成功），child-b/child-c 为其他 running。
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer' },
      { childId: 'child-b', kind: 'developer' },
      { childId: 'child-c', kind: 'researcher' },
    ])
    const { execute, sendMessageCalls } = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Developer'),
        makeRunningChild('child-c', 'Research'),
      ],
    })
    const parent = makeAgent(root)
    const result = await execute(
      execArgs({ title: 'capacity continue blocked test', continue_executor: 'child-a' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(sendMessageCalls.length, 0, 'continue must be blocked when others at capacity')
    assert.match(result.output[0].text, /at capacity \(2\/2\)/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: 配置解析报错（executor.max_concurrent 为负）', async () => {
  const root = makeProject({ executor: { max_concurrent: -1 } })
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await assert.rejects(
      execute(execArgs({ title: 'capacity config error test' }), {
        agent: parent,
        signal: new AbortController().signal,
      }),
      /workloom config: executor.max_concurrent: must be a non-negative integer \(0 means unlimited\)/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 并发闸异步窗口（in-flight 竞态防治，P1-3） ----------

test('capacity: 并发闸异步窗口——mock listDescendants 恒空 + 延迟派发，两连发第二笔必须 at capacity', async () => {
  // 时序核心：DSH 同轮可并行多工具调用，第一笔闸放行后派发尚未返回
  // （child 未进 native 视野），若无 in-flight 结构，第二笔会看到空 running 集合而过闸。
  // 修复后：第一笔同步登记 in-flight → 第二笔取数 = native(空) ∪ in-flight(1) → 达限拒绝。
  const { clearInFlightDispatches } = await import('../src/dispatch/executor-capacity.ts')
  clearInFlightDispatches()
  const root = makeProject({ executor: { max_concurrent: 1 } })
  try {
    // 延迟 startContinuable：用一个外部可控的 Promise，测试在适当时机释放。
    let releaseFirstStartContinuable
    const firstStartContinuableDelay = new Promise((resolve) => {
      releaseFirstStartContinuable = resolve
    })
    const { execute } = setupExecutor({
      listDescendants: async () => [],
      startContinuableDelay: firstStartContinuableDelay,
    })
    const parent = makeAgent(root)
    const signal = new AbortController().signal

    // 启动第一笔派发（不 await）：通过闸 → 同步登记 in-flight → await startContinuable（挂起）。
    const firstPromise = execute(execArgs({ title: 'first concurrent dispatch' }), {
      agent: parent,
      signal,
    })

    // 等待第一笔执行到 await 点（in-flight 已同步登记，startContinuable 尚未返回）。
    await new Promise((r) => setTimeout(r, 20))

    // 第二笔派发：in-flight 集合已有第一笔 → 全局 1/1 达限 → 必须被拒绝。
    const secondResult = await execute(execArgs({ title: 'second concurrent dispatch' }), {
      agent: parent,
      signal,
    })
    assert.equal(secondResult.kind, 'notice', '第二笔应被闸拒绝，未派发子代理')
    assert.match(secondResult.output[0].text, /at capacity \(1\/1\)/, '第二笔回执应标明撞全局闸 1/1')

    // 释放第一笔的 startContinuable 锁，让它完成（child 进 native 视野，移除 in-flight）。
    releaseFirstStartContinuable()
    await firstPromise
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 占用取数（轮换统计面：in-flight 与记录携带模型 + collectUsedModels） ----------

test('capacity: in-flight 登记携带模型（getInFlightDispatches 产出携带，release 后消失）', async () => {
  const capacity = await import('../src/dispatch/executor-capacity.ts')
  capacity.clearInFlightDispatches()
  try {
    // 不带 model 登记时不落字段（可选参数向后兼容）；带 model 时直取。
    capacity.registerInFlightDispatch('dispatch-1', 'developer')
    capacity.registerInFlightDispatch('dispatch-2', 'developer', 'fallback-model-a')
    const records = capacity.getInFlightDispatches()
    assert.equal(records.length, 2)
    assert.equal('model' in records[0], false, '缺省登记不落 model 字段')
    assert.equal(records[1].model, 'fallback-model-a')
    capacity.releaseInFlightDispatch('dispatch-2')
    assert.equal(capacity.getInFlightDispatches().length, 1, '释放后 in-flight 记录消失')
  } finally {
    capacity.clearInFlightDispatches()
  }
})

test('capacity: 占用取数三级来源（in-flight 直取、dispatches 记录、native 无记录留空）', async () => {
  const capacity = await import('../src/dispatch/executor-capacity.ts')
  capacity.clearInFlightDispatches()
  const root = makeProject()
  try {
    // native 视野两个 child：child-a 有 dispatches 记录带 model，child-b 无记录（留空）。
    const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
    task.dispatches = [
      { kind: 'developer', childId: 'child-a', title: 'seed', status: 'running', at: new Date().toISOString(), model: 'dispatch-model-a' },
    ]
    writeFileSync(join(root, '.workloom/tasks/test-task/task.json'), JSON.stringify(task))
    // in-flight 一笔：登记携带 model。
    capacity.registerInFlightDispatch('dispatch-x', 'developer', 'inflight-model-x')
    const parent = makeAgent(root)
    const service = {
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Developer'),
      ],
    }
    const records = await capacity.collectRunningExecutors(
      service,
      parent,
      new AbortController().signal,
      root,
      'tasks/test-task',
    )
    const byId = new Map(records.map((r) => [r.childId, r]))
    // 二级来源：dispatches 记录取 record.model。
    assert.equal(byId.get('child-a').model, 'dispatch-model-a')
    // 三级口径：native 视野无记录项留空（model 字段不出现）。
    assert.equal('model' in byId.get('child-b'), false)
    // 一级来源：in-flight 条目直取登记值。
    const inflight = records.find((r) => r.childId.startsWith('__inflight_'))
    assert.ok(inflight, 'in-flight 记录必须并入 running 集合')
    assert.equal(inflight.model, 'inflight-model-x')
  } finally {
    capacity.clearInFlightDispatches()
    rmSync(root, { recursive: true, force: true })
  }
})

test('capacity: collectUsedModels 同角色过滤、模型缺失保守归一主模型位', async () => {
  const { collectUsedModels } = await import('../src/dispatch/executor-capacity.ts')
  const running = [
    { childId: 'a', role: 'developer', model: 'model-x' },
    { childId: 'b', role: 'developer' },
    { childId: 'c', role: 'researcher', model: 'model-y' },
    { childId: 'd', role: '' },
  ]
  const used = collectUsedModels(running, 'developer', '<parent session>')
  assert.deepEqual(
    [...used].sort(),
    ['<parent session>', 'model-x'],
    '同角色缺模型按主模型位保守计入；异角色与空角色不算同类',
  )
  assert.equal(collectUsedModels(running, 'researcher', '<parent session>').has('model-y'), true)
  assert.equal(collectUsedModels([], 'developer', '<parent session>').size, 0)
})

test('工具面收窄：未登记的 agent 不施加限制（主会话与其他插件的子代理零影响）', async () => {
  const { listeners, restrictCalls } = setupExecutor()
  const created = listeners.filter((entry) => entry.event === 'agent/created')
  assert.equal(created.length, 1, 'registerExecutor must wire exactly one agent/created listener')
  let restricted = false
  const outsider = {
    id: 'outsider-agent',
    session: { header: { cwd: '/tmp/not-a-workloom-project' } },
    ctx: {
      tools: {
        schemas: () => [{ name: 'write' }],
        restrict: () => {
          restricted = true
          return () => {}
        },
      },
    },
  }
  const returned = await created[0].listener({ agent: outsider, source: 'startup' })
  assert.equal(returned, undefined)
  assert.equal(restricted, false, 'agent/created must not touch agents it did not register')
  assert.equal(restrictCalls.length, 0)
})

test('工具面索引：登记与撤销按 childId 精确生效', () => {
  const index = createToolfaceIndex()
  registerToolface(index, 'child-a', ['write', 'edit'])
  assert.deepEqual(index.byChild.get('child-a'), ['write', 'edit'])
  releaseToolface(index, 'child-a')
  assert.equal(index.byChild.get('child-a'), undefined)
  // 撤销不存在的 id 是 no-op，不抛错。
  assert.doesNotThrow(() => releaseToolface(index, 'child-missing'))
})

test('工具面索引：冷恢复能从任务记录读回白名单（旧记录缺字段时跳过）', () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-toolface-'))
  const tasksDir = join(root, '.workloom', 'tasks')
  try {
    mkdirSync(join(tasksDir, 'task-a'), { recursive: true })
    writeFileSync(join(tasksDir, 'task-a', 'task.json'), JSON.stringify({
      dispatches: [
        { kind: 'implement', title: 'with allow', childId: 'child-with-allow', toolsAllow: ['write', 'edit'] },
        { kind: 'implement', title: 'legacy', childId: 'child-legacy' },
        { kind: 'implement', title: 'empty allow', childId: 'child-empty', toolsAllow: [] },
      ],
    }))
    const rebuilt = rebuildToolfaceIndex(root)
    assert.deepEqual(rebuilt.get('child-with-allow'), ['write', 'edit'])
    assert.equal(rebuilt.get('child-legacy'), undefined, 'records without toolsAllow cannot be rebuilt')
    assert.equal(rebuilt.get('child-empty'), undefined, 'an empty whitelist is not a usable restriction')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- planReview 派发联动（R7：judger + plan-review 自动置 reviewing） ----------

/** 读取任务当前 planReview 轨道形状（断言辅助；缺省读 none/0 形态）。 */
function readPlanReview(root) {
  const task = JSON.parse(readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'))
  return task.planReview ?? { phase: 'none', revisions: 0 }
}

/** 预置任务 planReview 轨道形状（reviewing/clean 场景夹具）。 */
function seedPlanReview(root, planReview) {
  const path = join(root, '.workloom/tasks/test-task/task.json')
  const task = JSON.parse(readFileSync(path, 'utf8'))
  task.planReview = planReview
  writeFileSync(path, JSON.stringify(task))
}

test('planReview 联动：judger + plan-review 派发后 phase 置 reviewing，记录带 purpose', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(
      execArgs({ role: 'judger', purpose: 'plan-review', title: 'plan review round' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.deepEqual(readPlanReview(root), { phase: 'reviewing', revisions: 0 })
    const records = readDispatches(root)
    assert.equal(records[0].kind, 'judger')
    assert.equal(records[0].purpose, 'plan-review')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('planReview 联动：reviewing 再派幂等（相位与轮数不变）', async () => {
  const root = makeProject()
  try {
    seedPlanReview(root, { phase: 'reviewing', revisions: 0 })
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(
      execArgs({ role: 'judger', purpose: 'plan-review', title: 'review again' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.deepEqual(readPlanReview(root), { phase: 'reviewing', revisions: 0 })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('planReview 联动：clean 态派发不动轨道，仅输出一行 WARNING', async () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (message) => warnings.push(String(message))
  const root = makeProject()
  try {
    seedPlanReview(root, { phase: 'clean', revisions: 0 })
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(
      execArgs({ role: 'judger', purpose: 'plan-review', title: 'review after clean' }),
      { agent: parent, signal: new AbortController().signal },
    )
    // clean→reviewing 非合法边：轨道不动，WARNING 说明原因；派发本身不回滚。
    assert.deepEqual(readPlanReview(root), { phase: 'clean', revisions: 0 })
    assert.ok(
      warnings.some((w) => w.includes('plan review track is clean')),
      'clean-phase dispatch must warn instead of moving the track',
    )
    assert.equal(readDispatches(root).length, 1, 'dispatch itself must not roll back')
  } finally {
    console.warn = originalWarn
    rmSync(root, { recursive: true, force: true })
  }
})

test('planReview 联动：judger 无 purpose（追溯评审）不动轨道、记录不带 purpose', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(execArgs({ role: 'judger', title: 'retro audit' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.deepEqual(readPlanReview(root), { phase: 'none', revisions: 0 })
    assert.equal(readDispatches(root)[0].purpose, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('planReview 联动：checker purpose case-design 行为不变（CASE 轨道置 designing，planReview 不动）', async () => {
  const root = makeProject()
  try {
    const { execute } = setupExecutor()
    const parent = makeAgent(root)
    await execute(
      execArgs({ role: 'checker', purpose: 'case-design', title: 'design round' }),
      { agent: parent, signal: new AbortController().signal },
    )
    const task = JSON.parse(
      readFileSync(join(root, '.workloom/tasks/test-task/task.json'), 'utf8'),
    )
    assert.equal(task.case.phase, 'designing')
    assert.equal(task.planReview, undefined)
    assert.equal(readDispatches(root)[0].purpose, 'case-design')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('NATIVE_TOOLS 名单钉住：DSH 原生候选全集 15 名（不含 lsp_* 与交互/编排工具）', () => {
  // 显式枚举断言（自 core executor-tools.test 迁入：清单落位 dsh 后由 dsh 钉住）。
  assert.deepEqual([...NATIVE_TOOLS], [
    'read',
    'write',
    'edit',
    'bash',
    'glob',
    'grep',
    'read_image',
    'view_image',
    'todo_write',
    'job_output',
    'job_list',
    'job_kill',
    'web_search',
    'web_fetch',
    'skill',
  ])
  for (const name of NATIVE_TOOLS) {
    assert.ok(!name.startsWith('lsp_'), `default must not include LSP tool: ${name}`)
  }
})

// ---------- 模型失败转移一跳重试（结算钩子接线） ----------

/** 构造可捕获 followup 通知的父代理（结算 followup 投影通道断言用）。 */
function makeNotifiableAgent(root, requestHeader) {
  const notices = []
  const base = makeAgent(root, requestHeader)
  return {
    parent: { ...base, followup: (message) => notices.push(JSON.stringify(message)) },
    notices,
  }
}

/** 发出 turn/end 结构化错误 + subagent/end error 终态（结算失败并触发重试钩子）。 */
function emitModelFailure(setup, childId, code = 'TRANSPORT') {
  emitSessionEvent(setup, { id: childId }, {
    type: 'turn/end',
    data: { reason: { kind: 'error', error: { message: 'Connection error.', code } } },
  })
  emitSubagentEnd(setup, { id: childId, stopReason: 'error' })
}

/** 等待异步重试钩子完成（钩子 fire-and-forget，宏任务节拍内落定）。 */
async function settleHooks() {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

/** 失败转移夹具配置：developer 主模型 + 单跳 fallback 链。 */
function failoverConfig() {
  return {
    subagent_profiles: [
      {
        roles: {
          developer: {
            model: 'provider-a/m1',
            fallback_models: [{ model: 'provider-b/m2', effort: 'high' }],
          },
        },
      },
    ],
  }
}

test('模型失败转移：有链一跳重派——记录 fallbackOf/fallbackAttempt=2/modelSource=fallback，prompt 保留原文加尾部 note', async () => {
  const root = makeProject(failoverConfig())
  try {
    const setup = setupExecutor()
    const { parent, notices } = makeNotifiableAgent(root)
    await setup.execute(
      execArgs({ prompt: 'ORIGINAL PROMPT BODY', title: 'failover retry' }),
      { agent: parent, signal: new AbortController().signal },
    )
    assert.equal(setup.startCalls.length, 1)
    // 首跳死于模型不可访问错误（TRANSPORT 命中白名单）→ 结算 failed + 一跳重派。
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 2, 'one-hop retry must spawn a new child session')
    const retrySpec = setup.startCalls[1]
    // 重派绑定 = 链中下一模型（provider 拆分传入）+ 链条目 effort。
    assert.equal(retrySpec.agentOptions.provider, 'provider-b')
    assert.equal(retrySpec.agentOptions.model, 'm2')
    assert.equal(retrySpec.label, '[Developer] failover retry')
    // 重派 prompt 保留原 prompt 全文，尾部追加 failover note 段（keeping the
    // original prompt + appending a failover note）。
    const retryText = retrySpec.prompt[0].text
    assert.ok(retryText.includes('ORIGINAL PROMPT BODY'), 'original prompt must be kept in full')
    assert.ok(
      retryText.includes(
        'Failover: the previous attempt on model provider-a/m1 died with a model-access error (TRANSPORT)',
      ),
      'failover note must be appended',
    )
    assert.ok(
      retryText.indexOf('ORIGINAL PROMPT BODY') < retryText.indexOf('Failover: the previous attempt'),
      'note must sit at the tail of the original prompt',
    )
    // 记录形状：原记录 failed；重派记录 running + fallbackOf/fallbackAttempt=2 +
    // 绑定链条目生效值 + modelSource=fallback + toolsAllow 同面。
    const records = readDispatches(root)
    assert.equal(records.length, 2)
    assert.equal(records[0].status, 'failed')
    const retry = records[1]
    assert.equal(retry.status, 'running')
    assert.equal(retry.kind, 'developer')
    assert.equal(retry.childId, 'child-2')
    assert.equal(retry.fallbackOf, 'child-1')
    assert.equal(retry.fallbackAttempt, 2)
    assert.equal(retry.model, 'provider-b/m2')
    assert.equal(retry.effort, 'high')
    assert.equal(retry.modelSource, 'fallback')
    // 父会话通知（结算 followup 投影）：一行转移通知含下一模型与跳序。
    assert.ok(
      notices.some((text) => text.includes('starting failover attempt 2 of 2 on provider-b/m2')),
      'parent must be notified through the followup projection',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('模型失败转移：重派子会话二次失败不再跳（fallbackOf 非空硬挡），failed 附阻断文案', async () => {
  const root = makeProject(failoverConfig())
  try {
    const setup = setupExecutor()
    const { parent, notices } = makeNotifiableAgent(root)
    await setup.execute(execArgs({ prompt: 'retry hop body', title: 'failover second' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 2)
    notices.length = 0
    // 重派子会话（记录 fallbackOf 非空）再次死于白名单错误：一跳上限硬挡。
    emitModelFailure(setup, 'child-2')
    await settleHooks()
    assert.equal(setup.startCalls.length, 2, 'one-hop limit: no third spawn')
    const records = readDispatches(root)
    assert.equal(records.length, 2)
    assert.equal(records[1].status, 'failed')
    // 完整尝试链留在 dispatches.error：失败行 + failover 阻断文案后缀。
    assert.ok(
      records[1].error.includes('automatic failover was skipped (the one-hop failover limit is reached)'),
      `blocked notice must be appended to the failed record error, got: ${records[1].error}`,
    )
    assert.ok(
      notices.some((text) => text.includes('the dispatch stays failed')),
      'parent must be notified about the blocked second hop',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('模型失败转移：无链结算 failed 附穷尽文案，不重派', async () => {
  const root = makeProject({
    subagent_profiles: [{ roles: { developer: { model: 'provider-a/m1' } } }],
  })
  try {
    const setup = setupExecutor()
    const { parent, notices } = makeNotifiableAgent(root)
    await setup.execute(execArgs({ prompt: 'no chain body', title: 'failover nochain' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 1, 'no chain: no retry spawn')
    const records = readDispatches(root)
    assert.equal(records.length, 1)
    assert.equal(records[0].status, 'failed')
    assert.ok(
      records[0].error.includes('the fallback chain is exhausted after 1 attempt(s)'),
      `exhausted notice must be appended, got: ${records[0].error}`,
    )
    assert.ok(notices.some((text) => text.includes('re-dispatch manually with a healthy model')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('模型失败转移：非白名单错误码不触发（业务失败宁可漏转不误转）', async () => {
  const root = makeProject(failoverConfig())
  try {
    const setup = setupExecutor()
    const { parent, notices } = makeNotifiableAgent(root)
    await setup.execute(execArgs({ prompt: 'business failure body', title: 'failover business' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // INVARIANT 属业务性失败：结算 failed，但不触发转移、不追加 failover 文案。
    emitModelFailure(setup, 'child-1', 'INVARIANT')
    await settleHooks()
    assert.equal(setup.startCalls.length, 1, 'non-whitelist code must not retry')
    const records = readDispatches(root)
    assert.equal(records[0].status, 'failed')
    assert.ok(!records[0].error.includes('failover'), 'no failover wording for business failures')
    assert.equal(notices.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('failover: respawn.failoverChain 优先（物化环序链一跳取起点后继，不读配置链）', async () => {
  // 轮换起步派发的结算重试走派发时刻物化链：经 trackDispatchSettle 手工登记
  // 携带 failoverChain 的 respawn 上下文夹具（runModelFailoverRetry 为模块私有，
  // 全链路 respawn 由 executor.ts 组装无注入点）。夹具链故意异于配置链：
  // 若实现仍走配置重算，重派模型会是 config-only-wrong 而非 f3，用例即红。
  const root = makeProject({
    subagent_profiles: [
      {
        roles: {
          developer: {
            model: 'provider-a/f2',
            fallback_models: [{ model: 'provider-z/config-only-wrong' }],
          },
        },
      },
    ],
  })
  try {
    const { trackDispatchSettle } = await import('../src/dispatch/executor-settle.ts')
    const setup = setupExecutor()
    const { parent } = makeNotifiableAgent(root)
    await setup.execute(execArgs({ prompt: 'ROTATED START BODY', title: 'rotated failover' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(setup.startCalls.length, 1)
    // 起点记 F2 的物化环序链：起点后继 = F3 → main → F1（环回到起点前停止）。
    trackDispatchSettle('child-1', root, 'tasks/test-task', {
      parent,
      prompt: 'ROTATED START BODY',
      role: 'developer',
      title: 'rotated failover',
      toolsAllow: ['write'],
      wasContinuation: false,
      binding: { model: 'provider-a/f2' },
      failoverChain: [
        { model: 'provider-c/f3' },
        { model: 'main-label' },
        { model: 'provider-a/f1', effort: 'high' },
      ],
    })
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 2, 'materialized chain must retry once')
    const retrySpec = setup.startCalls[1]
    // 链中首个不同于 deadModel(F2) 的条目 = F3（provider 拆分传入）。
    assert.equal(retrySpec.agentOptions.provider, 'provider-c')
    assert.equal(retrySpec.agentOptions.model, 'f3')
    const records = readDispatches(root)
    assert.equal(records[1].modelSource, 'fallback')
    assert.equal(records[1].model, 'provider-c/f3')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('failover: respawn.failoverChain 链耗尽（全部同 deadModel）不重派，附穷尽文案', async () => {
  const root = makeProject(failoverConfig())
  try {
    const { trackDispatchSettle } = await import('../src/dispatch/executor-settle.ts')
    const setup = setupExecutor()
    const { parent, notices } = makeNotifiableAgent(root)
    await setup.execute(execArgs({ prompt: 'exhausted chain body', title: 'chain exhausted' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    trackDispatchSettle('child-1', root, 'tasks/test-task', {
      parent,
      prompt: 'exhausted chain body',
      role: 'developer',
      title: 'chain exhausted',
      toolsAllow: ['write'],
      wasContinuation: false,
      binding: { model: 'provider-a/m1' },
      failoverChain: [{ model: 'provider-a/m1' }],
    })
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 1, 'chain exhausted: no retry spawn')
    const records = readDispatches(root)
    assert.ok(
      records[0].error.includes('the fallback chain is exhausted after 1 attempt(s)'),
      `exhausted notice must be appended, got: ${records[0].error}`,
    )
    assert.ok(notices.some((text) => text.includes('re-dispatch manually with a healthy model')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('receipt: rotation 标注逐字追加尾部（forced→reused→rotated 顺序；非轮换零变化）', async () => {
  const { buildTurnReceiptText } = await import('../src/dispatch/executor-continuation.ts')
  const injection = { bytes: 2048, inlined: 1, truncated: 0, indexed: 0 }
  const effective = {
    model: 'provider-a/f2',
    effort: undefined,
    sources: { model: 'config', effort: undefined },
    configSources: { model: 'fallback', effort: undefined },
  }
  // 非轮换：现状文案逐字不变（无 rotated 段）。
  const plain = buildTurnReceiptText(
    { forced: false, reused: false, injection },
    effective,
  )
  assert.ok(!plain.includes('rotated'), 'no rotation annotation without rotation')
  // 轮换起步：(rotated: <model>) 追加在回执尾部。
  const rotated = buildTurnReceiptText(
    { forced: false, reused: false, injection, rotation: { model: 'provider-a/f2' } },
    effective,
  )
  assert.ok(
    rotated.endsWith(' (rotated: provider-a/f2)'),
    `rotation annotation must sit at the tail, got: ${rotated}`,
  )
  // 三标注共存：forced → reused → rotated 顺序固定。
  const all = buildTurnReceiptText(
    {
      forced: true,
      reused: true,
      injection,
      rotation: { model: 'provider-a/f2' },
      spawnBinding: { model: 'provider-a/f2' },
    },
    effective,
  )
  const forcedAt = all.indexOf('(forced)')
  const reusedAt = all.indexOf('(reused)')
  const rotatedAt = all.indexOf('(rotated:')
  assert.ok(forcedAt !== -1 && reusedAt !== -1 && rotatedAt !== -1, 'all three annotations present')
  assert.ok(forcedAt < reusedAt && reusedAt < rotatedAt, 'annotation order: forced → reused → rotated')
})

// ---------- 同类并发轮换编排（rotate_on_busy 派发接线） ----------

/** 轮换夹具配置：developer 主模型 + fallback 链（可开关 rotate_on_busy）。 */
function rotationConfig(rotate = true) {
  return {
    subagent_profiles: [
      {
        roles: {
          developer: {
            model: 'provider-a/main',
            fallback_models: [{ model: 'provider-a/f1' }, { model: 'provider-a/f2', effort: 'high' }],
            ...(rotate ? { rotate_on_busy: true } : {}),
          },
        },
      },
    ],
  }
}

test('轮换编排：主模型位与 F1 被占用时起步 F2——记录 modelSource=rotate、receipt 标注、结算重试走物化环序链', async () => {
  const root = makeProject(rotationConfig())
  try {
    // 占用夹具：child-a 跑主模型位、child-b 跑 F1（dispatches 记录二级来源）。
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer', model: 'provider-a/main' },
      { childId: 'child-b', kind: 'developer', model: 'provider-a/f1' },
    ])
    const setup = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Developer'),
      ],
    })
    const { parent } = makeNotifiableAgent(root)
    const result = await setup.execute(execArgs({ prompt: 'rotated body', title: 'rotated start' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 起步 = 池内首个未占用条目 F2（provider 拆分传入）。
    assert.equal(setup.startCalls.length, 1)
    assert.equal(setup.startCalls[0].agentOptions.provider, 'provider-a')
    assert.equal(setup.startCalls[0].agentOptions.model, 'f2')
    // 绑定留痕：选中链条目 + modelSource='rotate'（effort 随链条目独立档位）。
    const records = readDispatches(root)
    assert.equal(records[2].model, 'provider-a/f2')
    assert.equal(records[2].effort, 'high')
    assert.equal(records[2].modelSource, 'rotate')
    // 回执尾部追加 (rotated: <model>) 标注。
    assert.ok(
      result.receipt.endsWith(' (rotated: provider-a/f2)'),
      `receipt must carry rotation annotation, got: ${result.receipt}`,
    )
    // 结算重试消费派发时刻物化的环序链 [main, f1]：deadModel=f2 → 一跳重派回主
    // 模型位。若实现误用配置链 [f1, f2]，首个非 dead 条目会是 f1，断言即红。
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 2, 'materialized chain must retry once')
    assert.equal(setup.startCalls[1].agentOptions.model, 'main')
    const retry = readDispatches(root)[3]
    assert.equal(retry.model, 'provider-a/main')
    assert.equal(retry.modelSource, 'fallback')
    assert.equal(retry.fallbackOf, 'child-1')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('轮换编排：全占用回绕主模型位零痕迹——spawn 现状绑定、记录无 rotate、receipt 无标注、结算回落配置链', async () => {
  // 角色上限显式 4：三笔占用不撞闸（闸放行是轮换段的前置），占用集 = 全池。
  const root = makeProject({
    executor: { max_concurrent: 0 },
    subagent_profiles: [
      {
        roles: {
          developer: {
            model: 'provider-a/main',
            max_concurrent: 4,
            fallback_models: [{ model: 'provider-a/f1' }, { model: 'provider-a/f2' }],
            rotate_on_busy: true,
          },
        },
      },
    ],
  })
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer', model: 'provider-a/main' },
      { childId: 'child-b', kind: 'developer', model: 'provider-a/f1' },
      { childId: 'child-c', kind: 'developer', model: 'provider-a/f2' },
    ])
    const setup = setupExecutor({
      listDescendants: async () => [
        makeRunningChild('child-a', 'Developer'),
        makeRunningChild('child-b', 'Developer'),
        makeRunningChild('child-c', 'Developer'),
      ],
    })
    const { parent } = makeNotifiableAgent(root)
    const result = await setup.execute(execArgs({ prompt: 'wrap body', title: 'wrap around' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    // 回绕主模型位：现状绑定零行为变化（spawn 用 effective.model）。
    assert.equal(setup.startCalls.length, 1)
    assert.equal(setup.startCalls[0].agentOptions.model, 'main')
    const records = readDispatches(root)
    assert.equal(records[3].modelSource, 'fallback', 'wrap-around keeps the config source')
    assert.ok(!result.receipt.includes('rotated'), 'wrap-around receipt must not be annotated')
    // 结算重试无物化链 → 回落现行配置重算（现状语义）：deadModel=main → f1。
    emitModelFailure(setup, 'child-1')
    await settleHooks()
    assert.equal(setup.startCalls.length, 2)
    assert.equal(setup.startCalls[1].agentOptions.model, 'f1')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('轮换编排：四路径零变化（开关关/显式 model/续用轮/容量拒绝均无轮换痕迹）', async () => {
  // a) 开关关：同款占用下不轮换（spawn 主模型位，记录 config 来源，回执无标注）。
  {
    const root = makeProject(rotationConfig(false))
    try {
      seedRunningDispatches(root, [
        { childId: 'child-a', kind: 'developer', model: 'provider-a/main' },
      ])
      const { execute, startCalls } = setupExecutor({
        listDescendants: async () => [makeRunningChild('child-a', 'Developer')],
      })
      const parent = makeAgent(root)
      const result = await execute(execArgs({ title: 'switch off' }), {
        agent: parent,
        signal: new AbortController().signal,
      })
      assert.equal(startCalls[0].agentOptions.model, 'main')
      assert.equal(readDispatches(root)[1].modelSource, 'fallback')
      assert.ok(!result.receipt.includes('rotated'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
  // b) 显式 model：轮换开关开着也不轮换（显式参数优先，记录 param 来源）。
  {
    const root = makeProject(rotationConfig(true))
    try {
      seedRunningDispatches(root, [
        { childId: 'child-a', kind: 'developer', model: 'provider-a/main' },
      ])
      const { execute, startCalls } = setupExecutor({
        listDescendants: async () => [makeRunningChild('child-a', 'Developer')],
      })
      const parent = makeAgent(root)
      const result = await execute(
        execArgs({ model: 'provider-b/x', force: true, reason: 'test override', title: 'explicit model' }),
        { agent: parent, signal: new AbortController().signal },
      )
      assert.equal(startCalls[0].agentOptions.provider, 'provider-b')
      assert.equal(startCalls[0].agentOptions.model, 'x')
      const record = readDispatches(root)[1]
      assert.equal(record.model, 'provider-b/x')
      assert.equal(record.modelSource, 'param')
      assert.ok(!result.receipt.includes('rotated'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
  // c) 续用轮：不进轮换段（sendMessage 沿用 spawn 绑定，modelSource=spawn）。
  {
    const root = makeProject(rotationConfig(true))
    try {
      const { execute, sendMessageCalls } = setupExecutor()
      const parent = makeAgent(root)
      await execute(execArgs({ title: 'continue base' }), {
        agent: parent,
        signal: new AbortController().signal,
      })
      const result = await execute(
        execArgs({ title: 'continue round', continue_executor: 'child-1' }),
        { agent: parent, signal: new AbortController().signal },
      )
      assert.equal(sendMessageCalls.length, 1)
      assert.ok(result.receipt.includes('(reused)'))
      assert.ok(!result.receipt.includes('rotated'))
      assert.equal(readDispatches(root)[1].modelSource, 'spawn')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
  // d) 容量拒绝：不派发、不写记录、回执无轮换痕迹。
  {
    const root = makeProject({
      executor: { max_concurrent: 0 },
      ...rotationConfig(true),
    })
    try {
      seedRunningDispatches(root, [
        { childId: 'child-a', kind: 'developer' },
        { childId: 'child-b', kind: 'developer' },
        { childId: 'child-c', kind: 'developer' },
      ])
      const { execute, startCalls } = setupExecutor({
        listDescendants: async () => [
          makeRunningChild('child-a', 'Developer'),
          makeRunningChild('child-b', 'Developer'),
          makeRunningChild('child-c', 'Developer'),
        ],
      })
      const parent = makeAgent(root)
      const result = await execute(execArgs({ title: 'capacity reject' }), {
        agent: parent,
        signal: new AbortController().signal,
      })
      assert.equal(startCalls.length, 0, 'rejected dispatch must not spawn')
      assert.match(result.output[0].text, /at capacity \(3\/3\)/)
      assert.ok(!result.output[0].text.includes('rotated'))
      assert.equal(readDispatches(root).length, 3, 'rejected dispatch must not append a record')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

test('轮换编排：dispatches 记录旧 kind 值经归一后计入占用（顺延到首个 fallback）', async () => {
  // AC2 三级取数的二级来源含「历史旧值归一」：旧 kind 'implement' 的 running 记录
  // 经视图归一为 developer，主模型位算作占用 → 起步顺延到 F1。
  const root = makeProject(rotationConfig())
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'implement', model: 'provider-a/main' },
    ])
    const setup = setupExecutor({
      listDescendants: async () => [makeRunningChild('child-a', 'Implement')],
    })
    const parent = makeAgent(root)
    const result = await setup.execute(execArgs({ title: 'legacy kind occupancy' }), {
      agent: parent,
      signal: new AbortController().signal,
    })
    assert.equal(setup.startCalls.length, 1)
    assert.equal(setup.startCalls[0].agentOptions.model, 'f1')
    const record = readDispatches(root)[1]
    assert.equal(record.model, 'provider-a/f1')
    assert.equal(record.modelSource, 'rotate')
    assert.ok(result.receipt.endsWith(' (rotated: provider-a/f1)'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('轮换编排：并行同角色两笔同步段互见不撞同一模型（in-flight 登记携模型，第二笔顺延）', async () => {
  // 第一笔闸放行后同步登记 in-flight（模型 f1）→ 第二笔取数并入 f1 占用 → 选 f2。
  const root = makeProject(rotationConfig(true))
  try {
    seedRunningDispatches(root, [
      { childId: 'child-a', kind: 'developer', model: 'provider-a/main' },
    ])
    let releaseFirst
    const firstDelay = new Promise((resolve) => {
      releaseFirst = resolve
    })
    const { execute, startCalls } = setupExecutor({
      listDescendants: async () => [makeRunningChild('child-a', 'Developer')],
      startContinuableDelay: firstDelay,
    })
    const parent = makeAgent(root)
    const signal = new AbortController().signal
    const firstPromise = execute(execArgs({ title: 'parallel first' }), { agent: parent, signal })
    await new Promise((resolve) => setTimeout(resolve, 20))
    // 第二笔不 await 直接起（delay 与第一笔共享），先让两笔都过闸后一并放行。
    const secondPromise = execute(execArgs({ title: 'parallel second' }), { agent: parent, signal })
    await new Promise((resolve) => setTimeout(resolve, 20))
    releaseFirst()
    const firstResult = await firstPromise
    const secondResult = await secondPromise
    assert.equal(firstResult.kind, 'background')
    assert.equal(secondResult.kind, 'background', '第二笔角色闸 2/3 应放行')
    assert.equal(startCalls.length, 2)
    assert.equal(startCalls[0].agentOptions.model, 'f1')
    assert.equal(startCalls[1].agentOptions.model, 'f2', 'second dispatch must skip f1 via in-flight model')
    assert.equal(readDispatches(root)[2].modelSource, 'rotate')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- 步骤 6：角色默认工具策略与 design/authoring/ 写入守卫 ----------

/** 设计工具名（与 core TOOL_NAMES.design 对齐）。 */
const DESIGN_TOOL = 'workloom_design'

/** ui-designer 默认基集（无 bash）。 */
const UI_DESIGNER_BASE = ['read', 'write', 'edit', 'glob', 'grep', 'read_image', 'view_image', 'skill']

test('六角色设计/非设计 allow 快照：旧五角色非设计不变，设计只增 design tool', () => {
  const visible = new Set([...NATIVE_TOOLS, DESIGN_TOOL])
  const baseline = [...NATIVE_TOOLS]
  for (const role of ['researcher', 'developer', 'frontend-developer', 'checker', 'judger']) {
    assert.deepEqual(buildAllowFilter(visible, undefined, role).allow, baseline, `${role} non-design baseline`)
  }
  assert.deepEqual(
    buildAllowFilter(visible, undefined, 'ui-designer').allow,
    [...UI_DESIGNER_BASE, DESIGN_TOOL],
    'ui-designer base must exclude bash and include design tool',
  )
  for (const role of ['frontend-developer', 'checker']) {
    for (const mode of ['required', 'existing']) {
      assert.deepEqual(
        buildAllowFilter(visible, undefined, role, mode).allow,
        [...baseline, DESIGN_TOOL],
        `${role}/${mode} must include design tool`,
      )
    }
    assert.deepEqual(buildAllowFilter(visible, undefined, role, 'none').allow, baseline)
  }
  // 机制面清单本体钉住：NATIVE_TOOLS 15 名原样，ui-designer 基集不含 bash。
  assert.equal(NATIVE_TOOLS.length, 15)
  assert.deepEqual(ROLE_NATIVE_TOOLS['ui-designer'], UI_DESIGNER_BASE)
  assert.ok(!NATIVE_TOOLS.includes(DESIGN_TOOL))
  assert.deepEqual(ROLE_DEFAULT_INCLUDES['ui-designer'], [DESIGN_TOOL])
})

test('assertRequiredTools：设计场景缺必需工具 fail loud，非设计不因无 design tool 被拒', () => {
  const visible = new Set([...NATIVE_TOOLS, DESIGN_TOOL])
  // ui-designer 的必需工具被 excludes 移除 → 配置错误。
  assert.throws(
    () => assertRequiredTools('ui-designer', 'required', { excludes: [DESIGN_TOOL] }, buildAllowFilter(visible, { excludes: [DESIGN_TOOL] }, 'ui-designer').allow),
    /required tool .*workloom_design.* excluded/,
  )
  assert.throws(
    () => assertRequiredTools('ui-designer', 'required', { excludes: ['write'] }, buildAllowFilter(visible, { excludes: ['write'] }, 'ui-designer').allow),
    /required tool .*write.* excluded/,
  )
  // frontend/checker 仅设计任务要求 design tool。
  assert.throws(
    () => assertRequiredTools('frontend-developer', 'existing', { excludes: [DESIGN_TOOL] }, buildAllowFilter(visible, { excludes: [DESIGN_TOOL] }, 'frontend-developer', 'existing').allow),
    /required tool/,
  )
  assert.doesNotThrow(() => assertRequiredTools('frontend-developer', 'none', { excludes: [DESIGN_TOOL] }, buildAllowFilter(visible, { excludes: [DESIGN_TOOL] }, 'frontend-developer', 'none').allow))
  assert.doesNotThrow(() => assertRequiredTools('developer', undefined, { excludes: [DESIGN_TOOL, 'bash'] }, buildAllowFilter(visible, { excludes: [DESIGN_TOOL, 'bash'] }, 'developer').allow))
})

test('executor-guard：UI Designer write/edit 仅 design/authoring/，稳定视图与版本目录直改拒绝', () => {
  const root = makeProject()
  try {
    const state = createWriteGuardState()
    registerDesignGuardChild(state, root, 'child-ui', 'tasks/test-task')
    const guard = confinedWriteGuard(state)
    const exec = (filePath) => ({
      name: 'write',
      arguments: { file_path: filePath },
      agent: { id: 'child-ui', session: { header: { cwd: root } } },
    })
    const authoring = join(root, '.workloom', 'tasks', 'test-task', 'design', 'authoring')
    for (const path of [
      join(authoring, 'index.jsx'),
      join(authoring, 'designNotes.md'),
      join(authoring, 'assets', 'logo.png'),
    ]) {
      assert.equal(guard(exec(path)), undefined, `${path} must be allowed`)
    }
    for (const path of [
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'ui.fig'),
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'design.md'),
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'previews', 'p.png'),
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'tokens', 't.json'),
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'assets', 'a.txt'),
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'manifest.json'),
      join(root, '.workloom', 'tasks', 'test-task', 'design', 'versions', '1', 'manifest.json'),
      join(authoring, '..', 'ui.fig'),
      join(root, 'outside.txt'),
      '../escape.txt',
    ]) {
      assert.match(guard(exec(path)) ?? '', /write\/edit denied/, `${path} must be denied`)
    }
    // researcher/judger 保持原 .workloom/ 域。
    registerWriteGuardChild(state, root, 'child-res')
    const resExec = (filePath) => ({ name: 'edit', arguments: { file_path: filePath }, agent: { id: 'child-res', session: { header: { cwd: root } } } })
    assert.equal(guard(resExec(join(root, '.workloom', 'workspace', 'r.md'))), undefined)
    assert.match(guard(resExec(join(root, 'outside.md'))) ?? '', /outside the allowed/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executor-guard：重启后按 dispatches 懒重建 UI Designer 守卫身份，不失守', () => {
  const root = makeProject()
  try {
    const taskPath = join(root, '.workloom', 'tasks', 'test-task', 'task.json')
    const record = JSON.parse(readFileSync(taskPath, 'utf8'))
    record.dispatches = record.dispatches ?? []
    record.dispatches.push({ kind: 'ui-designer', childId: 'child-cold-ui', title: 'design', status: 'completed' })
    writeFileSync(taskPath, JSON.stringify(record, null, 2))
    // 空状态模拟插件重启。
    const state = createWriteGuardState()
    assert.deepEqual([...rebuildDesignGuardChildren(root).values()], ['tasks/test-task'])
    const guard = confinedWriteGuard(state)
    const denied = guard({
      name: 'write',
      arguments: { file_path: join(root, '.workloom', 'tasks', 'test-task', 'design', 'ui.fig') },
      agent: { id: 'child-cold-ui', session: { header: { cwd: root } } },
    })
    assert.match(denied ?? '', /write\/edit denied/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

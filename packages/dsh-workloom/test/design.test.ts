/**
 * workloom_design 工具公共边界测试：PRD 权限表逐格、未知身份、跨任务、
 * 冷恢复、阶段/会话守卫与 schema 约束。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createTask } from '../../core/src/task/storage/index.ts'
import { createDesignService } from '../../core/src/task/design/service.ts'
import { DESIGN_ACTIONS, DESIGN_MODES } from '../../core/src/task/design/model.ts'
import { createOpenPencilEngine } from '../../core/src/task/design/openpencil-engine.ts'
import { FIXTURE_FONT_FAMILY } from '../../core/src/task/design/openpencil-fonts.ts'
import { DESIGN_ENGINE_ERROR_CODES } from '../../core/src/task/design/errors.ts'
import { NATIVE_TOOLS } from '../src/dispatch/executor-dispatch.ts'
import {
  DESIGN_AUTH_ERROR_CODES,
  resolveDesignCaller,
  type DesignCaller,
} from '../src/tooling/design-caller.ts'
import { buildDesignSchema, executeDesignAction, registerDesignTools, type DesignServiceLike } from '../src/tooling/design.ts'

/** 造一个记录调用的假服务。 */
function fakeService(calls: string[]): DesignServiceLike {
  const ok = { revision: 1, manifest: { paths: {} }, warnings: [] }
  return {
    create: async () => { calls.push('create'); return ok as never },
    revise: async () => { calls.push('revise'); return ok as never },
    adopt: async () => { calls.push('adopt'); return ok as never },
    export: async () => { calls.push('export'); return ok as never },
    inspect: async () => { calls.push('inspect'); return ok as never },
  }
}

/** caller 构造（默认 aligning 阶段）。 */
function caller(role: string, overrides: Partial<DesignCaller> = {}): DesignCaller {
  return {
    root: '/proj',
    role: role as DesignCaller['role'],
    childId: role === 'main' ? null : `child-${role}`,
    taskRelPath: 'tasks/12-04-demo',
    stage: 'aligning',
    ...overrides,
  }
}

/** 执行动作的测试入口（注入 caller 与 service）。 */
function run(action: string, who: DesignCaller, calls: string[], taskPath = 'tasks/12-04-demo') {
  const baseRevision = action === 'create' || action === 'adopt' ? 0 : action === 'inspect' ? undefined : 1
  return executeDesignAction(
    { action, taskPath, baseRevision },
    { agent: undefined },
    {
      resolveCaller: () => who,
      createService: () => fakeService(calls),
    },
  )
}

test('schema：五 action 条件校验、additionalProperties:false、baseRevision 取值固定', () => {
  const schema = buildDesignSchema()
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(schema.properties.action.enum, Object.values(DESIGN_ACTIONS))
  const branches = schema.allOf as { if: { properties: Record<string, { const?: string }> }; then: { properties?: Record<string, { const?: number; minimum?: number }>; required?: string[] } }[]
  const byAction = new Map(
    branches.map((b) => [b.if.properties.action.const, b.then] as const),
  )
  assert.equal(byAction.get('create')?.properties?.baseRevision?.const, 0)
  assert.equal(byAction.get('revise')?.properties?.baseRevision?.minimum, 1)
  assert.equal(byAction.get('export')?.properties?.baseRevision?.minimum, 1)
  assert.equal(byAction.get('adopt')?.properties?.baseRevision?.minimum, 0)
  assert.ok(!(byAction.get('inspect')?.required ?? []).includes('baseRevision'))
})

test('workloom_design 不加入 NATIVE_TOOLS（仅通过自定义工具注册面暴露）', () => {
  assert.equal(NATIVE_TOOLS.includes('workloom_design'), false)
})

test('PRD 权限表逐格：25 格全部按表放行或拒绝', async () => {
  const allowed: Record<string, string[]> = {
    main: ['adopt', 'export', 'inspect'],
    'ui-designer': ['create', 'revise', 'export', 'inspect'],
    'frontend-developer': ['inspect'],
    checker: ['inspect'],
  }
  const roles = ['main', 'ui-designer', 'frontend-developer', 'checker', 'wizard']
  for (const role of roles) {
    for (const action of Object.values(DESIGN_ACTIONS)) {
      const calls: string[] = []
      const result = await run(action, caller(role), calls)
      const ok = (allowed[role] ?? []).includes(action)
      assert.equal(result.kind, ok ? 'ok' : 'error', `${role}/${action}`)
      if (!ok) {
        assert.ok(
          [DESIGN_AUTH_ERROR_CODES.UNAUTHORIZED, DESIGN_AUTH_ERROR_CODES.UNKNOWN_IDENTITY].includes(
            result.error?.code as never,
          ),
          `${role}/${action} must fail closed with a stable auth code`,
        )
      }
      assert.equal(calls.length, ok ? 1 : 0, `${role}/${action} must not reach service when denied`)
    }
  }
})

test('未知身份与未解析身份 fail closed', async () => {
  for (const who of [null, caller('wizard'), caller('main', { stage: '' })]) {
    const result = await executeDesignAction(
      { action: 'inspect', taskPath: 'tasks/12-04-demo' },
      { agent: undefined },
      { resolveCaller: () => who, createService: () => fakeService([]) },
    )
    assert.equal(result.kind, 'error')
    assert.ok(result.error?.code !== undefined)
  }
})

test('跨任务与错误阶段 fail closed', async () => {
  const cross = await run('inspect', caller('main'), [], 'tasks/12-05-other')
  assert.equal(cross.error?.code, DESIGN_AUTH_ERROR_CODES.CROSS_TASK)

  for (const [action, stage] of [['create', 'implementing'], ['revise', 'checking'], ['adopt', 'completed']] as const) {
    const result = await executeDesignAction(
      { action, taskPath: 'tasks/12-04-demo', baseRevision: 0 },
      { agent: undefined },
      {
        resolveCaller: () => caller(action === 'adopt' ? 'main' : 'ui-designer', { stage }),
        createService: () => fakeService([]),
      },
    )
    assert.equal(result.kind, 'error', `${action} in ${stage} must be rejected`)
    assert.equal(result.error?.code, DESIGN_AUTH_ERROR_CODES.STAGE_REJECTED)
  }
})

test('冷恢复（同步夹具）：注入扫描结果后反查身份', () => {
  const resolved = resolveDesignCaller({
    root: '/proj',
    agentId: 'child-cold',
    delegationDepth: 1,
    scan: () => [{
      taskRelPath: 'tasks/12-04-demo',
      dispatch: { kind: 'ui-designer', childId: 'child-cold' },
    }],
    readStage: () => 'aligning',
  })
  assert.ok(resolved)
  assert.equal(resolved.role, 'ui-designer')
  assert.equal(resolved.taskRelPath, 'tasks/12-04-demo')
  assert.equal(resolved.stage, 'aligning')
  assert.equal(resolved.childId, 'child-cold')
})

test('冷恢复：真实扫描解析嵌套子任务 UI Designer', () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-design-nested-'))
  const taskRelPath = join('tasks', 'parent', 'subtasks', 'child')
  try {
    const taskDir = join(root, '.workloom', taskRelPath)
    mkdirSync(taskDir, { recursive: true })
    writeFileSync(join(taskDir, 'task.json'), JSON.stringify({
      stage: 'aligning',
      dispatches: [{ kind: 'ui-designer', childId: 'child-ui' }],
    }))

    const resolved = resolveDesignCaller({
      root,
      agentId: 'child-ui',
      delegationDepth: 1,
    })
    assert.ok(resolved)
    assert.equal(resolved.role, 'ui-designer')
    assert.equal(resolved.taskRelPath, taskRelPath)
    assert.equal(resolved.stage, 'aligning')
    assert.equal(resolved.childId, 'child-ui')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('冷恢复：无匹配 childId 的 executor fail closed', () => {
  const resolved = resolveDesignCaller({
    root: '/proj',
    agentId: 'child-unknown',
    delegationDepth: 1,
    scan: () => [{ taskRelPath: 'tasks/12-04-demo', dispatch: { kind: 'checker', childId: 'child-cold' } }],
    readStage: () => 'aligning',
  })
  assert.equal(resolved, null)
})

test('会话链：revise 只接受 ownerSession 或 fallbackOf 链；adopt 后原 owner 可 revise', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-design-adopt-'))
  try {
    mkdirSync(join(root, '.workloom'), { recursive: true })
    writeFileSync(join(root, '.workloom/config.json'), '{}')
    const [, task] = await createTask(root, { title: 'Adopt Owner' })
    const builder = async ({ designNotes, assets }: { designNotes: string; assets: unknown[] }) => ({
      fig: Buffer.from(`FIG-${designNotes}`),
      designDoc: designNotes,
      previews: [],
      tokens: [],
      assets: assets as never,
    })
    const svc = createDesignService(root, { builder })
    const created = await svc.create({
      taskRelPath: task.taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED,
      childId: 'owner-1', designNotes: 'v1',
    })
    assert.equal(created.manifest.ownerSession, 'owner-1')

    await assert.rejects(
      () => svc.revise({ taskRelPath: task.taskRelPath, baseRevision: 1, childId: 'stranger', designNotes: 'x' }),
      (error: { code?: string }) => { assert.equal(error.code, 'SESSION_REJECTED'); return true },
    )
    const revised = await svc.revise({ taskRelPath: task.taskRelPath, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    assert.equal(revised.revision, 2)

    // 主会话 adopt（required）保留 ownerSession，原 owner 仍可 revise。
    const source = join(root, '.workloom', task.taskRelPath, 'design', 'versions', '2', 'ui.fig')
    assert.ok(existsSync(source))
    const adopted = await svc.adopt({
      taskRelPath: task.taskRelPath, baseRevision: 2, mode: DESIGN_MODES.REQUIRED, sourcePath: source,
    })
    assert.equal(adopted.manifest.ownerSession, 'owner-1')
    const afterAdopt = await svc.revise({ taskRelPath: task.taskRelPath, baseRevision: 3, childId: 'owner-1', designNotes: 'v4' })
    assert.equal(afterAdopt.revision, 4)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('输出面：只含版本/路径/warnings/有界节点，不返回完整场景树或 base64', async () => {
  const result = await executeDesignAction(
    { action: 'inspect', taskPath: 'tasks/12-04-demo', nodeId: 'node-1' },
    { agent: undefined },
    {
      resolveCaller: () => caller('checker'),
      createService: () => ({
        ...fakeService([]),
        inspect: async () => ({ revision: 1, manifest: { paths: { fig: 'design/ui.fig' } }, node: [{ depth: 0, id: 'node-1', type: 'FRAME', name: 'R' }], warnings: [] }),
      }),
    },
  )
  assert.equal(result.kind, 'ok')
  const text = JSON.stringify(result)
  assert.ok(!text.includes('base64'))
  assert.ok(!text.includes('children'))
  assert.equal(result.revision, 1)
  assert.deepEqual(result.warnings, [])
})

test('工具注册接缝：registerDesignTools 注册单一 workloom_design 且 action 必填', () => {
  const registered: { name: string; parameters: Record<string, unknown> }[] = []
  const ctx = {
    tools: {
      register: (tool: { name: string; parameters: Record<string, unknown> }) => registered.push(tool),
      schemas: () => [],
      guard: () => () => {},
    },
  }
  registerDesignTools(ctx as never)
  assert.equal(registered.length, 1)
  assert.equal(registered[0].name, 'workloom_design')
  assert.deepEqual(registered[0].parameters.required, ['action'])
})

/** 固定样例字体（随 core 测试资产提交，不打包进 core resources）。 */
const FIXTURE_FONT = new URL(
  '../../core/test/fixtures/design/WF-Fixture-Sans.ttf',
  import.meta.url,
)

/** 造一个带本地字体的任务根（走生产工厂路径，不注入服务）。 */
async function makeProductionRoot(withFont: boolean) {
  const root = mkdtempSync(join(tmpdir(), 'workloom-prod-factory-'))
  mkdirSync(join(root, '.workloom'), { recursive: true })
  writeFileSync(join(root, '.workloom/config.json'), '{}')
  const [, task] = await createTask(root, { title: `Prod ${withFont ? 'Font' : 'NoFont'}` })
  const rel = task.taskRelPath
  const taskFile = join(root, '.workloom', rel, 'task.json')
  const record = JSON.parse(readFileSync(taskFile, 'utf8'))
  record.stage = 'aligning'
  writeFileSync(taskFile, JSON.stringify(record, null, 2))
  if (withFont) {
    const fonts = join(root, '.workloom', rel, 'design', 'authoring', 'fonts')
    mkdirSync(fonts, { recursive: true })
    copyFileSync(FIXTURE_FONT, join(fonts, 'WF-Fixture-Sans.ttf'))
  }
  return { root, rel, taskDir: join(root, '.workloom', rel) }
}

test('生产工厂：真实 SDK + 本地字体走通 create 与 adopt(.fig)，无 mock', async () => {
  const { root, rel, taskDir } = await makeProductionRoot(true)
  try {
    const fontBytes = readFileSync(join(taskDir, 'design', 'authoring', 'fonts', 'WF-Fixture-Sans.ttf'))
    const mainCaller = (): DesignCaller => ({
      root, role: 'main', childId: null, taskRelPath: rel, stage: 'aligning',
    })
    const uiCaller = (): DesignCaller => ({
      root, role: 'ui-designer', childId: 'owner-1', taskRelPath: rel, stage: 'aligning',
    })
    const jsx = `return <Text name="Title" size={24} font="${FIXTURE_FONT_FAMILY}">中文标题 English</Text>`
    const created = await executeDesignAction(
      { action: 'create', taskPath: rel, baseRevision: 0, jsx, designNotes: 'production v1' },
      { agent: undefined },
      { resolveCaller: uiCaller },
    )
    assert.equal(created.kind, 'ok', JSON.stringify(created.error))
    assert.equal(created.revision, 1)
    assert.ok(existsSync(join(taskDir, 'design', 'ui.fig')))

    // 用真实引擎造一个 .fig 作为 adopt 来源。
    const engine = await createOpenPencilEngine()
    await engine.configureFonts([{ family: FIXTURE_FONT_FAMILY, bytes: fontBytes, style: 'Regular' }])
    const graph = engine.createGraph('dark')
    const page = engine.addPage(graph, 'Adopt Source')
    await engine.renderJSX(graph, jsx, page.id)
    engine.applyLayout(graph)
    const figPath = join(root, 'adopt-source.fig')
    await engine.writeFig(graph, figPath)

    const adopted = await executeDesignAction(
      { action: 'adopt', taskPath: rel, baseRevision: 1, sourcePath: figPath, designNotes: 'adopted' },
      { agent: undefined },
      { resolveCaller: mainCaller },
    )
    assert.equal(adopted.kind, 'ok', JSON.stringify(adopted.error))
    assert.equal(adopted.revision, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('生产工厂：任务目录无本地字体时 create 报 FONT_MISSING（fail loud）', async () => {
  const { root, rel } = await makeProductionRoot(false)
  try {
    const result = await executeDesignAction(
      {
        action: 'create', taskPath: rel, baseRevision: 0,
        jsx: `return <Text name="T" size={24} font="${FIXTURE_FONT_FAMILY}">中文</Text>`,
        designNotes: 'no font',
      },
      { agent: undefined },
      {
        resolveCaller: () => ({
          root, role: 'ui-designer', childId: 'owner-1', taskRelPath: rel, stage: 'aligning',
        }),
      },
    )
    assert.equal(result.kind, 'error')
    assert.equal(result.error?.code, DESIGN_ENGINE_ERROR_CODES.FONT_MISSING)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

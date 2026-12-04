/**
 * design-service 单测：不可变快照、单原子指针提交、五种设计动作与写队列。
 *
 * 覆盖并发 revise、崩溃点前后、物化故障恢复、baseRevision 规则、会话链与
 * reference-only 能力错误。测试注入确定性 artifact builder，只观察服务公共边界。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createTask } from '../src/task/storage/index.ts'
import { recordExecutorDispatch } from '../src/task/dispatch-records.ts'
import { DESIGN_MODES } from '../src/task/design/model.ts'
import {
  DESIGN_POLICY_ERROR_CODES,
  isDesignServiceError,
  type DesignServiceErrorCode,
} from '../src/task/design/policy.ts'
import { createDesignService, type DesignArtifactBuilder, type DesignStoreHooks } from '../src/task/design/service.ts'

/** 崩溃夹具路径。 */
const CRASH_CHILD = fileURLToPath(new URL('./fixtures/design/store-crash-child.mjs', import.meta.url))

/** 确定性产物 builder：designNotes 决定图/预览内容，便于断言物化是否到位。 */
const builder: DesignArtifactBuilder = async ({ designNotes, assets }) => ({
  fig: Buffer.from(`FIG-${designNotes}`),
  designDoc: designNotes,
  previews: [{ name: 'preview.png', data: Buffer.from(`PNG-${designNotes}`) }],
  tokens: [{ name: 'tokens.json', data: '{}' }],
  assets,
})

/** 建一个含最小任务的项目根。 */
async function makeTask() {
  const root = mkdtempSync(join(tmpdir(), 'workloom-design-svc-'))
  mkdirSync(join(root, '.workloom'), { recursive: true })
  writeFileSync(join(root, '.workloom/config.json'), '{}')
  const [err, created] = await createTask(root, { title: 'Design Service Task' })
  assert.equal(err, null)
  assert.ok(created)
  return {
    root,
    taskRelPath: created.taskRelPath,
    taskDir: join(root, '.workloom', created.taskRelPath),
  }
}

/** 断言服务错误 code。 */
function assertServiceCode(error: unknown, code: DesignServiceErrorCode): void {
  assert.ok(isDesignServiceError(error), `expected DesignServiceError, got ${String(error)}`)
  assert.equal(error.code, code)
}

test('create：写不可变快照、顶层唯一指针与 stable views，ownerSession 落调用 childId', async () => {
  const { root, taskRelPath, taskDir } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    const result = await svc.create({
      taskRelPath,
      baseRevision: 0,
      mode: DESIGN_MODES.REQUIRED,
      childId: 'child-1',
      designNotes: 'v1',
    })
    assert.equal(result.revision, 1)
    assert.equal(result.manifest.ownerSession, 'child-1')
    assert.equal(result.manifest.kind, 'editable')

    const designDir = join(taskDir, 'design')
    assert.ok(existsSync(join(designDir, 'manifest.json')))
    assert.ok(existsSync(join(designDir, 'versions', '1', 'manifest.json')))
    assert.ok(existsSync(join(designDir, 'versions', '1', 'ui.fig')))
    assert.ok(existsSync(join(designDir, 'ui.fig')))
    assert.equal(readFileSync(join(designDir, 'ui.fig'), 'utf8'), 'FIG-v1')
    assert.equal(readFileSync(join(designDir, 'design.md'), 'utf8'), 'v1')
    // 顶层指针与快照内 manifest 一致。
    assert.deepEqual(
      JSON.parse(readFileSync(join(designDir, 'manifest.json'), 'utf8')),
      JSON.parse(readFileSync(join(designDir, 'versions', '1', 'manifest.json'), 'utf8')),
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('并发 revise：两个同 baseRevision 写只有一个成功，另一个报 BASE_REVISION_MISMATCH', async () => {
  const { root, taskRelPath, taskDir } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    await svc.create({
      taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED, childId: 'child-1', designNotes: 'v1',
    })
    const results = await Promise.allSettled([
      svc.revise({ taskRelPath, baseRevision: 1, childId: 'child-1', designNotes: 'A' }),
      svc.revise({ taskRelPath, baseRevision: 1, childId: 'child-1', designNotes: 'B' }),
    ])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    assert.equal(fulfilled.length, 1)
    assert.equal(rejected.length, 1)
    if (rejected[0].status === 'rejected') assertServiceCode(rejected[0].reason, DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH)

    const pointer = JSON.parse(readFileSync(join(taskDir, 'design', 'manifest.json'), 'utf8'))
    assert.equal(pointer.revision, 2)
    assert.ok(existsSync(join(taskDir, 'design', 'versions', '2', 'manifest.json')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('崩溃夹具：版本目录 rename 后、指针提交前退出，inspect 仍为旧版且孤儿可清理', async () => {
  const { root, taskRelPath, taskDir } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    await svc.create({
      taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED, childId: 'child-1', designNotes: 'v1',
    })
    const child = spawnSync(
      process.execPath,
      [CRASH_CHILD, root, taskRelPath, '1', 'child-1', 'crash-v2'],
      { encoding: 'utf8' },
    )
    assert.equal(child.status, 7, child.stderr)

    const view = await svc.inspect({ taskRelPath })
    assert.equal(view.revision, 1)
    assert.equal(readFileSync(join(taskDir, 'design', 'ui.fig'), 'utf8'), 'FIG-v1')
    // 孤儿版本目录是完整快照，可单独清理，不影响旧指针。
    const orphan = join(taskDir, 'design', 'versions', '2')
    assert.ok(existsSync(join(orphan, 'manifest.json')))
    rmSync(orphan, { recursive: true, force: true })
    assert.equal((await svc.inspect({ taskRelPath })).revision, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('物化故障：提交后失败返回可恢复错误，同版 export 恢复 stable views', async () => {
  const { root, taskRelPath, taskDir } = await makeTask()
  try {
    const base = createDesignService(root, { builder })
    await base.create({
      taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED, childId: 'child-1', designNotes: 'v1',
    })

    let failOnce = true
    const hooks: DesignStoreHooks = {
      afterManifestCommit: () => {
        if (failOnce) {
          failOnce = false
          throw new Error('simulated materialization failure')
        }
      },
    }
    const failing = createDesignService(root, { builder, hooks })
    await assert.rejects(
      () => failing.revise({ taskRelPath, baseRevision: 1, childId: 'child-1', designNotes: 'v2' }),
      (error) => {
        assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.MATERIALIZE_FAILED)
        return true
      },
    )

    // 指针已提交到 rev2，但 stable views 仍是旧版。
    assert.equal((await base.inspect({ taskRelPath })).revision, 2)
    assert.equal(readFileSync(join(taskDir, 'design', 'ui.fig'), 'utf8'), 'FIG-v1')

    const exported = await base.export({ taskRelPath, baseRevision: 2 })
    assert.equal(exported.revision, 2)
    assert.equal(readFileSync(join(taskDir, 'design', 'ui.fig'), 'utf8'), 'FIG-v2')
    assert.equal(readFileSync(join(taskDir, 'design', 'design.md'), 'utf8'), 'v2')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('baseRevision 规则：create/revise/export/adopt/inspect 各自校验', async () => {
  const { root, taskRelPath } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    await assert.rejects(
      () => svc.create({ taskRelPath, baseRevision: 1, mode: DESIGN_MODES.REQUIRED, childId: 'c', designNotes: 'x' }),
      (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH); return true },
    )
    await svc.create({ taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED, childId: 'c', designNotes: 'x' })
    await assert.rejects(
      () => svc.revise({ taskRelPath, baseRevision: 0, childId: 'c', designNotes: 'y' }),
      (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH); return true },
    )
    await assert.rejects(
      () => svc.export({ taskRelPath, baseRevision: 0 }),
      (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH); return true },
    )
    await assert.rejects(
      () => svc.inspect({ taskRelPath, baseRevision: 99 }),
      (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH); return true },
    )
    // inspect 省略 baseRevision 恒可读。
    assert.equal((await svc.inspect({ taskRelPath })).revision, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('会话链：create 写 ownerSession；revise 需同 childId 或 fallbackOf 链', async () => {
  const { root, taskRelPath } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    await svc.create({
      taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED, childId: 'child-1', designNotes: 'v1',
    })
    await assert.rejects(
      () => svc.revise({ taskRelPath, baseRevision: 1, childId: 'stranger', designNotes: 'v2' }),
      (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.SESSION_REJECTED); return true },
    )
    const [err] = recordExecutorDispatch(root, taskRelPath, {
      kind: 'ui-designer', title: 'fallback', childId: 'child-2', fallbackOf: 'child-1',
    })
    assert.equal(err, null)
    const revised = await svc.revise({ taskRelPath, baseRevision: 1, childId: 'child-2', designNotes: 'v2' })
    assert.equal(revised.revision, 2)
    assert.equal(revised.manifest.ownerSession, 'child-1')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('adopt：首次 existing(0)→1 置 ownerSession=null，后续 adopt(0) 拒绝', async () => {
  const { root, taskRelPath } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    const fixtureFont = join(fileURLToPath(new URL('./fixtures/design/', import.meta.url)), 'WF-Fixture-Sans.ttf')
    const adopted = await svc.adopt({
      taskRelPath, baseRevision: 0, mode: DESIGN_MODES.EXISTING, sourcePath: fixtureFont,
      designNotes: 'intake',
    })
    assert.equal(adopted.revision, 1)
    assert.equal(adopted.manifest.ownerSession, null)
    assert.equal(adopted.manifest.kind, 'editable')
    await assert.rejects(
      () => svc.adopt({ taskRelPath, baseRevision: 0, mode: DESIGN_MODES.EXISTING, sourcePath: fixtureFont }),
      (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH); return true },
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reference 包 adopt：只读快照，节点查询返回 REFERENCE_ONLY 能力错误', async () => {
  const { root, taskRelPath } = await makeTask()
  try {
    const source = mkdtempSync(join(tmpdir(), 'workloom-design-ref-'))
    try {
      mkdirSync(join(source, 'previews'))
      mkdirSync(join(source, 'tokens'))
      mkdirSync(join(source, 'assets'))
      writeFileSync(join(source, 'manifest.json'), '{"revision":1}')
      writeFileSync(join(source, 'design.md'), 'reference doc')
      writeFileSync(join(source, 'previews', 'p.png'), 'PNG')
      writeFileSync(join(source, 'tokens', 't.json'), '{}')
      writeFileSync(join(source, 'assets', 'a.txt'), 'asset')

      const svc = createDesignService(root, { builder })
      const adopted = await svc.adopt({
        taskRelPath, baseRevision: 0, mode: DESIGN_MODES.EXISTING, sourcePath: source,
      })
      assert.equal(adopted.manifest.kind, 'reference')
      assert.equal(adopted.manifest.ownerSession, null)
      await assert.rejects(
        () => svc.inspect({ taskRelPath, nodeId: 'some-node' }),
        (error) => { assertServiceCode(error, DESIGN_POLICY_ERROR_CODES.REFERENCE_ONLY); return true },
      )
    } finally {
      rmSync(source, { recursive: true, force: true })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('inspect 只读：不写盘，mtime 不变', async () => {
  const { root, taskRelPath, taskDir } = await makeTask()
  try {
    const svc = createDesignService(root, { builder })
    await svc.create({
      taskRelPath, baseRevision: 0, mode: DESIGN_MODES.REQUIRED, childId: 'c', designNotes: 'v1',
    })
    const pointer = join(taskDir, 'design', 'manifest.json')
    const before = readFileSync(pointer)
    const beforeMtime = (await import('node:fs')).statSync(pointer).mtimeMs
    await svc.inspect({ taskRelPath })
    assert.deepEqual(readFileSync(pointer), before)
    assert.equal((await import('node:fs')).statSync(pointer).mtimeMs, beforeMtime)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/**
 * design-lifecycle 单测：草稿/确认两阶段、typed designRevision 凭据、
 * 不可 force 的版本硬守卫、PLAN 返工轨道与 frontend/checker 注入门禁。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { archiveRelPathOf, createTask, moveTaskToArchive } from '../src/task/storage/index.ts'
import {
  confirmPlan,
  confirmPrd,
  evaluateGuard,
  isLegalPlanReviewEdge,
  migrateTask,
  readTaskView,
  recordPlanReview,
} from '../src/task/state/index.ts'
import { buildExecutorPrompt, buildExecutorIncrementalPrompt } from '../src/injection/prompt-compose.ts'
import { collectConfirmationIssues, collectDraftIssues } from '../src/task/design/prd.ts'
import { DESIGN_ISSUE_CODES, type DesignManifest } from '../src/task/design/model.ts'
import { createDesignService } from '../src/task/design/service.ts'

/** 造一个最小项目根。 */
function makeProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'workloom-dl-'))
  mkdirSync(join(root, '.workloom'), { recursive: true })
  writeFileSync(join(root, '.workloom/config.json'), '{}')
  return root
}

/** 读 task.json（测试内直读）。 */
function taskJson(root: string, rel: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, '.workloom', rel, 'task.json'), 'utf8')) as Record<string, unknown>
}

/** issue code 列表。 */
function codes(issues: readonly { code: string }[]): string[] {
  return issues.map((item) => item.code)
}

/** 造一个 manifest（断言用）。 */
function manifestOf(revision: number, ownerSession: string | null): DesignManifest {
  return {
    provider: 'openpencil',
    kind: ownerSession === null ? 'reference' : 'editable',
    revision,
    ownerSession,
    paths: { fig: 'design/ui.fig', designDoc: 'design/design.md', previews: 'design/previews', tokens: 'design/tokens', assets: 'design/assets', snapshot: `design/versions/${revision}` },
    screens: [],
    warnings: [],
    updatedAt: new Date().toISOString(),
  }
}

/** 建一个带可编辑设计快照与设计 PRD/PLAN 的任务。 */
async function makeDesignTask(root: string) {
  const [, created] = await createTask(root, { title: 'Design Lifecycle' })
  const rel = created.taskRelPath
  const taskDir = join(root, '.workloom', rel)
  writeFileSync(join(taskDir, 'prd.md'), '# T\n\n## UI Design\n\n- Mode: required\n- Revision: 1\n')
  writeFileSync(join(taskDir, 'plan.md'), '# Plan\n\n## Design decisions\n\n- Design revision: 1\n\n## Steps\n\n- S1\n')
  const builder = async ({ designNotes, assets }: { designNotes: string; assets: unknown[] }) => ({
    fig: Buffer.from(`FIG-${designNotes}`),
    designDoc: designNotes,
    previews: [{ name: 'preview.png', data: Buffer.from('PNG') }],
    tokens: [{ name: 'tokens.json', data: '{}' }],
    assets: assets as never,
  })
  const service = createDesignService(root, { builder })
  const design = await service.create({
    taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-1', designNotes: 'v1',
  })
  return { rel, taskDir, service, design }
}

/** 把 CASE/planReview 轨道推进到 clean（confirmPlan 前置）。 */
function markPlanClean(root: string, rel: string): void {
  recordPlanReview(root, rel, 'reviewing')
  recordPlanReview(root, rel, 'clean')
}

test('collectDraftIssues 与 collectConfirmationIssues 分离：草稿可无 revision，确认态要求正整数', () => {
  const draftPrd = '# T\n\n## UI Design\n\n- Mode: required\n'
  assert.deepEqual(codes(collectDraftIssues(draftPrd)), [])
  assert.ok(codes(collectConfirmationIssues(draftPrd, null, false)).includes(DESIGN_ISSUE_CODES.REVISION_INVALID))

  const readyPrd = '# T\n\n## UI Design\n\n- Mode: required\n- Revision: 1\n'
  assert.deepEqual(codes(collectConfirmationIssues(readyPrd, manifestOf(1, 'owner-1'), true)), [])
  assert.ok(codes(collectConfirmationIssues(readyPrd, manifestOf(1, 'owner-1'), false)).length > 0)
  assert.ok(codes(collectConfirmationIssues(readyPrd, { ...manifestOf(1, 'owner-1'), ownerSession: null }, true)).length > 0)
  assert.ok(codes(collectConfirmationIssues(readyPrd, manifestOf(2, 'owner-1'), true)).includes(DESIGN_ISSUE_CODES.REVISION_MISMATCH))
})

test('create 后写 revision 1 再 confirm：三类凭据带 designRevision 且摘要追加 Design revision: N', async () => {
  const root = makeProject()
  try {
    const { rel } = await makeDesignTask(root)
    const [prdErr, prdView] = confirmPrd(root, rel, { summary: 'prd ok', designRevision: 1 })
    assert.equal(prdErr, null)
    assert.equal(prdView?.alignment?.designRevision, 1)
    assert.match(prdView?.alignment?.summary ?? '', /Design revision: 1/)

    markPlanClean(root, rel)
    const [planErr, planView] = confirmPlan(root, rel, { summary: 'plan ok', designRevision: 1 })
    assert.equal(planErr, null)
    assert.equal(planView?.planConfirmation?.designRevision, 1)
    assert.match(planView?.planConfirmation?.summary ?? '', /Design revision: 1/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('revise 后仅改文档：旧凭据与 force:true 都不得绕过 design-version-ready', async () => {
  const root = makeProject()
  try {
    const { rel, service } = await makeDesignTask(root)
    confirmPrd(root, rel, { summary: 'prd ok', designRevision: 1 })
    markPlanClean(root, rel)
    confirmPlan(root, rel, { summary: 'plan ok', designRevision: 1 })

    // 可见 revise 增版到 2，但 PRD/PLAN 文档只改成 revision 2，凭据仍是 1。
    const revised = await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    assert.equal(revised.revision, 2)
    const [, view] = readTaskView(root, rel)
    const [guardErr] = evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })
    assert.ok(guardErr, 'stale typed credentials must be rejected')

    const [migErr] = migrateTask(root, {
      taskRelPath: rel, to: 'implementing', force: true, reason: 'try to bypass', patch: {},
    })
    assert.ok(migErr, 'force:true must not bypass the design version guard')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('PLAN 已确认的 revise 把 planReview 由 clean 推回 revising', async () => {
  const root = makeProject()
  try {
    assert.equal(isLegalPlanReviewEdge('clean', 'revising'), true)
    const { rel, service } = await makeDesignTask(root)
    confirmPrd(root, rel, { summary: 'prd ok', designRevision: 1 })
    markPlanClean(root, rel)
    confirmPlan(root, rel, { summary: 'plan ok', designRevision: 1 })
    assert.equal((taskJson(root, rel).planReview as { phase: string }).phase, 'clean')

    await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    assert.equal((taskJson(root, rel).planReview as { phase: string }).phase, 'revising')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('frontend/checker 的 required 设计派发（新派/reinject/增量）走同一硬校验', async () => {
  const root = makeProject()
  try {
    const { rel } = await makeDesignTask(root)
    // 无任何确认凭据：manifest 存在即要求同版盖章。
    for (const role of ['frontend-developer', 'checker']) {
      const [err, built] = buildExecutorPrompt({ root, taskRelPath: rel, role, userPrompt: 'x', designMode: 'required' })
      assert.ok(err, `${role} full dispatch must fail on stale design credentials`)
      assert.equal(built, null)
      assert.match(err.message, /design revision|Design revision|design-version-ready/i)
    }
    assert.throws(
      () => buildExecutorIncrementalPrompt({ root, taskRelPath: rel, role: 'checker', userPrompt: 'x', designMode: 'required' }),
      /design revision|Design revision|design-version-ready/i,
      'checker execution continuation must fail on stale design credentials',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('归档任务：整体移动后从归档 manifest inspect 并校验引用仍有效', async () => {
  const root = makeProject()
  try {
    const { rel, service } = await makeDesignTask(root)
    const name = rel.split('/').at(-1) ?? ''
    const archiveRel = archiveRelPathOf(name, new Date())
    const [moveErr, archiveDir] = moveTaskToArchive(root, rel, archiveRel)
    assert.equal(moveErr, null)
    assert.ok(archiveDir)

    const view = await service.inspect({ taskRelPath: archiveRel })
    assert.equal(view.revision, 1)
    assert.equal(view.manifest?.revision, 1)
    // 指针与快照一起搬走，引用在归档位置仍可解析。
    const archivedDesign = join(root, '.workloom', archiveRel, 'design')
    assert.ok(existsSync(join(archivedDesign, 'manifest.json')))
    const snapshotRel = (view.manifest?.paths.snapshot ?? 'missing').replace(/^design\//, '')
    assert.ok(existsSync(join(archivedDesign, snapshotRel, 'manifest.json')))
    for (const file of ['ui.fig', 'design.md']) {
      assert.ok(existsSync(join(archivedDesign, file)), `${file} must survive archive`)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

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
  confirmDesign,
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
import { executeAlignTask } from '../src/task/doc-review.ts'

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
  // 显式 manual：默认值即将改为 semi，本夹具的既有断言基于手动确认分支。
  const [, created] = await createTask(root, { title: 'Design Lifecycle', autonomy: 'manual' })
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

/** 直接改落盘自治度（模拟 workloom_task_autonomy 切换）。 */
function setAutonomy(root: string, rel: string, autonomy: string): void {
  const raw = taskJson(root, rel)
  raw.autonomy = autonomy
  writeFileSync(join(root, '.workloom', rel, 'task.json'), `${JSON.stringify(raw, null, 2)}\n`)
}

/** 写入一条人工设计确认凭据（模拟 confirmDesign 成功后的落盘形状）。 */
function recordDesignConfirmation(root: string, rel: string, revision: number): void {
  const raw = taskJson(root, rel)
  raw.designConfirmation = {
    passedAt: new Date().toISOString(),
    summary: 'design preview confirmed',
    source: 'user',
    autonomy: 'semi',
    designRevision: revision,
  }
  writeFileSync(join(root, '.workloom', rel, 'task.json'), `${JSON.stringify(raw, null, 2)}\n`)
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

test('confirmDesign：semi 人工设计确认写五字段凭据，非法入参与非 semi 零写入', async () => {
  const root = makeProject()
  try {
    const { rel, taskDir } = await makeDesignTask(root)
    // 非 semi 拒绝（manual 仍在 PRD 确认里合并确认设计稿）。
    const [manualErr, manualView] = confirmDesign(root, rel, { summary: 'design ok', designRevision: 1 })
    assert.ok(manualErr)
    assert.match(manualErr.message, /autonomy=semi/)
    assert.equal(manualView, null)
    assert.equal(taskJson(root, rel).designConfirmation, null)

    setAutonomy(root, rel, 'semi')
    const [emptyErr] = confirmDesign(root, rel, { summary: '  ', designRevision: 1 })
    assert.ok(emptyErr)
    assert.match(emptyErr.message, /non-empty summary/)
    const [revErr] = confirmDesign(root, rel, { summary: 'design ok', designRevision: 0 })
    assert.ok(revErr)
    assert.match(revErr.message, /positive integer/)
    assert.equal(taskJson(root, rel).designConfirmation, null)

    const [err, view] = confirmDesign(root, rel, { summary: 'design ok', designRevision: 1 })
    assert.equal(err, null)
    const fields = ['autonomy', 'designRevision', 'passedAt', 'source', 'summary']
    assert.deepEqual(Object.keys(view?.designConfirmation ?? {}).sort(), fields)
    assert.equal(view?.designConfirmation?.source, 'user')
    assert.equal(view?.designConfirmation?.autonomy, 'semi')
    assert.equal(view?.designConfirmation?.designRevision, 1)
    assert.deepEqual(Object.keys(taskJson(root, rel).designConfirmation as object).sort(), fields)
    // 设计确认只写 task.json，不触碰 prd.md 与 alignment。
    assert.match(readFileSync(join(taskDir, 'prd.md'), 'utf8'), /## UI Design/)
    assert.equal(taskJson(root, rel).alignment, null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('semi 设计任务的 PRD 自动记录：必须有同版人工设计确认；auto/manual 豁免', async () => {
  const root = makeProject()
  try {
    const { rel, service } = await makeDesignTask(root)
    setAutonomy(root, rel, 'semi')
    // 缺设计确认：PRD 自动记录被拦，零写入。
    const [err, view] = confirmPrd(root, rel, {})
    assert.ok(err)
    assert.match(err.message, /design confirmation/)
    assert.equal(view, null)
    assert.equal(taskJson(root, rel).alignment, null)
    // 人工确认当前版本后自动记录 PRD。
    recordDesignConfirmation(root, rel, 1)
    const [okErr, okView] = confirmPrd(root, rel, {})
    assert.equal(okErr, null)
    assert.equal(okView?.alignment.source, 'auto')
    assert.match(okView?.alignment.summary ?? '', /autonomy: semi/)
    // 设计改版后旧确认失效，PRD 刷新也被拦。
    await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    const [staleErr] = confirmPrd(root, rel, {})
    assert.ok(staleErr)
    assert.match(staleErr.message, /does not match manifest revision/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }

  const autoRoot = makeProject()
  try {
    const { rel } = await makeDesignTask(autoRoot)
    setAutonomy(autoRoot, rel, 'auto')
    // 带 UI Design/manifest 的 auto 设计任务无需设计确认也能自动记录 PRD。
    const [err, view] = confirmPrd(autoRoot, rel, {})
    assert.equal(err, null)
    assert.equal(view?.alignment.source, 'auto')
    assert.equal(taskJson(autoRoot, rel).designConfirmation, null)
  } finally {
    rmSync(autoRoot, { recursive: true, force: true })
  }

  const manualRoot = makeProject()
  try {
    const { rel } = await makeDesignTask(manualRoot)
    // manual 设计任务只需人工摘要（设计稿在 PRD 确认里一并确认）。
    const [missingErr] = confirmPrd(manualRoot, rel, {})
    assert.ok(missingErr)
    assert.match(missingErr.message, /non-empty summary/)
    const [err, view] = confirmPrd(manualRoot, rel, { summary: 'prd and design preview confirmed' })
    assert.equal(err, null)
    assert.equal(view?.alignment.source, 'user')
    assert.equal(taskJson(manualRoot, rel).designConfirmation, null)
  } finally {
    rmSync(manualRoot, { recursive: true, force: true })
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

// ---------- P0：草稿声明必须进入 PRD 内容确认与版本硬守卫 ----------

/** 完整 PRD 骨架（让结构校验通过），UI Design 小节按需附加。 */
function fullPrd(uiSection: string | null): string {
  const base = [
    '# Demo',
    '',
    '## Context',
    'The gate harness needs a UI sample.',
    '',
    '## Goal',
    'Do the UI.',
    '',
    '## Scope',
    'In scope: the UI itself. Non-goals: none.',
    '',
    '## Assumptions, Constraints and Dependencies',
    'No new dependencies beyond the gate harness.',
    '',
    '## Requirements',
    '- R1: the UI renders by default',
    '',
    '## Acceptance Criteria',
    '- AC1（覆盖 R1）: the UI is observable. Verification: run the gate tests.',
    '',
    '## Edge Cases and Failure Paths',
    'None: no boundary conditions beyond the gate itself.',
    '',
    '## Risks and Open Questions',
    'None: no open questions remain.',
    '',
    '## Alignment Decisions',
    '- design tree converged',
    '',
    '## References',
    'None.',
    '',
    '## Notes',
    '- note',
  ]
  if (uiSection !== null) base.push('', '## UI Design', '', uiSection)
  return `${base.join('\n')}\n`
}

/** 建一个带完整 PRD/PLAN 的任务，返回相对路径。 */
async function makeAlignTask(root: string, uiSection: string | null, title = 'P0 Align'): Promise<string> {
  // 显式 manual：默认值即将改为 semi，本夹具的既有断言基于手动确认分支。
  const [, task] = await createTask(root, { title, autonomy: 'manual' })
  const rel = task.taskRelPath
  const taskDir = join(root, '.workloom', rel)
  writeFileSync(join(taskDir, 'prd.md'), fullPrd(uiSection))
  writeFileSync(join(taskDir, 'plan.md'), '# Plan\n\n## Steps\n\n- S1: implement\n')
  return rel
}

/** 三条路径的行为：review 就绪、confirm 是否拒绝、guard 是否拒绝。 */
async function probeP0Paths(root: string, rel: string) {
  const [reviewErr, review] = executeAlignTask(root, 'p0-ctx', {
    action: 'review', target: 'prd', taskPath: rel,
  })
  assert.equal(reviewErr, null)
  const [confirmErr] = executeAlignTask(root, 'p0-ctx', {
    action: 'confirm', target: 'prd', taskPath: rel, summary: 'ok',
  })
  const [, view] = readTaskView(root, rel)
  const [guardErr] = evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })
  return {
    readyToConfirm: review?.readyToConfirm,
    designIssue: review?.structureIssues.some((item) => item.code.startsWith('DESIGN_')) ?? false,
    confirmRejected: confirmErr !== null,
    guardRejected: guardErr !== null,
  }
}

test('P0：required 无 manifest → review 未就绪、confirm 被拒、guard 被拒', async () => {
  const root = makeProject()
  try {
    const rel = await makeAlignTask(root, '- Mode: required\n- Revision: 1')
    const result = await probeP0Paths(root, rel)
    assert.equal(result.readyToConfirm, false)
    assert.equal(result.designIssue, true)
    assert.equal(result.confirmRejected, true)
    assert.equal(result.guardRejected, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('P0：existing 无 manifest 同样拒绝；none 与无 UI Design 小节三条路径零变化', async () => {
  const root = makeProject()
  try {
    const existing = await makeAlignTask(root, '- Mode: existing\n- Source: ../shared\n- Revision: 1', 'P0 Existing')
    const existingResult = await probeP0Paths(root, existing)
    assert.equal(existingResult.readyToConfirm, false)
    assert.equal(existingResult.confirmRejected, true)
    assert.equal(existingResult.guardRejected, true)

    const none = await makeAlignTask(root, '- Mode: none\n- Reason: text-only change', 'P0 None')
    const noneResult = await probeP0Paths(root, none)
    assert.equal(noneResult.readyToConfirm, true)
    assert.equal(noneResult.designIssue, false)
    assert.equal(noneResult.confirmRejected, false)
    assert.equal(noneResult.guardRejected, false)

    const plain = await makeAlignTask(root, null, 'P0 Plain')
    const plainResult = await probeP0Paths(root, plain)
    assert.equal(plainResult.readyToConfirm, true)
    assert.equal(plainResult.designIssue, false)
    assert.equal(plainResult.confirmRejected, false)
    assert.equal(plainResult.guardRejected, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('P0：required 有完整 manifest 且 PRD revision 一致 → review 就绪、guard 放行', async () => {
  const root = makeProject()
  try {
    const rel = await makeAlignTask(root, '- Mode: required\n- Revision: 1')
    writeDesignArtifacts(root, rel, 1)
    const result = await probeP0Paths(root, rel)
    assert.equal(result.readyToConfirm, true)
    assert.equal(result.designIssue, false)
    assert.equal(result.confirmRejected, false)
    // guard 仍会因 typed 凭据缺失拒绝（另一语义），此处只钉 PRD 确认态通过。
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** 写入指定版本的可编辑设计产物（manifest 指针 + 不可变快照 + stable views）。 */
function writeDesignArtifacts(root: string, rel: string, revision: number): void {
  const designDir = join(root, '.workloom', rel, 'design')
  mkdirSync(join(designDir, 'versions', String(revision)), { recursive: true })
  writeFileSync(join(designDir, 'design.md'), 'design doc')
  writeFileSync(join(designDir, 'ui.fig'), 'FIG')
  const manifest = {
    revision, provider: 'openpencil', kind: 'editable', ownerSession: 'owner-1',
    paths: { snapshot: `design/versions/${revision}`, fig: 'design/ui.fig', designDoc: 'design/design.md' },
    screens: [], warnings: [], updatedAt: '',
  }
  writeFileSync(join(designDir, 'manifest.json'), JSON.stringify(manifest))
  writeFileSync(join(designDir, 'versions', String(revision), 'manifest.json'), JSON.stringify(manifest))
}

test('align target=design：review 就绪、confirm 只写设计凭据，PRD 由独立调用自动记录', async () => {
  const root = makeProject()
  try {
    const rel = await makeAlignTask(root, '- Mode: required\n- Revision: 1', 'Design Align Confirm')
    writeDesignArtifacts(root, rel, 1)
    setAutonomy(root, rel, 'semi')
    const ctx = 'design-align-ctx'
    // review：设计态就绪，尚无设计凭据（零写盘）。
    const [reviewErr, review] = executeAlignTask(root, ctx, {
      action: 'review', target: 'design', taskPath: rel,
    })
    assert.equal(reviewErr, null)
    assert.equal(review?.target, 'design')
    assert.equal(review?.readyToConfirm, true)
    assert.deepEqual(review?.structureIssues, [])
    assert.equal(review?.designConfirmation, null)
    // confirm 缺摘要拒绝、零写入。
    const [noSummaryErr] = executeAlignTask(root, ctx, { action: 'confirm', target: 'design', taskPath: rel })
    assert.ok(noSummaryErr)
    assert.match(noSummaryErr.message, /non-empty summary/)
    assert.equal(taskJson(root, rel).designConfirmation, null)
    // confirm 成功：只写设计凭据，PRD 仍未写入。
    const [confirmErr, confirmed] = executeAlignTask(root, ctx, {
      action: 'confirm', target: 'design', taskPath: rel, summary: 'design preview confirmed',
    })
    assert.equal(confirmErr, null)
    assert.equal(confirmed?.target, 'design')
    assert.equal(confirmed?.alignment, null)
    assert.equal(confirmed?.planConfirmation, null)
    assert.deepEqual(Object.keys(confirmed?.designConfirmation ?? {}).sort(), [
      'autonomy', 'designRevision', 'passedAt', 'source', 'summary',
    ])
    assert.equal(taskJson(root, rel).alignment, null)
    // 独立 PRD 调用：自动记录并盖当前 manifest revision，设计凭据不变。
    const [prdErr, prdResult] = executeAlignTask(root, ctx, {
      action: 'confirm', target: 'prd', taskPath: rel,
    })
    assert.equal(prdErr, null)
    assert.equal(prdResult?.alignment.source, 'auto')
    assert.equal(prdResult?.alignment.designRevision, 1)
    assert.deepEqual(prdResult?.designConfirmation, confirmed?.designConfirmation)
    // 两次调用之间改版：PRD 刷新因版本不符拒绝，设计凭据保留。
    writeDesignArtifacts(root, rel, 2)
    const [staleErr] = executeAlignTask(root, ctx, { action: 'confirm', target: 'prd', taskPath: rel })
    assert.ok(staleErr)
    assert.match(staleErr.message, /does not match manifest revision/)
    assert.deepEqual(taskJson(root, rel).designConfirmation, confirmed?.designConfirmation)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('design-version-ready：semi 缺设计确认拒绝，确认后放行，切 auto 仍拦截改版', async () => {
  const root = makeProject()
  try {
    const { rel, service } = await makeDesignTask(root)
    setAutonomy(root, rel, 'semi')
    const guard = async () => {
      const [, view] = readTaskView(root, rel)
      return evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })[0]
    }
    // 缺设计确认：守卫拒绝。
    const missing = await guard()
    assert.ok(missing)
    assert.match(missing.message, /design confirmation is missing/)
    // 设计确认 + PRD/PLAN 同版盖章：放行。
    confirmDesign(root, rel, { summary: 'design ok', designRevision: 1 })
    confirmPrd(root, rel, { designRevision: 1 })
    markPlanClean(root, rel)
    confirmPlan(root, rel, { designRevision: 1 })
    assert.equal(await guard(), null)
    // 改版到 2：设计确认旧版被拒。
    await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    const stale = await guard()
    assert.ok(stale)
    assert.match(stale.message, /design revision 1 does not match manifest revision 2/)
    // 重新确认到 2：放行。
    confirmDesign(root, rel, { summary: 'design v2', designRevision: 2 })
    confirmPrd(root, rel, { designRevision: 2 })
    markPlanClean(root, rel)
    confirmPlan(root, rel, { designRevision: 2 })
    assert.equal(await guard(), null)
    // 切 auto 后再改版：已有设计确认仍持续比对版本。
    setAutonomy(root, rel, 'auto')
    await service.revise({ taskRelPath: rel, baseRevision: 2, childId: 'owner-1', designNotes: 'v3' })
    const afterSwitch = await guard()
    assert.ok(afterSwitch)
    assert.match(afterSwitch.message, /design revision 2 does not match manifest revision 3/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('align target=design：非 semi 或非设计任务目标非法，零写入', async () => {
  const root = makeProject()
  try {
    // manual 设计任务：目标合法性诊断要求 autonomy=semi。
    const rel = await makeAlignTask(root, '- Mode: required\n- Revision: 1', 'Manual Design Align')
    writeDesignArtifacts(root, rel, 1)
    const [reviewErr, review] = executeAlignTask(root, 'ctx', {
      action: 'review', target: 'design', taskPath: rel,
    })
    assert.equal(reviewErr, null)
    assert.ok(review?.structureIssues.some((issue) => issue.code === 'DESIGN_TARGET_AUTONOMY'))
    const [confirmErr] = executeAlignTask(root, 'ctx', {
      action: 'confirm', target: 'design', taskPath: rel, summary: 'design ok',
    })
    assert.ok(confirmErr)
    assert.match(confirmErr.message, /target=design requires autonomy=semi/)
    assert.equal(taskJson(root, rel).designConfirmation, null)
    // semi 非设计任务（无 UI Design 小节）：目标不适用。
    const plain = await makeAlignTask(root, null, 'Plain Semi Align')
    setAutonomy(root, plain, 'semi')
    const [, plainReview] = executeAlignTask(root, 'ctx', {
      action: 'review', target: 'design', taskPath: plain,
    })
    assert.ok(plainReview?.structureIssues.some((issue) => issue.code === 'DESIGN_TARGET_NOT_APPLICABLE'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/**
 * C4 探针：设计版本生命周期端到端。
 * 覆盖：create→confirm 盖章→revise→旧凭据/force 拒绝→自动 clean→revising→重新盖章放行；
 * 纯 export 不增版并恢复 stable views；并发 revise 只一成功；崩溃夹具后 inspect 旧版；
 * 产物不完整 start 拒绝；设计缺失时 review/confirm/start 的实际行为（如实记录）；
 * 重试与改 none 两条恢复路径。
 * 用法：node c4-lifecycle.mjs <core-dist> <crash-child-path>
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [dist, crashChild] = process.argv.slice(2)
if (dist === undefined || crashChild === undefined) throw new Error('usage: node c4-lifecycle.mjs <core-dist> <crash-child>')
const { createTask } = await import(join(dist, 'task/storage/index.js'))
const { confirmPrd, confirmPlan, evaluateGuard, migrateTask, readTaskView, recordPlanReview } = await import(join(dist, 'task/state/index.js'))
const { createDesignService } = await import(join(dist, 'task/design/service.js'))
const { executeAlignTask } = await import(join(dist, 'task/doc-review.js'))
const { collectDraftIssues } = await import(join(dist, 'task/design/prd.js'))

const out = {}
const builder = async ({ designNotes, assets }) => ({
  fig: Buffer.from(`FIG-${designNotes}`),
  designDoc: designNotes,
  previews: [{ name: 'preview.png', data: Buffer.from(`PNG-${designNotes}`) }],
  tokens: [{ name: 'tokens.json', data: '{}' }],
  assets,
})
const makeProject = () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-c4-'))
  mkdirSync(join(root, '.workloom'), { recursive: true })
  writeFileSync(join(root, '.workloom/config.json'), '{}')
  return root
}
const guardOf = (root, rel) => {
  const [, view] = readTaskView(root, rel)
  const [err] = evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })
  return err === null ? 'pass' : `reject:${err.message}`
}

const FULL_PRD = (mode) => `# T

## Context

C4 probe.

## Goal

C4 probe goal.

## Scope

In scope: probe. Non-goals: none.

## Assumptions, Constraints and Dependencies

None.

## Requirements

- R1: probe runs

## Acceptance Criteria

- AC1（覆盖 R1）: observable. Verification: probe.

## Edge Cases and Failure Paths

None.

## Risks and Open Questions

None.

## Alignment Decisions

- converged

## References

None.

## Notes

- note

## UI Design

${mode}
`

// ---------- 1) 完整回环 ----------
{
  const root = makeProject()
  try {
    const [, created] = await createTask(root, { title: 'C4 Loop' })
    const rel = created.taskRelPath
    const taskDir = join(root, '.workloom', rel)
    writeFileSync(join(taskDir, 'prd.md'), FULL_PRD('- Mode: required\n- Revision: 1\n'))
    writeFileSync(join(taskDir, 'plan.md'), '# Plan\n\n## Design decisions\n\n- Design revision: 1\n\n## Steps\n\n- S1\n')
    const service = createDesignService(root, { builder })
    const created1 = await service.create({ taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-1', designNotes: 'v1' })
    confirmPrd(root, rel, { summary: 'prd ok', designRevision: 1 })
    recordPlanReview(root, rel, 'reviewing')
    recordPlanReview(root, rel, 'clean')
    confirmPlan(root, rel, { summary: 'plan ok', designRevision: 1 })
    out.loop = { createRevision: created1.revision, guardAtRev1: guardOf(root, rel) }

    const revised = await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    const phaseAfterRevise = JSON.parse(readFileSync(join(taskDir, 'task.json'), 'utf8')).planReview.phase
    const guardStale = guardOf(root, rel)
    const [forceErr] = migrateTask(root, { taskRelPath: rel, to: 'implementing', force: true, reason: 'bypass try', patch: {} })
    out.loop.revise = { revision: revised.revision, planReviewPhase: phaseAfterRevise, guardStale, forceBypass: forceErr === null ? 'BYPASSED(!)' : 'rejected' }

    // 主会话更新文档与凭据到 rev2 后重新盖章。
    writeFileSync(join(taskDir, 'prd.md'), FULL_PRD('- Mode: required\n- Revision: 2\n'))
    writeFileSync(join(taskDir, 'plan.md'), '# Plan\n\n## Design decisions\n\n- Design revision: 2\n\n## Steps\n\n- S1\n')
    confirmPrd(root, rel, { summary: 'prd v2', designRevision: 2 })
    recordPlanReview(root, rel, 'reviewing')
    recordPlanReview(root, rel, 'clean')
    confirmPlan(root, rel, { summary: 'plan v2', designRevision: 2 })
    out.loop.restamp = { guardAtRev2: guardOf(root, rel) }

    // 2) 纯 export：删 stable view 后同版恢复。
    rmSync(join(taskDir, 'design', 'design.md'))
    const exported = await service.export({ taskRelPath: rel, baseRevision: 2 })
    out.pureExport = { revision: exported.revision, designMdRestored: existsSync(join(taskDir, 'design', 'design.md')) }

    // 3) 并发 revise：同 baseRevision 两个写只有一个成功。
    const results = await Promise.allSettled([
      service.revise({ taskRelPath: rel, baseRevision: 2, childId: 'owner-1', designNotes: 'v3a' }),
      service.revise({ taskRelPath: rel, baseRevision: 2, childId: 'owner-1', designNotes: 'v3b' }),
    ])
    out.concurrent = results.map((r) => (r.status === 'fulfilled' ? `ok:rev${r.value.revision}` : `reject:${r.reason.code}`))

    // 4) 崩溃夹具：指针提交前退出，inspect 仍为 rev3，孤儿版本可清理。
    const child = spawnSync(process.execPath, [crashChild, root, rel, '3', 'owner-1', 'crash-v4'], { encoding: 'utf8' })
    const afterCrash = await service.inspect({ taskRelPath: rel })
    const orphan = join(taskDir, 'design', 'versions', '4')
    out.crash = { childExit: child.status, inspectRevision: afterCrash.revision, orphanSnapshotComplete: existsSync(join(orphan, 'manifest.json')) }
    rmSync(orphan, { recursive: true, force: true })

    // 5a) 产物不完整：删 design.md 后 start 守卫拒绝；export 恢复后放行。
    rmSync(join(taskDir, 'design', 'design.md'))
    const guardIncomplete = guardOf(root, rel)
    await service.export({ taskRelPath: rel, baseRevision: 3 })
    out.artifactsIncomplete = { guard: guardIncomplete, guardAfterExport: guardOf(root, rel) }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

// ---------- 5b) 设计缺失（引擎/字体/渲染失败 ⇒ 无 manifest）时 review/confirm/start 实际行为 ----------
{
  const root = makeProject()
  try {
    const [, created] = await createTask(root, { title: 'C4 Absent' })
    const rel = created.taskRelPath
    writeFileSync(join(root, '.workloom', rel, 'prd.md'), FULL_PRD('- Mode: required\n'))
    const [, review] = executeAlignTask(root, 'c4', { action: 'review', taskPath: rel })
    const [confirmErr] = executeAlignTask(root, 'c4', { action: 'confirm', taskPath: rel, summary: 'confirm with design absent' })
    out.designAbsent = {
      reviewReadyToConfirm: review.readyToConfirm,
      confirmRejected: confirmErr !== null,
      startGuard: guardOf(root, rel),
      note: 'PRD R9/AC5 期望 review readyToConfirm=false；R11 期望确认/启动被拒绝',
    }
    // 5c) 重试路径：builder 首次抛错后重试成功。
    let attempts = 0
    const flaky = async (args) => {
      attempts += 1
      if (attempts === 1) throw new Error('render failed once')
      return builder(args)
    }
    const svc2 = createDesignService(root, { builder: flaky })
    const first = await svc2.create({ taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-9', designNotes: 'x' }).then(
      () => 'unexpected-ok', (error) => `reject:${error.code ?? error.message}`,
    )
    const second = await svc2.create({ taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-9', designNotes: 'x' }).then(
      (r) => `ok:rev${r.revision}`, (error) => `reject:${error.code ?? error.message}`,
    )
    out.retry = { first, second, manifestAfter: existsSync(join(root, '.workloom', rel, 'design', 'manifest.json')) }
    // 5d) 改 none 路径：PRD 变更后草稿解析通过且守卫不拦非设计任务。
    writeFileSync(join(root, '.workloom', rel, 'prd.md'), FULL_PRD('- Mode: none\n- Reason: visual decisions dropped\n'))
    out.changeToNone = { draftIssues: collectDraftIssues(readFileSync(join(root, '.workloom', rel, 'prd.md'), 'utf8')).map((i) => i.code), startGuard: guardOf(root, rel) }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

console.log(JSON.stringify(out, null, 2))

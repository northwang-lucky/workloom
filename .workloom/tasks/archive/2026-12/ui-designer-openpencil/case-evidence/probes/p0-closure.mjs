/**
 * P0 关闭复核探针（修复 commit 3941a0e 后）：
 * 1) required 无 manifest → review readyToConfirm=false、confirm 拒绝、guard 拒绝
 * 2) existing 无 manifest → 同上
 * 3) required 有完整 manifest 且版本一致 → review 就绪、confirm 通过、guard 放行
 * 4) none / 无 UI Design 小节 → 三条路径零变化（放行）
 * 5) required 有 manifest 但凭据版本落后 → guard 拒绝（回归）
 * 用法：node p0-closure.mjs <core-dist>
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dist = process.argv[2]
if (dist === undefined) throw new Error('usage: node p0-closure.mjs <core-dist>')
const { createTask } = await import(join(dist, 'task/storage/index.js'))
const { confirmPrd, confirmPlan, evaluateGuard, readTaskView, recordPlanReview } = await import(join(dist, 'task/state/index.js'))
const { executeAlignTask } = await import(join(dist, 'task/doc-review.js'))
const { createDesignService } = await import(join(dist, 'task/design/service.js'))

const builder = async ({ designNotes, assets }) => ({
  fig: Buffer.from(`FIG-${designNotes}`),
  designDoc: designNotes,
  previews: [{ name: 'preview.png', data: Buffer.from('PNG') }],
  tokens: [{ name: 'tokens.json', data: '{}' }],
  assets,
})

const SKELETON = (section) => `# T

## Context

P0 closure probe.

## Goal

Probe goal.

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
${section}
`

const out = {}
const makeRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-p0c-'))
  mkdirSync(join(root, '.workloom'), { recursive: true })
  writeFileSync(join(root, '.workloom/config.json'), '{}')
  return root
}
const probeTask = async (root, section) => {
  const [, created] = await createTask(root, { title: 'P0 Closure' })
  const rel = created.taskRelPath
  writeFileSync(join(root, '.workloom', rel, 'prd.md'), SKELETON(section))
  return rel
}
const paths = (root, rel) => {
  const [, review] = executeAlignTask(root, 'p0', { action: 'review', taskPath: rel })
  const [confirmErr] = executeAlignTask(root, 'p0', { action: 'confirm', taskPath: rel, summary: 'p0 probe confirm' })
  const [, view] = readTaskView(root, rel)
  const [guardErr] = evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })
  return {
    readyToConfirm: review.readyToConfirm,
    blockers: review.confirmBlockers,
    confirmRejected: confirmErr !== null,
    guard: guardErr === null ? 'pass' : `reject:${guardErr.message}`,
  }
}

// 1) required 无 manifest
{
  const root = makeRoot()
  try {
    const rel = await probeTask(root, '## UI Design\n\n- Mode: required\n')
    out.requiredNoManifest = paths(root, rel)
  } finally { rmSync(root, { recursive: true, force: true }) }
}
// 2) existing 无 manifest
{
  const root = makeRoot()
  try {
    const rel = await probeTask(root, '## UI Design\n\n- Mode: existing\n- Source: design/ui.fig\n')
    out.existingNoManifest = paths(root, rel)
  } finally { rmSync(root, { recursive: true, force: true }) }
}
// 3) required 有完整 manifest 且版本一致
{
  const root = makeRoot()
  try {
    const rel = await probeTask(root, '## UI Design\n\n- Mode: required\n- Revision: 1\n')
    writeFileSync(join(root, '.workloom', rel, 'plan.md'), '# Plan\n\n## Design decisions\n\n- Design revision: 1\n\n## Steps\n\n- S1\n')
    const service = createDesignService(root, { builder })
    await service.create({ taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-1', designNotes: 'v1' })
    const result = paths(root, rel)
    // confirm 走 align 路径会盖章；补盖 PLAN 后看 guard。
    confirmPrd(root, rel, { summary: 'prd ok', designRevision: 1 })
    recordPlanReview(root, rel, 'reviewing')
    recordPlanReview(root, rel, 'clean')
    confirmPlan(root, rel, { summary: 'plan ok', designRevision: 1 })
    const [, view] = readTaskView(root, rel)
    const [guardErr] = evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })
    out.requiredConsistent = { ...result, guardAfterStamp: guardErr === null ? 'pass' : `reject:${guardErr.message}` }
  } finally { rmSync(root, { recursive: true, force: true }) }
}
// 4) none
{
  const root = makeRoot()
  try {
    const rel = await probeTask(root, '## UI Design\n\n- Mode: none\n- Reason: copy-only change\n')
    out.noneMode = paths(root, rel)
  } finally { rmSync(root, { recursive: true, force: true }) }
}
// 5) 无 UI Design 小节
{
  const root = makeRoot()
  try {
    const rel = await probeTask(root, '')
    out.noSection = paths(root, rel)
  } finally { rmSync(root, { recursive: true, force: true }) }
}
// 6) required 有 manifest 但凭据落后（回归）
{
  const root = makeRoot()
  try {
    const rel = await probeTask(root, '## UI Design\n\n- Mode: required\n- Revision: 2\n')
    const service = createDesignService(root, { builder })
    await service.create({ taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-1', designNotes: 'v1' })
    await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })
    confirmPrd(root, rel, { summary: 'stale', designRevision: 1 })
    const [, view] = readTaskView(root, rel)
    const [guardErr] = evaluateGuard('design-version-ready', view, { root, taskRelPath: rel })
    out.staleCredential = { guard: guardErr === null ? 'pass' : `reject:${guardErr.message}` }
  } finally { rmSync(root, { recursive: true, force: true }) }
}

console.log(JSON.stringify(out, null, 2))

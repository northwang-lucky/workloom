/**
 * AC5 实证探针：required 设计任务在缺少 manifest（设计缺失）时，
 * workloom_task_align(action=review) 是否返回 readyToConfirm: false。
 * 期望（PRD R9/AC5）：设计缺失 → readyToConfirm false 且带具体原因。
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIST = process.argv[2]
if (DIST === undefined) throw new Error('usage: node ac5-review-readiness.mjs <core-dist-dir>')
const { createTask } = await import(join(DIST, 'task/storage/index.js'))
const { executeAlignTask } = await import(join(DIST, 'task/doc-review.js'))

// 完整骨架 PRD（能通过 inspectPrdStructure），但 UI Design 声明 required 且无 Revision、无 manifest。
const FULL_PRD = `# T

## Context

Probe context.

## Goal

Probe goal.

## Scope

In scope: probe. Non-goals: none.

## Assumptions, Constraints and Dependencies

None.

## Requirements

- R1: the probe runs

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

- Mode: required
`

const root = mkdtempSync(join(tmpdir(), 'workloom-ac5-probe-'))
try {
  mkdirSync(join(root, '.workloom'), { recursive: true })
  writeFileSync(join(root, '.workloom/config.json'), '{}')
  const [createErr, created] = await createTask(root, { title: 'AC5 Probe' })
  if (createErr !== null) throw createErr
  const rel = created.taskRelPath
  writeFileSync(join(root, '.workloom', rel, 'prd.md'), FULL_PRD)

  const [reviewErr, review] = executeAlignTask(root, 'probe', { action: 'review', taskPath: rel })
  if (reviewErr !== null) throw reviewErr
  console.log(JSON.stringify({
    scenario: 'required design declared, manifest missing (design absent)',
    readyToConfirm: review.readyToConfirm,
    structureIssues: review.structureIssues,
  }, null, 2))

  // 追加：confirm 与 start 是否同样放行（PRD R11 要求设计缺失阻止确认与启动）。
  const { confirmPrd } = await import(join(DIST, 'task/state/index.js'))
  const [confirmErr] = confirmPrd(root, rel, { summary: 'probe confirm' })
  console.log(JSON.stringify({ scenario: 'confirm with design absent', rejected: confirmErr !== null, error: confirmErr?.message ?? null }, null, 2))
} finally {
  rmSync(root, { recursive: true, force: true })
}

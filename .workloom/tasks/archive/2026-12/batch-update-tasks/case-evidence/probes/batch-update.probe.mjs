/**
 * 批量修改端到端探针：经 core dist 加载，验证活跃指针不变、批量结果顺序、
 * 归档别名路径零写入。临时目录用完即删。
 */
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  executeBatchUpdateTasks,
  executeCreateTask,
  resolveActiveTask,
} from '/Users/bytedance/Documents/workbench/github/workloom/.workloom/.runtime/worktrees/12-09-batch-update-tasks/packages/core/dist/index.js'

const root = mkdtempSync(join(tmpdir(), 'workloom-batch-update-probe-'))
const contextKey = 'probe-session'

try {
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.json'),
    JSON.stringify({ packages: { main: { path: '.', setup: [] } } }),
  )
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )

  // 建两个任务并建立会话活跃指针（create 绑定指针）。
  const [errA, createdA] = await executeCreateTask(root, contextKey, {
    title: 'Probe Alpha',
    package: 'main',
  })
  assert.equal(errA, null)
  const [errB, createdB] = await executeCreateTask(root, contextKey, {
    title: 'Probe Beta',
    package: 'main',
  })
  assert.equal(errB, null)
  const relA = createdA.taskRelPath
  const relB = createdB.taskRelPath

  const [ptrErrBefore, before] = resolveActiveTask(root, contextKey)
  assert.equal(ptrErrBefore, null)
  assert.ok(before, 'expected an active pointer before batch update')

  // 批量修改两个任务的资料字段。
  const [updErr, result] = await executeBatchUpdateTasks(root, {
    updates: [
      { taskPath: relA, title: 'Alpha renamed', priority: 'P1' },
      { taskPath: relB, assignee: 'probe-owner', notes: 'probe notes' },
    ],
  })
  assert.equal(updErr, null)
  assert.equal(result.updated.length, 2)
  assert.equal(result.updated[0].taskRelPath, relA)
  assert.equal(result.updated[1].taskRelPath, relB)
  assert.equal(result.failures.length, 0)
  assert.equal(result.updated[0].task.title, 'Alpha renamed')
  assert.equal(result.updated[0].task.priority, 'P1')
  assert.equal(result.updated[1].task.assignee, 'probe-owner')
  console.log('RESULTS_OK')

  const [ptrErrAfter, after] = resolveActiveTask(root, contextKey)
  assert.equal(ptrErrAfter, null)
  assert.deepEqual(after, before, 'session pointer must be unchanged')
  console.log('POINTER_UNCHANGED')

  // 声明字段之外的原值保留（description 未传，必须原样）。
  const recordA = JSON.parse(
    readFileSync(join(root, '.workloom', relA, 'task.json'), 'utf8'),
  )
  assert.equal(recordA.title, 'Alpha renamed')
  assert.equal(recordA.priority, 'P1')
  assert.equal(recordA.status, 'planning')

  // 归档别名路径：整批拒绝且文件字节不变。
  const relArchive = 'tasks/archive/2026-12/gamma'
  const archiveDir = join(root, '.workloom', relArchive)
  mkdirSync(archiveDir, { recursive: true })
  const archiveRecord = {
    title: 'Gamma',
    status: 'completed',
    priority: 'P2',
    stage: 'archived',
    hooks: { after_create: [], after_start: [], after_finish: [], after_archive: [] },
  }
  writeFileSync(join(archiveDir, 'task.json'), `${JSON.stringify(archiveRecord, null, 2)}\n`)
  const beforeText = readFileSync(join(archiveDir, 'task.json'), 'utf8')

  const [aliasErr] = await executeBatchUpdateTasks(root, {
    updates: [{ taskPath: `./${relArchive}`, title: 'should not apply' }],
  })
  assert.ok(aliasErr, 'archived alias path must be rejected')
  assert.match(aliasErr.message, /updates\[0\]/)
  const afterText = readFileSync(join(archiveDir, 'task.json'), 'utf8')
  assert.equal(afterText, beforeText, 'archived task.json must be byte-identical')
  console.log('ALIAS_REJECTED_ZERO_WRITE')

  console.log('PROBE_EXIT=0')
} finally {
  rmSync(root, { recursive: true, force: true })
}

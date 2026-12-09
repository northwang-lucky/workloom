/**
 * C6 活跃指针探针：临时 workloom 根下先单任务创建建立会话活跃指针，
 * 再批量创建两个顶层任务，断言指针文件字节不变、resolveActiveTask 前后一致。
 * 用法：node active-pointer.probe.mjs <worktree>
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const worktree = resolve(process.argv[2] ?? '.')
const core = await import(pathToFileURL(join(worktree, 'packages/core/dist/index.js')).href)

// 隔离 HOME：全局层配置不泄漏进探针（与 core 单测同口径）。
const isolatedHome = mkdtempSync(join(tmpdir(), 'wl-probe-home-'))
process.env.HOME = isolatedHome
process.env.TMPDIR = isolatedHome

const root = mkdtempSync(join(tmpdir(), 'wl-batch-ptr-'))
const pointerFile = join(root, '.workloom', '.runtime', 'sessions', 'dsh_probe.json')
try {
  const [initErr] = core.initWorkloom(root)
  assert.equal(initErr, null)
  writeFileSync(
    join(root, '.workloom', 'config.json'),
    JSON.stringify({ packages: { repo: { path: '.' } } }, null, 2),
  )
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )

  // 建立活跃指针：单任务顶层创建会在编排层写会话指针。
  const [createErr, created] = await core.executeCreateTask(root, 'dsh_probe', {
    title: 'probe-base',
    package: 'repo',
  })
  assert.equal(createErr, null)
  assert.ok(created)

  const beforeRaw = readFileSync(pointerFile, 'utf8')
  const [beforeErr, beforeTask] = core.resolveActiveTask(root, 'dsh_probe')
  assert.equal(beforeErr, null)
  assert.equal(beforeTask, created.taskRelPath)

  // 批量创建两个顶层任务。
  const [batchErr, batch] = await core.executeBatchCreateTasks(root, {
    tasks: [
      { title: 'probe-alpha', package: 'repo' },
      { title: 'probe-beta', package: 'repo' },
    ],
  })
  assert.equal(batchErr, null)
  assert.ok(batch)
  assert.equal(batch.results.length, 2)
  assert.equal(batch.failures.length, 0)

  const afterRaw = readFileSync(pointerFile, 'utf8')
  const [afterErr, afterTask] = core.resolveActiveTask(root, 'dsh_probe')
  assert.equal(afterErr, null)

  assert.equal(afterRaw, beforeRaw, 'pointer file bytes must be identical')
  assert.equal(afterTask, beforeTask, 'resolveActiveTask must be unchanged')
  for (const item of batch.results) {
    assert.notEqual(item.taskRelPath, beforeTask, 'new task must not steal the pointer')
    assert.ok(item.nextStepNote, 'each result carries nextStepNote')
  }
  console.log('POINTER_UNCHANGED')
  console.log('RESULTS_OK')
  console.log(`before=${beforeTask}`)
  console.log(`results=${batch.results.map((item) => item.taskRelPath).join(', ')}`)
} finally {
  rmSync(root, { recursive: true, force: true })
  rmSync(isolatedHome, { recursive: true, force: true })
}

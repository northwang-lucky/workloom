/**
 * 任务删除编排单测：路径白名单、未开始判定、批内冲突、父引用维护、指针清理与运行时回执。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { executeDeleteTask, executeBatchDeleteTasks } from '../src/task/delete.ts'
import { TaskStatus } from '../src/task/storage/index.ts'

// 测试隔离：重定向 HOME/TMPDIR，避免本机全局配置与上溯误命中。
const isolatedHome = mkdtempSync(join(tmpdir(), 'workloom-delete-home-'))
process.env.HOME = isolatedHome
process.env.TMPDIR = isolatedHome

/** 创建临时项目根：.workloom + 关闭 worktree + git 仓库（git 查询恒可用）。 */
function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'workloom-delete-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )
  runGit(root, ['init', '-q'])
  runGit(root, ['config', 'user.email', 't@example.com'])
  runGit(root, ['config', 'user.name', 't'])
  runGit(root, ['commit', '--allow-empty', '-q', '-m', 'init'])
  return root
}

function runGit(root, args) {
  return execFileSync('git', args, { cwd: root, stdio: 'pipe' })
}

/** 写入一个可直接读取的任务目录（字段对齐 createTask 落盘形状）。 */
function writeTask(root, taskRelPath, overrides = {}) {
  const name = taskRelPath.split('/').pop()
  const record = {
    id: name,
    name,
    title: name,
    description: '',
    status: TaskStatus.PLANNING,
    priority: 'P2',
    mode: 'standard',
    creator: '',
    assignee: '',
    package: null,
    branch: '',
    base_branch: '',
    createdAt: new Date().toISOString(),
    completedAt: null,
    parent: null,
    children: [],
    scope: '',
    commit: '',
    pr_url: '',
    worktree_path: '',
    relatedFiles: [],
    notes: '',
    meta: {},
    check: null,
    case: null,
    alignment: null,
    planConfirmation: null,
    designConfirmation: null,
    overrides: [],
    stage: 'planning',
    dispatches: [],
    hooks: { after_create: [], after_start: [], after_finish: [], after_archive: [] },
    ...overrides,
  }
  const dir = join(root, '.workloom', taskRelPath)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'task.json'), `${JSON.stringify(record, null, 2)}\n`)
  return record
}

function readTask(root, taskRelPath) {
  return JSON.parse(readFileSync(join(root, '.workloom', taskRelPath, 'task.json'), 'utf8'))
}

function writePointer(root, contextKey, taskRelPath) {
  const dir = join(root, '.workloom', '.runtime', 'sessions')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, `${contextKey}.json`),
    JSON.stringify({ current_task: taskRelPath, last_seen_at: new Date().toISOString() }),
  )
}

function pointerExists(root, contextKey) {
  return existsSync(join(root, '.workloom', '.runtime', 'sessions', `${contextKey}.json`))
}

test('单删：合法未开始任务目录消失，err 为 null', async () => {
  const root = makeRoot()
  const taskPath = 'tasks/12-01-alpha'
  writeTask(root, taskPath)
  const [err, result] = await executeDeleteTask(root, { taskPath })
  assert.equal(err, null)
  assert.deepEqual(result, { deleted: [{ index: 0, taskPath }], failures: [] })
  assert.equal(existsSync(join(root, '.workloom', taskPath)), false)
})

test('批量：空数组拒绝且零副作用', async () => {
  const root = makeRoot()
  const [err, result] = await executeBatchDeleteTasks(root, { taskPaths: [] })
  assert.ok(err)
  assert.match(err.message, /taskPaths must be a non-empty array/)
  assert.equal(result, null)
})

test('单删：缺失 taskPath 拒绝，错误带 taskPath 与 taskTool 前缀', async () => {
  const root = makeRoot()
  const [err, result] = await executeDeleteTask(root, { taskPath: '' })
  assert.ok(err)
  assert.match(err.message, /workloom task tool/)
  assert.match(err.message, /taskPath/)
  assert.equal(result, null)
})

test('路径白名单：越界、裸 ID、绝对路径、反斜杠、归档区全部拒绝', async () => {
  const root = makeRoot()
  const badPaths = [
    '../outside',
    '12-01-alpha',
    '/tasks/12-01-alpha',
    'tasks\\12-01-alpha',
    'tasks/../12-01-alpha',
    'tasks/./12-01-alpha',
    'tasks/archive/2026-12/old',
    'tasks/archive',
  ]
  for (const taskPath of badPaths) {
    const [err, result] = await executeDeleteTask(root, { taskPath })
    assert.ok(err, `expected rejection for ${taskPath}`)
    assert.equal(result, null)
  }
})

test('条件：in_progress / completed / 含子任务拒绝，目录保持存在', async () => {
  const root = makeRoot()
  const cases = [
    ['tasks/12-01-ip', { status: TaskStatus.IN_PROGRESS, stage: 'implementing' }],
    ['tasks/12-01-done', { status: TaskStatus.COMPLETED, stage: 'archived' }],
    ['tasks/12-01-parent', { children: ['tasks/12-01-parent/subtasks/12-01-child'] }],
  ]
  for (const [taskPath, overrides] of cases) {
    writeTask(root, taskPath, overrides)
    const [err, result] = await executeDeleteTask(root, { taskPath })
    assert.ok(err, `expected rejection for ${taskPath}`)
    assert.equal(result, null)
    assert.equal(existsSync(join(root, '.workloom', taskPath)), true)
  }
})

test('条件：status=planning 但 stage=implementing 拒绝', async () => {
  const root = makeRoot()
  const taskPath = 'tasks/12-01-mixed'
  writeTask(root, taskPath, { status: TaskStatus.PLANNING, stage: 'implementing' })
  const [err] = await executeDeleteTask(root, { taskPath })
  assert.ok(err)
  assert.match(err.message, /stage/)
  assert.equal(existsSync(join(root, '.workloom', taskPath)), true)
})

test('worktree：worktree_path 非空拒绝；branch-only 放行并保留分支', async () => {
  const root = makeRoot()
  const wtPath = 'tasks/12-01-wt'
  writeTask(root, wtPath, { worktree_path: '/tmp/whatever', branch: 'wt-branch' })
  let [err] = await executeDeleteTask(root, { taskPath: wtPath })
  assert.ok(err)
  assert.match(err.message, /worktree/i)
  assert.equal(existsSync(join(root, '.workloom', wtPath)), true)

  const branchOnly = 'tasks/12-01-branch'
  writeTask(root, branchOnly, { branch: 'plain-branch' })
  ;[err] = await executeDeleteTask(root, { taskPath: branchOnly })
  assert.equal(err, null)
  assert.equal(existsSync(join(root, '.workloom', branchOnly)), false)
})

test('worktree：git 注册的分支命中拒绝', async () => {
  const root = makeRoot()
  runGit(root, ['worktree', 'add', '-q', '-b', 'registered-branch', join(root, 'wt-linked')])
  const taskPath = 'tasks/12-01-linked'
  writeTask(root, taskPath, { branch: 'registered-branch' })
  const [err] = await executeDeleteTask(root, { taskPath })
  assert.ok(err)
  assert.match(err.message, /worktree/i)
  assert.equal(existsSync(join(root, '.workloom', taskPath)), true)
})

test('git 查询失败：非 git 目录 fail loud，目录保持存在', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workloom-delete-nogit-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )
  const taskPath = 'tasks/12-01-nogit'
  writeTask(root, taskPath)
  const [err, result] = await executeDeleteTask(root, { taskPath })
  assert.ok(err)
  assert.equal(result, null)
  assert.equal(existsSync(join(root, '.workloom', taskPath)), true)
})

test('父引用：父缺失或 children 未引用子路径时拒绝，子目录仍在', async () => {
  const root = makeRoot()
  const missingParent = 'tasks/12-01-orphan'
  writeTask(root, missingParent, { parent: 'tasks/12-01-nope' })
  const [err, result] = await executeDeleteTask(root, { taskPath: missingParent })
  assert.ok(err)
  assert.equal(result, null)
  assert.equal(existsSync(join(root, '.workloom', missingParent)), true)

  const parentPath = 'tasks/12-01-p'
  const childPath = 'tasks/12-01-p/subtasks/12-01-c'
  writeTask(root, parentPath, { children: [] })
  writeTask(root, childPath, { parent: parentPath })
  const [childErr] = await executeDeleteTask(root, { taskPath: childPath })
  assert.ok(childErr)
  assert.equal(existsSync(join(root, '.workloom', childPath)), true)
})

test('合法子任务：删除后父 children 移除路径', async () => {
  const root = makeRoot()
  const parentPath = 'tasks/12-01-p'
  const childPath = 'tasks/12-01-p/subtasks/12-01-c'
  writeTask(root, parentPath, { children: [childPath] })
  writeTask(root, childPath, { parent: parentPath })
  const [err, result] = await executeDeleteTask(root, { taskPath: childPath })
  assert.equal(err, null)
  assert.deepEqual(result, { deleted: [{ index: 0, taskPath: childPath }], failures: [] })
  assert.equal(existsSync(join(root, '.workloom', childPath)), false)
  assert.deepEqual(readTask(root, parentPath).children, [])
})

test('指针：删除成功清除所有指向该任务的指针，其他指针不变', async () => {
  const root = makeRoot()
  const taskPath = 'tasks/12-01-alpha'
  const otherPath = 'tasks/12-01-other'
  writeTask(root, taskPath)
  writeTask(root, otherPath)
  writePointer(root, 's1', taskPath)
  writePointer(root, 's2', taskPath)
  writePointer(root, 's3', otherPath)
  const [err] = await executeDeleteTask(root, { taskPath })
  assert.equal(err, null)
  assert.equal(pointerExists(root, 's1'), false)
  assert.equal(pointerExists(root, 's2'), false)
  assert.equal(pointerExists(root, 's3'), true)
})

test('批量：重复路径拒绝，零删除', async () => {
  const root = makeRoot()
  const taskPath = 'tasks/12-01-alpha'
  writeTask(root, taskPath)
  const [err, result] = await executeBatchDeleteTasks(root, { taskPaths: [taskPath, taskPath] })
  assert.ok(err)
  assert.match(err.message, /duplicate/)
  assert.equal(result, null)
  assert.equal(existsSync(join(root, '.workloom', taskPath)), true)
})

test('批量：批内父子冲突两种输入顺序都在写入前拒绝', async () => {
  for (const order of ['parent-first', 'child-first']) {
    const root = makeRoot()
    const parentPath = 'tasks/12-01-p'
    const childPath = 'tasks/12-01-p/subtasks/12-01-c'
    writeTask(root, parentPath, { children: [childPath] })
    writeTask(root, childPath, { parent: parentPath })
    const taskPaths = order === 'parent-first' ? [parentPath, childPath] : [childPath, parentPath]
    const [err, result] = await executeBatchDeleteTasks(root, { taskPaths })
    assert.ok(err, `expected rejection for ${order}`)
    assert.match(err.message, /parent-child pair/, `must report batch conflict for ${order}`)
    assert.equal(result, null)
    assert.equal(existsSync(join(root, '.workloom', parentPath)), true)
    assert.equal(existsSync(join(root, '.workloom', childPath)), true)
  }
})

test('批量：合法批次按输入顺序返回 deleted，目录全部消失', async () => {
  const root = makeRoot()
  const a = 'tasks/12-01-a'
  const b = 'tasks/12-01-b'
  writeTask(root, a)
  writeTask(root, b)
  const [err, result] = await executeBatchDeleteTasks(root, { taskPaths: [a, b] })
  assert.equal(err, null)
  assert.deepEqual(result, {
    deleted: [
      { index: 0, taskPath: a },
      { index: 1, taskPath: b },
    ],
    failures: [],
  })
  assert.equal(existsSync(join(root, '.workloom', a)), false)
  assert.equal(existsSync(join(root, '.workloom', b)), false)
})

test('批量：同父多子同批删除，父 children 一次性过滤并只写一次', async () => {
  const root = makeRoot()
  const parentPath = 'tasks/12-01-p'
  const c1 = 'tasks/12-01-p/subtasks/12-01-c1'
  const c2 = 'tasks/12-01-p/subtasks/12-01-c2'
  writeTask(root, parentPath, { children: [c1, c2] })
  writeTask(root, c1, { parent: parentPath })
  writeTask(root, c2, { parent: parentPath })
  const [err, result] = await executeBatchDeleteTasks(root, { taskPaths: [c1, c2] })
  assert.equal(err, null)
  assert.equal(result.failures.length, 0)
  assert.equal(result.deleted.length, 2)
  assert.deepEqual(readTask(root, parentPath).children, [])
})

test('批量：任一预校验失败时整批零删除、零父写、零指针变化', async () => {
  const root = makeRoot()
  const good = 'tasks/12-01-good'
  const bad = 'tasks/12-01-bad'
  const parentPath = 'tasks/12-01-p'
  const child = 'tasks/12-01-p/subtasks/12-01-c'
  writeTask(root, good)
  writeTask(root, bad, { status: TaskStatus.IN_PROGRESS, stage: 'implementing' })
  writeTask(root, parentPath, { children: [child] })
  writeTask(root, child, { parent: parentPath })
  writePointer(root, 's1', good)
  const [err, result] = await executeBatchDeleteTasks(root, { taskPaths: [good, child, bad] })
  assert.ok(err)
  assert.match(err.message, /taskPaths\[2\]/)
  assert.equal(result, null)
  assert.equal(existsSync(join(root, '.workloom', good)), true)
  assert.equal(existsSync(join(root, '.workloom', child)), true)
  assert.deepEqual(readTask(root, parentPath).children, [child])
  assert.equal(pointerExists(root, 's1'), true)
})

test('运行时：目录已删但父写回失败时 directoryDeleted=true，后续项 not attempted', async () => {
  const root = makeRoot()
  const parentPath = 'tasks/12-01-p'
  const child = 'tasks/12-01-p/subtasks/12-01-c'
  const other = 'tasks/12-01-other'
  writeTask(root, parentPath, { children: [child] })
  writeTask(root, child, { parent: parentPath })
  writeTask(root, other)
  // 父目录只读：子目录（位于 subtasks/）可删，父 task.json 写回失败。
  chmodSync(join(root, '.workloom', parentPath), 0o500)
  try {
    const [err, result] = await executeBatchDeleteTasks(root, { taskPaths: [child, other] })
    assert.equal(err, null)
    assert.deepEqual(result.deleted, [])
    assert.equal(result.failures.length, 2)
    assert.equal(result.failures[0].index, 0)
    assert.equal(result.failures[0].directoryDeleted, true)
    assert.equal(result.failures[1].index, 1)
    assert.equal(result.failures[1].reason, 'not attempted')
    assert.equal(existsSync(join(root, '.workloom', child)), false)
    assert.equal(existsSync(join(root, '.workloom', other)), true)
  } finally {
    chmodSync(join(root, '.workloom', parentPath), 0o700)
  }
})

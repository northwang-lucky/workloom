/**
 * 批量资料修改单测：字段白名单、整批预校验零写入、路径归一与归档保护、运行时部分成功。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { setActiveTask } from '../src/task/state/index.ts'
import { executeBatchUpdateTasks } from '../src/task/batch-update.ts'

// 测试隔离：全局配置层读 $HOME，重定向 HOME/TMPDIR 避免本机配置泄漏进夹具。
const isolatedHome = mkdtempSync(join(tmpdir(), 'workloom-batch-update-home-'))
process.env.HOME = isolatedHome
process.env.TMPDIR = isolatedHome

const REL_A = 'tasks/12-01-alpha'
const REL_B = 'tasks/12-02-beta'
const REL_ARCHIVE = 'tasks/archive/2026-12/gamma'

/** 创建临时项目根（含 .workloom）。 */
function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'workloom-batch-update-'))
  mkdirSync(join(root, '.workloom'))
  return root
}

/** 任务记录夹具：覆盖读时归一补齐的键，使写回前后文件形状稳定。 */
function baseRecord(overrides = {}) {
  return {
    id: 'fixture',
    name: 'fixture',
    title: 'Old title',
    description: 'Old description',
    status: 'planning',
    priority: 'P2',
    mode: 'standard',
    creator: '',
    assignee: 'old-assignee',
    package: null,
    branch: '',
    base_branch: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    parent: null,
    children: [],
    scope: 'old scope',
    commit: '',
    pr_url: '',
    worktree_path: '',
    relatedFiles: [],
    notes: 'old notes',
    meta: {},
    check: null,
    case: null,
    alignment: { passedAt: '2026-01-01T00:00:00.000Z', summary: 'aligned' },
    planConfirmation: null,
    designConfirmation: null,
    overrides: [],
    stage: 'planning',
    dispatches: [],
    hooks: { after_create: [], after_start: [], after_finish: [], after_archive: [] },
    planReview: null,
    autonomy: null,
    autonomyLog: [],
    ...overrides,
  }
}

/** 在临时根内写一个任务目录（相对 .workloom）。 */
function writeTask(root, rel, overrides = {}) {
  const dir = join(root, '.workloom', rel)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'task.json'), `${JSON.stringify(baseRecord(overrides), null, 2)}\n`)
}

/** 读 task.json 全文（用于零写入断言）。 */
function readTaskText(root, rel) {
  return readFileSync(join(root, '.workloom', rel, 'task.json'), 'utf8')
}

/** 读 task.json 对象。 */
function readTask(root, rel) {
  return JSON.parse(readTaskText(root, rel))
}

test('合法批量修改只覆盖声明字段，按输入顺序返回 TaskView 且不动活跃指针', async () => {
  const root = makeRoot()
  writeTask(root, REL_A)
  writeTask(root, REL_B)
  setActiveTask(root, 'session-a', REL_A)
  const pointerPath = join(root, '.workloom', '.runtime', 'sessions', 'session-a.json')
  const pointerBefore = readFileSync(pointerPath, 'utf8')
  const beforeB = readTaskText(root, REL_B)

  const [err, result] = await executeBatchUpdateTasks(root, {
    updates: [
      { taskPath: REL_A, title: 'New alpha', priority: 'P0' },
      { taskPath: REL_B, notes: 'new notes', scope: 'core' },
    ],
  })
  assert.equal(err, null)
  assert.ok(result)
  assert.deepEqual(result.failures, [])
  assert.deepEqual(result.updated.map((item) => item.taskRelPath), [REL_A, REL_B])
  assert.deepEqual(result.updated.map((item) => item.task.title), ['New alpha', 'Old title'])
  assert.equal(result.updated[0].task.priority, 'P0')
  assert.equal(result.updated[1].task.notes, 'new notes')
  assert.equal(result.updated[1].task.scope, 'core')
  assert.equal(result.updated[0].task.stage, 'planning')

  const a = readTask(root, REL_A)
  assert.equal(a.title, 'New alpha')
  assert.equal(a.priority, 'P0')
  assert.equal(a.description, 'Old description')
  assert.equal(a.assignee, 'old-assignee')
  assert.equal(a.notes, 'old notes')
  assert.equal(a.status, 'planning')
  assert.equal(a.stage, 'planning')
  assert.deepEqual(a.hooks, baseRecord().hooks)
  assert.notEqual(readTaskText(root, REL_B), beforeB)
  assert.equal(readTask(root, REL_B).title, 'Old title')
  assert.equal(readFileSync(pointerPath, 'utf8'), pointerBefore)
  rmSync(root, { recursive: true, force: true })
})

test('空 updates、空资料项、禁止字段在首次写入前拒绝，文件全文不变', async () => {
  const cases = [
    { name: '空数组', updates: [] },
    { name: '空资料项', updates: [{ taskPath: REL_A }] },
    { name: '禁止字段 status', updates: [{ taskPath: REL_A, status: 'completed', title: 'x' }] },
    { name: '禁止字段 stage', updates: [{ taskPath: REL_A, stage: 'archived', title: 'x' }] },
    { name: '禁止字段 children', updates: [{ taskPath: REL_A, children: [], title: 'x' }] },
    { name: '禁止字段 autonomy', updates: [{ taskPath: REL_A, autonomy: 'auto', title: 'x' }] },
  ]
  for (const entry of cases) {
    const root = makeRoot()
    writeTask(root, REL_A)
    writeTask(root, REL_B)
    const beforeA = readTaskText(root, REL_A)
    const beforeB = readTaskText(root, REL_B)
    const [err, result] = await executeBatchUpdateTasks(root, { updates: entry.updates })
    assert.ok(err, `${entry.name} 必须报错`)
    assert.equal(result, null, `${entry.name} 不得返回结果`)
    assert.match(err.message, /updates/)
    assert.equal(readTaskText(root, REL_A), beforeA, `${entry.name} 不得写入 A`)
    assert.equal(readTaskText(root, REL_B), beforeB, `${entry.name} 不得写入 B`)
    rmSync(root, { recursive: true, force: true })
  }
})

test('空 title、非法 priority 与非字符串资料字段拒绝且零写入', async () => {
  const cases = [
    { name: '空 title', updates: [{ taskPath: REL_A, title: '' }] },
    { name: '空白 title', updates: [{ taskPath: REL_A, title: '   ' }] },
    { name: '非法 priority', updates: [{ taskPath: REL_A, priority: 'P9' }] },
    { name: '非字符串 priority', updates: [{ taskPath: REL_A, priority: 2 }] },
    { name: '非字符串 notes', updates: [{ taskPath: REL_A, notes: 123 }] },
    { name: '非字符串 title', updates: [{ taskPath: REL_A, title: null }] },
  ]
  for (const entry of cases) {
    const root = makeRoot()
    writeTask(root, REL_A)
    const before = readTaskText(root, REL_A)
    const [err, result] = await executeBatchUpdateTasks(root, { updates: entry.updates })
    assert.ok(err, `${entry.name} 必须报错`)
    assert.equal(result, null)
    assert.match(err.message, /updates\[0\]/)
    assert.equal(readTaskText(root, REL_A), before, `${entry.name} 不得写入`)
    rmSync(root, { recursive: true, force: true })
  }
})

test('归档路径别名一律拒绝，名称含 archive 的普通任务放行', async () => {
  const aliases = [
    `./${REL_ARCHIVE}`,
    'tasks//archive//2026-12/gamma',
    'tasks/../tasks/archive/2026-12/gamma',
  ]
  for (const taskPath of aliases) {
    const root = makeRoot()
    writeTask(root, REL_ARCHIVE)
    const before = readTaskText(root, REL_ARCHIVE)
    const [err, result] = await executeBatchUpdateTasks(root, {
      updates: [{ taskPath, title: 'Hacked' }],
    })
    assert.ok(err, `${taskPath} 必须拒绝`)
    assert.equal(result, null)
    assert.match(err.message, /updates\[0\]/)
    assert.equal(readTaskText(root, REL_ARCHIVE), before)
    rmSync(root, { recursive: true, force: true })
  }

  const normalRel = 'tasks/12-09-archive-notes'
  const root = makeRoot()
  writeTask(root, normalRel)
  const [err, result] = await executeBatchUpdateTasks(root, {
    updates: [{ taskPath: normalRel, title: 'Allowed' }],
  })
  assert.equal(err, null)
  assert.ok(result)
  assert.equal(result.updated[0].task.title, 'Allowed')
  rmSync(root, { recursive: true, force: true })
})

test('批内重复路径（含别名）与第二项错误索引：预校验拒绝且零写入', async () => {
  const root = makeRoot()
  writeTask(root, REL_A)
  const before = readTaskText(root, REL_A)
  const [err, result] = await executeBatchUpdateTasks(root, {
    updates: [
      { taskPath: REL_A, title: 'First' },
      { taskPath: `./${REL_A}`, title: 'Second' },
    ],
  })
  assert.ok(err)
  assert.equal(result, null)
  assert.match(err.message, /updates\[1\]: duplicate/)
  assert.equal(readTaskText(root, REL_A), before)
  rmSync(root, { recursive: true, force: true })
})

test('缺失任务与越界路径带项目索引拒绝且零写入', async () => {
  const cases = [
    { name: '缺失任务', taskPath: 'tasks/12-03-missing' },
    { name: '越界路径', taskPath: 'tasks/../../etc/passwd' },
    { name: '绝对越界路径', taskPath: '/etc/passwd' },
  ]
  for (const entry of cases) {
    const root = makeRoot()
    writeTask(root, REL_A)
    const before = readTaskText(root, REL_A)
    const [err, result] = await executeBatchUpdateTasks(root, {
      updates: [{ taskPath: REL_A, title: 'First' }, { taskPath: entry.taskPath, title: 'Second' }],
    })
    assert.ok(err, `${entry.name} 必须报错`)
    assert.equal(result, null)
    assert.match(err.message, /updates\[1\]/)
    assert.equal(readTaskText(root, REL_A), before, `${entry.name} 不得写入第一项`)
    rmSync(root, { recursive: true, force: true })
  }
})

test('活跃区无 stage 的旧 completed 任务可修改资料', async () => {
  const root = makeRoot()
  writeTask(root, REL_A, { status: 'completed', stage: undefined })
  const [err, result] = await executeBatchUpdateTasks(root, {
    updates: [{ taskPath: REL_A, title: 'Completed edited' }],
  })
  assert.equal(err, null)
  assert.ok(result)
  assert.equal(result.updated[0].task.title, 'Completed edited')
  assert.equal(result.updated[0].task.status, 'completed')
  assert.equal(readTask(root, REL_A).title, 'Completed edited')
  assert.equal(readTask(root, REL_A).status, 'completed')
  rmSync(root, { recursive: true, force: true })
})

test('运行时写入失败保留已完成项并返回失败索引，不伪报回滚', async () => {
  const root = makeRoot()
  writeTask(root, REL_A)
  writeTask(root, REL_B)
  const dirB = join(root, '.workloom', REL_B)
  chmodSync(dirB, 0o555)
  try {
    const [err, result] = await executeBatchUpdateTasks(root, {
      updates: [
        { taskPath: REL_A, title: 'Kept' },
        { taskPath: REL_B, title: 'Not written' },
      ],
    })
    assert.equal(err, null)
    assert.ok(result)
    assert.deepEqual(result.updated.map((item) => item.taskRelPath), [REL_A])
    assert.equal(result.failures.length, 1)
    assert.equal(result.failures[0].index, 1)
    assert.ok(result.failures[0].message.length > 0)
    assert.equal(readTask(root, REL_A).title, 'Kept')
    assert.equal(readTask(root, REL_B).title, 'Old title')
  } finally {
    // 权限夹具必须恢复，避免 rmSync 因只读目录失败并污染临时目录。
    chmodSync(dirB, 0o755)
  }
  rmSync(root, { recursive: true, force: true })
})

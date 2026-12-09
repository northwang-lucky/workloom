/**
 * 批量创建存储层单测：整批预校验、批内冲突、零副作用与运行时部分失败回执。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createTask, createTasks } from '../src/task/storage/index.ts'
import { resolveActiveTask, setActiveTask } from '../src/task/state/index.ts'
import {
  executeBatchCreateTasks,
  TASK_CREATE_LIGHT_NOTE,
  TASK_CREATE_NOTE,
} from '../src/index.ts'

// 与 task-store.test.ts 同口径：隔离 HOME/TMPDIR，避免本机全局配置与上溯误发现。
const isolatedHome = mkdtempSync(join(tmpdir(), 'workloom-batch-home-'))
process.env.HOME = isolatedHome
process.env.TMPDIR = isolatedHome

/** 创建临时项目根（含 .workloom，可选 config）。 */
function makeRoot(options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'workloom-batch-'))
  mkdirSync(join(root, '.workloom'))
  if (options.config !== undefined) {
    writeFileSync(join(root, '.workloom', 'config.json'), JSON.stringify(options.config))
  }
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )
  return root
}

/** 列出 tasks/ 顶层目录名（不存在时为空数组）。 */
function listTaskDirs(root) {
  const dir = join(root, '.workloom', 'tasks')
  if (!existsSync(dir)) return []
  return readdirSync(dir).sort()
}

/** 读取任务目录下的 task.json。 */
function readTaskJson(root, taskRelPath) {
  return JSON.parse(readFileSync(join(root, '.workloom', taskRelPath, 'task.json'), 'utf8'))
}

const PACKAGES = { packages: { alpha: {}, beta: {} } }
const HOOK_MARKER = 'hook-ran.txt'
const HOOK_CONFIG = {
  ...PACKAGES,
  hooks: { after_create: [`echo ran > ${HOOK_MARKER}`] },
}

test('createTasks 空批次返回带索引的错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [])
    assert.ok(err)
    assert.match(err.message, /^tasks\[0\]:/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 两项按顺序创建完整骨架，字段与单独创建一致且不抢活跃指针', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [, seed] = await createTask(root, { title: 'Seed Keeper' })
    setActiveTask(root, 'dsh_batch_test', seed.taskRelPath)

    const [err, result] = await createTasks(root, [
      { title: 'First Batch Task', package: 'alpha' },
      { title: 'Second Batch Task', package: 'beta', priority: 'P1', description: 'desc' },
    ])
    assert.equal(err, null)
    assert.ok(result)
    assert.deepEqual(result.failures, [])
    assert.equal(result.results.length, 2)
    assert.match(result.results[0].taskRelPath, /^tasks\/\d{2}-\d{2}-first-batch-task$/)
    assert.match(result.results[1].taskRelPath, /^tasks\/\d{2}-\d{2}-second-batch-task$/)
    assert.equal(result.results[0].task.package, 'alpha')
    assert.equal(result.results[1].task.package, 'beta')
    assert.equal(result.results[1].task.priority, 'P1')
    assert.equal(result.results[1].task.description, 'desc')
    // 固定 now：两项 createdAt 一致，目录日期前缀一致。
    assert.equal(result.results[0].task.createdAt, result.results[1].task.createdAt)
    // 五项骨架齐全且无临时文件残留。
    for (const item of result.results) {
      const files = readdirSync(join(root, '.workloom', item.taskRelPath)).sort()
      assert.deepEqual(files, ['check.jsonl', 'design.jsonl', 'implement.jsonl', 'prd.md', 'task.json'])
      assert.equal(readTaskJson(root, item.taskRelPath).name, item.task.name)
    }
    // 活跃指针保持原样（顶层批次也不抢）。
    const [ptrErr, active] = resolveActiveTask(root, 'dsh_batch_test')
    assert.equal(ptrErr, null)
    assert.equal(active, seed.taskRelPath)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 非法 package 返回带索引的错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [
      { title: 'Good One', package: 'alpha' },
      { title: 'Bad Package', package: 'gamma' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.match(err.message, /unknown package/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 非法 slug 返回带索引的错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [
      { title: 'Legal', package: 'alpha' },
      { title: 'Illegal Slug', package: 'alpha', slug: 'Not_Kebab' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.match(err.message, /kebab-case/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 批内重复显式 slug 返回后项索引错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [
      { title: 'First', package: 'alpha', slug: 'shared-slug' },
      { title: 'Second', package: 'alpha', slug: 'shared-slug' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.match(err.message, /duplicate slug in batch/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 标题派生 slug 撞显式 slug 返回带索引错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [
      { title: 'Collide Name', package: 'alpha' },
      { title: 'Other Title', package: 'alpha', slug: 'collide-name' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.match(err.message, /duplicate slug in batch/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 同标题派生出相同路径返回带索引错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [
      { title: 'Twin Task', package: 'alpha' },
      { title: 'Twin Task', package: 'alpha' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 与现有目录冲突返回带索引的错误且零新增写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [, existing] = await createTask(root, { title: 'Taken', package: 'alpha' })
    const before = listTaskDirs(root)
    const [err, result] = await createTasks(root, [
      { title: 'Taken', package: 'alpha' },
      { title: 'Never Written', package: 'alpha' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[0\]:/)
    assert.match(err.message, /already exists/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), before)
    assert.ok(existing)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 非法 parent 返回带索引的错误且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [err, result] = await createTasks(root, [
      { title: 'Good One', package: 'alpha' },
      { title: 'Ghost Child', package: 'alpha', parent: 'tasks/99-99-ghost' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.match(err.message, /parent task not found/)
    assert.equal(result, null)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 预校验失败零 hooks 且指针不变', async () => {
  const root = makeRoot({ config: HOOK_CONFIG })
  try {
    const [, seed] = await createTask(root, { title: 'Stable Keeper' })
    setActiveTask(root, 'dsh_batch_test', seed.taskRelPath)
    // 种子任务自身会触发 hook，先清掉标记，确保下面的断言只覆盖批量批次。
    rmSync(join(root, HOOK_MARKER), { force: true })
    const [err, result] = await createTasks(root, [
      { title: 'Would Hook', package: 'alpha' },
      { title: 'Bad', package: 'alpha', slug: 'BAD_SLUG' },
    ])
    assert.ok(err)
    assert.match(err.message, /^tasks\[1\]:/)
    assert.equal(result, null)
    assert.equal(existsSync(join(root, HOOK_MARKER)), false)
    const [ptrErr, active] = resolveActiveTask(root, 'dsh_batch_test')
    assert.equal(ptrErr, null)
    assert.equal(active, seed.taskRelPath)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createTasks 写盘阶段失败返回已完成项索引与失败项索引，不伪报回滚', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [, parent] = await createTask(root, { title: 'Runtime Parent', package: 'alpha' })
    // 让子任务的落位祖先成为普通文件：prepare 的 existsSync 查不到，mkdirSync 才会失败。
    writeFileSync(join(root, '.workloom', parent.taskRelPath, 'subtasks'), 'not a directory\n')
    const [err, result] = await createTasks(root, [
      { title: 'Runtime First', package: 'alpha' },
      { title: 'Runtime Child', package: 'alpha', parent: parent.taskRelPath },
      { title: 'Runtime Never', package: 'alpha' },
    ])
    assert.equal(err, null)
    assert.ok(result)
    assert.equal(result.results.length, 1)
    assert.match(result.results[0].taskRelPath, /runtime-first/)
    assert.equal(result.failures.length, 1)
    assert.equal(result.failures[0].index, 1)
    assert.ok(result.failures[0].message.length > 0)
    // 失败项与其后项都未产生目录。
    const dirs = listTaskDirs(root)
    assert.equal(dirs.some((name) => name.includes('runtime-child')), false)
    assert.equal(dirs.some((name) => name.includes('runtime-never')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executeBatchCreateTasks 两项顶层任务按顺序创建，活跃任务不变且附行动指引', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const [, seed] = await createTask(root, { title: 'Keeper' })
    setActiveTask(root, 'dsh_batch_test', seed.taskRelPath)
    const [err, result] = await executeBatchCreateTasks(root, {
      tasks: [
        { title: 'Batch Alpha', package: 'alpha' },
        { title: 'Batch Beta', package: 'beta', mode: 'light' },
      ],
    })
    assert.equal(err, null)
    assert.ok(result)
    assert.deepEqual(result.failures, [])
    assert.equal(result.results.length, 2)
    assert.match(result.results[0].taskRelPath, /batch-alpha/)
    assert.match(result.results[1].taskRelPath, /batch-beta/)
    assert.equal(result.results[0].nextStepNote, TASK_CREATE_NOTE)
    assert.equal(result.results[1].nextStepNote, TASK_CREATE_LIGHT_NOTE)
    const [ptrErr, active] = resolveActiveTask(root, 'dsh_batch_test')
    assert.equal(ptrErr, null)
    assert.equal(active, seed.taskRelPath)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executeBatchCreateTasks 非数组/非对象项/额外字段错误均带 tasks[index] 且零写入', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    const empty = await executeBatchCreateTasks(root, { tasks: [] })
    assert.ok(empty[0])
    assert.match(empty[0].message, /^tasks\[0\]:/)

    const badItem = await executeBatchCreateTasks(root, {
      tasks: [{ title: 'Good', package: 'alpha' }, 'not-an-object'],
    })
    assert.ok(badItem[0])
    assert.match(badItem[0].message, /^tasks\[1\]:/)

    const extra = await executeBatchCreateTasks(root, {
      tasks: [{ title: 'Good', package: 'alpha', foo: 1 }],
    })
    assert.ok(extra[0])
    assert.match(extra[0].message, /^tasks\[0\]:/)
    assert.match(extra[0].message, /unknown field/)
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('executeBatchCreateTasks 归一错误带 tasks[index]（package/mode/autonomy）', async () => {
  const root = makeRoot({ config: PACKAGES })
  try {
    for (const bad of [
      { title: 'No Package' },
      { title: 'Bad Mode', package: 'alpha', mode: 'fast' },
      { title: 'Bad Autonomy', package: 'alpha', autonomy: 'turbo' },
    ]) {
      const [err] = await executeBatchCreateTasks(root, {
        tasks: [{ title: 'Good', package: 'alpha' }, bad],
      })
      assert.ok(err)
      assert.match(err.message, /^tasks\[1\]:/)
    }
    assert.deepEqual(listTaskDirs(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

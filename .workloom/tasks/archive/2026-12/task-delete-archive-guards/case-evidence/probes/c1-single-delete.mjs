// C1 探针：单删合法未开始任务 + 会话指针精确清理。
// 用法：node c1-single-delete.mjs <worktree>
import { join } from 'node:path'
import {
  check, cleanup, makeRoot, pointerExists, taskDirExists, writePointer, writeTask,
} from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c1-single-delete.mjs <worktree>')
const { executeDeleteTask } = await import(join(wt, 'packages/core/src/task/delete.ts'))

const root = makeRoot()
try {
  const a = 'tasks/12-01-alpha'
  const b = 'tasks/12-02-beta'
  writeTask(root, a)
  writeTask(root, b)
  // 两条指针指向 A（其一视为当前活跃会话），一条指向 B。
  writePointer(root, 'ctx-active', a)
  writePointer(root, 'ctx-other', a)
  writePointer(root, 'ctx-beta', b)

  const [err, result] = await executeDeleteTask(root, { taskPath: a })
  check('删除 A 返回 err 为 null', err === null, String(err))
  check(
    '删除 A 返回 deleted 恰含一项',
    JSON.stringify(result?.deleted) === JSON.stringify([{ index: 0, taskPath: a }]),
    JSON.stringify(result),
  )
  check('删除 A 后目录消失', !taskDirExists(root, a))
  check('删除 A 后两条指向 A 的指针清除', !pointerExists(root, 'ctx-active') && !pointerExists(root, 'ctx-other'))
  check('删除 A 后 B 目录不变', taskDirExists(root, b))
  check('删除 A 后指向 B 的指针不变', pointerExists(root, 'ctx-beta'))

  const [err2, result2] = await executeDeleteTask(root, { taskPath: b })
  check('删除 B 返回 err 为 null', err2 === null, String(err2))
  check('删除 B 后目录消失', !taskDirExists(root, b))
  check('删除 B 后无指针变化残留', !pointerExists(root, 'ctx-beta'))
  console.log('C1-PROBE-OK')
} finally {
  cleanup(root)
}

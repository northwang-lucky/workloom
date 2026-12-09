// C4 探针：批量编排——重复路径、批内父子冲突顺序无关、合法批量回执。
// 用法：node c4-batch.mjs <worktree>
import { join } from 'node:path'
import {
  check, cleanup, makeRoot, readTask, taskDirExists, writeTask,
} from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c4-batch.mjs <worktree>')
const { executeBatchDeleteTasks } = await import(join(wt, 'packages/core/src/task/delete.ts'))

const root = makeRoot()
try {
  const p = 'tasks/12-09-p'
  const c = 'tasks/12-09-p/subtasks/12-09-c1'
  const s1 = 'tasks/12-09-s1'
  const s2 = 'tasks/12-09-s2'
  const s3 = 'tasks/12-09-s3'
  writeTask(root, p, { children: [c] })
  writeTask(root, c, { parent: p })
  writeTask(root, s1)
  writeTask(root, s2)
  writeTask(root, s3)

  // 重复路径：写入前拒绝，目录保持存在。
  const [errDup] = await executeBatchDeleteTasks(root, { taskPaths: [s1, s1] })
  check('重复路径拒绝', errDup !== null, String(errDup))
  check('重复路径时目录保持存在', taskDirExists(root, s1))

  // 批内父子冲突：两种顺序同一错误，零删除零父写。
  const before = JSON.stringify(readTask(root, p))
  const [errA] = await executeBatchDeleteTasks(root, { taskPaths: [p, c] })
  const [errB] = await executeBatchDeleteTasks(root, { taskPaths: [c, p] })
  check('[父,子] 顺序拒绝', errA !== null, String(errA))
  check('[子,父] 顺序拒绝', errB !== null, String(errB))
  const stripIndex = (msg) => msg.replace(/taskPaths\[\d+\]/, 'taskPaths[N]')
  check(
    '两种顺序冲突错误一致（仅失败项索引标签不同）',
    errA !== null && errB !== null && stripIndex(errA.message) === stripIndex(errB.message),
    `${errA?.message} vs ${errB?.message}`,
  )
  check('冲突错误点名同一父子路径对', errA !== null && errA.message.includes(p) && errA.message.includes(c))
  check('冲突后父与子目录都在', taskDirExists(root, p) && taskDirExists(root, c))
  check('冲突后父 children 未变', JSON.stringify(readTask(root, p)) === before)

  // 合法批量：err 为 null，deleted 按输入索引升序。
  const [errOk, res] = await executeBatchDeleteTasks(root, { taskPaths: [s1, s2, s3] })
  check('合法批量 err 为 null', errOk === null, String(errOk))
  check(
    'deleted 按输入索引升序',
    JSON.stringify(res?.deleted) === JSON.stringify([
      { index: 0, taskPath: s1 },
      { index: 1, taskPath: s2 },
      { index: 2, taskPath: s3 },
    ]),
    JSON.stringify(res),
  )
  check('failures 为空', res?.failures?.length === 0)
  check('三个目录全部消失', !taskDirExists(root, s1) && !taskDirExists(root, s2) && !taskDirExists(root, s3))
  console.log('C4-PROBE-OK')
} finally {
  cleanup(root)
}

// C3 探针：父子引用一致性。
// 用法：node c3-parent-child.mjs <worktree>
import { join } from 'node:path'
import {
  check, cleanup, makeRoot, readTask, taskDirExists, writeTask,
} from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c3-parent-child.mjs <worktree>')
const { executeDeleteTask, executeBatchDeleteTasks } = await import(join(wt, 'packages/core/src/task/delete.ts'))

const root = makeRoot()
try {
  const p = 'tasks/12-09-p'
  const c1 = 'tasks/12-09-p/subtasks/12-09-c1'
  const c2 = 'tasks/12-09-p/subtasks/12-09-c2'

  // 场景 1：删除合法子任务后父 children 同步移除。
  writeTask(root, p, { children: [c1, c2] })
  writeTask(root, c1, { parent: p })
  writeTask(root, c2, { parent: p })
  const [err1, res1] = await executeDeleteTask(root, { taskPath: c1 })
  check('删除子任务 C1 err 为 null', err1 === null, String(err1))
  check('父 children 不再含 C1 且保留 C2', JSON.stringify(readTask(root, p).children) === JSON.stringify([c2]), JSON.stringify(readTask(root, p).children))
  check('C1 目录消失', !taskDirExists(root, c1))
  check('返回 deleted 恰含 C1', JSON.stringify(res1?.deleted) === JSON.stringify([{ index: 0, taskPath: c1 }]))

  // 场景 2：父任务不存在时拒绝且子目录仍在。
  const orphan = 'tasks/12-09-orphan'
  writeTask(root, orphan, { parent: 'tasks/12-09-missing' })
  const [err2] = await executeDeleteTask(root, { taskPath: orphan })
  check('孤儿任务拒绝', err2 !== null, String(err2))
  check('孤儿任务目录仍在', taskDirExists(root, orphan))

  // 场景 3：父 children 引用异常时拒绝且子目录仍在。
  const { writeFileSync } = await import('node:fs')
  const broken = JSON.parse(JSON.stringify(readTask(root, p)))
  broken.children = ['tasks/12-09-p/subtasks/12-09-ghost']
  writeFileSync(join(root, '.workloom', p, 'task.json'), `${JSON.stringify(broken, null, 2)}\n`)
  const [err3] = await executeDeleteTask(root, { taskPath: c2 })
  check('引用异常拒绝', err3 !== null, String(err3))
  check('引用异常时子目录仍在', taskDirExists(root, c2))

  // 场景 4：同父两个子任务同批删除，一次写回清空。
  cleanup(root)
  const root2 = makeRoot()
  writeTask(root2, p, { children: [c1, c2] })
  writeTask(root2, c1, { parent: p })
  writeTask(root2, c2, { parent: p })
  const [err4, res4] = await executeBatchDeleteTasks(root2, { taskPaths: [c1, c2] })
  check('兄弟子任务同批删除 err 为 null', err4 === null, String(err4))
  check('父 children 一次清空', JSON.stringify(readTask(root2, p).children) === JSON.stringify([]), JSON.stringify(readTask(root2, p).children))
  check('两个子目录都消失', !taskDirExists(root2, c1) && !taskDirExists(root2, c2))
  check('deleted 含两项且按输入索引', res4?.deleted?.length === 2 && res4.deleted[0].index === 0 && res4.deleted[1].index === 1)
  cleanup(root2)
  console.log('C3-PROBE-OK')
} finally {
  cleanup(root)
}

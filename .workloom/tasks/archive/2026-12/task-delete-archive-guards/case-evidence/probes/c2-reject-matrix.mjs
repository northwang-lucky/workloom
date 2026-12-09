// C2 探针：删除拒绝条件矩阵 + 批量含非法项时整批零写入。
// 用法：node c2-reject-matrix.mjs <worktree>
import { join } from 'node:path'
import {
  check, cleanup, makeRoot, pointerExists, readTask, taskDirExists, writePointer, writeTask,
} from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c2-reject-matrix.mjs <worktree>')
const { executeDeleteTask, executeBatchDeleteTasks } = await import(join(wt, 'packages/core/src/task/delete.ts'))

const root = makeRoot()
try {
  const mk = (rel, overrides) => { writeTask(root, rel, overrides); return rel }
  const inProgress = mk('tasks/12-02-inprog', { status: 'in_progress', stage: 'implementing' })
  const completed = mk('tasks/12-02-done', { status: 'completed', stage: 'completed' })
  const archived = mk('tasks/archive/2026-12/12-02-old', { status: 'completed', stage: 'archived' })
  const withChildren = mk('tasks/12-02-parent', { children: ['tasks/12-02-parent/subtasks/12-02-kid'] })
  writeTask(root, 'tasks/12-02-parent/subtasks/12-02-kid', { parent: 'tasks/12-02-parent' })
  const withWorktree = mk('tasks/12-02-wt', { worktree_path: '/tmp/wl-fake-worktree' })
  const legal = mk('tasks/12-02-legal')
  writePointer(root, 'ctx-parent', withChildren)
  writePointer(root, 'ctx-legal', legal)

  const expectReject = async (name, taskPath, dirShouldRemain) => {
    const [err] = await executeDeleteTask(root, { taskPath })
    check(`${name} 拒绝`, err !== null, `err=${String(err)}`)
    check(`${name} 错误带 taskTool 前缀`, err !== null && err.message.startsWith('workloom task tool:'), err?.message)
    if (dirShouldRemain) check(`${name} 目录保持存在`, taskDirExists(root, taskPath))
  }

  await expectReject('in_progress', inProgress, true)
  await expectReject('completed', completed, true)
  await expectReject('含子任务父任务', withChildren, true)
  await expectReject('带 worktree_path', withWorktree, true)
  await expectReject('归档区路径', archived, true)
  await expectReject('缺失路径', 'tasks/12-02-nope', false)
  await expectReject('空字符串', '', false)
  await expectReject('裸 ID', '12-02-legal', false)
  await expectReject('绝对路径', '/tmp/evil-task', false)
  await expectReject('反斜杠路径', 'tasks\\12-02-legal', false)
  await expectReject('越界 .. 片段', 'tasks/../escape', false)
  await expectReject('archive 第二段', 'tasks/archive/x', false)
  check('父任务 children 未被任何拒绝改动', JSON.stringify(readTask(root, withChildren).children) === JSON.stringify(['tasks/12-02-parent/subtasks/12-02-kid']))

  // 批量含任一非法项：整批零删除、零父写、零指针变化。
  const before = JSON.stringify(readTask(root, withChildren))
  const [errB] = await executeBatchDeleteTasks(root, { taskPaths: [legal, inProgress] })
  check('批量含非法项拒绝', errB !== null, String(errB))
  check('批量错误带 taskPaths[1] 索引', errB !== null && errB.message.includes('taskPaths[1]'), errB?.message)
  check('批量零删除：合法项目录仍在', taskDirExists(root, legal))
  check('批量零删除：非法项目录仍在', taskDirExists(root, inProgress))
  check('批量零父写', JSON.stringify(readTask(root, withChildren)) === before)
  check('批量零指针变化', pointerExists(root, 'ctx-legal') && pointerExists(root, 'ctx-parent'))
  console.log('C2-PROBE-OK')
} finally {
  cleanup(root)
}

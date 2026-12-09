// C6 探针：worktree 判据——字段命中、git 注册路径/分支命中拒绝，branch-only 放行且分支保留。
// 用法：node c6-worktree.mjs <worktree>
import { join } from 'node:path'
import {
  check, cleanup, makeRoot, runGit, taskDirExists, writeTask,
} from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c6-worktree.mjs <worktree>')
const { executeDeleteTask } = await import(join(wt, 'packages/core/src/task/delete.ts'))

const root = makeRoot()
let linked = join(root, 'linked-wt')
try {
  runGit(root, ['branch', 'keep-me'])
  runGit(root, ['worktree', 'add', '--detach', linked, 'HEAD'])

  // 1) worktree_path 非空：拒绝并提示生命周期清理。
  const withPath = 'tasks/12-09-wt-field'
  writeTask(root, withPath, { worktree_path: linked })
  const [err1] = await executeDeleteTask(root, { taskPath: withPath })
  check('worktree_path 非空拒绝', err1 !== null, String(err1))
  check('拒绝提示先完成生命周期清理', err1 !== null && /worktree|lifecycle|cleanup/i.test(err1.message), err1?.message)
  check('拒绝后目录仍在', taskDirExists(root, withPath))

  // 2) git 注册路径命中任务目录：拒绝。
  const listPath = 'tasks/12-09-wt-list'
  runGit(root, ['worktree', 'add', join(root, '.workloom', listPath), '-b', 'probe-task-branch'])
  writeTask(root, listPath)
  const [err2] = await executeDeleteTask(root, { taskPath: listPath })
  check('git 注册路径命中拒绝', err2 !== null, String(err2))
  check('路径命中拒绝后目录仍在', taskDirExists(root, listPath))

  // 3) git 注册分支命中记录 branch：拒绝。
  const branchHit = 'tasks/12-09-wt-branch'
  writeTask(root, branchHit, { branch: 'keep-me' })
  // linked worktree 是 detach；用分支命中需一个注册该分支的 worktree。
  runGit(root, ['worktree', 'add', join(root, 'keep-me-wt'), 'keep-me'])
  const [err3] = await executeDeleteTask(root, { taskPath: branchHit })
  check('git 注册分支命中拒绝', err3 !== null, String(err3))
  check('分支命中拒绝后目录仍在', taskDirExists(root, branchHit))

  // 4) branch-only：删除成功且 Git 分支保留。
  const branchOnly = 'tasks/12-09-branch-only'
  writeTask(root, branchOnly, { branch: 'orphan-branch' })
  runGit(root, ['branch', 'orphan-branch'])
  const [err4, res4] = await executeDeleteTask(root, { taskPath: branchOnly })
  check('branch-only 删除成功', err4 === null, String(err4))
  check('branch-only 目录消失', !taskDirExists(root, branchOnly))
  const branches = runGit(root, ['branch', '--list']).toString()
  check('删除后相关分支仍存在', branches.includes('keep-me') && branches.includes('orphan-branch'), branches)
  check('删除后注册 worktree 未被触碰', runGit(root, ['worktree', 'list']).toString().includes(linked))
  check('返回 deleted 恰含一项', JSON.stringify(res4?.deleted) === JSON.stringify([{ index: 0, taskPath: branchOnly }]))
  console.log('C6-PROBE-OK')
} finally {
  try { runGit(root, ['worktree', 'remove', '--force', join(root, '.workloom', 'tasks/12-09-wt-list')]) } catch {}
  try { runGit(root, ['worktree', 'remove', '--force', join(root, 'keep-me-wt')]) } catch {}
  try { runGit(root, ['worktree', 'remove', '--force', linked]) } catch {}
  cleanup(root)
}

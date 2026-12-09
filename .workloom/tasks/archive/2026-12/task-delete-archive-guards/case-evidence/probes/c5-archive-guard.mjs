// C5 探针：归档硬守卫——13 条归档边全挂、force 不可豁免、守卫行为直验。
// 用法：node c5-archive-guard.mjs <worktree>
import { join } from 'node:path'
import {
  check, cleanup, makeRoot, readTask, taskDirExists, writeTask,
} from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c5-archive-guard.mjs <worktree>')
const { TRANSITIONS } = await import(join(wt, 'packages/core/src/task/state/transitions.ts'))
const { GUARDS, FORCEABLE_GUARD_GATES } = await import(join(wt, 'packages/core/src/task/state/guards.ts'))
const { STAGES } = await import(join(wt, 'packages/core/src/task/state/values.ts'))
const { evaluateTransition } = await import(join(wt, 'packages/core/src/task/state/migrate.ts'))

// 1) 迁移表枚举：13 条归档边全挂守卫，非归档边不挂。
const archivedEdges = TRANSITIONS.filter((t) => t.to === STAGES.ARCHIVED)
check('归档边恰为 13 条', archivedEdges.length === 13, `actual=${archivedEdges.length}`)
check(
  '13 条归档边全挂 parent-archive-forbidden',
  archivedEdges.every((t) => t.guards.includes('parent-archive-forbidden')),
)
check(
  '非归档边不挂该守卫',
  TRANSITIONS.filter((t) => t.to !== STAGES.ARCHIVED).every((t) => !t.guards.includes('parent-archive-forbidden')),
)

// 2) 守卫函数直验：parent 非空拒绝并提示级联，parent 为空放行。
const guard = GUARDS['parent-archive-forbidden']
check('GUARDS 注册表含该键', typeof guard === 'function')
const [errChild, reasonChild] = guard({ parent: 'tasks/12-09-parent' }, {})
check('parent 非空拒绝', errChild !== null && reasonChild !== null, `${String(errChild)}`)
check(
  '拒绝理由含直接归档禁止与级联提示',
  typeof reasonChild === 'string' && reasonChild.includes('cannot be archived directly') && reasonChild.includes('cascade'),
  String(reasonChild),
)
const [errTop] = guard({ parent: null }, {})
check('parent 为空放行', errTop === null, String(errTop))

// 3) force 可豁免表不含该键。
check('FORCEABLE_GUARD_GATES 不含该键', !('parent-archive-forbidden' in FORCEABLE_GUARD_GATES))

// 4) 物理夹具走 evaluateTransition：带 parent 任务在 aligning 直归档被拒，目录未移动。
const root = makeRoot()
try {
  const child = 'tasks/12-09-p/subtasks/12-09-c1'
  writeTask(root, 'tasks/12-09-p')
  writeTask(root, child, { parent: 'tasks/12-09-p' })
  const [errEv] = evaluateTransition(root, child, STAGES.ARCHIVED, { force: true })
  check('aligning 子任务 force 归档被拒', errEv !== null, String(errEv))
  check(
    '拒绝理由来自新守卫',
    errEv !== null && errEv.message.includes('cannot be archived directly'),
    errEv?.message,
  )
  check('拒绝后子任务目录未移动', taskDirExists(root, child))
  check('父任务 children 未被改动', JSON.stringify(readTask(root, 'tasks/12-09-p').children) === JSON.stringify([]))
  console.log('C5-PROBE-OK')
} finally {
  cleanup(root)
}

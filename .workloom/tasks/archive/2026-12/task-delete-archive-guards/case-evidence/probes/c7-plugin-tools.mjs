// C7 探针：插件工具注册捕获——名称、schema、计数与 archive 文案。
// 用法：node c7-plugin-tools.mjs <worktree>
// 前置：worktree 已 pnpm -r build（@workloom-ai/core 解析到 dist）。
import { join } from 'node:path'
import { check } from './lib-fixture.mjs'

const wt = process.argv[2]
if (!wt) throw new Error('usage: node c7-plugin-tools.mjs <worktree>')
const { registerTaskTools } = await import(join(wt, 'packages/dsh-workloom/src/tooling/tasks.ts'))

const registered = []
const ctx = { tools: { register(def) { registered.push(def); return () => {} } } }
registerTaskTools(ctx)

check('注册总数为 16', registered.length === 16, `actual=${registered.length}`)
check('registered[0] 为 create', registered[0]?.name === 'workloom_task_create', registered[0]?.name)

const byName = new Map(registered.map((d) => [d.name, d]))
const del = byName.get('workloom_task_delete')
const batch = byName.get('workloom_task_batch_delete')
const archive = byName.get('workloom_task_archive')
check('单删工具已注册', del !== undefined)
check('批量删除工具已注册', batch !== undefined)
check('archive 工具仍注册', archive !== undefined)

check('单删 required 恰为 taskPath', JSON.stringify(del?.parameters?.required) === JSON.stringify(['taskPath']))
check('单删 additionalProperties 为 false', del?.parameters?.additionalProperties === false)
check('单删无 force/reason/minItems', JSON.stringify(del?.parameters?.properties ?? {}) === JSON.stringify({ taskPath: del?.parameters?.properties?.taskPath }))
check('单删 output 为开放对象', del?.output?.schema?.type === 'object' && del?.output?.schema?.additionalProperties === true)
check('单删 output 带 renderTask 渲染器', typeof del?.output?.render === 'function' && del.output.render.name === 'renderTask')
check('单删 isConcurrencySafe 为真', del?.isConcurrencySafe?.() === true)

check('批量 required 恰为 taskPaths', JSON.stringify(batch?.parameters?.required) === JSON.stringify(['taskPaths']))
check('批量 items 为 string', batch?.parameters?.properties?.taskPaths?.items?.type === 'string')
check('批量 additionalProperties 为 false', batch?.parameters?.additionalProperties === false)
check('批量无 minItems', batch?.parameters?.properties?.taskPaths?.minItems === undefined)
check('批量 output 为开放对象', batch?.output?.schema?.type === 'object' && batch?.output?.schema?.additionalProperties === true)
check('批量 output 带 renderTask 渲染器', typeof batch?.output?.render === 'function' && batch.output.render.name === 'renderTask')
check('批量 isConcurrencySafe 为真', batch?.isConcurrencySafe?.() === true)

const archiveText = `${archive?.description ?? ''}\n${archive?.snippet ?? ''}`
check('archive 文案含 force 不可绕过口径', /force cannot bypass/i.test(archiveText), archiveText.slice(0, 160))
check('archive 文案含级联口径', /cascade/i.test(archiveText), archiveText.slice(0, 160))

console.log(JSON.stringify(registered.map((d) => ({ name: d.name, required: d.parameters?.required })), null, 2))
console.log('C7-PROBE-OK')

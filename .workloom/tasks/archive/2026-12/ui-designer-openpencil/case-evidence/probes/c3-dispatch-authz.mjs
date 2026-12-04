/**
 * C3 探针：四模式草稿解析（来自对齐记录而非标题）、角色×action 权限矩阵抽查、
 * UI Designer 工具面无 bash。
 * 用法：node c3-dispatch-authz.mjs <core-dist> <dsh-dist>
 */
import { join } from 'node:path'

const [coreDist, dshDist] = process.argv.slice(2)
if (coreDist === undefined || dshDist === undefined) throw new Error('usage: node c3-dispatch-authz.mjs <core-dist> <dsh-dist>')
const { readDesignDraft, collectDraftIssues } = await import(join(coreDist, 'task/design/prd.js'))
const { assertDesignActionAuthorized } = await import(join(dshDist, 'tooling/design-caller.js'))
const { buildAllowFilter } = await import(join(dshDist, 'dispatch/executor-dispatch.js'))

const out = { drafts: {}, matrix: {}, toolFace: {} }

// 1) 四模式草稿：required/existing/none/无小节（小修改类任务不声明设计方式）。
const prdOf = (section) => `# T\n\n## UI Design\n\n${section}\n`
out.drafts.required = readDesignDraft(prdOf('- Mode: required\n'))
out.drafts.existing = readDesignDraft(prdOf('- Mode: existing\n- Source: design/ui.fig\n'))
out.drafts.none = readDesignDraft(prdOf('- Mode: none\n- Reason: copy-only change\n'))
const noSection = { title: '小修改：调整按钮文案', prd: '# T\n\n## Goal\n\n文案微调\n' }
out.drafts.noSectionIssues = collectDraftIssues(noSection.prd).map((i) => i.code)
out.drafts.titleNotInferred = out.drafts.noSectionIssues.includes('DESIGN_MODE_MISSING')

// 2) 权限矩阵抽查（caller 直接构造；跨任务与阶段经 taskRelPath/stage 表达）。
const caller = (role, stage = 'aligning', taskRelPath = 'tasks/t1') => ({ root: '/tmp/x', role, childId: role === 'main' ? null : `child-${role}`, taskRelPath, stage })
const tryAuth = (c, action, taskRelPath = 'tasks/t1') => {
  try {
    assertDesignActionAuthorized({ caller: c, action, taskRelPath })
    return 'allow'
  } catch (error) {
    return `deny:${error.code}`
  }
}
out.matrix['ui-designer create'] = tryAuth(caller('ui-designer'), 'create')
out.matrix['frontend create'] = tryAuth(caller('frontend-developer'), 'create')
out.matrix['checker revise'] = tryAuth(caller('checker'), 'revise')
out.matrix['main adopt'] = tryAuth(caller('main'), 'adopt')
out.matrix['main create'] = tryAuth(caller('main'), 'create')
out.matrix['researcher inspect'] = tryAuth(caller('researcher'), 'inspect')
out.matrix['unknown identity'] = tryAuth(null, 'inspect')
out.matrix['cross task'] = tryAuth(caller('ui-designer'), 'create', 'tasks/other')
out.matrix['wrong stage'] = tryAuth(caller('ui-designer', 'implementing'), 'create')

// 3) UI Designer 工具面：无 bash，含 workloom_design。
const visible = new Set(['read', 'write', 'edit', 'glob', 'grep', 'bash', 'read_image', 'view_image', 'skill', 'workloom_design'])
const filter = buildAllowFilter(visible, undefined, 'ui-designer', 'required')
out.toolFace.allow = filter.allow
out.toolFace.hasBash = filter.allow.includes('bash')
out.toolFace.hasDesignTool = filter.allow.includes('workloom_design')

console.log(JSON.stringify(out, null, 2))

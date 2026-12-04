/**
 * C5 探针：frontend/checker 同版本交接。
 * 凭据落后 manifest 时 frontend 新派发/reinject/增量续接与 checker execution 均拒绝；
 * 重新盖章后放行；注入文本含 manifest/design.md 指针与 revision，不含 .fig 全文/base64/场景树。
 * 用法：node c5-handoff.mjs <core-dist>
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dist = process.argv[2]
if (dist === undefined) throw new Error('usage: node c5-handoff.mjs <core-dist>')
const { createTask } = await import(join(dist, 'task/storage/index.js'))
const { confirmPrd, confirmPlan, recordPlanReview } = await import(join(dist, 'task/state/index.js'))
const { createDesignService } = await import(join(dist, 'task/design/service.js'))
const { buildExecutorPrompt, buildExecutorIncrementalPrompt } = await import(join(dist, 'injection/prompt-compose.js'))

const builder = async ({ designNotes, assets }) => ({
  fig: Buffer.from(`FIG-${designNotes}`),
  designDoc: designNotes,
  previews: [{ name: 'preview.png', data: Buffer.from(`PNG-${designNotes}`) }],
  tokens: [{ name: 'tokens.json', data: '{}' }],
  assets,
})

const root = mkdtempSync(join(tmpdir(), 'workloom-c5-'))
mkdirSync(join(root, '.workloom'), { recursive: true })
writeFileSync(join(root, '.workloom/config.json'), '{}')
const out = {}
try {
  const [, created] = await createTask(root, { title: 'C5 Handoff' })
  const rel = created.taskRelPath
  const taskDir = join(root, '.workloom', rel)
  writeFileSync(join(taskDir, 'prd.md'), '# T\n\n## UI Design\n\n- Mode: required\n- Revision: 2\n')
  writeFileSync(join(taskDir, 'plan.md'), '# Plan\n\n## Design decisions\n\n- Design revision: 2\n\n## Steps\n\n- S1\n')
  const service = createDesignService(root, { builder })
  await service.create({ taskRelPath: rel, baseRevision: 0, mode: 'required', childId: 'owner-1', designNotes: 'v1' })
  await service.revise({ taskRelPath: rel, baseRevision: 1, childId: 'owner-1', designNotes: 'v2' })

  // 凭据停在 rev1（落后 manifest rev2）。
  confirmPrd(root, rel, { summary: 'prd v1', designRevision: 1 })
  recordPlanReview(root, rel, 'reviewing')
  recordPlanReview(root, rel, 'clean')
  confirmPlan(root, rel, { summary: 'plan v1', designRevision: 1 })

  const attempt = (role, first) => {
    const [err] = buildExecutorPrompt({ root, taskRelPath: rel, role, userPrompt: 'x', designMode: 'required', isFirstDispatch: first })
    return err === null ? 'allow' : `reject:${err.message.slice(0, 60)}`
  }
  out.stale = {
    'frontend new dispatch': attempt('frontend-developer', true),
    'frontend reinject': attempt('frontend-developer', false),
    'checker execution': attempt('checker', false),
  }
  try {
    buildExecutorIncrementalPrompt({ root, taskRelPath: rel, role: 'checker', userPrompt: 'x', designMode: 'required' })
    out.stale['checker incremental'] = 'allow'
  } catch (error) {
    out.stale['checker incremental'] = `reject:${String(error.message).slice(0, 60)}`
  }

  // 重新盖章到 rev2。
  confirmPrd(root, rel, { summary: 'prd v2', designRevision: 2 })
  recordPlanReview(root, rel, 'reviewing')
  recordPlanReview(root, rel, 'clean')
  confirmPlan(root, rel, { summary: 'plan v2', designRevision: 2 })
  const [feErr, feBuilt] = buildExecutorPrompt({ root, taskRelPath: rel, role: 'frontend-developer', userPrompt: 'x', designMode: 'required', isFirstDispatch: false })
  out.restamped = { 'frontend dispatch': feErr === null ? 'allow' : `reject:${feErr.message}` }
  if (feBuilt !== null) {
    const text = feBuilt.text
    out.injection = {
      hasManifestPointer: text.includes('design/manifest.json'),
      hasDesignDocPointer: text.includes('design.md'),
      mentionsRevision: /revision 2|Revision: 2|rev 2/i.test(text),
      hasFigBytes: text.includes('FIG-v2'),
      hasBase64: /base64/i.test(text),
      hasSceneTreeDump: text.includes('flattenTree'),
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
console.log(JSON.stringify(out, null, 2))

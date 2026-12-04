/**
 * C7 adopt 探针：用户桌面编辑后的真实递增验证。
 * 代用说明：当前运行插件为旧版（无 workloom_design 工具），adopt 经工具内部同一
 * core createDesignService 驱动；工具授权矩阵已由 C3 覆盖。
 * 流程：adopt 编辑前版本（baseRevision=0→rev1）→ adopt 编辑后版本（baseRevision=1→rev2），
 * 断言版本递增、manifest/stable views 更新、rev1 快照不可变保留、inspect 读回
 * BadgeText 为「状态 Status: 已编辑」（rev1 为「待编辑」）。
 * 派生物由注入的真实引擎 builder 从被 adopt 的 .fig 重渲染（PNG/tokens）。
 * 用法：node c7-adopt.mjs <core-dist> <font-path> <pre-fig> <post-fig>
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [dist, fontPath, preFig, postFig] = process.argv.slice(2)
if (dist === undefined || fontPath === undefined || preFig === undefined || postFig === undefined) {
  throw new Error('usage: node c7-adopt.mjs <core-dist> <font-path> <pre-fig> <post-fig>')
}
const { createTask } = await import(join(dist, 'task/storage/index.js'))
const { createDesignService } = await import(join(dist, 'task/design/service.js'))
const { createOpenPencilEngine } = await import(join(dist, 'task/design/openpencil-engine.js'))

const fontBytes = readFileSync(fontPath)
const engine = await createOpenPencilEngine()
await engine.configureFonts([{ family: 'WF Fixture Sans', bytes: fontBytes }])

/** 从被 adopt 的 .fig 重渲染派生物（真实引擎读回→PNG→tokens）。 */
const builder = async ({ designNotes, assets, sourceFig }) => {
  if (sourceFig === null || sourceFig === undefined) throw new Error('probe builder expects sourceFig')
  const temp = join(tmpdir(), `c7-adopt-${Date.now()}-${Math.random().toString(36).slice(2)}.fig`)
  writeFileSync(temp, sourceFig)
  try {
    const graph = await engine.readFig(temp)
    const pages = engine.getPages(graph)
    const firstPage = pages[0]
    const roots = firstPage === undefined ? [] : engine.flattenTree(graph, firstPage.id)
    const screen = roots.find((entry) => entry.depth === 1) ?? roots[0]
    const previews = []
    if (screen !== undefined) {
      const png = await engine.exportPng(graph, screen.id, 1)
      previews.push({ name: 'preview.png', data: png.data })
    }
    const exported = await engine.exportTokens(graph)
    const tokens = exported.files.map((file) => ({ name: file.name, data: file.data }))
    return { fig: sourceFig, designDoc: designNotes, previews, tokens, assets }
  } finally {
    rmSync(temp, { force: true })
  }
}

/** 读回指定 .fig 的全部 TEXT 节点内容（原始图节点 .text；getNode 投影的 characters 字段
 *  读的是不存在的属性，见 RESULT Open issues 的 P1）。 */
async function readTexts(figPath) {
  const graph = await engine.readFig(figPath)
  const texts = []
  for (const page of graph.getPages()) {
    for (const entry of graph.flattenTree(page.id)) {
      const node = entry.node
      if (node.type === 'TEXT') texts.push({ name: node.name, characters: node.text ?? '' })
    }
  }
  return texts
}

const out = { substitution: 'adopt driven via core createDesignService (same service the workloom_design tool wraps); tool authorization covered by C3' }
const root = mkdtempSync(join(tmpdir(), 'workloom-c7-'))
mkdirSync(join(root, '.workloom'), { recursive: true })
writeFileSync(join(root, '.workloom/config.json'), '{}')
try {
  const [, created] = await createTask(root, { title: 'C7 Adopt' })
  const rel = created.taskRelPath
  const taskDir = join(root, '.workloom', rel)
  const service = createDesignService(root, { builder })

  // adopt 编辑前版本 → rev1
  const r1 = await service.adopt({ taskRelPath: rel, baseRevision: 0, mode: 'required', sourcePath: preFig, designNotes: 'pre-edit desktop baseline' })
  const rev1Fig = readFileSync(join(taskDir, 'design', 'ui.fig'))
  const rev1SnapshotFig = readFileSync(join(taskDir, 'design', 'versions', '1', 'ui.fig'))
  out.adoptPre = {
    revision: r1.revision,
    manifestRevision: r1.manifest.revision,
    kind: r1.manifest.kind,
    stableFigEqualsPre: Buffer.compare(rev1Fig, readFileSync(preFig)) === 0,
    snapshotFigEqualsPre: Buffer.compare(rev1SnapshotFig, readFileSync(preFig)) === 0,
    previewBytes: existsSync(join(taskDir, 'design', 'previews', 'preview.png')) ? readFileSync(join(taskDir, 'design', 'previews', 'preview.png')).length : 0,
  }

  // adopt 编辑后版本 → rev2
  const r2 = await service.adopt({ taskRelPath: rel, baseRevision: 1, mode: 'required', sourcePath: postFig, designNotes: 'post-edit desktop badge' })
  const rev2Fig = readFileSync(join(taskDir, 'design', 'ui.fig'))
  const rev1AfterFig = readFileSync(join(taskDir, 'design', 'versions', '1', 'ui.fig'))
  out.adoptPost = {
    revision: r2.revision,
    manifestRevision: r2.manifest.revision,
    stableFigEqualsPost: Buffer.compare(rev2Fig, readFileSync(postFig)) === 0,
    rev1SnapshotPreserved: Buffer.compare(rev1AfterFig, readFileSync(preFig)) === 0,
    rev2SnapshotExists: existsSync(join(taskDir, 'design', 'versions', '2', 'ui.fig')),
    previewBytes: readFileSync(join(taskDir, 'design', 'previews', 'preview.png')).length,
  }

  // inspect 读回 BadgeText
  const view = await service.inspect({ taskRelPath: rel })
  const texts = await readTexts(join(taskDir, 'design', 'ui.fig'))
  const badge = texts.find((t) => t.name.includes('Badge')) ?? texts.find((t) => t.characters.includes('状态'))
  const preTexts = await readTexts(join(taskDir, 'design', 'versions', '1', 'ui.fig'))
  const preBadge = preTexts.find((t) => t.name.includes('Badge')) ?? preTexts.find((t) => t.characters.includes('状态'))
  out.inspect = {
    manifestRevision: view.revision,
    badgeTextRev2: badge?.characters ?? null,
    badgeTextRev1: preBadge?.characters ?? null,
    badgeIsEdited: badge?.characters === '状态 Status: 已编辑',
    badgeWasPreEdit: preBadge?.characters === '状态 Status: 待编辑',
    allTextsRev2: texts.map((t) => `${t.name}=${t.characters}`),
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
console.log(JSON.stringify(out, null, 2))

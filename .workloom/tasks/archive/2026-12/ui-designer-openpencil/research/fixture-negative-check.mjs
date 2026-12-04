// AC9 缺字检测：同一本地子集字体下，覆盖字符与未覆盖字符的检测差异。
// 在 /tmp/op-sdk 下用 `node --input-type=module < <path>` 运行。
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const { SceneGraph } = await import('@open-pencil/scene-graph')
const { renderJSX } = await import('@open-pencil/core/design-jsx')
const { fontManager, prepareGraphFonts, collectGraphFontRequirements, missingGraphFontScripts, textNeededFallbackScripts } = await import('@open-pencil/core/text')

const FAM = 'WF Fixture Sans'
const buf = await readFile(resolve(process.cwd(), 'fixture/WF-Fixture-Sans.ttf'))
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
fontManager.setOnlineFontProviders({ google: false, fontsource: false, bunny: false, fontshare: false })
fontManager.setHostFontCatalog([{ family: FAM, faces: [{ style: 'Regular', weight: 400, italic: false }] }])
fontManager.setHostFontLoader(async (family, style) => (family === FAM && style === 'Regular' ? ab.slice(0) : null))

const graph = new SceneGraph()
const page = graph.addPage('Glyph Probe')
const covered = await renderJSX(graph, `return <Text name="Covered" size={24} font="${FAM}">中文标题 English</Text>`, { parentId: page.id })
const uncovered = await renderJSX(graph, `return <Text name="Uncovered" size={24} font="${FAM}">缺字探测</Text>`, { parentId: page.id })
const ids = [covered[0].id, uncovered[0].id]
const status = await prepareGraphFonts(graph, ids)
const req = collectGraphFontRequirements(graph, ids)
console.log(JSON.stringify({
  faithful: status.faithful,
  issues: status.issues,
  faces: status.faces?.map((f) => ({ family: f.family, source: f.source, status: f.status })),
  defaultMissing: missingGraphFontScripts(req),
  strictMissing: missingGraphFontScripts(req, { treatUnknownCoverageAsMissing: true }),
  perNode: req.nodes.filter((n) => n.type === 'TEXT').map((n) => ({
    name: n.name, text: n.text, needed: textNeededFallbackScripts(n),
  })),
}, null, 2))

/**
 * task/design/openpencil-engine：本地 OpenPencil SDK 的底层能力 facade（design 子包内部）。
 *
 * 设计意图：
 * - core 只声明 @open-pencil/core 一个精确依赖，全部 SDK 符号经动态 import 按需加载，
 *   届时把冷导入开销从插件启动路径挪开；子路径只用 core 的公开 exports；
 * - 图句柄是不透明的 object，SDK 具体类型不穿出 facade，调用方只依赖本文件的结构类型；
 * - .fig 写入走 SDK 的 writeFileAtomic（失败不破坏旧文件）；PNG 用可释放的
 *   offscreen renderer，回调结束即 destroy，不长期使用进程级单例；
 * - 所有 SDK 异常统一映射为稳定 code 的 DesignEngineError。
 */

import { readFileSync } from 'node:fs'

import { classifyEngineError, DESIGN_ENGINE_ERROR_CODES } from './errors.ts'
import {
  configureOfflineFonts,
  prepareAndCheckFonts,
  type FontReport,
  type HostFontConfig,
} from './openpencil-fonts.ts'

/** SDK 模块类型（仅类型位，不触发运行时加载）。 */
type CoreModule = typeof import('@open-pencil/core')
type IoModule = typeof import('@open-pencil/core/io')
type JsxModule = typeof import('@open-pencil/core/design-jsx')
type LayoutModule = typeof import('@open-pencil/core/layout')
type FsModule = typeof import('@open-pencil/core/node/fs')
type FigModule = typeof import('@open-pencil/core/io/formats/fig')
type TokenModule = typeof import('@open-pencil/core/io/formats/design-tokens')
type CanvasModule = typeof import('@open-pencil/core/canvas')
type CanvasKitModule = typeof import('@open-pencil/core/canvaskit')

/** SDK 图句柄类型（用于内部断言 cast，不对外暴露）。 */
type SdkGraph = ReturnType<CoreModule['createDocumentGraph']>

/** 不透明图句柄（由本 facade 创建、消费）。 */
export type DesignGraph = object

/** SDK 界面主题值域（与 InterfaceTheme 对齐，不直接导出 SDK 类型）。 */
export type DesignTheme = 'light' | 'dark'

/** 页面投影。 */
export interface DesignPage {
  /** 页面 id。 */
  id: string
  /** 页面名。 */
  name: string
  /** 直接子节点 id。 */
  childIds: readonly string[]
}

/** JSX 渲染出的顶层节点投影。 */
export interface RenderedNode {
  /** 节点 id。 */
  id: string
  /** 节点名。 */
  name: string
  /** 节点类型。 */
  type: string
  /** SDK 对未支持属性的警告。 */
  warnings: string[]
}

/** 单节点投影（inspect 用）。 */
export interface NodeInfo {
  /** 节点 id。 */
  id: string
  /** 节点类型（COMPONENT/INSTANCE/FRAME/TEXT 等）。 */
  type: string
  /** 节点名。 */
  name: string
  /** INSTANCE 指向的 COMPONENT id。 */
  componentId?: string | null
  /** 宽度。 */
  width?: number
  /** 高度。 */
  height?: number
  /** TEXT 节点的文字内容。 */
  characters?: string
}

/** 子树条目投影。 */
export interface TreeEntry {
  /** 相对 depth。 */
  depth: number
  /** 节点 id。 */
  id: string
  /** 节点类型。 */
  type: string
  /** 节点名。 */
  name: string
}

/** 组件创建参数。 */
export interface CreateComponentParams {
  /** 组件名。 */
  name: string
  /** 宽。 */
  width?: number
  /** 高。 */
  height?: number
  /** x 坐标。 */
  x?: number
  /** y 坐标。 */
  y?: number
}

/** 实例创建参数。 */
export interface CreateInstanceParams {
  /** 实例名。 */
  name: string
  /** x 坐标。 */
  x?: number
  /** y 坐标。 */
  y?: number
}

/** PNG 导出结果。 */
export interface PngResult {
  /** PNG 原始字节。 */
  data: Uint8Array
  /** 字节数。 */
  bytes: number
  /** 导出警告。 */
  warnings: string[]
}

/** 设计变量导出结果。 */
export interface TokenResult {
  /** token 文件（名 + 内容）。 */
  files: { name: string; data: unknown }[]
  /** token 导出 issue。 */
  issues: unknown[]
}

/** OpenPencil 引擎 facade（全部底层能力的公共边界）。 */
export interface OpenPencilEngine {
  /** 关闭在线字体并注入本地字体字节。 */
  configureFonts(configs: readonly HostFontConfig[]): Promise<void>
  /** 建图。 */
  createGraph(theme?: DesignTheme): DesignGraph
  /** 新增页面并返回页面投影。 */
  addPage(graph: DesignGraph, name: string): DesignPage
  /** 列出页面。 */
  getPages(graph: DesignGraph): DesignPage[]
  /** 创建 COMPONENT 节点，返回其 id。 */
  createComponent(graph: DesignGraph, parentId: string, params: CreateComponentParams): string
  /** 创建 INSTANCE 节点，返回其 id。 */
  createInstance(graph: DesignGraph, componentId: string, parentId: string, params: CreateInstanceParams): string
  /** 渲染 Design JSX，返回顶层节点投影。 */
  renderJSX(graph: DesignGraph, jsx: string, parentId: string): Promise<RenderedNode[]>
  /** 计算并应用布局。 */
  applyLayout(graph: DesignGraph): void
  /** 按 id 读取节点投影。 */
  getNode(graph: DesignGraph, nodeId: string): NodeInfo
  /** 读取子树投影。 */
  flattenTree(graph: DesignGraph, parentId: string): TreeEntry[]
  /** 更新节点属性。 */
  updateNode(graph: DesignGraph, nodeId: string, props: Record<string, unknown>): void
  /** 原子写 .fig，返回字节数。 */
  writeFig(graph: DesignGraph, path: string): Promise<number>
  /** 读回 .fig 并 populate 全部页面。 */
  readFig(path: string): Promise<DesignGraph>
  /** 导出 PNG（按次创建并释放 renderer）。 */
  exportPng(graph: DesignGraph, nodeId: string, scale?: number): Promise<PngResult>
  /** 导出设计变量。 */
  exportTokens(graph: DesignGraph): Promise<TokenResult>
  /** 字体准备 + 覆盖门禁。 */
  prepareFonts(graph: DesignGraph, nodeIds: readonly string[]): Promise<FontReport>
}

/** 动态加载失败统一映射为 ENGINE_UNAVAILABLE。 */
async function loadModules(): Promise<{
  core: CoreModule
  ioMod: IoModule
  jsx: JsxModule
  layout: LayoutModule
  fs: FsModule
  fig: FigModule
  tokens: TokenModule
  canvas: CanvasModule
  canvasKit: CanvasKitModule
}> {
  try {
    const [core, ioMod, jsx, layout, fs, fig, tokens, canvas, canvasKit] = await Promise.all([
      import('@open-pencil/core'),
      import('@open-pencil/core/io'),
      import('@open-pencil/core/design-jsx'),
      import('@open-pencil/core/layout'),
      import('@open-pencil/core/node/fs'),
      import('@open-pencil/core/io/formats/fig'),
      import('@open-pencil/core/io/formats/design-tokens'),
      import('@open-pencil/core/canvas'),
      import('@open-pencil/core/canvaskit'),
    ])
    return { core, ioMod, jsx, layout, fs, fig, tokens, canvas, canvasKit }
  } catch (error) {
    throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.ENGINE_UNAVAILABLE)
  }
}

/**
 * 创建引擎 facade（动态加载全部公开符号，仅首次调用付出冷导入成本）。
 * @returns 引擎 facade
 */
export async function createOpenPencilEngine(): Promise<OpenPencilEngine> {
  const { core, ioMod, jsx, layout, fs, fig, tokens, canvas, canvasKit } = await loadModules()
  const io = new ioMod.IORegistry(ioMod.BUILTIN_IO_FORMATS)
  const asGraph = (graph: DesignGraph): SdkGraph => graph as SdkGraph

  return {
    configureFonts: configureOfflineFonts,

    createGraph(theme: DesignTheme = 'dark'): DesignGraph {
      try {
        return core.createDocumentGraph('design', theme) as DesignGraph
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    addPage(graph, name): DesignPage {
      try {
        const page = asGraph(graph).addPage(name)
        return {
          id: String(page.id),
          name: String(page.name),
          childIds: [...(page.childIds ?? [])].map(String),
        }
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    getPages(graph): DesignPage[] {
      try {
        return asGraph(graph).getPages().map((page) => ({
          id: String(page.id),
          name: String(page.name),
          childIds: [...(page.childIds ?? [])].map(String),
        }))
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    createComponent(graph, parentId, params): string {
      try {
        const node = asGraph(graph).createNode('COMPONENT', parentId, { ...params })
        if (node === null) throw new Error('failed to create COMPONENT node')
        return String(node.id)
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    createInstance(graph, componentId, parentId, params): string {
      try {
        const node = asGraph(graph).createInstance(componentId, parentId, { ...params })
        if (node === null) throw new Error('failed to create INSTANCE node')
        return String(node.id)
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    async renderJSX(graph, jsxText, parentId): Promise<RenderedNode[]> {
      try {
        const rendered = await jsx.renderJSX(asGraph(graph), jsxText, { parentId })
        return rendered.map((node) => ({
          id: String(node.id),
          name: String(node.name),
          type: String(node.type),
          warnings: (node.warnings ?? []).map(String),
        }))
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    applyLayout(graph): void {
      try {
        asGraph(graph).applyDerivedLayoutDuring(() => layout.computeAllLayouts(asGraph(graph)))
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    getNode(graph, nodeId): NodeInfo {
      try {
        const node = asGraph(graph).getNode(nodeId)
        if (node === undefined || node === null) {
          throw new Error(`node not found: ${nodeId}`)
        }
        return {
          id: String(node.id),
          type: String(node.type),
          name: String(node.name),
          ...(node.componentId !== undefined ? { componentId: String(node.componentId) } : {}),
          ...(node.width !== undefined ? { width: Number(node.width) } : {}),
          ...(node.height !== undefined ? { height: Number(node.height) } : {}),
          // JSX 与 .fig 来源的 TEXT 文本都在 node.text；characters 仅作旧来源兜底。
          ...(((node as { text?: unknown }).text ?? (node as { characters?: unknown }).characters) !== undefined
            ? {
                characters: String(
                  (node as { text?: unknown }).text ??
                    (node as { characters?: unknown }).characters,
                ),
              }
            : {}),
        }
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    flattenTree(graph, parentId): TreeEntry[] {
      try {
        return asGraph(graph).flattenTree(parentId).map((entry) => ({
          depth: Number(entry.depth),
          id: String(entry.node.id),
          type: String(entry.node.type),
          name: String(entry.node.name),
        }))
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    updateNode(graph, nodeId, props): void {
      try {
        asGraph(graph).updateNode(nodeId, props)
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    async writeFig(graph, path): Promise<number> {
      try {
        const doc = await io.writeDocument('fig', asGraph(graph) as never, { renderThumbnail: true })
        await fs.writeFileAtomic(path, doc.data, { symlink: 'follow' })
        return readFileSync(path).byteLength
      } catch (error) {
        throw classifyEngineError(error)
      }
    },

    async readFig(path): Promise<DesignGraph> {
      try {
        const bytes = readFileSync(path)
        const result = await io.readDocument({ name: path, data: bytes })
        const graph = result.graph as DesignGraph
        fig.populateAllFigPages(asGraph(graph))
        return graph
      } catch (error) {
        throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.UNSUPPORTED_FORMAT)
      }
    },

    async exportPng(graph, nodeId, scale = 1): Promise<PngResult> {
      try {
        const ck = await canvasKit.getCanvasKit()
        const result = await canvas.withOffscreenRenderer(ck, (renderer) =>
          io.exportContent(
            'png',
            { graph: asGraph(graph) as never, target: { scope: 'node', nodeId } },
            { scale },
            { canvasKit: ck, renderer },
          ),
        )
        if (result === null) {
          throw new Error('Failed to create CanvasKit offscreen renderer')
        }
        const exported = result as { data?: Uint8Array; warnings?: unknown[] }
        if (exported.data === undefined) {
          throw new Error('PNG export returned no data')
        }
        return {
          data: exported.data,
          bytes: exported.data.byteLength,
          warnings: (exported.warnings ?? []).map(String),
        }
      } catch (error) {
        throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.EXPORT_FAILED)
      }
    },

    async exportTokens(graph): Promise<TokenResult> {
      try {
        const result = tokens.exportDesignTokens(asGraph(graph) as never)
        return {
          files: result.files.map((file) => {
            const named = file as { name?: unknown; path?: unknown; data?: unknown; content?: unknown }
            return {
              name: String(named.name ?? named.path ?? 'tokens.json'),
              data: named.data ?? named.content,
            }
          }),
          issues: [...result.issues],
        }
      } catch (error) {
        throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.TOKEN_ISSUE)
      }
    },

    prepareFonts(graph, nodeIds): Promise<FontReport> {
      return prepareAndCheckFonts(asGraph(graph), nodeIds)
    },
  }
}

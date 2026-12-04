/**
 * task/design/openpencil-fonts：OpenPencil 离线字体配置与字形覆盖门禁（design 子包内部）。
 *
 * 设计意图：
 * - 默认 SDK 会联网拉 Google/Fontsource 字体，这里一次性关闭全部在线提供方，
 *   并改用宿主字体目录 + 本地字节 loader；零网络是本模块的硬约束；
 * - SDK 的 font status 只报「字体族缺失/替换」，不报「族存在但字形未覆盖」，
 *   因此 prepare 之后追加 collectGraphFontRequirements + 默认 missingGraphFontScripts；
 *   禁止 treatUnknownCoverageAsMissing（该选项只按脚本判定，会误报已覆盖文本）；
 * - 动态 import SDK 子路径，冷导入开销只在首次设计时产生；错误统一映射为稳定 code。
 */

import { classifyEngineError, DESIGN_ENGINE_ERROR_CODES, DesignEngineError } from './errors.ts'

/** 固定样例的本地字体族名（已改掉保留字体名，OFL 子集）。 */
export const FIXTURE_FONT_FAMILY = 'WF Fixture Sans'

/** 全部在线字体提供方关闭（SDK 默认开启，必须显式关掉）。 */
const OFFLINE_PROVIDERS = Object.freeze({
  google: false,
  fontsource: false,
  bunny: false,
  fontshare: false,
})

/** 单个本地字体配置（字节由调用方从磁盘读入，不在本模块做 IO）。 */
export interface HostFontConfig {
  /** 字体族名（必须与 Design JSX 的 font 属性一致）。 */
  family: string
  /** TTF/OTF 原始字节。 */
  bytes: Uint8Array
  /** 字形样式，缺省 Regular。 */
  style?: string
  /** 字重，缺省 400。 */
  weight?: number
  /** 是否斜体，缺省 false。 */
  italic?: boolean
}

/** 字体面报告（只读投影）。 */
export interface FontFaceReport {
  /** 字体族名。 */
  family: string
  /** 来源（local/bundled）。 */
  source: string
  /** 可用状态。 */
  status: string
}

/** 字体准备与覆盖报告。 */
export interface FontReport {
  /** SDK 报告是否忠实（无替换）。 */
  faithful: boolean
  /** SDK 报告的字体 issue（族缺失/替换）。 */
  issues: unknown[]
  /** 解析到的字体面。 */
  faces: FontFaceReport[]
  /** 默认口径检出的未覆盖脚本（空数组表示覆盖完整）。 */
  missingScripts: string[]
}

/** 把 Uint8Array 的安全切片转成 ArrayBuffer（SDK loader 需要独立 buffer）。 */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/**
 * 关闭在线字体并注入本地字体字节（幂等：每次调用整体替换目录与 loader）。
 * @param configs 至少一个本地字体配置
 */
export async function configureOfflineFonts(configs: readonly HostFontConfig[]): Promise<void> {
  if (configs.length === 0) {
    throw new DesignEngineError(
      DESIGN_ENGINE_ERROR_CODES.INVALID_REQUEST,
      'at least one local font is required for offline design',
    )
  }
  try {
    const text = await import('@open-pencil/core/text')
    text.fontManager.setOnlineFontProviders(OFFLINE_PROVIDERS)
    text.fontManager.setHostFontCatalog(
      configs.map((config) => ({
        family: config.family,
        faces: [
          {
            style: config.style ?? 'Regular',
            weight: config.weight ?? 400,
            italic: config.italic ?? false,
          },
        ],
      })),
    )
    const byKey = new Map(
      configs.map((config) => [`${config.family}\u0000${config.style ?? 'Regular'}`, config]),
    )
    text.fontManager.setHostFontLoader(async (family: string, style: string) => {
      const config = byKey.get(`${family}\u0000${style}`)
      return config === undefined ? null : toArrayBuffer(config.bytes)
    })
  } catch (error) {
    throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.ENGINE_UNAVAILABLE)
  }
}

/**
 * 检查字体准备状态与字形覆盖（纯检查，不因缺字抛错，便于测试观测报告）。
 * @param graph SDK 图句柄
 * @param nodeIds 需要准备字体的节点 id
 * @returns 字体与覆盖报告
 */
export async function inspectFonts(graph: object, nodeIds: readonly string[]): Promise<FontReport> {
  try {
    const text = await import('@open-pencil/core/text')
    const targetGraph = graph as Parameters<typeof text.prepareGraphFonts>[0]
    const targetIds = [...nodeIds] as Parameters<typeof text.prepareGraphFonts>[1]
    const status = await text.prepareGraphFonts(targetGraph, targetIds)
    const requirements = text.collectGraphFontRequirements(targetGraph, targetIds)
    // 关键：默认选项。strict 的 treatUnknownCoverageAsMissing 会误报已覆盖文本。
    const missing = text.missingGraphFontScripts(requirements)
    return {
      faithful: status.faithful,
      issues: [...(status.issues ?? [])],
      faces: (status.faces ?? []).map((face) => ({
        family: String(face.family),
        source: String(face.source),
        status: String(face.status),
      })),
      missingScripts: [...missing],
    }
  } catch (error) {
    throw classifyEngineError(error)
  }
}

/**
 * 字体门禁：族缺失/替换报 FONT_MISSING，默认检查发现未覆盖脚本报 FONT_NOT_COVERED。
 * @param graph SDK 图句柄
 * @param nodeIds 需要准备字体的节点 id
 * @returns 通过时的字体报告
 */
export async function prepareAndCheckFonts(
  graph: object,
  nodeIds: readonly string[],
): Promise<FontReport> {
  const report = await inspectFonts(graph, nodeIds)
  if (!report.faithful || report.issues.length > 0) {
    throw new DesignEngineError(
      DESIGN_ENGINE_ERROR_CODES.FONT_MISSING,
      'required fonts are missing or substituted',
      report.issues,
    )
  }
  if (report.missingScripts.length > 0) {
    throw new DesignEngineError(
      DESIGN_ENGINE_ERROR_CODES.FONT_NOT_COVERED,
      `fonts do not cover scripts: ${report.missingScripts.join(', ')}`,
      report.missingScripts,
    )
  }
  return report
}

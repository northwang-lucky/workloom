/**
 * task/design/errors：OpenPencil 引擎错误的稳定分类（design 子包内部）。
 *
 * 设计意图：
 * - SDK 抛普通 Error、导出用 warnings/issues 表达，调用方不能按文案猜错因；
 *   这里把三类来源（SDK 异常、字体状态、导出结果）统一映射为固定 code；
 * - 分类只按公开可知的信号（错误文案关键片段、结构化 issue），不读取 SDK 内部状态；
 * - 纯模块、零 IO、运行时文案英文。
 */

/** 稳定错误 code（调用方按 code 分支，不解析文案）。 */
export const DESIGN_ENGINE_ERROR_CODES = Object.freeze({
  /** SDK 模块或 CanvasKit 无法加载。 */
  ENGINE_UNAVAILABLE: 'ENGINE_UNAVAILABLE',
  /** 文档格式不支持读或写。 */
  UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
  /** 字体族缺失或被替换。 */
  FONT_MISSING: 'FONT_MISSING',
  /** 字体族可用但字形未覆盖（字符 coverage 盲区）。 */
  FONT_NOT_COVERED: 'FONT_NOT_COVERED',
  /** JSX 未支持的属性（警告，不静默丢弃）。 */
  UNSUPPORTED_JSX: 'UNSUPPORTED_JSX',
  /** 布局/渲染失败。 */
  RENDER_FAILED: 'RENDER_FAILED',
  /** 导出（PNG/tokens）失败。 */
  EXPORT_FAILED: 'EXPORT_FAILED',
  /** 请求本身非法（空字体、无效目标等）。 */
  INVALID_REQUEST: 'INVALID_REQUEST',
  /** 设计变量导出存在 issue。 */
  TOKEN_ISSUE: 'TOKEN_ISSUE',
} as const)

/** 稳定错误 code 单值类型。 */
export type DesignEngineErrorCode = (typeof DESIGN_ENGINE_ERROR_CODES)[keyof typeof DESIGN_ENGINE_ERROR_CODES]

/** 引擎错误（带稳定 code 与可选结构化 detail）。 */
export class DesignEngineError extends Error {
  /** 稳定错误 code。 */
  readonly code: DesignEngineErrorCode
  /** 结构化附加信息（字体 issue、SDK 原始错误等）。 */
  readonly detail?: unknown

  /**
   * @param code 稳定错误 code
   * @param message 英文可读文案
   * @param detail 结构化附加信息
   */
  constructor(code: DesignEngineErrorCode, message: string, detail?: unknown) {
    super(message)
    this.name = 'DesignEngineError'
    this.code = code
    this.detail = detail
  }
}

/**
 * 是否本模块定义的引擎错误。
 * @param value 待判定值
 * @returns 判定结果
 */
export function isDesignEngineError(value: unknown): value is DesignEngineError {
  return value instanceof DesignEngineError
}

/** 消息关键片段 → 稳定 code（顺序：具体在前、兜底在后）。 */
const MESSAGE_RULES: readonly (readonly [RegExp, DesignEngineErrorCode])[] = [
  [/cannot find module|err_module_not_found|failed to load canvaskit/i, DESIGN_ENGINE_ERROR_CODES.ENGINE_UNAVAILABLE],
  [/unsupported document format|format does not support/i, DESIGN_ENGINE_ERROR_CODES.UNSUPPORTED_FORMAT],
  [/nothing to export|export target|no such node|node not found/i, DESIGN_ENGINE_ERROR_CODES.EXPORT_FAILED],
  [/unsupported prop/i, DESIGN_ENGINE_ERROR_CODES.UNSUPPORTED_JSX],
  [/glyph|coverage/i, DESIGN_ENGINE_ERROR_CODES.FONT_NOT_COVERED],
  [/font/i, DESIGN_ENGINE_ERROR_CODES.FONT_MISSING],
]

/**
 * 把任意异常映射为稳定分类的引擎错误（已是本类时原样返回）。
 * @param error 原始异常
 * @param fallback 无匹配规则时的兜底 code
 * @returns 分类后的引擎错误
 */
export function classifyEngineError(
  error: unknown,
  fallback: DesignEngineErrorCode = DESIGN_ENGINE_ERROR_CODES.RENDER_FAILED,
): DesignEngineError {
  if (isDesignEngineError(error)) return error
  const message = error instanceof Error ? error.message : String(error)
  for (const [pattern, code] of MESSAGE_RULES) {
    if (pattern.test(message)) return new DesignEngineError(code, message, error)
  }
  return new DesignEngineError(fallback, message, error)
}

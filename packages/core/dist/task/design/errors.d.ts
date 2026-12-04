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
export declare const DESIGN_ENGINE_ERROR_CODES: Readonly<{
    /** SDK 模块或 CanvasKit 无法加载。 */
    readonly ENGINE_UNAVAILABLE: "ENGINE_UNAVAILABLE";
    /** 文档格式不支持读或写。 */
    readonly UNSUPPORTED_FORMAT: "UNSUPPORTED_FORMAT";
    /** 字体族缺失或被替换。 */
    readonly FONT_MISSING: "FONT_MISSING";
    /** 字体族可用但字形未覆盖（字符 coverage 盲区）。 */
    readonly FONT_NOT_COVERED: "FONT_NOT_COVERED";
    /** JSX 未支持的属性（警告，不静默丢弃）。 */
    readonly UNSUPPORTED_JSX: "UNSUPPORTED_JSX";
    /** 布局/渲染失败。 */
    readonly RENDER_FAILED: "RENDER_FAILED";
    /** 导出（PNG/tokens）失败。 */
    readonly EXPORT_FAILED: "EXPORT_FAILED";
    /** 请求本身非法（空字体、无效目标等）。 */
    readonly INVALID_REQUEST: "INVALID_REQUEST";
    /** 设计变量导出存在 issue。 */
    readonly TOKEN_ISSUE: "TOKEN_ISSUE";
}>;
/** 稳定错误 code 单值类型。 */
export type DesignEngineErrorCode = (typeof DESIGN_ENGINE_ERROR_CODES)[keyof typeof DESIGN_ENGINE_ERROR_CODES];
/** 引擎错误（带稳定 code 与可选结构化 detail）。 */
export declare class DesignEngineError extends Error {
    /** 稳定错误 code。 */
    readonly code: DesignEngineErrorCode;
    /** 结构化附加信息（字体 issue、SDK 原始错误等）。 */
    readonly detail?: unknown;
    /**
     * @param code 稳定错误 code
     * @param message 英文可读文案
     * @param detail 结构化附加信息
     */
    constructor(code: DesignEngineErrorCode, message: string, detail?: unknown);
}
/**
 * 是否本模块定义的引擎错误。
 * @param value 待判定值
 * @returns 判定结果
 */
export declare function isDesignEngineError(value: unknown): value is DesignEngineError;
/**
 * 把任意异常映射为稳定分类的引擎错误（已是本类时原样返回）。
 * @param error 原始异常
 * @param fallback 无匹配规则时的兜底 code
 * @returns 分类后的引擎错误
 */
export declare function classifyEngineError(error: unknown, fallback?: DesignEngineErrorCode): DesignEngineError;

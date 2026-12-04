/**
 * task/design/prd：从 prd.md 提取 UI Design 小节并收集设计草稿 issue（纯函数）。
 *
 * 设计意图：
 * - 小节标题单源：与 state/audit 的 UI_DESIGN_SECTION 同值，design 子包自持常量，
 *   不反向依赖 state（依赖方向由 core 分层约束）；
 * - 只做文本提取与草稿解析，不读文件、不检查产物存在；「草稿可读、ready 单独判定」
 *   与 doc-review 同哲学，确认态校验由步骤 8 的 collectConfirmationIssues 承接；
 * - 无 UI Design 小节视为缺 mode（不从任务标题或正文推断设计方式）。
 */
import { type DesignDraftResult, type DesignIssue, type DesignManifest } from './model.ts';
/** UI Design 小节标题（与 state/audit 的 UI_DESIGN_SECTION 同值）。 */
export declare const UI_DESIGN_SECTION = "## UI Design";
/**
 * 提取 UI Design 小节正文（纯函数）：自标题行后取到下一个任意级标题行前；
 * 无该小节返回 null（调用方据此给 DESIGN_MODE_MISSING，不推断）。
 * @param prd prd.md 全文
 * @returns 小节正文，或 null
 */
export declare function extractUiDesignSection(prd: string): string | null;
/**
 * 从 prd.md 读取设计草稿（纯函数）：提取 UI Design 小节后走 parseDesignDraft；
 * 无小节时给 DESIGN_MODE_MISSING（不从标题推断）。
 * @param prd prd.md 全文
 * @returns 草稿解析结果
 */
export declare function readDesignDraft(prd: string): DesignDraftResult;
/**
 * 从 prd.md 收集草稿 issue（纯函数）：readDesignDraft 的 issue 投影，供 PRD
 * review 的草稿可读判定消费；步骤 8 的 collectConfirmationIssues 在其之上叠加
 * 确认态版本校验。
 * @param prd prd.md 全文
 * @returns 稳定 issue 列表
 */
export declare function collectDraftIssues(prd: string): DesignIssue[];
/**
 * 从 prd.md 提取确认态 revision 原始串（UI Design 小节的 `Revision:` 行）。
 * @param prd prd.md 全文
 * @returns 原始串或 null（缺失）
 */
export declare function readPrdDesignRevision(prd: string): string | null;
/**
 * 确认态校验：草稿可读之后，还要完整快照、已物化 stable views、ownerSession 规则
 * 与 PRD 正整数 revision 且与 manifest 一致。零 IO，输入由调用方提供。
 * @param prd prd.md 全文
 * @param manifest 当前 manifest（null = 尚无设计快照）
 * @param stableViewsPresent stable views 是否齐全
 * @returns 稳定 issue 列表（空数组 = 确认就绪）
 */
export declare function collectConfirmationIssues(prd: string, manifest: DesignManifest | null, stableViewsPresent: boolean): DesignIssue[];

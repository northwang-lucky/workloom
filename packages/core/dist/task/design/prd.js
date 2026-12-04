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
import { DESIGN_ISSUE_CODES, DESIGN_KINDS, parseConfirmationRevision, parseDesignDraft, } from "./model.js";
/** UI Design 小节标题（与 state/audit 的 UI_DESIGN_SECTION 同值）。 */
export const UI_DESIGN_SECTION = '## UI Design';
/** 小节标题行匹配（整行精确匹配，避免正文里提到标题被误判）。 */
const SECTION_HEADING = /^## UI Design[ \t]*$/;
/**
 * 提取 UI Design 小节正文（纯函数）：自标题行后取到下一个任意级标题行前；
 * 无该小节返回 null（调用方据此给 DESIGN_MODE_MISSING，不推断）。
 * @param prd prd.md 全文
 * @returns 小节正文，或 null
 */
export function extractUiDesignSection(prd) {
    const lines = prd.split('\n');
    let start = -1;
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (line !== undefined && SECTION_HEADING.test(line.trimEnd())) {
            start = i + 1;
            break;
        }
    }
    if (start === -1)
        return null;
    const body = [];
    for (let i = start; i < lines.length; i += 1) {
        const line = lines[i];
        if (line === undefined)
            continue;
        if (/^#+[ \t]/.test(line))
            break;
        body.push(line);
    }
    return body.join('\n');
}
/**
 * 从 prd.md 读取设计草稿（纯函数）：提取 UI Design 小节后走 parseDesignDraft；
 * 无小节时给 DESIGN_MODE_MISSING（不从标题推断）。
 * @param prd prd.md 全文
 * @returns 草稿解析结果
 */
export function readDesignDraft(prd) {
    const section = extractUiDesignSection(prd);
    if (section === null) {
        return {
            draft: null,
            issues: [
                {
                    code: DESIGN_ISSUE_CODES.MODE_MISSING,
                    field: 'mode',
                    message: 'prd.md has no UI Design section with a design mode declaration',
                },
            ],
        };
    }
    return parseDesignDraft(section);
}
/**
 * 从 prd.md 收集草稿 issue（纯函数）：readDesignDraft 的 issue 投影，供 PRD
 * review 的草稿可读判定消费；步骤 8 的 collectConfirmationIssues 在其之上叠加
 * 确认态版本校验。
 * @param prd prd.md 全文
 * @returns 稳定 issue 列表
 */
export function collectDraftIssues(prd) {
    return readDesignDraft(prd).issues;
}
/**
 * 从 prd.md 提取确认态 revision 原始串（UI Design 小节的 `Revision:` 行）。
 * @param prd prd.md 全文
 * @returns 原始串或 null（缺失）
 */
export function readPrdDesignRevision(prd) {
    const section = extractUiDesignSection(prd);
    if (section === null)
        return null;
    for (const line of section.split('\n')) {
        const match = /^\s*[-*+]?\s*revision\s*:\s*(.*)$/i.exec(line);
        if (match !== null)
            return match[1]?.trim() ?? null;
    }
    return null;
}
/**
 * 确认态校验：草稿可读之后，还要完整快照、已物化 stable views、ownerSession 规则
 * 与 PRD 正整数 revision 且与 manifest 一致。零 IO，输入由调用方提供。
 * @param prd prd.md 全文
 * @param manifest 当前 manifest（null = 尚无设计快照）
 * @param stableViewsPresent stable views 是否齐全
 * @returns 稳定 issue 列表（空数组 = 确认就绪）
 */
export function collectConfirmationIssues(prd, manifest, stableViewsPresent) {
    const issues = [];
    if (manifest === null) {
        issues.push({
            code: DESIGN_ISSUE_CODES.REVISION_INVALID,
            field: 'revision',
            message: 'no design manifest exists to confirm',
        });
        return issues;
    }
    const raw = readPrdDesignRevision(prd);
    const parsed = parseConfirmationRevision(raw);
    if (parsed.issue !== null || parsed.revision === null) {
        issues.push(parsed.issue ?? {
            code: DESIGN_ISSUE_CODES.REVISION_INVALID,
            field: 'revision',
            message: 'prd must declare a positive design revision',
        });
    }
    else if (parsed.revision !== manifest.revision) {
        issues.push({
            code: DESIGN_ISSUE_CODES.REVISION_MISMATCH,
            field: 'revision',
            message: `prd revision ${parsed.revision} does not match manifest revision ${manifest.revision}`,
        });
    }
    if (!stableViewsPresent || manifest.paths.snapshot === '') {
        issues.push({
            code: DESIGN_ISSUE_CODES.SNAPSHOT_INCOMPLETE,
            field: 'snapshot',
            message: 'immutable snapshot or stable views are incomplete',
        });
    }
    if (manifest.kind === DESIGN_KINDS.EDITABLE) {
        if (typeof manifest.ownerSession !== 'string' || manifest.ownerSession.trim() === '') {
            issues.push({
                code: DESIGN_ISSUE_CODES.OWNER_INVALID,
                field: 'ownerSession',
                message: 'editable snapshot requires an ownerSession',
            });
        }
    }
    else if (manifest.ownerSession !== null) {
        issues.push({
            code: DESIGN_ISSUE_CODES.OWNER_INVALID,
            field: 'ownerSession',
            message: 'reference snapshot must not carry an ownerSession',
        });
    }
    return issues;
}
//# sourceMappingURL=prd.js.map
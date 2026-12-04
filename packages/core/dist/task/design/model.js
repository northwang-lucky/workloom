/**
 * task/design/model：设计草稿声明、manifest 指针与动作值域（design 子包共享基底）。
 *
 * 设计意图：
 * - 草稿声明只解析模式与必填字段，不要求 revision、不检查文件是否存在：
 *   「草稿可读、ready 单独判定」与 doc-review 同哲学，确认态校验留给步骤 8；
 * - manifest 是唯一当前版本指针，快照目录按 revision 不可变；本模块只给路径模型，
 *   物化与提交由步骤 4 的设计服务承接；
 * - 全部 issue code 稳定（英文短码），运行时文案英文；纯常量与纯函数、零 IO、
 *   零跨子包依赖。
 */
/** 错误消息前缀（运行时文案英文）。 */
export const ERR_PREFIX = 'workloom design';
/** 设计方式（PRD UI Design 小节显式声明的三值；运行时不从标题推断）。 */
export const DESIGN_MODES = Object.freeze({
    REQUIRED: 'required',
    EXISTING: 'existing',
    NONE: 'none',
});
/** 设计动作（workloom_design 工具的五值）。 */
export const DESIGN_ACTIONS = Object.freeze({
    CREATE: 'create',
    REVISE: 'revise',
    ADOPT: 'adopt',
    EXPORT: 'export',
    INSPECT: 'inspect',
});
/** manifest provider 值域（本地 SDK 引擎 / 只读参考包）。 */
export const DESIGN_PROVIDERS = Object.freeze({
    OPENPENCIL: 'openpencil',
    REFERENCE: 'reference',
});
/** manifest kind 值域（可编辑 fig 快照 / 只读来源包）。 */
export const DESIGN_KINDS = Object.freeze({
    EDITABLE: 'editable',
    REFERENCE: 'reference',
});
/** 草稿声明字段键（PRD 行键，大小写不敏感）。 */
export const DRAFT_FIELDS = Object.freeze({
    MODE: 'mode',
    SOURCE: 'source',
    REASON: 'reason',
    REVISION: 'revision',
});
/** 稳定 issue code（草稿与确认态校验共用；调用方按 code 判定，不解析文案）。 */
export const DESIGN_ISSUE_CODES = Object.freeze({
    MODE_MISSING: 'DESIGN_MODE_MISSING',
    MODE_INVALID: 'DESIGN_MODE_INVALID',
    FIELD_DUPLICATE: 'DESIGN_FIELD_DUPLICATE',
    SOURCE_REQUIRED: 'DESIGN_SOURCE_REQUIRED',
    REASON_REQUIRED: 'DESIGN_REASON_REQUIRED',
    REVISION_INVALID: 'DESIGN_REVISION_INVALID',
    /** 文档声明的 revision 与当前 manifest 不一致。 */
    REVISION_MISMATCH: 'DESIGN_REVISION_MISMATCH',
    /** 快照产物或 stable views 不完整。 */
    SNAPSHOT_INCOMPLETE: 'DESIGN_SNAPSHOT_INCOMPLETE',
    /** required 快照缺 ownerSession，或 reference 快照不允许 ownerSession。 */
    OWNER_INVALID: 'DESIGN_OWNER_INVALID',
});
/** 设计产物路径（任务相对路径，正斜杠；稳定视图与不可变快照分列）。 */
export const DESIGN_PATHS = Object.freeze({
    /** 设计目录。 */
    dir: 'design',
    /** 唯一当前版本指针。 */
    pointer: 'design/manifest.json',
    /** 不可变快照根。 */
    versionsDir: 'design/versions',
    /** 稳定可编辑源视图。 */
    fig: 'design/ui.fig',
    /** 稳定设计说明文档。 */
    designDoc: 'design/design.md',
    /** 稳定预览目录。 */
    previews: 'design/previews',
    /** 稳定设计变量目录。 */
    tokens: 'design/tokens',
    /** 稳定本地资源目录。 */
    assets: 'design/assets',
    /** UI Designer 唯一可写的输入目录。 */
    authoring: 'design/authoring',
});
/** required 模式缺省 source（create 前可预填的可编辑源视图）。 */
export const DEFAULT_REQUIRED_SOURCE = 'design/ui.fig';
/** 不可变快照目录（任务相对路径）：design/versions/&lt;revision&gt;。 */
export function designSnapshotDir(revision) {
    return `${DESIGN_PATHS.versionsDir}/${revision}`;
}
/** 快照内 manifest 路径（任务相对路径）。 */
export function designSnapshotManifest(revision) {
    return `${designSnapshotDir(revision)}/manifest.json`;
}
/** 构造一个 design issue（内部）。 */
function issue(code, field, message) {
    return { code, field, message };
}
/**
 * 解析草稿声明正文（纯函数）：逐行取 `Key: value`（允许 `- ` 列表前缀），键名
 * 大小写不敏感；未知键与无冒号行视作说明正文忽略（不从不结构化文本推断模式）。
 * 重复字段、非法 mode、existing 缺 source、none 缺 reason 返回稳定 issue code；
 * 草稿阶段不要求 revision、不检查文件存在。
 * @param body UI Design 小节正文
 * @returns 草稿解析结果
 */
export function parseDesignDraft(body) {
    const fields = new Map();
    const issues = [];
    const allowed = new Set(Object.values(DRAFT_FIELDS));
    for (const rawLine of body.split('\n')) {
        const line = rawLine.trim().replace(/^[-*+]\s+/, '').trim();
        const match = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(line);
        if (match === null)
            continue;
        const rawKey = match[1];
        const rawValue = match[2];
        if (rawKey === undefined || rawValue === undefined)
            continue;
        const key = rawKey.toLowerCase();
        if (!allowed.has(key))
            continue;
        if (fields.has(key)) {
            issues.push(issue(DESIGN_ISSUE_CODES.FIELD_DUPLICATE, key, `duplicate field "${key}"`));
            continue;
        }
        fields.set(key, rawValue.trim());
    }
    const rawMode = fields.get(DRAFT_FIELDS.MODE);
    if (rawMode === undefined || rawMode === '') {
        issues.push(issue(DESIGN_ISSUE_CODES.MODE_MISSING, DRAFT_FIELDS.MODE, 'design mode is required'));
    }
    else if (!Object.values(DESIGN_MODES).includes(rawMode)) {
        issues.push(issue(DESIGN_ISSUE_CODES.MODE_INVALID, DRAFT_FIELDS.MODE, `unknown design mode "${rawMode}"`));
    }
    const mode = rawMode;
    const rawSource = fields.get(DRAFT_FIELDS.SOURCE) ?? null;
    const rawReason = fields.get(DRAFT_FIELDS.REASON) ?? null;
    if (mode === DESIGN_MODES.EXISTING && (rawSource === null || rawSource === '')) {
        issues.push(issue(DESIGN_ISSUE_CODES.SOURCE_REQUIRED, DRAFT_FIELDS.SOURCE, 'existing mode requires a source'));
    }
    if (mode === DESIGN_MODES.NONE && (rawReason === null || rawReason === '')) {
        issues.push(issue(DESIGN_ISSUE_CODES.REASON_REQUIRED, DRAFT_FIELDS.REASON, 'none mode requires a reason'));
    }
    const draft = issues.length === 0
        ? {
            mode,
            source: mode === DESIGN_MODES.REQUIRED ? (rawSource ?? DEFAULT_REQUIRED_SOURCE) : rawSource,
            reason: rawReason,
            revision: fields.get(DRAFT_FIELDS.REVISION) ?? null,
        }
        : null;
    return { draft, issues };
}
/**
 * 确认态 revision 解析（纯函数）：仅接受正整数（无前导零、无空白、无符号），
 * 供步骤 8 的 PRD/PLAN 版本一致性硬守卫复用；草稿解析不调用本函数。
 * @param value 待校验的 revision 原始串
 * @returns 正整数与 null issue，或 null revision 与稳定 issue
 */
export function parseConfirmationRevision(value) {
    if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
        return {
            revision: null,
            issue: issue(DESIGN_ISSUE_CODES.REVISION_INVALID, DRAFT_FIELDS.REVISION, 'design revision must be a positive integer'),
        };
    }
    return { revision: Number(value), issue: null };
}
//# sourceMappingURL=model.js.map
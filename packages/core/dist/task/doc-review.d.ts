/**
 * doc-review：任务文档复核服务的 runtime 无关编排（TypeScript）。
 * workloom_task_align（PRD/PLAN review 与 confirm）与 workloom_task_case
 * （CASE review-only）共用同一编排模块，按 target 分段。
 *
 * 设计意图：
 * - align review 只读：按 target 返回 PRD 或 PLAN 的内容快照、结构诊断与现有
 *   确认记录（零写盘）；不完整的草稿照样可读，就绪与否由 readyToConfirm 表达；
 * - align confirm 同步全链路：内容 blocker（prd-structure 单一解析器）聚合拒绝
 *   → summary（人工确认必填；semi/auto 的 PLAN 与 auto 的 PRD 自动记录）→
 *   只经 task/state 的确认迁移窄写口原子落盘（confirmPrd / confirmPlan）；
 *   确认记录含 passedAt/summary/source/autonomy，无哈希，每次确认刷新为最近一次；
 * - PLAN 确认要求 PRD 已有确认记录且 planReview 轨道 clean（守卫在状态机硬校验，
 *   与 autonomy 无关；light 模式豁免——与 plan-confirmed 的 light 豁免对齐）；
 * - case review 只读：CASE 由主会话对照 PRD、PLAN 与实际代码复核；复核满意后
 *   直接续接同一 designSession 执行，不写任何复核凭证；
 * - cwd/root/task 解析与 task-ops 同款（requireWorkloomCwd + resolveTaskRelPath +
 *   findWorkloomRoot），adapter 只负责投影返回与主会话限制。
 */
import type { CaseStructureIssue } from './case-structure.ts';
import type { DesignConfirmResult } from './design/align.ts';
import type { TaskAlignmentRecord, TaskDesignConfirmationRecord, TaskPlanConfirmationRecord, TaskStatusValue } from './storage/index.ts';
/** 确认对象：prd（缺省，兼容旧调用）、plan 或 design（semi 设计确认）。 */
export type AlignTarget = 'prd' | 'plan' | 'design';
/** 结构诊断的公共形态（PRD 与 PLAN 结构分类器产物形状一致，section 字段可选）。 */
export type ConfirmStructureIssue = {
    code: string;
    message: string;
};
/**
 * review 成功结果：内容快照 + 结构诊断 + 现有确认记录（零写盘）。
 * target=prd 时只填 prd 侧字段；target=plan 时 plan 为 PLAN 快照，
 * 结构问题来自 PLAN 分类器（PLAN 缺失同样以结构问题表达，不报错）。
 */
export interface AlignReviewResult {
    action: 'review';
    target: AlignTarget;
    taskRelPath: string;
    status: TaskStatusValue;
    prd: string | null;
    /** target=plan 时的 PLAN 快照；target=prd 恒为 null。 */
    plan: string | null;
    /** 当前确认对象的结构问题（PRD：H1 → 骨架小节 → R/AC 追踪；PLAN：标题/Steps/字段/AC 覆盖）。 */
    structureIssues: ConfirmStructureIssue[];
    /** structureIssues 的英文文案投影，供主会话直接展示。 */
    confirmBlockers: string[];
    /** 严格等价于 structureIssues 为空：只表达内容级 confirm 前置条件。 */
    readyToConfirm: boolean;
    alignment: TaskAlignmentRecord | null;
    planConfirmation: TaskPlanConfirmationRecord | null;
    /** 当前设计确认（semi 设计任务人工盖章；target=design 即本次写入的凭据）。 */
    designConfirmation: TaskDesignConfirmationRecord | null;
}
/** PRD confirm 成功结果：写入后的 PRD 确认记录。 */
export interface PrdConfirmResult {
    action: 'confirm';
    target: 'prd';
    taskRelPath: string;
    alignment: TaskAlignmentRecord;
    planConfirmation: null;
    designConfirmation: TaskDesignConfirmationRecord | null;
}
/** PLAN confirm 成功结果：写入后的 PLAN 确认记录。 */
export interface PlanConfirmResult {
    action: 'confirm';
    target: 'plan';
    taskRelPath: string;
    alignment: null;
    planConfirmation: TaskPlanConfirmationRecord;
    designConfirmation: TaskDesignConfirmationRecord | null;
}
/** confirm 成功结果（target 三态）。 */
export type AlignConfirmResult = PrdConfirmResult | PlanConfirmResult | DesignConfirmResult;
/** executeAlignTask 入参（taskPath 缺省取活跃任务）。 */
export interface ExecuteAlignTaskParams {
    taskPath?: string;
    /** 确认对象：prd（缺省，兼容旧调用）或 plan。 */
    target?: AlignTarget;
    /** review 只读返回内容快照与诊断；confirm 校验后写入确认记录。 */
    action: 'review' | 'confirm';
    /** confirm 必填：内容确认摘要（覆盖范围、关键决策与确认结果）。 */
    summary?: string;
}
/** align 工具成功结果（review/confirm 两态）。 */
export type ExecuteAlignTaskResult = AlignReviewResult | AlignConfirmResult;
/** case review 成功结果：CASE 内容 + 结构诊断 + 会话链现状（零写盘，无哈希）。 */
export interface CaseReviewResult {
    action: 'review';
    taskRelPath: string;
    status: TaskStatusValue;
    /** case.md 全文快照（缺失为 null，由结构问题表达）。 */
    case: string | null;
    /** 当前 CASE 设计会话（未记录为 null；执行续接的定位依据）。 */
    designSession: string | null;
    /** CASE 结构问题（顺序由分类器决定，一次返回全部）。 */
    structureIssues: CaseStructureIssue[];
    /** structureIssues 的英文文案投影，供主会话直接展示。 */
    blockers: string[];
    /** 严格等价于 structureIssues 为空：主会话复核的机器可读参考。 */
    readyForExecution: boolean;
}
/** executeTaskCase 入参（taskPath 缺省取活跃任务）。 */
export interface ExecuteTaskCaseParams {
    taskPath?: string;
    /** 只支持 review：复核诊断只读，不写任何记录。 */
    action: 'review';
}
/** case 工具成功结果（review 单态）。 */
export type ExecuteTaskCaseResult = CaseReviewResult;
/** planReview 标记目标相位（Owner 手动标记的两个相位；reviewing 由评审派发自动置）。 */
export type PlanReviewMarkPhase = 'revising' | 'clean';
/** executePlanReviewMark 入参（taskPath 缺省取活跃任务）。 */
export interface ExecutePlanReviewMarkParams {
    /** 目标相位：revising（进入修订）或 clean（评审零意见落定）。 */
    phase: PlanReviewMarkPhase;
    taskPath?: string;
}
/** executePlanReviewMark 成功结果（planReview 轨道视图投影）。 */
export interface ExecutePlanReviewMarkResult {
    taskRelPath: string;
    /** 标记后的轨道相位。 */
    planReview: PlanReviewMarkPhase | 'none' | 'reviewing';
    /** revising 累计轮数（只记录不判定）。 */
    planReviewRevisions: number;
}
/**
 * 执行 workloom_task_planreview 编排（全程同步）：Owner 标记 planReview 轨道
 * revising 与 clean（写口复用 recordPlanReview，非法边给可判定错误透传）；
 * reviewing 相位不在本入口（由 judger plan-review 派发成功自动置位）。
 * @param cwd 会话工作目录
 * @param contextKey 会话标识（taskPath 缺省时取活跃任务）
 * @param params 工具参数
 * @returns [err, result]：err 为任一失败（消息含前缀；失败零写入）
 */
export declare function executePlanReviewMark(cwd: string, contextKey: string, params: ExecutePlanReviewMarkParams): [Error | null, ExecutePlanReviewMarkResult | null];
/**
 * 执行 workloom_task_align 编排（全程同步）。
 * @param cwd 会话工作目录
 * @param contextKey 会话标识（taskPath 缺省时取活跃任务）
 * @param params 工具参数
 * @returns [err, result]：err 为任一失败（消息含前缀；失败零写入）
 */
export declare function executeAlignTask(cwd: string, contextKey: string, params: ExecuteAlignTaskParams): [Error | null, ExecuteAlignTaskResult | null];
/**
 * 执行 workloom_task_case 编排（全程同步，review-only）。
 * @param cwd 会话工作目录
 * @param contextKey 会话标识（taskPath 缺省时取活跃任务）
 * @param params 工具参数
 * @returns [err, result]：err 为任一失败（消息含前缀；失败零写入）
 */
export declare function executeTaskCase(cwd: string, contextKey: string, params: ExecuteTaskCaseParams): [Error | null, ExecuteTaskCaseResult | null];

/**
 * task/design/align：align target=design 的目标合法性与设计确认编排。
 *
 * 设计意图：
 * - 本模块把「设计目标能否确认」收在一处：复用共享设计态与当前自治度，
 *   不重算产物或版本；服务层（doc-review）只负责路由与传参；
 * - review 与 confirm 的每次调用只读一次设计态、收集一次问题并共享该聚合结果；
 *   状态机门禁仍在 confirmPrd 内独立读取最新状态，不复用本快照；
 * - 只向下依赖 state/index 的确认窄写口与值域、design/confirmation 的只读投影；
 *   任何 design 文件都不导入 doc-review，避免回边。
 */
import type { AutonomyValue, TaskView } from '../state/index.ts';
import type { TaskAlignmentRecord, TaskDesignConfirmationRecord, TaskPlanConfirmationRecord } from '../storage/index.ts';
import type { DesignConfirmationState } from './confirmation.ts';
/** 设计目标问题（稳定 code + 英文文案，形状与 doc-review 的结构问题一致）。 */
export interface DesignTargetIssue {
    code: string;
    message: string;
}
/** collectDesignTargetIssues 入参（共享设计态 + 当前自治度）。 */
export interface CollectDesignTargetIssuesParams {
    state: DesignConfirmationState;
    autonomy: AutonomyValue;
}
/**
 * 收集 design 目标的问题：直接消费共享设计态的问题列表，再追加目标合法性与
 * autonomy=semi 检查；不重算产物与版本。
 */
export declare function collectDesignTargetIssues(params: CollectDesignTargetIssuesParams): DesignTargetIssue[];
/** design review/confirm 的公共入参（prd 由服务层读一次后传入）。 */
export interface DesignAlignParams {
    root: string;
    taskRelPath: string;
    view: TaskView;
    prd: string | null;
}
/** design review 的共享快照（一次 read + collect 的产物）。 */
export interface DesignAlignSnapshot {
    prd: string | null;
    issues: DesignTargetIssue[];
    confirmBlockers: string[];
    readyToConfirm: boolean;
    state: DesignConfirmationState | null;
}
/**
 * design review：只读设计态并收集目标问题（零写盘），一次调用内只 read + collect 一次。
 */
export declare function reviewDesignAlignment(params: DesignAlignParams): DesignAlignSnapshot;
/** design confirm 成功结果：设计凭据与当前 PRD/PLAN 凭据一并回给主会话。 */
export interface DesignConfirmResult {
    action: 'confirm';
    target: 'design';
    taskRelPath: string;
    designConfirmation: TaskDesignConfirmationRecord;
    alignment: TaskAlignmentRecord | null;
    planConfirmation: TaskPlanConfirmationRecord | null;
}
/** design confirm 入参（在公共入参之上带人工摘要）。 */
export interface ConfirmDesignAlignmentParams extends DesignAlignParams {
    summary?: string;
}
/**
 * design confirm：目标就绪后调状态机窄写口写入人工设计确认（失败零写入）。
 * 设计版本由共享快照的当前 manifest 盖章，不复用服务层快照做状态机门禁。
 */
export declare function confirmDesignAlignment(params: ConfirmDesignAlignmentParams): DesignConfirmResult;

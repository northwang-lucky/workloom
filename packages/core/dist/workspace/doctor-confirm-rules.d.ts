/**
 * workspace/doctor-confirm-rules：doctor 的确认完整性规则（只读）。
 *
 * 设计意图：
 * - 从 doctor-check-rules 迁出，独立持确认类规则：缺 PRD 告警只保留 manual
 *   （semi 的 PRD 由自动记录提供，不再做事后缺 PRD 告警）；PLAN 缺失、自动
 *   记录审计快照、评审轨道矛盾态三条沿用原语义；
 * - 设计确认走共享设计态读取：旧格式 null 字段零新增告警；新流程标记
 *   （alignment.source=auto 且 autonomy=semi）的设计任务缺设计确认时告警；
 *   已有设计确认与 manifest 版本不符时在任何自治度下都告警；
 * - 设计态/manifest 不可读只产出可判定 issue，不让整个 doctor 崩溃；
 *   doctor 只读报告，不修复、不迁移历史任务。
 */
import type { TaskStageValue } from '../task/state/index.ts';
import type { DoctorIssue, DoctorTaskNode } from './doctor-types.ts';
/** 已过对齐期的主线阶段（planning 及之后；archived 不追溯）。 */
export declare const POST_ALIGNING_STAGES: readonly TaskStageValue[];
/**
 * 检查确认完整性：缺 PRD 只告警 manual；standard 非容器进入实现期缺 PLAN 告警；
 * 自动记录缺 autonomy 快照、PLAN 确认但评审轨道未 clean、新流程设计确认缺失或
 * 版本不一致均告警。归档任务不追溯（历史快照）。
 * @param projectRoot 项目根（读取 prd.md 与 design/manifest.json）
 * @param nodes 任务扫描节点
 * @returns issue 列表
 */
export declare function checkConfirmCompleteness(projectRoot: string, nodes: DoctorTaskNode[]): DoctorIssue[];

/**
 * task/design/session：UI Designer 可编辑快照的 ownerSession 与 fallbackOf 链校验。
 *
 * 设计意图：
 * - ownerSession 专指 UI Designer childId，与 case.designSession 无关；
 * - revise 只认同 childId 或 task.json dispatches 中经 fallbackOf 可达 ownerSession 的
 *   会话（与 CASE 设计会话链同一哲学），无链一律拒绝；
 * - existing/reference 快照没有 ownerSession，不参与可编辑会话校验。
 */
import type { TaskRecord } from '../storage/index.ts';
import type { DesignManifest } from './model.ts';
/**
 * 读取任务记录（会话链的唯一数据来源）。
 * @param root 项目根
 * @param taskRelPath 任务相对路径
 * @returns 任务记录，或 null（读取失败由调用方 fail loud）
 */
export declare function readTaskForSession(root: string, taskRelPath: string): TaskRecord | null;
/**
 * 从 from 会话沿 dispatches 的 fallbackOf 链是否能到达 target 会话。
 * @param task 任务记录
 * @param from 起始 childId
 * @param target 目标 childId（ownerSession）
 * @returns 可达时 true
 */
export declare function sessionChainReaches(task: TaskRecord, from: string, target: string): boolean;
/**
 * 校验 revise 的子会话身份：必须等于 ownerSession 或经 fallbackOf 链可达。
 * @param task 任务记录
 * @param manifest 当前 manifest
 * @param childId 调用方 childId
 */
export declare function assertReviseSession(task: TaskRecord, manifest: DesignManifest, childId: string | undefined): void;

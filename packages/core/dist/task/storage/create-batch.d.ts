/**
 * storage/create-batch：批量创建计划与写入编排。
 *
 * 设计意图：复用 create.ts 的单任务校验与写入，批次只负责统一时间、
 * 预留冲突集合和运行时结果归因，不复制任何单任务规则。
 */
import type { CreateTaskParams, CreateTaskResult } from './records.ts';
/** 批量创建失败项：写盘阶段失败时如实报告索引与原因，不伪报整批回滚。 */
export interface BatchCreateFailure {
    index: number;
    message: string;
}
/** 批量创建结果：全部预校验通过后按输入顺序写入的实际产物。 */
export interface BatchCreateTasksResult {
    results: CreateTaskResult[];
    failures: BatchCreateFailure[];
}
/** 把任一预校验错误包装成带批次索引的可判定错误。 */
export declare function batchItemError(index: number, error: unknown): Error;
/**
 * 批量创建：统一时间基准，先完成全部预校验，再按输入顺序写入。
 * 运行时失败保留已完成结果并停止后续项，不触碰任何会话指针。
 */
export declare function createTasks(root: string, params: CreateTaskParams[]): Promise<[Error | null, BatchCreateTasksResult | null]>;

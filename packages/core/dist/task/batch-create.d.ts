import type { BatchCreateFailure, TaskRecord } from './storage/index.ts';
import type { ExecuteCreateTaskParams } from './task-ops.ts';
/** 批量创建工具入参：每项复用单任务创建字段与默认值。 */
export interface ExecuteBatchCreateTasksParams {
    tasks: ExecuteCreateTaskParams[];
}
/** 单项创建结果（附下一步行动指引）。 */
export interface ExecuteBatchCreateTaskResult {
    taskRelPath: string;
    task: TaskRecord;
    nextStepNote: string;
}
/** 批量创建结果：成功项与写盘阶段失败项分别列出。 */
export interface ExecuteBatchCreateTasksResult {
    results: ExecuteBatchCreateTaskResult[];
    failures: BatchCreateFailure[];
}
/**
 * 批量创建编排：逐项归一 → 整批预校验 → 按输入顺序写入 → 投影下一步指引。
 * @param cwd 会话工作目录
 * @param params 批量创建参数
 * @returns [err, result]；归一/项类型/额外字段/预校验失败均返回带 tasks[index] 的 err
 */
export declare function executeBatchCreateTasks(cwd: string, params: ExecuteBatchCreateTasksParams): Promise<[Error | null, ExecuteBatchCreateTasksResult | null]>;

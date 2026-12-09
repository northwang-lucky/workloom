import type { TaskView } from './state/index.ts';
/** 批量修改单项：taskPath 加至少一个允许的资料字段。 */
export interface BatchUpdateEntry {
    taskPath: string;
    title?: string;
    description?: string;
    priority?: string;
    assignee?: string;
    notes?: string;
    scope?: string;
}
/** executeBatchUpdateTasks 入参。 */
export interface ExecuteBatchUpdateTasksParams {
    updates: BatchUpdateEntry[];
}
/** 批量修改结果：updated 按输入顺序，failures 只含运行时写入失败项。 */
export interface ExecuteBatchUpdateTasksResult {
    updated: {
        taskRelPath: string;
        task: TaskView;
    }[];
    failures: {
        index: number;
        message: string;
    }[];
}
/**
 * 批量资料修改：整批预校验 → 逐个写回 → 按输入顺序返回任务视图。
 * @param cwd 会话工作目录（项目根或其子目录）
 * @param params 批量修改参数
 * @returns [err, result]；预校验失败整批零写入，写入中途失败返回部分结果
 */
export declare function executeBatchUpdateTasks(cwd: string, params: ExecuteBatchUpdateTasksParams): Promise<[Error | null, ExecuteBatchUpdateTasksResult | null]>;

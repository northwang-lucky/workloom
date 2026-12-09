/**
 * task/delete：任务永久删除编排（未开始任务专用）。
 *
 * 设计意图：
 * - 单删与批量共用同一套“整批预校验、随后同步写盘”的两段式计划：所有异步读
 *   （记录、视图、git worktree 列表）集中在预校验阶段完成，写盘阶段零 await，
 *   避免门禁判定与受保护动作之间出现 await 间隙；
 * - 可删条件照搬 archive 的权限口径（不新增主会话限制），但更严：原始 status
 *   为 planning、兼容读 stage 为 aligning/planning、无 children、无关联 worktree，
 *   且路径只接受相对 .workloom 的规范 tasks/ 路径（拒绝归档区与其他越界输入）；
 * - 运行时文件系统异常按实际结果报告（deleted/failures/directoryDeleted），不承诺
 *   跨目录回滚；预校验失败零删除、零父写、零指针变化。
 */
/** 删除目录成功项（索引对应输入顺序）。 */
export interface DeleteSuccessItem {
    index: number;
    taskPath: string;
}
/** 删除失败项：directoryDeleted 标记目录是否已被物理删除。 */
export interface DeleteFailureItem {
    index: number;
    taskPath: string;
    reason: string;
    directoryDeleted: boolean;
}
/** 删除编排结果：单删与批量同形，便于插件统一投影。 */
export interface ExecuteBatchDeleteTasksResult {
    deleted: DeleteSuccessItem[];
    failures: DeleteFailureItem[];
}
/** 单删入参（taskPath 必填，不回退活跃任务）。 */
export interface ExecuteDeleteTaskParams {
    taskPath: string;
}
/** 批量删除入参（taskPaths 非空，逐项复用单删规则）。 */
export interface ExecuteBatchDeleteTaskParams {
    taskPaths: string[];
}
/** 已通过全部预校验的删除计划（写盘阶段只消费本对象）。 */
export interface DeletePlan {
    index: number;
    taskRelPath: string;
    parentRelPath: string | null;
}
/** buildDeletePlans 入参：单删与批量的差异只在错误标签与入参数组。 */
interface BuildDeletePlansParams {
    root: string;
    taskPaths: string[];
    single: boolean;
}
/**
 * 整批预校验：路径白名单、目录存在、去重、批内父子冲突、状态/阶段/children、
 * 父引用完整与 worktree 条件。全部 await 结束后返回计划数组，任一失败抛带索引错误。
 * @param params 项目根 + 输入路径 + 单删标记
 * @returns 已校验的删除计划
 */
export declare function buildDeletePlans(params: BuildDeletePlansParams): Promise<DeletePlan[]>;
/**
 * 单删编排：复用批量计划与写盘实现，错误标签用 taskPath。
 * @param cwd 会话工作目录
 * @param params 单删参数
 * @returns [err, result]：预校验失败 err 非空且零副作用；运行时按 result 回执
 */
export declare function executeDeleteTask(cwd: string, params: ExecuteDeleteTaskParams): Promise<[Error | null, ExecuteBatchDeleteTasksResult | null]>;
/**
 * 批量删除编排：整批预校验后按输入顺序写盘，逐项复用单删规则。
 * @param cwd 会话工作目录
 * @param params 批量参数
 * @returns [err, result]：预校验失败 err 非空且零副作用；运行时按 result 回执
 */
export declare function executeBatchDeleteTasks(cwd: string, params: ExecuteBatchDeleteTaskParams): Promise<[Error | null, ExecuteBatchDeleteTasksResult | null]>;
export {};

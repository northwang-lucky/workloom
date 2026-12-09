/**
 * storage/create：任务创建与 slug 校验。
 *
 * 设计意图：
 * - 承载 createTask 全链：slug 派生与校验、parent 归一与校验、记录组装、目录与
 *   五文件落盘（task.json/prd.md/三个 jsonl）、after_create hooks 与父子联动；
 * - 校验全部前置于任何写盘，失败即零部分状态；解析与写入拆成两段，单任务与
 *   批量共用同一 prepare/write，规则同源；
 * - 批量编排在同目录 create-batch.ts：固定一个 now、预留 slug/路径集合在首次
 *   写盘前发现批内冲突，复用本文件 prepare/write；
 * - 会话指针绑定归编排层（executeCreateTask），存储层不消费 contextKey；
 * - 公开函数返回 [err, value] 命名元组，内部错误统一转换为 Error。
 */
import type { CreateTaskParams, CreateTaskResult, TaskRecord } from './records.ts';
/**
 * 由标题生成 kebab-case slug：非字母数字转连字符、去首尾连字符、全小写、截断 40 字符。
 * @param title 任务标题
 * @returns slug
 */
export declare function slugify(title: string): string;
/** 生成 {YYYY-MM} 归档前缀。 */
export declare function formatYearMonth(date: Date): string;
/**
 * prepareTaskCreation 入参：now 与预留集合由批次统一持有，保证路径与时间戳同源，
 * 且在首次写盘前就能发现批内 slug/路径冲突。
 */
export interface PrepareTaskCreationParams {
    params: CreateTaskParams;
    now: Date;
    reservedSlugs: Set<string>;
    reservedPaths: Set<string>;
}
/** prepareTaskCreation 出参：已校验的创建计划，写入段只消费本对象。 */
export interface PreparedTaskCreation {
    recordParams: CreateTaskParams;
    slug: string;
    parentRelPath: string | null;
    taskRelPath: string;
    taskDir: string;
    task: TaskRecord;
    projectRoot: string;
}
/**
 * 解析并校验单任务创建：slug 派生与形态、parent 归一与存在性、值域、活跃树唯一、
 * 目录冲突、package 成员校验全部在此完成，组装好记录后交给 writePreparedTask 落盘。
 * 校验全部前置于任何写盘，失败即零部分状态；单任务与批量共用本函数，规则同源。
 * @param root 项目根（或根下任意目录）
 * @param input 创建参数 + 统一 now + 批内预留集合
 * @returns 已校验的创建计划
 */
export declare function prepareTaskCreation(root: string, input: PrepareTaskCreationParams): PreparedTaskCreation;
/**
 * 写入已校验计划：建目录、写五文件、父 children 联动、执行 after_create hooks。
 * 会话指针绑定归编排层，存储层不消费 contextKey。
 * @param prepared 已校验的创建计划
 * @returns 创建结果
 */
export declare function writePreparedTask(prepared: PreparedTaskCreation): Promise<CreateTaskResult>;
/**
 * 创建任务：单次取 now，走与批量共用的 prepare/write 链。
 * @param root 项目根（或根下任意目录）
 * @param params 创建参数
 * @returns [err, result]
 */
export declare function createTask(root: string, params: CreateTaskParams): Promise<[Error | null, CreateTaskResult | null]>;

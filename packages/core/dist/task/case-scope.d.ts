import type { ChangedLineRange } from '../workspace/git-query.ts';
import type { TaskRecord } from './storage/index.ts';
/**
 * @param {string} root 项目根
 * @param {string} taskRelPath 任务相对路径
 * @returns {string} 任务目录绝对路径
 */
export declare function taskDirectory(root: string, taskRelPath: string): string;
/**
 * @param {string} root 项目根
 * @param {TaskRecord} task 任务记录
 * @returns {string} 代码 worktree 或项目根
 */
export declare function worktreeDirectory(root: string, task: TaskRecord): string;
/**
 * 返回实际 git 变更；无变更时由结果校验回退到 SR 声明范围。
 * @param {string} root 项目根
 * @param {TaskRecord} task 任务记录
 * @returns {[Error | null, string[] | null]} git 错误或变更文件列表
 */
export declare function listCaseChangedFiles(root: string, task: TaskRecord): [Error | null, string[] | null];
/**
 * 任务 diff 变更行清单（增量覆盖率门禁的分母口径）：
 * branch 与 base_branch 均非空时用 base_branch...HEAD 三点 diff；字段为空时走
 * 两点工作区 diff + 未跟踪文件；声明 ref 无效由原语 err 透传，不回退。
 * .workloom/ 元数据不属源码分母，直接过滤。
 * @returns {[Error | null, Map<string, ChangedLineRange[]> | null]} git 错误或变更行
 */
export declare function listCaseChangedLines(root: string, task: TaskRecord): [Error | null, Map<string, ChangedLineRange[]> | null];
/**
 * 读取 CASE 执行时已存入 coverage/changed-lines.json 的改动行快照。
 *
 * 设计意图：归档发生在任务分支合并之后，rebase 模式下 base 与 HEAD 已一致，
 * 按 git 差集现场重算会得到空集合；已存快照是 CASE 通过时的真实改动行，
 * 是归档核验唯一稳定的来源。文件缺失、损坏或格式不符返回 null（调用方回退
 * 现场重算），空对象返回空 Map（表示 CASE 阶段无改动行）。
 * @param taskDir 任务目录绝对路径
 * @returns 改动行 Map（过滤 .workloom/，与 listCaseChangedLines 一致），或 null
 */
export declare function readStoredChangedLines(taskDir: string): Map<string, ChangedLineRange[]> | null;

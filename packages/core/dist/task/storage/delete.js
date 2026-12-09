/**
 * storage/delete：任务目录的物理删除原语。
 *
 * 设计意图：
 * - 只承载“删目录”这一个物理动作：路径经 insideWorkloom 防越界，缺失目录
 *   由 rmSync 自身 fail loud；不做状态、父引用或指针维护（归编排层 task/delete）；
 * - 不触碰 Git 分支与归档区，错误以异常抛出由编排层按索引归因。
 */
import { rmSync } from 'node:fs';
import { insideWorkloom } from '../../workspace/locate.js';
/**
 * 物理递归删除任务目录（越界抛错、缺失目录 fail loud）。
 * @param root 项目根
 * @param taskRelPath 任务目录相对 .workloom 的路径
 */
export function removeTaskDirectory(root, taskRelPath) {
    rmSync(insideWorkloom(root, taskRelPath), { recursive: true, force: false });
}
//# sourceMappingURL=delete.js.map
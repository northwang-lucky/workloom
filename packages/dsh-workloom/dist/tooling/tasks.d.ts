/**
 * dsh-workloom 的任务管理工具注册（薄投影层）：把 core task-ops 的任务生命周期
 * 暴露为模型可调工具；参数一律标准 JSON Schema（宿主原样转发 API）。
 *
 * 设计意图：
 * - 十六个工具的编排（cwd 校验、taskPath 解析、core 调用、兜底报错）已下沉
 *   core task-ops，本文件只做宿主投影：从执行上下文提取 cwd/agentId 组装
 *   contextKey，把工具返回投影为 plain object；批量工具只投影参数数组与结果；
 * - 工具名/描述/参数描述/错误前缀改引 core surface 常量，与 core 逐字一致。
 */
import type { Context } from '@deepseek-ai/cordis';
/**
 * 注册十六个任务管理工具（create/start/check/complete/merge/align/case/
 * planreview/finish/archive/list/autonomy/batch_create/batch_update/delete/batch_delete）；
 * 新工具追加在现有注册之后，保持 registered[0]=create 的既有消费者不变。
 * @param ctx 插件作用域上下文
 */
export declare function registerTaskTools(ctx: Context): void;

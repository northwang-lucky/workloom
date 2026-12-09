/**
 * batch-create：批量创建编排（TypeScript）。
 *
 * 设计意图：
 * - 复用 task-ops 的单任务参数归一与 storage 的整批预校验，批内错误统一带
 *   tasks[index]；全部归一与预校验通过后才进入写入段；
 * - 不接收 contextKey，全程不触碰会话指针，顶层任务也不抢活跃任务；
 * - 结果投影复用 TASK_CREATE_NOTE / TASK_CREATE_LIGHT_NOTE，不引入新指引文案。
 */
import { MODES } from './state/index.ts'
import { normalizeCreateTaskParams, requireWorkloomCwd } from './task-ops.ts'
import { batchItemError, createTasks } from './storage/index.ts'
import { ERR_PREFIX, TASK_CREATE_LIGHT_NOTE, TASK_CREATE_NOTE } from '../injection/surface.ts'

import type { BatchCreateFailure, CreateTaskParams, TaskRecord } from './storage/index.ts'
import type { ExecuteCreateTaskParams } from './task-ops.ts'

/** 单任务创建允许的字段集合（批量项额外字段在此拒绝，不静默吞掉）。 */
const CREATE_TASK_FIELD_SET = new Set([
  'title',
  'package',
  'slug',
  'priority',
  'description',
  'parent',
  'mode',
  'autonomy',
])

/** 批量创建工具入参：每项复用单任务创建字段与默认值。 */
export interface ExecuteBatchCreateTasksParams {
  tasks: ExecuteCreateTaskParams[]
}

/** 单项创建结果（附下一步行动指引）。 */
export interface ExecuteBatchCreateTaskResult {
  taskRelPath: string
  task: TaskRecord
  nextStepNote: string
}

/** 批量创建结果：成功项与写盘阶段失败项分别列出。 */
export interface ExecuteBatchCreateTasksResult {
  results: ExecuteBatchCreateTaskResult[]
  failures: BatchCreateFailure[]
}

/**
 * 批量创建编排：逐项归一 → 整批预校验 → 按输入顺序写入 → 投影下一步指引。
 * @param cwd 会话工作目录
 * @param params 批量创建参数
 * @returns [err, result]；归一/项类型/额外字段/预校验失败均返回带 tasks[index] 的 err
 */
export async function executeBatchCreateTasks(
  cwd: string,
  params: ExecuteBatchCreateTasksParams,
): Promise<[Error | null, ExecuteBatchCreateTasksResult | null]> {
  try {
    requireWorkloomCwd(cwd)
    if (!Array.isArray(params.tasks) || params.tasks.length === 0) {
      throw batchItemError(0, new Error('tasks must be a non-empty array'))
    }
    const normalized: CreateTaskParams[] = []
    for (let index = 0; index < params.tasks.length; index += 1) {
      const item = params.tasks[index]
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        throw batchItemError(index, new Error('task item must be an object'))
      }
      for (const key of Object.keys(item)) {
        if (!CREATE_TASK_FIELD_SET.has(key)) {
          throw batchItemError(index, new Error(`unknown field: ${JSON.stringify(key)}`))
        }
      }
      try {
        normalized.push(normalizeCreateTaskParams(item))
      } catch (error) {
        throw batchItemError(index, error)
      }
    }
    // createTasks 的预校验错误已带 tasks[index]，这里原样透传，不重复包装。
    const [err, result] = await createTasks(cwd, normalized)
    if (err || result === null) {
      throw err ?? new Error(`${ERR_PREFIX.taskTool}: batch create returned no result`)
    }
    return [
      null,
      {
        results: result.results.map((item) => ({
          ...item,
          nextStepNote: item.task.mode === MODES.LIGHT ? TASK_CREATE_LIGHT_NOTE : TASK_CREATE_NOTE,
        })),
        failures: result.failures,
      },
    ]
  } catch (error) {
    return [error instanceof Error ? error : new Error(String(error)), null]
  }
}

/**
 * storage/create-batch：批量创建计划与写入编排。
 *
 * 设计意图：复用 create.ts 的单任务校验与写入，批次只负责统一时间、
 * 预留冲突集合和运行时结果归因，不复制任何单任务规则。
 */

import { prepareTaskCreation, writePreparedTask } from './create.ts'
import { toError } from './records.ts'

import type { PreparedTaskCreation } from './create.ts'
import type { CreateTaskParams, CreateTaskResult } from './records.ts'

/** 批量创建失败项：写盘阶段失败时如实报告索引与原因，不伪报整批回滚。 */
export interface BatchCreateFailure {
  index: number
  message: string
}

/** 批量创建结果：全部预校验通过后按输入顺序写入的实际产物。 */
export interface BatchCreateTasksResult {
  results: CreateTaskResult[]
  failures: BatchCreateFailure[]
}

/** 把任一预校验错误包装成带批次索引的可判定错误。 */
export function batchItemError(index: number, error: unknown): Error {
  return new Error(`tasks[${index}]: ${toError(error).message}`)
}

/**
 * 批量创建：统一时间基准，先完成全部预校验，再按输入顺序写入。
 * 运行时失败保留已完成结果并停止后续项，不触碰任何会话指针。
 */
export async function createTasks(
  root: string,
  params: CreateTaskParams[],
): Promise<[Error | null, BatchCreateTasksResult | null]> {
  try {
    if (!Array.isArray(params) || params.length === 0) {
      throw batchItemError(0, new Error('tasks must be a non-empty array'))
    }
    const now = new Date()
    const reservedSlugs = new Set<string>()
    const reservedPaths = new Set<string>()
    const prepared: PreparedTaskCreation[] = []
    for (const [index, item] of params.entries()) {
      try {
        prepared.push(prepareTaskCreation(root, { params: item, now, reservedSlugs, reservedPaths }))
      } catch (error) {
        throw batchItemError(index, error)
      }
    }
    const results: CreateTaskResult[] = []
    const failures: BatchCreateFailure[] = []
    for (const [index, item] of prepared.entries()) {
      try {
        results.push(await writePreparedTask(item))
      } catch (error) {
        failures.push({ index, message: toError(error).message })
        break
      }
    }
    return [null, { results, failures }]
  } catch (error) {
    return [toError(error), null]
  }
}

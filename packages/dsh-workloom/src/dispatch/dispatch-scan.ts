/**
 * dsh-workloom 派发记录扫描（共享实现）：遍历项目非归档任务的 task.json，
 * 返回带任务归属的派发记录列表。
 *
 * 设计意图：
 * - executor-guard（受守卫身份重建）与 executor-toolface（工具面白名单重建）
 *   此前各持一份目录遍历/JSON 解析/防御逻辑，本模块收敛为单一扫描实现，
 *   两个消费方只做各自的字段过滤与归一（R9）；
 * - 防御沿既有语义：tasks 目录缺失、task.json 不可读或坏 JSON、dispatches
 *   缺失/非数组均静默跳过（单条脏记录不中断全项目重建）；archive 目录排除内置；
 * - 记录字段（kind/childId/toolsAllow）的语义判定归消费方：guard 侧角色经
 *   兼容读归一过滤，toolface 侧按 toolsAllow 形状过滤；
 * - 纯同步、无副作用。
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { WORKLOOM_DIR } from '@workloom-ai/core'

/** 任务目录名（扫描 <root>/.workloom/tasks/ 下各任务目录的 task.json）。 */
const TASKS_DIR = 'tasks'

/** 归档目录名（扫描时排除 archive 下的任务）。 */
const ARCHIVE_DIR = 'archive'

/** 任务记录文件名。 */
const TASK_JSON = 'task.json'

/** 子任务目录名（任务可通过 subtasks/ 形成任意层级树）。 */
const SUBTASKS_DIR = 'subtasks'

/** 带任务归属的单条派发记录（dispatches 数组元素的原生 JSON 对象形状）。 */
export interface ScannedDispatchRecord {
  /** 任务目录相对 .workloom 的路径（如 tasks/11-06-demo）。 */
  taskRelPath: string
  /** 派发记录原生形状（字段有效性判定归消费方；非对象元素已在扫描期剔除）。 */
  dispatch: Record<string, unknown>
}

/** 按目录名稳定排序，避免文件系统返回顺序影响扫描结果。 */
function compareEntries(left: { name: string }, right: { name: string }): number {
  if (left.name < right.name) return -1
  if (left.name > right.name) return 1
  return 0
}

/** 扫描一个任务目录，并在存在 subtasks/ 时继续向下遍历。 */
function scanTaskDirectory(
  taskDir: string,
  taskRelPath: string,
  results: ScannedDispatchRecord[],
): void {
  let raw: string
  try {
    raw = readFileSync(join(taskDir, TASK_JSON), 'utf8')
  } catch {
    raw = ''
  }

  if (raw !== '') {
    try {
      const task = JSON.parse(raw) as { dispatches?: unknown } | null
      const dispatches = task?.dispatches
      if (Array.isArray(dispatches)) {
        for (const dispatch of dispatches) {
          if (dispatch === null || typeof dispatch !== 'object') continue
          results.push({ taskRelPath, dispatch: dispatch as Record<string, unknown> })
        }
      }
    } catch {
      // 单条坏 JSON 不阻塞其他任务，保持既有隔离语义。
    }
  }

  scanChildDirectories(join(taskDir, SUBTASKS_DIR), join(taskRelPath, SUBTASKS_DIR), results)
}

/** 扫描一层任务目录；归档目录在任意层级都排除。 */
function scanChildDirectories(
  parentDir: string,
  parentRelPath: string,
  results: ScannedDispatchRecord[],
): void {
  let entries
  try {
    entries = readdirSync(parentDir, { withFileTypes: true })
  } catch {
    return
  }

  entries.sort(compareEntries)
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === ARCHIVE_DIR) continue
    scanTaskDirectory(join(parentDir, entry.name), join(parentRelPath, entry.name), results)
  }
}

/**
 * 扫描项目全部非归档任务的派发记录（纯函数，可单测）。
 * @param root 项目根
 * @returns 带任务归属的派发记录列表（目录缺失/坏 JSON 防御为空结果或跳过）
 */
export function scanDispatchRecords(root: string): ScannedDispatchRecord[] {
  const results: ScannedDispatchRecord[] = []
  scanChildDirectories(join(root, WORKLOOM_DIR, TASKS_DIR), TASKS_DIR, results)
  return results
}

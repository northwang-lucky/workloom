/**
 * CASE 文件范围（TypeScript）：任务目录定位与实际 git 变更文件枚举。
 *
 * 设计意图：
 * - 与文档结构（case-structure）和门禁求值（case-gates）拆分：本模块只回答
 *   「代码改动的实际范围」——worktree 优先目录与 gitChangedFilesSync 封装；
 * - 无变更时由结果校验回退到 SR 声明范围（消费方决定）。
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { gitChangedFilesSync, gitDiffChangedLines } from '../workspace/git-query.ts'
import { insideWorkloom } from '../workspace/locate.js'
import type { ChangedLineRange } from '../workspace/git-query.ts'
import type { TaskRecord } from './storage/index.ts'

/**
 * @param {string} root 项目根
 * @param {string} taskRelPath 任务相对路径
 * @returns {string} 任务目录绝对路径
 */
export function taskDirectory(root: string, taskRelPath: string): string {
  return insideWorkloom(root, taskRelPath)
}

/**
 * @param {string} root 项目根
 * @param {TaskRecord} task 任务记录
 * @returns {string} 代码 worktree 或项目根
 */
export function worktreeDirectory(root: string, task: TaskRecord): string {
  return typeof task.worktree_path === 'string' && task.worktree_path !== ''
    ? resolve(root, task.worktree_path)
    : root
}

/**
 * 返回实际 git 变更；无变更时由结果校验回退到 SR 声明范围。
 * @param {string} root 项目根
 * @param {TaskRecord} task 任务记录
 * @returns {[Error | null, string[] | null]} git 错误或变更文件列表
 */
export function listCaseChangedFiles(root: string, task: TaskRecord): [Error | null, string[] | null] {
  return gitChangedFilesSync(worktreeDirectory(root, task))
}

/**
 * 任务 diff 变更行清单（增量覆盖率门禁的分母口径）：
 * branch 与 base_branch 均非空时用 base_branch...HEAD 三点 diff；字段为空时走
 * 两点工作区 diff + 未跟踪文件；声明 ref 无效由原语 err 透传，不回退。
 * .workloom/ 元数据不属源码分母，直接过滤。
 * @returns {[Error | null, Map<string, ChangedLineRange[]> | null]} git 错误或变更行
 */
export function listCaseChangedLines(
  root: string,
  task: TaskRecord,
): [Error | null, Map<string, ChangedLineRange[]> | null] {
  const hasBranch =
    typeof task.branch === 'string' && task.branch !== '' &&
    typeof task.base_branch === 'string' && task.base_branch !== ''
  const baseRef = hasBranch ? task.base_branch : null
  const [err, changed] = gitDiffChangedLines(worktreeDirectory(root, task), baseRef)
  if (err !== null || changed === null) return [err, null]
  const filtered = new Map<string, ChangedLineRange[]>()
  for (const [file, ranges] of changed) {
    if (file.startsWith('.workloom/')) continue
    filtered.set(file, ranges)
  }
  return [null, filtered]
}

/** 已存改动行快照相对任务目录的路径（CASE 执行时写入，归档核验读取）。 */
const STORED_CHANGED_LINES_REL = join('coverage', 'changed-lines.json')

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
export function readStoredChangedLines(taskDir: string): Map<string, ChangedLineRange[]> | null {
  let raw: string
  try {
    raw = readFileSync(join(taskDir, STORED_CHANGED_LINES_REL), 'utf8')
  } catch {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const out = new Map<string, ChangedLineRange[]>()
  for (const [file, ranges] of Object.entries(parsed as Record<string, unknown>)) {
    if (!Array.isArray(ranges)) return null
    for (const range of ranges) {
      if (range === null || typeof range !== 'object') return null
      const r = range as Record<string, unknown>
      if (typeof r.start !== 'number' || typeof r.end !== 'number') return null
    }
    // .workloom/ 元数据不属源码分母，与 listCaseChangedLines 同口径过滤。
    if (file.startsWith('.workloom/')) continue
    out.set(file, ranges as ChangedLineRange[])
  }
  return out
}



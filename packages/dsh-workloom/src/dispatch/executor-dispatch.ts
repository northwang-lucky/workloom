/**
 * dsh-workloom executor 的派发请求成形：工具白名单 allow 清单组装。
 *
 * 设计意图：
 * - 与 executor.ts（工具注册与执行编排）、executor-continuation.ts（continuable 会话
 *   生命周期）、executor-toolface.ts（子代理工具面收窄）分离：本模块只负责「白名单
 *   内容」——组装机制在 core（buildAllowList，runtime 无关），DSH 原生候选名单
 *   （NATIVE_TOOLS）与可见集投影在本模块（runtime 专属清单归 runtime 侧单源）；
 * - 默认白名单 = 原生候选 ∩ 可见集，编排/交互/任务工具与 lsp_* 一律不入，经
 *   subagent_profiles 的 tools.includes 补回；未知名字在 core 静默忽略（restrict
 *   传未知名会 fail，必须求交）；
 * - 清单的施加在 executor-toolface.ts：DSH 0.2.1 取消了按次传 toolFilter 的通道，
 *   改由 agent/created 监听在子代理创建窗口内调用 tools.restrict()。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { ERR_PREFIX, buildAllowList, TOOL_NAMES, WORKLOOM_DIR } from '@workloom-ai/core'
import type { AllowToolsConfig } from '@workloom-ai/core'

/** spawn provider 名（DSH in-process 子代理提供方，continuable 能力齐备）。 */
export const SPAWN_PROVIDER = 'spawn'

/**
 * DSH 原生工具候选名单（显式枚举，非模式；顺序即基集保序基准）。原生工具全集
 * 减去全部 LSP 前缀模式；交互/编排/任务工具不入默认（机制层断根，经
 * subagent_profiles 的 tools.includes 补回）。
 */
export const NATIVE_TOOLS: readonly string[] = Object.freeze([
  'read',
  'write',
  'edit',
  'apply_patch',
  'bash',
  'glob',
  'grep',
  'read_image',
  'todo_write',
  'job_output',
  'job_list',
  'job_kill',
  'web_search',
  'web_fetch',
  'skill',
])

/** 设计工具名（单源在 core TOOL_NAMES.design）。 */
const DESIGN_TOOL = TOOL_NAMES.design

/** UI Designer 默认基集（无 bash；只给读取、搜索、图片查看、skill 与受限写）。 */
export const ROLE_NATIVE_TOOLS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'ui-designer': Object.freeze(['read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'read_image', 'skill']),
})

/** 角色默认补入的插件工具（ui-designer 恒含设计工具；前端/检查器按设计任务补入）。 */
export const ROLE_DEFAULT_INCLUDES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'ui-designer': Object.freeze([DESIGN_TOOL]),
})

/** 触发前端/检查器获得设计工具的设计方式。 */
const DESIGN_MODES = ['required', 'existing'] as const

/** 按设计方式判断某角色是否必须拿到设计工具。 */
function needsDesignTool(role: string | undefined, designMode?: string | null): boolean {
  if (role === 'ui-designer') return true
  if (role !== 'frontend-developer' && role !== 'checker') return false
  return (DESIGN_MODES as readonly string[]).includes(designMode ?? '')
}

/**
 * 读取任务设计方式（PRD UI Design 小节的 `Mode:` 声明；无声明视为非设计任务）。
 * 只读 prd.md，不改任务记录（TaskRecord 不新增 design 字段）。
 */
export function readTaskDesignMode(root: string, taskRelPath: string): string | null {
  try {
    const prd = readFileSync(join(root, WORKLOOM_DIR, taskRelPath, 'prd.md'), 'utf8')
    for (const line of prd.split('\n')) {
      const match = /^\s*[-*+]?\s*mode\s*:\s*(required|existing|none)\s*$/i.exec(line)
      if (match !== null && match[1] !== undefined) return match[1].toLowerCase()
    }
    return null
  } catch {
    return null
  }
}

/** LSP 工具名前缀（DSH 宿主 LSP 工具统一 lsp_ 前缀命名，如 lsp_diagnostics/lsp_symbols）。 */
const LSP_TOOL_PREFIX = 'lsp_'

/**
 * 判定目标环境是否具备 LSP 工具面：allow 清单中任一名以 `lsp_` 开头即命中
 * （沿用 hasLspTools 语义；用于交付时过滤纪律段 LSP 句）。
 * @param allowNames 实际下发的 allow 工具名清单（白名单 ∩ 可见集的结果）
 * @returns 是否具备 LSP 工具
 */
export function hasLspTooling(allowNames: readonly string[]): boolean {
  return allowNames.some((name) => name.startsWith(LSP_TOOL_PREFIX))
}

/**
 * 组装工具白名单：core 机制（NATIVE_TOOLS 原生候选 ± tools 配置，与可见集
 * 求交），本模块投影为 `{ allow }`。
 * @param visibleNames 运行时可见工具名集合（父代理作用域视图投影——原生工具
 *   挂在 agent-plane，无参全局视图枚举不到，不得作为求交源）
 * @param toolsConfig 该角色的 tools 配置（includes/excludes；缺省零行为）
 * @returns `{ allow }` 形状（allow 为空数组时派发前拒绝，不派发无工具面的子代理）
 */
export function buildAllowFilter(
  visibleNames: ReadonlySet<string> | readonly string[],
  toolsConfig?: AllowToolsConfig | undefined,
  role?: string | undefined,
  designMode?: string | null | undefined,
): { allow: string[] } {
  // 角色默认策略在 adapter 侧投影后交给 core 机制层：基集换成角色基集，
  // 默认 includes 与 toolsConfig.includes 合并（core 的 buildAllowList 仍负责
  // 可见集求交、excludes 与去重保序）。
  const base = role !== undefined ? (ROLE_NATIVE_TOOLS[role] ?? NATIVE_TOOLS) : NATIVE_TOOLS
  const defaults = [...(role !== undefined ? (ROLE_DEFAULT_INCLUDES[role] ?? []) : [])]
  if (needsDesignTool(role, designMode) && !defaults.includes(DESIGN_TOOL)) defaults.push(DESIGN_TOOL)
  const mergedTools: AllowToolsConfig = {
    ...toolsConfig,
    includes: [...defaults, ...(toolsConfig?.includes ?? [])],
  }
  return {
    allow: buildAllowList({
      toolsConfig: mergedTools,
      visibleNames: [...visibleNames],
      nativeTools: base,
    }),
  }
}

/**
 * 设计场景必需工具守卫：被 excludes 移除的必需工具 fail loud（配置错误），
 * 非设计角色与场景不因缺少设计工具被拒；schema/可见性通过不能绕过本检查。
 */
export function assertRequiredTools(
  role: string | undefined,
  designMode: string | null | undefined,
  toolsConfig: AllowToolsConfig | undefined,
  allow: readonly string[],
): void {
  const required: string[] = []
  if (role === 'ui-designer') {
    required.push(...(ROLE_NATIVE_TOOLS['ui-designer'] ?? []), DESIGN_TOOL)
  }
  if (needsDesignTool(role, designMode)) required.push(DESIGN_TOOL)
  const excluded = new Set(toolsConfig?.excludes ?? [])
  for (const tool of required) {
    if (excluded.has(tool)) {
      throw new Error(
        `${ERR_PREFIX.executor}: required tool ${tool} is excluded for role ${String(role)} in design mode ${String(designMode)}`,
      )
    }
    if (!allow.includes(tool) && needsDesignTool(role, designMode) && tool === DESIGN_TOOL) {
      throw new Error(
        `${ERR_PREFIX.executor}: required tool ${tool} is not visible for role ${String(role)} in design mode ${String(designMode)}`,
      )
    }
  }
}

/**
 * 派发前的白名单兜底：清单为空说明配置与运行时工具面完全错配，拒绝静默派发。
 * @param allow 组装后的 allow 清单
 * @throws 清单为空时抛错
 */
export function assertAllowListNonEmpty(allow: readonly string[]): void {
  if (allow.length === 0) {
    throw new Error(
      `${ERR_PREFIX.executor}: the executor tool whitelist is empty; the deployment's visible ` +
        'tools and the configured subagent_profiles.tools have no common entry',
    )
  }
}

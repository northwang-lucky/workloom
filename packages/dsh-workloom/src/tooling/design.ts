/**
 * design：单一 workloom_design 工具的宿主注册与执行投影（dsh-workloom 薄适配层）。
 *
 * 设计意图：
 * - 五 action 条件 schema 固定 baseRevision 形状（create=0、revise/export 正整数、
 *   adopt>=0、inspect 可选），additionalProperties:false；schema 只是入口过滤，
 *   执行授权由 design-caller 的 caller/action/任务/阶段判定，不能绕过；
 * - adopt 的 sourcePath 仅限主会话（权限表已限定），inspect 可并发，其余动作由
 *   core 服务自带的 per-task 写队列串行化；
 * - 输出只含版本、路径、warnings/errors 与有界节点，不返回完整场景树或 base64。
 */

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Context } from '@deepseek-ai/cordis'
import { delegationDepthOf } from '@deepseek-ai/dsh-subagent'
import {
  createDesignService,
  DESIGN_ACTIONS,
  DESIGN_ENGINE_ERROR_CODES,
  DESIGN_PATHS,
  DesignEngineError,
  findWorkloomRoot,
  FIXTURE_FONT_FAMILY,
  insideWorkloom,
  PARAM_DESCRIPTIONS,
  TOOL_DESCRIPTIONS,
  TOOL_NAMES,
} from '@workloom-ai/core'

import { CONTEXT_KEY_PREFIX } from '../constants.ts'
import {
  assertDesignActionAuthorized,
  DESIGN_AUTH_ERROR_CODES,
  resolveDesignCaller,
  type DesignCaller,
  type DesignCallerSource,
} from './design-caller.ts'

// 工具名、动作值域、注册描述与参数文案单源在 core surface/model，adapter 不自造字面量。
const ACTIONS = Object.values(DESIGN_ACTIONS) as readonly string[]
const TOOL_NAME = TOOL_NAMES.design
const TOOL_DESCRIPTION = TOOL_DESCRIPTIONS.design

/** 服务公共面（结构类型；由 core createDesignService 满足）。 */
export interface DesignServiceLike {
  create(params: Record<string, unknown>): Promise<{ revision: number; manifest: unknown; warnings?: string[] }>
  revise(params: Record<string, unknown>): Promise<{ revision: number; manifest: unknown; warnings?: string[] }>
  adopt(params: Record<string, unknown>): Promise<{ revision: number; manifest: unknown; warnings?: string[] }>
  export(params: Record<string, unknown>): Promise<{ revision: number; manifest: unknown; warnings?: string[] }>
  inspect(params: Record<string, unknown>): Promise<{ revision: number; manifest: unknown; node?: unknown; warnings?: string[] }>
}

/** 工具执行依赖（注入 caller 解析与服务工厂，测试用）。 */
export interface DesignToolDeps {
  resolveCaller?: (source: DesignCallerSource) => DesignCaller | null
  createService?: (root: string, taskRelPath: string) => DesignServiceLike
}

/** 工具执行上下文（DSH ToolRunContext 的最小结构）。 */
export interface DesignExecContext {
  agent?: {
    id?: string
    session?: { header?: { cwd?: string } }
  } | null
}

/** 工具 canonical 结果（不含完整图/base64）。 */
export interface DesignToolResult {
  /** 成功/失败。 */
  kind: 'ok' | 'error'
  /** 本次 action。 */
  action: string
  /** 成功时的 revision。 */
  revision?: number
  /** 成功时的产物路径（manifest 的 paths 投影）。 */
  paths?: unknown
  /** 有界节点（仅 inspect 带 nodeId）。 */
  node?: unknown
  /** 非阻塞警告。 */
  warnings: string[]
  /** 失败时的稳定错误。 */
  error?: { code: string; message: string }
}

/** 构造条件 schema（导出供测试钉住约束）。 */
export function buildDesignSchema(): Record<string, unknown> {
  const actionConst = (value: string) => ({ properties: { action: { const: value } } })
  return {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [...ACTIONS],
        description: PARAM_DESCRIPTIONS.designAction,
      },
      taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.designTaskPath },
      baseRevision: { type: 'integer', description: PARAM_DESCRIPTIONS.designBaseRevision },
      jsx: { type: 'string', description: PARAM_DESCRIPTIONS.designJsx },
      designNotes: { type: 'string', description: PARAM_DESCRIPTIONS.designNotes },
      sourcePath: { type: 'string', description: PARAM_DESCRIPTIONS.designSourcePath },
      nodeId: { type: 'string', description: PARAM_DESCRIPTIONS.designNodeId },
    },
    required: ['action'],
    additionalProperties: false,
    allOf: [
      {
        if: actionConst('create'),
        then: { properties: { baseRevision: { const: 0 } }, required: ['taskPath', 'baseRevision', 'jsx', 'designNotes'] },
      },
      {
        if: actionConst('revise'),
        then: { properties: { baseRevision: { minimum: 1 } }, required: ['taskPath', 'baseRevision'] },
      },
      {
        if: actionConst('export'),
        then: { properties: { baseRevision: { minimum: 1 } }, required: ['taskPath', 'baseRevision'] },
      },
      {
        if: actionConst('adopt'),
        then: { properties: { baseRevision: { minimum: 0 } }, required: ['taskPath', 'baseRevision', 'sourcePath'] },
      },
      {
        if: actionConst('inspect'),
        then: { required: ['taskPath'] },
      },
    ],
  }
}

/** 从 exec.agent 组装身份解析源（生产路径）。 */
function callerSource(exec: DesignExecContext): DesignCallerSource {
  const agent = exec.agent ?? undefined
  const agentId = agent?.id ?? null
  const cwd = agent?.session?.header?.cwd ?? ''
  const found = cwd === '' ? null : findWorkloomRoot(cwd)
  return {
    root: found?.root ?? '',
    agentId,
    delegationDepth: agent === undefined ? 0 : delegationDepthOf(agent as never),
    contextKey: agentId === null ? null : `${CONTEXT_KEY_PREFIX}_${agentId}`,
  }
}

/** 把 core manifest 的 paths 投影为有界输出（不返回完整场景树/base64）。 */
function pathsOf(manifest: unknown): unknown {
  if (manifest === null || typeof manifest !== 'object') return undefined
  return (manifest as { paths?: unknown }).paths
}

/**
 * 执行设计动作（公共边界）：授权 → 参数校验 → core 服务 → 有界投影。
 * @param args 工具参数
 * @param exec 工具执行上下文
 * @param deps 注入依赖
 * @returns canonical 结果
 */
export async function executeDesignAction(
  args: unknown,
  exec: DesignExecContext,
  deps: DesignToolDeps = {},
): Promise<DesignToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  const action = typeof input.action === 'string' ? input.action : ''
  const taskPath = typeof input.taskPath === 'string' ? input.taskPath : ''
  const fail = (code: string, message: string): DesignToolResult => ({
    kind: 'error', action, warnings: [], error: { code, message },
  })

  try {
    const source = callerSource(exec)
    const caller = deps.resolveCaller !== undefined ? deps.resolveCaller(source) : resolveDesignCaller(source)
    if (caller === null) {
      return fail(DESIGN_AUTH_ERROR_CODES.UNKNOWN_IDENTITY, 'unrecognized design caller identity')
    }
    assertDesignActionAuthorized({ caller, action, taskRelPath: taskPath })

    const base = input.baseRevision
    if (action === 'create' && base !== 0) return fail(DESIGN_AUTH_ERROR_CODES.BASE_REVISION, 'create requires baseRevision 0')
    if ((action === 'revise' || action === 'export') && (!Number.isInteger(base) || (base as number) < 1)) {
      return fail(DESIGN_AUTH_ERROR_CODES.BASE_REVISION, `${action} requires a positive integer baseRevision`)
    }
    if (action === 'adopt' && (!Number.isInteger(base) || (base as number) < 0)) {
      return fail(DESIGN_AUTH_ERROR_CODES.BASE_REVISION, 'adopt requires a non-negative integer baseRevision')
    }
    if (action === 'inspect' && base !== undefined && (!Number.isInteger(base) || (base as number) < 0)) {
      return fail(DESIGN_AUTH_ERROR_CODES.BASE_REVISION, 'inspect baseRevision must be a non-negative integer')
    }

    const taskRelPath = taskPath || caller.taskRelPath
    const service = deps.createService !== undefined
      ? deps.createService(caller.root, taskRelPath)
      : await createServiceFromCore(caller.root, taskRelPath)
    let result: { revision: number; manifest: unknown; node?: unknown; warnings?: string[] }
    switch (action) {
      case 'create':
        result = await service.create({
          taskRelPath,
          baseRevision: 0,
          mode: 'required',
          childId: caller.childId ?? 'main',
          jsx: input.jsx,
          designNotes: input.designNotes,
        })
        break
      case 'revise':
        result = await service.revise({
          taskRelPath,
          baseRevision: base,
          childId: caller.childId ?? '',
          jsx: input.jsx,
          designNotes: input.designNotes,
        })
        break
      case 'adopt':
        // sourcePath 仅主会话可传（权限表只允许 main adopt）。
        result = await service.adopt({
          taskRelPath,
          baseRevision: base,
          mode: 'existing',
          sourcePath: input.sourcePath,
          designNotes: input.designNotes,
        })
        break
      case 'export':
        result = await service.export({ taskRelPath, baseRevision: base })
        break
      case 'inspect':
        result = await service.inspect({
          taskRelPath,
          ...(base !== undefined ? { baseRevision: base } : {}),
          ...(typeof input.nodeId === 'string' && input.nodeId !== '' ? { nodeId: input.nodeId } : {}),
        })
        break
      default:
        return fail(DESIGN_AUTH_ERROR_CODES.UNAUTHORIZED, `unknown design action: ${action}`)
    }

    return {
      kind: 'ok',
      action,
      revision: result.revision,
      paths: pathsOf(result.manifest),
      ...(result.node !== undefined ? { node: result.node } : {}),
      warnings: result.warnings ?? [],
    }
  } catch (error) {
    const code =
      error !== null && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : 'DESIGN_FAILED'
    return fail(code, error instanceof Error ? error.message : String(error))
  }
}

/** 生产服务工厂（延迟动态 import，避开 core dist 未重建阶段的命名导入失败）。 */
/** 在任务设计目录内递归寻找本地字体（只认 .ttf/.otf，按路径排序取第一个）。 */
function findLocalFont(taskDir: string): Uint8Array | null {
  const designDir = join(taskDir, DESIGN_PATHS.dir)
  // authoring 是 UI Designer 的输入目录，不会被 stable views 物化覆盖，优先读取。
  const roots = [
    join(designDir, DESIGN_PATHS.authoring.replace('design/', ''), 'fonts'),
    join(designDir, DESIGN_PATHS.assets.replace('design/', ''), 'fonts'),
  ]
  const candidates: string[] = []
  for (const dir of roots) {
    const walk = (current: string): void => {
      let entries
      try {
        entries = readdirSync(current, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        const abs = join(current, entry.name)
        if (entry.isDirectory()) walk(abs)
        else if (entry.isFile() && /\.(ttf|otf)$/i.test(entry.name)) candidates.push(abs)
      }
    }
    walk(dir)
  }
  const first = candidates.sort()[0]
  if (first === undefined) return null
  return readFileSync(first)
}

/**
 * 生产服务工厂：从任务 design 目录读取本地字体并供给 core 引擎，缺字体 fail loud。
 * 字体只来自本地资源，不会在运行时下载，也不需要把大字体打进 core resources。
 */
async function createServiceFromCore(root: string, taskRelPath: string): Promise<DesignServiceLike> {
  const taskDir = insideWorkloom(root, taskRelPath)
  const fontBytes = findLocalFont(taskDir)
  if (fontBytes === null) {
    throw new DesignEngineError(
      DESIGN_ENGINE_ERROR_CODES.FONT_MISSING,
      'no local font found under design/authoring/fonts/ or design/assets/fonts/; ' +
        'place a TTF/OTF there before dispatching a design task',
    )
  }
  // 生产服务签名严格（CreateDesignParams），测试注入的假服务用宽松结构类型。
  return createDesignService(root, {
    fontBytes,
    fontFamily: FIXTURE_FONT_FAMILY,
  }) as unknown as DesignServiceLike
}

/** 注册单一 workloom_design 工具（inspect 可并发，其余走 core 写队列）。 */
export function registerDesignTools(ctx: Context, deps: DesignToolDeps = {}): void {
  const tools = ctx.tools as unknown as {
    register: (tool: {
      name: string
      description: string
      parameters: Record<string, unknown>
      output: { schema: Record<string, unknown>; render: (args: unknown, value: unknown) => unknown[] }
      isConcurrencySafe: () => boolean
      execute: (args: unknown, exec: DesignExecContext) => Promise<DesignToolResult>
    }) => void
  }
  tools.register({
    name: TOOL_NAME,
    description: TOOL_DESCRIPTION,
    parameters: buildDesignSchema(),
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [value],
    },
    // inspect 只读可并发；其余 action 的串行化由 core 服务写队列保证。
    isConcurrencySafe: () => true,
    execute: (args, exec) => executeDesignAction(args, exec, deps),
  })
}

/** 工具名导出（与 core TOOL_NAMES.design 对齐）。 */
export { TOOL_NAME as DESIGN_TOOL_NAME }

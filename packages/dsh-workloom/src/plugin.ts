/**
 * dsh-workloom 的 Cordis 插件：注入 workloom breadcrumb 指引与会话上下文快照，
 * 并注册 slash 命令、executor 工具、runtime skills 与步骤详情工具。
 *
 * 设计意图：
 * - 通过 systemPrompt 服务注册一个 section（order 90）与一个 context（order 85）：
 *   - section：工作流状态指引（breadcrumb），persona 之后、工具指引之前；
 *   - context：取代式会话上下文快照（session-context），注入顺序排在 section 之前；
 * - 两个 text provider 都是同步签名，共用同一套自激活判定（agent → cwd → 项目根）；
 * - 自激活：cwd 不在 .workloom 项目内时静默返回空串，不注入任何内容；
 * - 注入失败只 console.warn，绝不阻塞会话（注入是增强，不是门禁）；
 * - 服务面全部使用宿主官方类型（Context 增强）：systemPrompt/agents/commands/
 *   tools/subagents/skills 由 inject 声明硬依赖，缺任一插件不激活；
 * - effort 经 startActivation 的 agentOptions.reasoningEffort 原生通道透传
 *   （0.1.7 起 DSH 原生消费并持久化），不再需要 agent/created 监听补丁。
 */

import type { Context } from '@deepseek-ai/cordis'
import type { TaskRecordWithPath } from '@workloom-ai/core'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { delegationDepthOf } from '@deepseek-ai/dsh-subagent'
// Context 增强类型登记：systemPrompt/agents/commands/tools/subagents/skills 官方服务类型
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-skill'

import { CONTEXT_KEY_PREFIX, PLUGIN_NAME } from './constants.ts'

import {
  assembleBreadcrumbSync,
  assembleSessionContext,
  assembleWorkflowProjection,
  resolveTurnTask,
  assertWorkflowProtocolVersion,
  composeLocalDirectivesText,
  findWorkloomRoot,
  loadConfig,
  loadWorkflowContractText,
  loadWorkflowLightContractText,
  parseContract,
  WorkflowContractError,
} from '@workloom-ai/core'
import type { WorkloomConfig } from '@workloom-ai/core'
import { readMainModel } from './dispatch/main-model.ts'

import { registerCommands } from './tooling/commands.ts'
import { registerExecutor } from './dispatch/executor.ts'
import { registerSkills, registerStepsTool } from './tooling/skills.ts'
import { registerTaskTools } from './tooling/tasks.ts'
import { registerDesignTools } from './tooling/design.ts'
/** 注入 section 名（systemPrompt 注册键，同名重复注册会抛错）。 */
const SECTION_NAME = 'workloom-breadcrumb'

/** 注入顺序：persona(0) 之后、工具指引(100-199)之前。 */
const SECTION_ORDER = 90

/** 注入 context 名（systemPrompt 注册键，同名重复注册会抛错）。 */
const CONTEXT_NAME = 'workloom-session-context'

/** 注入顺序：context 排在 section(90) 之前。 */
const CONTEXT_ORDER = 85

/** breadcrumb 注入失败时的告警前缀（运行时文案英文）。 */
const WARN_PREFIX = 'workloom: breadcrumb injection skipped:'

/** session-context 注入失败时的告警前缀（运行时文案英文）。 */
const CONTEXT_WARN_PREFIX = 'workloom: session context injection skipped:'

/** 自激活判定的结果：当前发起 agent 与所在项目根（导出供组装函数公共签名引用）。 */
export interface InjectionTarget {
  agent: Agent
  root: string
}

/** 插件名（与 cordis.patch.yml 的插件行 id 一致）。 */
export const name = PLUGIN_NAME

/** 硬依赖：systemPrompt 注册 section/context，agents 读取发起会话，commands 注册 slash 命令，tools 注册 executor 与步骤详情工具，subagents 派发子代理，skills 注册 runtime skills；缺任一服务插件不激活。 */
export const inject = [
  'systemPrompt',
  'agents',
  'commands',
  'tools',
  'subagents',
  'skills',
] as const

/**
 * 插件入口：注册 session-context 与 breadcrumb 两个注入、三个 workloom slash
 * 命令、executor 工具、runtime skills（skills.ts 的 SKILL_ASSETS 清单为单一来源）
 * 与步骤详情工具。
 * @param ctx 插件作用域上下文
 */
export function apply(ctx: Context): void {
  // protocol 握手（R21）：任何注册副作用前解析资产契约并校验版本一致，不匹配 fail loud。
  assertLoadedWorkflowProtocol()
  ctx.systemPrompt.context({
    name: CONTEXT_NAME,
    order: CONTEXT_ORDER,
    // 同步 text provider：DSH 在每次组装时同步求值，故走 core 的同步核心。
    text: (context) => {
      const target = resolveInjectionTarget(ctx, context)
      if (target === null) return ''
      return renderSessionContext(target)
    },
  })
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    // 同步 text provider：DSH 在每次组装时同步求值，故走 core 的同步核心。
    text: (context) => {
      const target = resolveInjectionTarget(ctx, context)
      if (target === null) return ''
      return renderBreadcrumb(target)
    },
  })
  registerCommands(ctx)
  registerExecutor(ctx)
  registerSkills(ctx)
  registerStepsTool(ctx)
  registerTaskTools(ctx)
  registerDesignTools(ctx)
}

/** 回合任务缓存（contextKey → 已解析记录）：两个 systemPrompt provider 同回合
 * 各触发一次，缓存保证 resolveActiveTask + readTask 每回合只执行一次（R7）。 */
const turnTaskCache = new Map<string, TaskRecordWithPath | null>()

/**
 * 取本回合的活跃任务记录（回合内缓存）：同 contextKey 第二次起零读盘。
 * 解析失败只告警并返回 null（无任务语义），不阻塞会话注入。
 * @param target 注入目标
 * @param contextKey 会话标识
 * @returns 任务记录或 null
 */
function getTurnTask(target: InjectionTarget, contextKey: string): TaskRecordWithPath | null {
  const cached = turnTaskCache.get(contextKey)
  if (cached !== undefined) return cached
  try {
    const task = resolveTurnTask(target.root, contextKey)
    turnTaskCache.set(contextKey, task)
    return task
  } catch (error) {
    console.warn(`${CONTEXT_WARN_PREFIX} turn task: ${error instanceof Error ? error.message : String(error)}`)
    turnTaskCache.set(contextKey, null)
    return null
  }
}

/**
 * 解析注入目标：优先取组装上下文里的 agent（更精确），拿不到再回退发起链；
 * 随后校验 cwd 与 .workloom 项目根，任一环节缺失返回 null（自激活失败，静默跳过）。
 * @param ctx 插件上下文
 * @param context systemPrompt 组装上下文
 * @returns 注入目标或 null
 */
function resolveInjectionTarget(ctx: Context, context: unknown): InjectionTarget | null {
  const agent = (context as { agent?: Agent } | undefined)?.agent ?? ctx.agents.currentInitiator()
  if (agent === undefined) return null
  const cwd = agent.session.header.cwd
  if (cwd === undefined || cwd === '') return null
  const found = findWorkloomRoot(cwd)
  if (found === null) return null
  return { agent, root: found.root }
}

/**
 * 组装当前发起会话的 breadcrumb 注入文本。
 * 契约缺失静默返回空串；组装出错只告警，不阻塞会话。
 * 委派深度>0（executor 等叶子子代理）时 core 直接返回 null（完全不注入）。
 * @param target 注入目标（agent + 项目根）
 * @returns 注入文本（可能为空串）
 */
function renderBreadcrumb(target: InjectionTarget): string {
  const contractText = loadWorkflowContractText()
  if (contractText === null) return ''
  const contextKey = `${CONTEXT_KEY_PREFIX}_${target.agent.id}`
  const [err, text] = assembleBreadcrumbSync({
    root: target.root,
    turnTask: getTurnTask(target, contextKey),
    contractText,
    lightContractText: loadWorkflowLightContractText(),
    userPrompt: extractUserPrompt(target.agent),
    delegationDepth: delegationDepthOf(target.agent),
  })
  if (err) {
    console.warn(`${WARN_PREFIX} ${err.message}`)
    return ''
  }
  return text ?? ''
}

/**
 * 组装当前发起会话的 session-context 注入文本（取代式快照）。
 * 契约缺失静默返回空串；解析/组装出错只告警，不阻塞会话。
 * 本机片段（主 agent 目标 main）：三层（全局 → 项目共享 → 项目本机）叠加组装
 * （all + main），经快照尾部 Local directives 小节注入；组装失败只告警，以空
 * directives 继续组装快照（小节级降级，与 core session-context 组装口径一致）。
 * @param target 注入目标（agent + 项目根）
 * @returns 注入文本（可能为空串）
 */
export function renderSessionContext(target: InjectionTarget): string {
  const contractText = loadWorkflowContractText()
  if (contractText === null) return ''
  const contextKey = `${CONTEXT_KEY_PREFIX}_${target.agent.id}`
  const [localErr, directives] = composeLocalDirectivesText(target.root, 'main')
  if (localErr !== null) {
    console.warn(`${CONTEXT_WARN_PREFIX} local directives: ${localErr.message}`)
  }
  return assembleSessionContextText(target, contractText, {
    turnTask: getTurnTask(target, contextKey),
    delegationDepth: delegationDepthOf(target.agent),
    localDirectives: localErr !== null ? '' : directives,
    lightContractText: loadWorkflowLightContractText(),
  })
}

/** assembleSessionContextText 的 options 入参（对象封装，超过三个参数的可选维度）。 */
export interface SessionContextBuildOptions {
  /** 委派深度（agent 持久化 delegationDepth；缺省 0 为顶层）。 */
  delegationDepth?: number
  /** 本回合已解析的活跃任务记录（单一解析；null = 无活跃任务）。 */
  turnTask?: TaskRecordWithPath | null
  /** 本机片段合成文本（主 agent 目标；空串 = 不注入）。 */
  localDirectives?: string
  /** 轻量契约全文；活跃任务为 light 时必须提供。 */
  lightContractText?: string | null
}

/**
 * 从契约文本组装 session-context 快照文本。
 * 契约文本作为入参注入（导出供测试喂自定义契约，不依赖真实资产内容）：
 * steps 经 core 的 assembleWorkflowProjection 解析生效契约（light 任务取轻量
 * 契约，其余取主契约），norms 恒出自主契约；解析/组装失败只告警，不阻塞会话。
 * 委派深度透传 core（缺省 0）：深度>0 时 norms 段整体替换为 executor 版。
 * @param target 注入目标（agent + 项目根）
 * @param contractText 主契约全文
 * @param options 可选项（delegationDepth/localDirectives/lightContractText）
 * @returns 注入文本（可能为空串）
 */
export function assembleSessionContextText(
  target: InjectionTarget,
  contractText: string,
  options: SessionContextBuildOptions = {},
): string {
  const [projectionErr, projection] = assembleWorkflowProjection(
    target.root,
    contractText,
    options.lightContractText ?? null,
    options.turnTask,
  )
  if (projectionErr || projection === null) {
    console.warn(
      `${CONTEXT_WARN_PREFIX} ${
        projectionErr?.message ?? 'workflow projection returned no projection'
      }`,
    )
    return ''
  }
  // 画像节数据源注入：config 加载失败只告警并传 null（画像节整节降级，
  // 不阻塞会话快照）；mainModel 读会话 requestHeader 快照（whenMain 匹配用）。
  let config: WorkloomConfig | null
  try {
    config = loadConfig(target.root)
  } catch (error) {
    console.warn(
      `${CONTEXT_WARN_PREFIX} config load failed, executor profiles section skipped: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    config = null
  }
  const [err, text] = assembleSessionContext({
    root: target.root,
    turnTask: options.turnTask,
    workflowSteps: projection.steps,
    norms: projection.norms,
    delegationDepth: options.delegationDepth ?? 0,
    localDirectives: options.localDirectives ?? '',
    config,
    mainModel: readMainModel(target.agent) ?? null,
  })
  if (err) {
    console.warn(`${CONTEXT_WARN_PREFIX} ${err.message}`)
    return ''
  }
  return text ?? ''
}

/**
 * 尽力提取本轮用户消息（inbox.nextStep 最后一条；content 必须是纯文本块数组才拼接）。
 * 无消息或含非文本块时返回 undefined（逃生舱判定视为未命中）。
 * @param agent 当前发起 agent
 * @returns 纯文本用户消息或 undefined
 */
function extractUserPrompt(agent: Agent): string | undefined {
  const last = agent.inbox.nextStep.at(-1)
  if (last === undefined) return undefined
  const parts: string[] = []
  for (const block of last.content) {
    if (block.type !== 'text') return undefined
    parts.push(block.text)
  }
  if (parts.length === 0) return undefined
  return parts.join('\n')
}

/**
 * 解析 assets 工作流契约并在激活前校验 protocol version（fail loud）。
 * 契约资产缺失/解析失败同样视为致命（版本一致性不可证明时不注册任何东西）。
 */
function assertLoadedWorkflowProtocol(): void {
  const text = loadWorkflowContractText()
  if (text === null) {
    throw new WorkflowContractError('asset', 'workflow contract asset is missing')
  }
  const [err, contract] = parseContract(text)
  if (err !== null || contract === null) {
    throw err ?? new WorkflowContractError('parse', 'workflow contract parse returned no contract')
  }
  assertWorkflowProtocolVersion(contract.version)
}

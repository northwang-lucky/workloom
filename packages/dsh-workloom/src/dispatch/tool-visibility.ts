/**
 * DSH 工具可见性读取兼容层。
 *
 * 设计意图：
 * - DSH 0.3 用根注册表的 getAll(agent) 返回当前 Agent 可见的工具定义；
 * - DSH 0.2 仍用 schemas(agent) 返回同一作用域的工具 schema；
 * - 调用方只关心工具名，兼容层隐藏两个版本的接口差异。
 */
import type { Agent } from '@deepseek-ai/dsh-agent'

/** 两个 DSH 版本的工具读取接口并集。 */
interface ToolVisibilitySource {
  /** DSH 0.3 根注册表读取面。 */
  getAll?: (agent: Agent) => readonly { name: string }[]
  /** DSH 0.2 工具 schema 读取面。 */
  schemas?: (agent: Agent) => readonly { name: string }[]
}

/**
 * 读取指定 Agent 的可见工具名。
 * @param tools DSH 工具服务
 * @param agent 目标 Agent
 * @returns 可见工具名列表
 */
export function listVisibleToolNames(tools: ToolVisibilitySource, agent: Agent): string[] {
  if (typeof tools.getAll === 'function') {
    return tools.getAll(agent).map((tool) => tool.name)
  }
  if (typeof tools.schemas === 'function') {
    return tools.schemas(agent).map((schema) => schema.name)
  }
  throw new Error('workloom executor: DSH tool service exposes neither getAll() nor schemas()')
}

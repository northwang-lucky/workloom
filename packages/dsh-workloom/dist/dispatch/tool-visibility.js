/**
 * 读取指定 Agent 的可见工具名。
 * @param tools DSH 工具服务
 * @param agent 目标 Agent
 * @returns 可见工具名列表
 */
export function listVisibleToolNames(tools, agent) {
    if (typeof tools.getAll === 'function') {
        return tools.getAll(agent).map((tool) => tool.name);
    }
    if (typeof tools.schemas === 'function') {
        return tools.schemas(agent).map((schema) => schema.name);
    }
    throw new Error('workloom executor: DSH tool service exposes neither getAll() nor schemas()');
}
//# sourceMappingURL=tool-visibility.js.map
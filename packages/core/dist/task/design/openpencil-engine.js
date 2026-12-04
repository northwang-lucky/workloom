/**
 * task/design/openpencil-engine：本地 OpenPencil SDK 的底层能力 facade（design 子包内部）。
 *
 * 设计意图：
 * - core 只声明 @open-pencil/core 一个精确依赖，全部 SDK 符号经动态 import 按需加载，
 *   届时把冷导入开销从插件启动路径挪开；子路径只用 core 的公开 exports；
 * - 图句柄是不透明的 object，SDK 具体类型不穿出 facade，调用方只依赖本文件的结构类型；
 * - .fig 写入走 SDK 的 writeFileAtomic（失败不破坏旧文件）；PNG 用可释放的
 *   offscreen renderer，回调结束即 destroy，不长期使用进程级单例；
 * - 所有 SDK 异常统一映射为稳定 code 的 DesignEngineError。
 */
import { readFileSync } from 'node:fs';
import { classifyEngineError, DESIGN_ENGINE_ERROR_CODES } from "./errors.js";
import { configureOfflineFonts, prepareAndCheckFonts, } from "./openpencil-fonts.js";
/** 动态加载失败统一映射为 ENGINE_UNAVAILABLE。 */
async function loadModules() {
    try {
        const [core, ioMod, jsx, layout, fs, fig, tokens, canvas, canvasKit] = await Promise.all([
            import('@open-pencil/core'),
            import('@open-pencil/core/io'),
            import('@open-pencil/core/design-jsx'),
            import('@open-pencil/core/layout'),
            import('@open-pencil/core/node/fs'),
            import('@open-pencil/core/io/formats/fig'),
            import('@open-pencil/core/io/formats/design-tokens'),
            import('@open-pencil/core/canvas'),
            import('@open-pencil/core/canvaskit'),
        ]);
        return { core, ioMod, jsx, layout, fs, fig, tokens, canvas, canvasKit };
    }
    catch (error) {
        throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.ENGINE_UNAVAILABLE);
    }
}
/**
 * 创建引擎 facade（动态加载全部公开符号，仅首次调用付出冷导入成本）。
 * @returns 引擎 facade
 */
export async function createOpenPencilEngine() {
    const { core, ioMod, jsx, layout, fs, fig, tokens, canvas, canvasKit } = await loadModules();
    const io = new ioMod.IORegistry(ioMod.BUILTIN_IO_FORMATS);
    const asGraph = (graph) => graph;
    return {
        configureFonts: configureOfflineFonts,
        createGraph(theme = 'dark') {
            try {
                return core.createDocumentGraph('design', theme);
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        addPage(graph, name) {
            try {
                const page = asGraph(graph).addPage(name);
                return {
                    id: String(page.id),
                    name: String(page.name),
                    childIds: [...(page.childIds ?? [])].map(String),
                };
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        getPages(graph) {
            try {
                return asGraph(graph).getPages().map((page) => ({
                    id: String(page.id),
                    name: String(page.name),
                    childIds: [...(page.childIds ?? [])].map(String),
                }));
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        createComponent(graph, parentId, params) {
            try {
                const node = asGraph(graph).createNode('COMPONENT', parentId, { ...params });
                if (node === null)
                    throw new Error('failed to create COMPONENT node');
                return String(node.id);
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        createInstance(graph, componentId, parentId, params) {
            try {
                const node = asGraph(graph).createInstance(componentId, parentId, { ...params });
                if (node === null)
                    throw new Error('failed to create INSTANCE node');
                return String(node.id);
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        async renderJSX(graph, jsxText, parentId) {
            try {
                const rendered = await jsx.renderJSX(asGraph(graph), jsxText, { parentId });
                return rendered.map((node) => ({
                    id: String(node.id),
                    name: String(node.name),
                    type: String(node.type),
                    warnings: (node.warnings ?? []).map(String),
                }));
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        applyLayout(graph) {
            try {
                asGraph(graph).applyDerivedLayoutDuring(() => layout.computeAllLayouts(asGraph(graph)));
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        getNode(graph, nodeId) {
            try {
                const node = asGraph(graph).getNode(nodeId);
                if (node === undefined || node === null) {
                    throw new Error(`node not found: ${nodeId}`);
                }
                return {
                    id: String(node.id),
                    type: String(node.type),
                    name: String(node.name),
                    ...(node.componentId !== undefined ? { componentId: String(node.componentId) } : {}),
                    ...(node.width !== undefined ? { width: Number(node.width) } : {}),
                    ...(node.height !== undefined ? { height: Number(node.height) } : {}),
                    // JSX 与 .fig 来源的 TEXT 文本都在 node.text；characters 仅作旧来源兜底。
                    ...((node.text ?? node.characters) !== undefined
                        ? {
                            characters: String(node.text ??
                                node.characters),
                        }
                        : {}),
                };
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        flattenTree(graph, parentId) {
            try {
                return asGraph(graph).flattenTree(parentId).map((entry) => ({
                    depth: Number(entry.depth),
                    id: String(entry.node.id),
                    type: String(entry.node.type),
                    name: String(entry.node.name),
                }));
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        updateNode(graph, nodeId, props) {
            try {
                asGraph(graph).updateNode(nodeId, props);
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        async writeFig(graph, path) {
            try {
                const doc = await io.writeDocument('fig', asGraph(graph), { renderThumbnail: true });
                await fs.writeFileAtomic(path, doc.data, { symlink: 'follow' });
                return readFileSync(path).byteLength;
            }
            catch (error) {
                throw classifyEngineError(error);
            }
        },
        async readFig(path) {
            try {
                const bytes = readFileSync(path);
                const result = await io.readDocument({ name: path, data: bytes });
                const graph = result.graph;
                fig.populateAllFigPages(asGraph(graph));
                return graph;
            }
            catch (error) {
                throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.UNSUPPORTED_FORMAT);
            }
        },
        async exportPng(graph, nodeId, scale = 1) {
            try {
                const ck = await canvasKit.getCanvasKit();
                const result = await canvas.withOffscreenRenderer(ck, (renderer) => io.exportContent('png', { graph: asGraph(graph), target: { scope: 'node', nodeId } }, { scale }, { canvasKit: ck, renderer }));
                if (result === null) {
                    throw new Error('Failed to create CanvasKit offscreen renderer');
                }
                const exported = result;
                if (exported.data === undefined) {
                    throw new Error('PNG export returned no data');
                }
                return {
                    data: exported.data,
                    bytes: exported.data.byteLength,
                    warnings: (exported.warnings ?? []).map(String),
                };
            }
            catch (error) {
                throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.EXPORT_FAILED);
            }
        },
        async exportTokens(graph) {
            try {
                const result = tokens.exportDesignTokens(asGraph(graph));
                return {
                    files: result.files.map((file) => {
                        const named = file;
                        return {
                            name: String(named.name ?? named.path ?? 'tokens.json'),
                            data: named.data ?? named.content,
                        };
                    }),
                    issues: [...result.issues],
                };
            }
            catch (error) {
                throw classifyEngineError(error, DESIGN_ENGINE_ERROR_CODES.TOKEN_ISSUE);
            }
        },
        prepareFonts(graph, nodeIds) {
            return prepareAndCheckFonts(asGraph(graph), nodeIds);
        },
    };
}
//# sourceMappingURL=openpencil-engine.js.map
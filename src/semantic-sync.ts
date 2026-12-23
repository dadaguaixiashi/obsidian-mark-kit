import { App, TFile } from 'obsidian';
import type { TextEdit } from './ai-annotate';
import {
	collectUsedClasses,
	findSemanticBlock,
	mergeSemantics,
	parseVocabularySemantics,
	planSemanticBlock,
	SemanticBlockEdit,
} from './semantic-block';
import { linkTargetPath, VOCABULARY_KEY } from './vocabulary';
import { resolveVocabularyFile } from './vocabulary-reference';

/**
 * 读出当前笔记生效的默认语义。
 *
 * 取值顺序：笔记 frontmatter 的 emphasis-vocabulary → 插件设置里的词表路径。
 * 读不到就返回空 Map：宁可注释块不生成，也不要用错的语义覆盖用户的。
 */
export async function loadVocabularySemantics(
	app: App,
	vocabularyPath: string,
	targetFile?: TFile | null,
): Promise<Map<string, string>> {
	const file =
		targetFile !== undefined ? targetFile : app.workspace.getActiveFile();
	if (!file) return new Map();

	const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
	const raw: unknown = frontmatter?.[VOCABULARY_KEY];
	const linked = linkTargetPath(raw);
	const vocabulary =
		linked !== null
			? resolveVocabularyFile(app.vault, linked)
			: resolveVocabularyFile(app.vault, vocabularyPath);
	if (!vocabulary) return new Map();

	try {
		return parseVocabularySemantics(await app.vault.read(vocabulary));
	} catch {
		return new Map();
	}
}

/**
 * 基于「给定文本」算出注释块需要的变更。
 *
 * force 为 true 时丢弃注释块里已有的手改语义，全部回退到词表默认值
 * ——这是「按词表刷新本文语义」命令的语义。
 */
export function planSemanticEdits(
	text: string,
	defaults: ReadonlyMap<string, string>,
	force: boolean,
): SemanticBlockEdit[] | null {
	const used = collectUsedClasses(text);
	const block = findSemanticBlock(text);
	const existing = force
		? new Map<string, string>()
		: (block?.entries ?? new Map<string, string>());
	return planSemanticBlock(text, mergeSemantics(used, existing, defaults));
}

/**
 * 把「样式变更之后」坐标里的偏移量换算回「样式变更之前」。
 *
 * 落在被替换区间内部的偏移量无法换算，返回 null——调用方据此放弃本次
 * 注释块同步，而不是硬替换出一段错位文本。
 */
function mapBack(offset: number, styleEdit: SemanticBlockEdit): number | null {
	const inserted = styleEdit.text.length;
	const removed = styleEdit.to - styleEdit.from;
	if (offset <= styleEdit.from) return offset;
	if (offset >= styleEdit.from + inserted) return offset - inserted + removed;
	return null;
}

/**
 * 把注释块变更整体换算回原文档坐标。任一处无法换算就整批放弃。
 */
export function mapEditsBack(
	edits: readonly SemanticBlockEdit[],
	styleEdit: SemanticBlockEdit,
): SemanticBlockEdit[] | null {
	const mapped: SemanticBlockEdit[] = [];

	for (const edit of edits) {
		const from = mapBack(edit.from, styleEdit);
		const to = mapBack(edit.to, styleEdit);
		if (from === null || to === null) return null;
		mapped.push({ from, to, text: edit.text });
	}

	return mapped;
}

/**
 * 把「多处文本编辑之后」的偏移量换算回原文档坐标。
 *
 * 用于 AI 一次写入多处标记后仍要同步语义块：语义块变更按旧坐标提交，
 * 才能和标记变更合并进同一次事务。偏移落在被替换的新文本内部时返回 null
 * ——那说明语义块与某处标记重叠，调用方放弃本次语义同步。
 */
export function mapEditsBackThrough(
	edits: readonly SemanticBlockEdit[],
	textEdits: readonly TextEdit[],
): SemanticBlockEdit[] | null {
	const sorted = [...textEdits].sort((a, b) => a.from - b.from);

	const mapOffset = (offset: number): number | null => {
		let delta = 0;
		for (const edit of sorted) {
			const inserted = edit.text.length;
			const removed = edit.to - edit.from;
			const nextFrom = edit.from + delta;
			const nextTo = nextFrom + inserted;
			if (offset < nextFrom) return offset - delta;
			if (offset > nextTo) {
				delta += inserted - removed;
				continue;
			}
			if (offset === nextFrom) return edit.from;
			if (offset === nextTo) return edit.to;
			return null;
		}
		return offset - delta;
	};

	const mapped: SemanticBlockEdit[] = [];
	for (const edit of edits) {
		const from = mapOffset(edit.from);
		const to = mapOffset(edit.to);
		if (from === null || to === null) return null;
		mapped.push({ from, to, text: edit.text });
	}
	return mapped;
}

/**
 * 把偏移量从「样式变更之后」推到「全部变更之后」，用于算最终选区。
 *
 * 注释块被挪到中间时会被整块删除，后面的行号会整体上移，
 * 直接沿用原选区会跳到错误的行上。
 */
export function mapOffsetThroughEdits(
	offset: number,
	edits: readonly SemanticBlockEdit[],
): number {
	let result = offset;

	for (const edit of edits) {
		const inserted = edit.text.length;
		const removed = edit.to - edit.from;
		if (offset >= edit.to) result += inserted - removed;
		else if (offset > edit.from) {
			result = edit.from + Math.min(offset - edit.from, inserted);
		}
	}

	return result;
}

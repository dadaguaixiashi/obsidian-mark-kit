import { parseEmphasis } from './parser';
import { STYLES } from './style-registry';

export interface SemanticEntry {
	className: string;
	meaning: string;
}

export const SEMANTIC_START = '%% emphasis-styles';
export const SEMANTIC_END = '%%';

const CLASS_CELL = /^\.([a-z][a-z0-9-]*)$/;

const LINE_BREAK = /\r\n?|\n/;

const FENCE_OPEN = /^\s*(?:`{3,}|~{3,})/;

const INLINE_CODE = /`[^`\n]*`/g;

/**
 * 词表 markdown → 类名到默认语义。
 *
 * 按结构定位而不是按固定列号：在一行的单元格里找第一个形如 `.class` 的格子，
 * 取它左边一格作为语义。这样表头行、`| --- |` 分隔行、右侧演示列
 * （例如 `[红色]{.red}`）都会被自然排除。
 *
 * 同一类名出现多次时先出现的优先——词表从上往下是权威顺序。
 * 语义为空的格子不录入，留空等于「未定义」，而不是「定义为空」。
 */
export function parseVocabularySemantics(content: string): Map<string, string> {
	const result = new Map<string, string>();
	const lines = content.replace(/^\uFEFF/, '').split(LINE_BREAK);

	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed.startsWith('|')) continue;

		const cells = trimmed
			.replace(/^\|/, '')
			.replace(/\|$/, '')
			.split('|');

		let classIndex = -1;
		for (let i = 0; i < cells.length; i += 1) {
			const cell = (cells[i] ?? '').trim();
			if (CLASS_CELL.test(cell)) {
				classIndex = i;
				break;
			}
		}
		// classIndex 必须 > 0：第 0 格左边没有语义格
		if (classIndex <= 0) continue;

		const className = (cells[classIndex] ?? '').trim().slice(1);
		const meaning = (cells[classIndex - 1] ?? '').trim();
		if (meaning.length === 0) continue;
		if (result.has(className)) continue;

		result.set(className, meaning);
	}

	return result;
}

/**
 * 扫描本文实际用到的类名（去重，保留首次出现顺序）。
 *
 * 跳过两处：注释块内部（否则块里的 `.red = ...` 会被当成正文）、
 * 围栏代码块与行内代码（否则示例写法会被统计进去）。
 *
 * 行内代码用等长空格替换而不是删除，保持后续 mark 的偏移量不变。
 */
export function collectUsedClasses(text: string): string[] {
	const used = new Set<string>();
	// 三种跳过状态互斥：注释块（我们自己的）、Obsidian 注释、围栏代码块。
	// 互斥是必须的——否则代码块里的 `%%` 会误开注释，注释里的 ``` 会误开围栏，
	// 一旦状态错乱，后面的正文会被整段吞掉。
	let inBlock = false;
	let inComment = false;
	let inFence = false;

	for (const line of text.replace(/^\uFEFF/, '').split(LINE_BREAK)) {
		const trimmed = line.trim();

		if (inBlock) {
			if (trimmed.includes(SEMANTIC_END)) inBlock = false;
			continue;
		}
		if (trimmed.startsWith(SEMANTIC_START)) {
			inBlock = !trimmed.slice(SEMANTIC_START.length).includes(SEMANTIC_END);
			continue;
		}
		if (inComment) {
			if (trimmed.includes(SEMANTIC_END)) inComment = false;
			continue;
		}
		if (inFence) {
			// 围栏内的行一律不看，只认闭合标记
			if (FENCE_OPEN.test(line)) inFence = false;
			continue;
		}
		if (FENCE_OPEN.test(line)) {
			inFence = true;
			continue;
		}
		if (trimmed.startsWith(SEMANTIC_END)) {
			inComment = !trimmed.slice(SEMANTIC_END.length).includes(SEMANTIC_END);
			continue;
		}

		const stripped = line.replace(INLINE_CODE, (match) =>
			' '.repeat(match.length),
		);
		for (const mark of parseEmphasis(stripped)) {
			for (const className of mark.classes) used.add(className);
		}
	}

	return [...used];
}

/**
 * 合并出最终要写进注释块的条目。
 *
 * 语义来源优先级：已有的注释块（用户手改，非空）> 词表默认 > 丢弃。
 * 两边都没有语义的类不输出——对 AI 是纯噪音，等填了词表自然出现。
 * 排序按注册表顺序固定住，块内行序才不会每次同步乱跳；未注册的类排最后。
 */
export function mergeSemantics(
	used: readonly string[],
	existing: ReadonlyMap<string, string>,
	defaults: ReadonlyMap<string, string>,
): SemanticEntry[] {
	const rank = new Map<string, number>();
	STYLES.forEach((style, index) => {
		if (!rank.has(style.className)) rank.set(style.className, index);
	});

	const ordered: { entry: SemanticEntry; rank: number; order: number }[] = [];
	const seen = new Set<string>();

	for (const className of used) {
		if (seen.has(className)) continue;
		seen.add(className);

		const merged =
			(existing.get(className) ?? '').trim() ||
			(defaults.get(className) ?? '').trim();
		if (merged.length === 0) continue;

		ordered.push({
			entry: { className, meaning: merged },
			rank: rank.get(className) ?? Number.MAX_SAFE_INTEGER,
			order: ordered.length,
		});
	}

	ordered.sort((a, b) => a.rank - b.rank || a.order - b.order);
	return ordered.map((item) => item.entry);
}

/**
 * 条目 → 块文本。只渲染块本身，前后是否补空行由调用方的定位逻辑决定。
 *
 * 语义里的换行压成空格，`%%` 换成全角，避免一行变多行或块被提前闭合。
 * 条目为空时返回空串，调用方据此删除已有块。
 */
export function renderSemanticBlock(entries: readonly SemanticEntry[]): string {
	const rows = entries
		.map((entry) => ({
			className: entry.className.trim(),
			meaning: sanitizeMeaning(entry.meaning),
		}))
		.filter((row) => row.className.length > 0 && row.meaning.length > 0);

	if (rows.length === 0) return '';

	return [
		SEMANTIC_START,
		...rows.map((row) => `.${row.className} = ${row.meaning}`),
		SEMANTIC_END,
	].join('\n');
}

function sanitizeMeaning(meaning: string): string {
	// \s+ 一并收掉换行（含 \r\n）、制表符和连续空格，所以不必单独处理换行。
	// `%%` 换成全角，否则块会被这一行提前闭合，后面整篇被吞。
	return meaning.replace(/%%/g, '％％').replace(/\s+/g, ' ').trim();
}

/** 一处替换，坐标是「传入文本」里的绝对偏移量。 */
export interface SemanticBlockEdit {
	from: number;
	to: number;
	text: string;
}

export interface SemanticBlockLocation {
	/** 整块删除用：含前导空行与结尾换行 */
	from: number;
	to: number;
	/** 原位替换用：块首行起点到闭合行终点（不含换行） */
	contentFrom: number;
	contentTo: number;
	entries: Map<string, string>;
}

interface LineSpan {
	start: number;
	end: number;
	/** 下一行起点；等于 end 表示这是最后一行 */
	next: number;
	text: string;
}

/**
 * 按行切分但保留原始偏移量。
 *
 * 故意不用 split：split 吃掉换行符后，\r\n 会让后面所有下标错位一个字符，
 * 而编辑落点必须落在原始坐标上。
 */
function lineSpans(text: string): LineSpan[] {
	const spans: LineSpan[] = [];
	let index = 0;

	while (index <= text.length) {
		let end = index;
		while (end < text.length) {
			const ch = text[end];
			if (ch === '\n' || ch === '\r') break;
			end += 1;
		}

		let next = end;
		if (text[next] === '\r' && text[next + 1] === '\n') next += 2;
		else if (text[next] === '\n' || text[next] === '\r') next += 1;

		spans.push({ start: index, end, next, text: text.slice(index, end) });
		if (next === index) break;
		index = next;
	}

	return spans;
}

const ENTRY_LINE = /^\.([a-z][a-z0-9-]*)\s*=\s*(.*)$/;

function parseBlockEntries(spans: readonly LineSpan[]): Map<string, string> {
	const entries = new Map<string, string>();

	for (const span of spans) {
		const match = ENTRY_LINE.exec(span.text.trim());
		if (!match) continue;
		const className = match[1] ?? '';
		if (className.length === 0) continue;
		// 空语义照样记录：用户清空某行等于「放弃覆盖」，mergeSemantics 会回退词表
		if (!entries.has(className)) entries.set(className, (match[2] ?? '').trim());
	}

	return entries;
}

/**
 * 在全文里定位注释块，同时解析出块内已有语义。
 *
 * 块起点必须独占一行首（允许缩进），终点是之后第一个含 `%%` 的行。
 * 没闭合的块按延伸到文末处理——宁可原位覆盖，也不要在后面再追一份。
 */
export function findSemanticBlock(text: string): SemanticBlockLocation | null {
	const spans = lineSpans(text);

	for (let i = 0; i < spans.length; i += 1) {
		const startSpan = spans[i];
		if (!startSpan) continue;
		if (!startSpan.text.trim().startsWith(SEMANTIC_START)) continue;

		let closeIndex = -1;
		for (let j = i + 1; j < spans.length; j += 1) {
			if ((spans[j]?.text ?? '').trim().includes(SEMANTIC_END)) {
				closeIndex = j;
				break;
			}
		}

		const closed = closeIndex >= 0;
		const closeSpan = closed ? spans[closeIndex] : undefined;
		const previous = i > 0 ? spans[i - 1] : undefined;
		const blankBefore =
			previous !== undefined && previous.text.trim() === ''
				? previous
				: null;

		return {
			from: blankBefore ? blankBefore.start : startSpan.start,
			to: closed && closeSpan ? closeSpan.next : text.length,
			contentFrom: startSpan.start,
			contentTo: closed && closeSpan ? closeSpan.end : text.length,
			entries: parseBlockEntries(
				spans.slice(i + 1, closed ? closeIndex : spans.length),
			),
		};
	}

	return null;
}

/** 追加块之前需要补多少换行，保证块和正文之间恰好隔一个空行。 */
function separatorBefore(text: string): string {
	if (text.length === 0) return '';
	if (text.endsWith('\n\n')) return '';
	if (text.endsWith('\n') || text.endsWith('\r')) return '\n';
	return '\n\n';
}

/**
 * 算出注释块需要的变更；返回 null 表示「不用动」。
 *
 * 三种情况：
 * 1. 块不存在 → 文末追加；
 * 2. 块在文末（之后只剩空白）→ 原位替换；
 * 3. 块被挪到了中间 → 删旧块 + 文末重建，保证永远只有一份且在最后。
 *
 * 内容一致时返回 null，避免每次点样式都往撤销栈里塞一条空操作。
 * 条目为空时删除整块（连同前导空行和结尾换行，不留空洞）。
 */
export function planSemanticBlock(
	text: string,
	entries: readonly SemanticEntry[],
): SemanticBlockEdit[] | null {
	const block = renderSemanticBlock(entries);
	const existing = findSemanticBlock(text);

	if (existing === null) {
		if (block === '') return null;
		return [
			{
				from: text.length,
				to: text.length,
				text: separatorBefore(text) + block,
			},
		];
	}

	if (block === '') {
		if (existing.from >= existing.to) return null;
		return [{ from: existing.from, to: existing.to, text: '' }];
	}

	if (text.slice(existing.contentFrom, existing.contentTo) === block) {
		return null;
	}

	const atEnd = text.slice(existing.contentTo).trim().length === 0;
	if (atEnd) {
		return [
			{
				from: existing.contentFrom,
				to: existing.contentTo,
				text: block,
			},
		];
	}

	return [
		{ from: existing.from, to: existing.to, text: '' },
		{
			from: text.length,
			to: text.length,
			text: separatorBefore(text) + block,
		},
	];
}

import {
	GROUP_ORDER,
	GROUP_TITLES,
	STYLES,
	labelOf,
	type Locale,
} from './style-registry';
import type { CustomStyle } from './custom-styles';

export const VOCABULARY_KEY = 'emphasis-vocabulary';

export function normalizeVaultPath(input: string): string | null {
	const trimmed = input.trim().replace(/^\/+/, '');
	return trimmed.length === 0 ? null : trimmed;
}

export function referenceValue(notePath: string): string {
	return `[[${notePath.replace(/\.md$/i, '')}]]`;
}

export function hasVocabularyReference(
	frontmatter: Record<string, unknown> | null | undefined,
): boolean {
	return (
		frontmatter !== null &&
		frontmatter !== undefined &&
		Object.prototype.hasOwnProperty.call(frontmatter, VOCABULARY_KEY)
	);
}

export function linkTargetPath(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const linkText = value.match(/\[\[([^\]]+)\]\]/)?.[1] ?? value;
	const withoutAlias = linkText.split('|')[0] ?? '';
	const target = (withoutAlias.split('#')[0] ?? '').trim();
	return target.length === 0 ? null : target;
}

export function vocabularyFilePath(raw: string): string | null {
	const normalized = normalizeVaultPath(raw);
	if (normalized === null) return null;
	return normalized.toLowerCase().endsWith('.md')
		? normalized
		: `${normalized}.md`;
}

function styleTable(locale: Locale): string {
	const header =
		locale === 'zh'
			? '| 语义（请填写） | 类名 | 样式名（实际效果） |'
			: '| Meaning (yours) | Class | Style name (live effect) |';
	return GROUP_ORDER.map((group) => {
		const rows = STYLES.filter((style) => style.group === group)
			.map(
				(style) =>
					`|  | .${style.className} | [${labelOf(style.label, locale)}]{.${style.className}} |`,
			)
			.join('\n');
		return `## ${labelOf(GROUP_TITLES[group], locale)}\n\n${header}\n| --- | --- | --- |\n${rows}`;
	}).join('\n\n');
}

const CLASS_CELL = /^\.([a-z][a-z0-9-]*)$/;
const PREVIEW_MARK_CELL = /^\[[^[\]\n]*\]\{\.[a-z][a-z0-9-]*\}$/;
const CUSTOM_SECTION_HEADING = /^##[ \t]+(?:自定义样式|Custom styles)[ \t]*$/i;
const ANY_HEADING = /^#{1,6}[ \t]+/;

export interface SyncVocabularyResult {
	content: string;
	added: number;
	updated: number;
}

function sanitizeTableMarkLabel(label: string, fallback: string): string {
	const cleaned = label
		.replace(/\r?\n/g, ' ')
		.replace(/\|/g, '｜')
		.replace(/\[/g, '［')
		.replace(/\]/g, '］')
		.trim();
	return cleaned.length > 0 ? cleaned : fallback;
}

function customStyleRow(style: CustomStyle): string {
	const safeLabel = sanitizeTableMarkLabel(style.label, style.className);
	return `|  | .${style.className} | [${safeLabel}]{.${style.className}} |`;
}

function customStyleTableHeader(locale: Locale): string[] {
	const header =
		locale === 'zh'
			? '| 语义（请填写） | 类名 | 样式名（实际效果） |'
			: '| Meaning (yours) | Class | Style name (live effect) |';
	return [header, '| --- | --- | --- |'];
}

function customStyleTable(
	locale: Locale,
	customStyles: readonly CustomStyle[],
): string {
	if (customStyles.length === 0) return '';
	const [header, divider] = customStyleTableHeader(locale);
	const rows = customStyles.map(customStyleRow).join('\n');
	const title = locale === 'zh' ? '自定义样式' : 'Custom styles';
	return `## ${title}\n\n${header}\n${divider}\n${rows}`;
}

interface ParsedTableRow {
	lineIndex: number;
	classIndex: number;
	cells: string[];
}

function parseClassTableRow(
	line: string,
	lineIndex: number,
): { className: string; row: ParsedTableRow } | null {
	const trimmed = line.trim();
	if (!trimmed.startsWith('|')) return null;
	const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|');
	let classIndex = -1;
	for (let i = 0; i < cells.length; i += 1) {
		const cell = (cells[i] ?? '').trim();
		if (CLASS_CELL.test(cell)) {
			classIndex = i;
			break;
		}
	}
	if (classIndex <= 0) return null;
	const className = (cells[classIndex] ?? '').trim().slice(1);
	return { className, row: { lineIndex, classIndex, cells } };
}

/**
 * 将自定义样式增量同步到已有词表笔记（纯函数）：
 * - 已有同类名的行绝不覆盖第 1 列用户手写的「语义」，仅在显示名称变化时更新预览列；
 * - 缺失的自定义样式追加到已有「自定义样式」表末尾，若无该分节则在文末新建；
 * - 不会删除已移除的自定义样式行，避免误删用户写过的语义。
 */
export function syncCustomStylesInVocabulary(
	content: string,
	customStyles: readonly CustomStyle[],
	locale: Locale,
): SyncVocabularyResult {
	if (customStyles.length === 0) {
		return { content, added: 0, updated: 0 };
	}

	const eol = content.includes('\r\n') ? '\r\n' : '\n';
	const hasTrailingNewline = /\r?\n$/.test(content);
	const normalized = content.replace(/\r\n/g, '\n');
	const lines =
		normalized.length === 0
			? []
			: (hasTrailingNewline ? normalized.slice(0, -1) : normalized).split(
					'\n',
				);

	const existingRows = new Map<string, ParsedTableRow>();
	for (let i = 0; i < lines.length; i += 1) {
		const parsed = parseClassTableRow(lines[i] ?? '', i);
		if (parsed !== null && !existingRows.has(parsed.className)) {
			existingRows.set(parsed.className, parsed.row);
		}
	}

	let updated = 0;
	const missing: CustomStyle[] = [];

	for (const style of customStyles) {
		const existing = existingRows.get(style.className);
		if (existing === undefined) {
			missing.push(style);
			continue;
		}
		const previewIndex = existing.classIndex + 1;
		if (previewIndex >= existing.cells.length) continue;
		const currentPreview = (existing.cells[previewIndex] ?? '').trim();
		const safeLabel = sanitizeTableMarkLabel(style.label, style.className);
		const desiredPreview = `[${safeLabel}]{.${style.className}}`;
		if (
			currentPreview !== desiredPreview &&
			(currentPreview.length === 0 ||
				PREVIEW_MARK_CELL.test(currentPreview))
		) {
			const nextCells = existing.cells.map((cell) => cell.trim());
			nextCells[previewIndex] = desiredPreview;
			lines[existing.lineIndex] = `| ${nextCells.join(' | ')} |`;
			updated += 1;
		}
	}

	const added = missing.length;
	if (added === 0 && updated === 0) {
		return { content, added: 0, updated: 0 };
	}

	if (missing.length > 0) {
		const newRows = missing.map(customStyleRow);
		const headingIndex = lines.findIndex((line) =>
			CUSTOM_SECTION_HEADING.test(line.trim()),
		);

		if (headingIndex >= 0) {
			let sectionEnd = lines.length;
			for (let i = headingIndex + 1; i < lines.length; i += 1) {
				if (ANY_HEADING.test((lines[i] ?? '').trim())) {
					sectionEnd = i;
					break;
				}
			}
			let lastTableLine = -1;
			for (let i = headingIndex + 1; i < sectionEnd; i += 1) {
				if ((lines[i] ?? '').trim().startsWith('|')) {
					lastTableLine = i;
				}
			}
			if (lastTableLine >= 0) {
				lines.splice(lastTableLine + 1, 0, ...newRows);
			} else {
				const tableBlock = [
					'',
					...customStyleTableHeader(locale),
					...newRows,
				];
				lines.splice(headingIndex + 1, 0, ...tableBlock);
			}
		} else {
			while (
				lines.length > 0 &&
				(lines[lines.length - 1] ?? '').trim() === ''
			) {
				lines.pop();
			}
			const sectionLines = customStyleTable(locale, missing).split('\n');
			if (lines.length > 0) lines.push('');
			lines.push(...sectionLines);
		}
	}

	const joined =
		lines.join(eol) + (hasTrailingNewline || content.length === 0 ? eol : '');
	return { content: joined, added, updated };
}

export function vocabularyTemplate(
	locale: Locale,
	path: string,
	customStyles: readonly CustomStyle[] = [],
): string {
	const reference = referenceValue(path);
	const customTable = customStyleTable(locale, customStyles);
	const customSection = customTable.length > 0 ? `\n\n${customTable}` : '';
	if (locale === 'zh') {
		return `# 样式词表

这份笔记由你自己维护。插件只在你运行"创建词表模板"命令时生成本文件；后续仅当你主动点击设置页「同步到词表笔记」时，才会增量补齐缺失的自定义样式行（不覆盖已有语义、不删除旧行）。外部 AI 读取本笔记来理解你给每个样式赋予的含义，插件本身不解释任何语义。

## 使用方法

1. 在下表「语义」列写下你的约定含义，例如：\`.red\` = 需要重点复核、\`.hl-green\` = 结论已确认。可以留空、增删行。
2. 确认插件设置里的词表笔记路径指向本笔记（当前：\`${path}\`）。
3. 用插件给笔记应用样式（右键菜单或命令）时，笔记 YAML 会自动写入 \`${VOCABULARY_KEY}: "${reference}"\`；已有该属性时不会改动。
4. 外部 AI 通过这个引用找到本笔记，理解笔记里类名的含义。「样式名（实际效果）」列直接显示效果，源码模式下可以看到写法（例如 \`[红色]{.red}\`）。
5. 只有「语义」列非空的行才会写入笔记末尾的语义块，也才会被插件的 AI 自动标注使用；插件不内置任何默认语义，留空即不使用。

${styleTable('zh')}${customSection}
`;
	}
	return `# Style vocabulary

This note is maintained by you. The plugin creates this file when you run the "Create vocabulary template" command, and afterwards only appends missing custom-style rows when you explicitly click "Sync to vocabulary note" in settings (existing meanings and rows are preserved). External AI reads this note to understand what each style means in your workflow; the plugin itself interprets no semantics.

## How to use

1. Write your own meaning in the "Meaning" column, e.g. \`.red\` = needs review, \`.hl-green\` = confirmed. Rows can be left blank, added or removed.
2. Make sure the vocabulary note path in plugin settings points to this note (currently: \`${path}\`).
3. When you apply a style through the plugin (context menu or command), the note's YAML gets \`${VOCABULARY_KEY}: "${reference}"\` automatically; an existing property is never changed.
4. External AI follows this reference to this note to understand the class names. The "Style name (live effect)" column shows the live effect; switch to source view to see the syntax (e.g. \`[Red]{.red}\`).
5. Only rows with a non-empty "Meaning" are written to the semantic block at the end of a note and offered to the plugin's AI annotation. The plugin ships no built-in defaults; blank means unused.

${styleTable('en')}${customSection}
`;
}

import {
	GROUP_ORDER,
	GROUP_TITLES,
	STYLES,
	labelOf,
	type Locale,
} from './style-registry';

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

export function vocabularyTemplate(locale: Locale, path: string): string {
	const reference = referenceValue(path);
	if (locale === 'zh') {
		return `# 样式词表

这份笔记由你自己维护。插件只在你运行"创建词表模板"命令时生成本文件，之后不会改动它。外部 AI 读取本笔记来理解你给每个样式赋予的含义，插件本身不解释任何语义。

## 使用方法

1. 在下表「语义」列写下你的约定含义，例如：\`.red\` = 需要重点复核、\`.hl-green\` = 结论已确认。可以留空、增删行。
2. 确认插件设置里的词表笔记路径指向本笔记（当前：\`${path}\`）。
3. 用插件给笔记应用样式（右键菜单或命令）时，笔记 YAML 会自动写入 \`${VOCABULARY_KEY}: "${reference}"\`；已有该属性时不会改动。
4. 外部 AI 通过这个引用找到本笔记，理解笔记里类名的含义。「样式名（实际效果）」列直接显示效果，源码模式下可以看到写法（例如 \`[红色]{.red}\`）。

${styleTable('zh')}
`;
	}
	return `# Style vocabulary

This note is maintained by you. The plugin writes this file only when you run the "Create vocabulary template" command and never changes it afterwards. External AI reads this note to understand what each style means in your workflow; the plugin itself interprets no semantics.

## How to use

1. Write your own meaning in the "Meaning" column, e.g. \`.red\` = needs review, \`.hl-green\` = confirmed. Rows can be left blank, added or removed.
2. Make sure the vocabulary note path in plugin settings points to this note (currently: \`${path}\`).
3. When you apply a style through the plugin (context menu or command), the note's YAML gets \`${VOCABULARY_KEY}: "${reference}"\` automatically; an existing property is never changed.
4. External AI follows this reference to this note to understand the class names. The "Style name (live effect)" column shows the live effect; switch to source view to see the syntax (e.g. \`[Red]{.red}\`).

${styleTable('en')}
`;
}

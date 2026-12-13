import { moment } from 'obsidian';
import type { OpNotice } from './edit-ops';
import type { Locale } from './style-registry';

export function currentLocale(): Locale {
	return moment.locale().toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export const NOTICE_TEXT: Record<Locale, Record<OpNotice, string>> = {
	zh: {
		'select-text': '请先选择文字',
		'complete-selection': '需要完整选择，不要部分覆盖标记或跨行选择',
		'unsupported-chars': '选区包含方括号或换行，无法包裹',
		'no-mark': '此处没有强调标记',
	},
	en: {
		'select-text': 'Select text first',
		'complete-selection':
			'Select a complete mark, without partial or multi-line ranges',
		'unsupported-chars':
			'Selection contains square brackets and cannot be wrapped',
		'no-mark': 'No emphasis mark here',
	},
};

export function noticeText(notice: OpNotice, locale: Locale): string {
	return NOTICE_TEXT[locale][notice];
}

export interface UiText {
	menuTitle: string;
	removeItem: string;
	applyCommand: string;
	removeCommand: string;
	settingsVocabularyName: string;
	settingsVocabularyDesc: string;
	settingsVocabularyPlaceholder: string;
	settingsVocabularyValid: string;
	settingsVocabularyMissing: string;
	createTemplateCommand: string;
	templatePathMissing: string;
	templateCreateFailed: string;
	refreshSemanticCommand: string;
	semanticBlockUpToDate: string;
}

export const UI_TEXT: Record<Locale, UiText> = {
	zh: {
		menuTitle: '文字样式',
		removeItem: '移除强调标记',
		applyCommand: '样式：{label}',
		removeCommand: '样式：移除强调标记',
		settingsVocabularyName: '词表笔记路径',
		settingsVocabularyDesc:
			'留空则不写入词表引用；填写如 词表/样式词表.md（可省略 .md）',
		settingsVocabularyPlaceholder: '如：词表/样式词表',
		settingsVocabularyValid: '已找到：{path}',
		settingsVocabularyMissing: '未找到笔记：{path}',
		createTemplateCommand: '创建词表模板',
		templatePathMissing: '请先在设置里填写词表笔记路径',
		templateCreateFailed:
			'无法创建词表笔记：{path}（请确认所在文件夹已存在）',
		refreshSemanticCommand: '样式：按词表刷新本文语义',
		semanticBlockUpToDate: '本文的语义注释已是最新',
	},
	en: {
		menuTitle: 'Text styles',
		removeItem: 'Remove emphasis',
		applyCommand: 'Style: {label}',
		removeCommand: 'Style: Remove emphasis',
		settingsVocabularyName: 'Vocabulary note path',
		settingsVocabularyDesc:
			'Leave empty to skip the vocabulary reference; e.g. Vocabulary/style-notes.md (the .md suffix is optional)',
		settingsVocabularyPlaceholder: 'e.g. Vocabulary/style-notes',
		settingsVocabularyValid: 'Found: {path}',
		settingsVocabularyMissing: 'Not found: {path}',
		createTemplateCommand: 'Create vocabulary template',
		templatePathMissing: 'Set the vocabulary note path in settings first',
		templateCreateFailed:
			'Cannot create vocabulary note: {path} (make sure its folder exists)',
		refreshSemanticCommand: 'Style: Refresh note semantics from vocabulary',
		semanticBlockUpToDate: 'The semantic block is already up to date',
	},
};

export function vocabularyMissingNotice(
	locale: Locale,
	target: string,
): string {
	return locale === 'zh'
		? `词表引用目标不存在：${target}（样式仍然生效）`
		: `Vocabulary target not found: ${target} (styles still work)`;
}

import { moment } from 'obsidian';
import type { OpNotice } from './edit-ops';
import type { CustomStyleError } from './custom-styles';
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
			'Selection contains square brackets or line breaks and cannot be wrapped',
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
	settingsVocabularyHeading: string;
	settingsVocabularyDesc: string;
	settingsVocabularyPlaceholder: string;
	settingsVocabularyValid: string;
	settingsVocabularyMissing: string;
	settingsVocabularyNote: string;
	settingsAiHeading: string;
	settingsAiEnableName: string;
	settingsAiEnableDesc: string;
	settingsAiNote: string;
	settingsAiBaseUrlName: string;
	settingsAiBaseUrlDesc: string;
	settingsAiBaseUrlPlaceholder: string;
	settingsAiKeyName: string;
	settingsAiKeyDesc: string;
	settingsAiKeyPlaceholder: string;
	settingsAiModelName: string;
	settingsAiModelDesc: string;
	settingsAiModelPlaceholder: string;
	settingsAiReady: string;
	settingsAiNotReady: string;
	aiPrivacyNotice: string;
	settingsCustomHeading: string;
	customGroupTitle: string;
	settingsCustomNote: string;
	settingsCustomEmpty: string;
	customAddButton: string;
	customSyncVocabularyButton: string;
	customSyncNoStyles: string;
	customSyncVocabularyMissing: string;
	customSyncUpToDate: string;
	customSyncAdded: string;
	customSyncUpdated: string;
	customSyncAddedAndUpdated: string;
	customMoveUpButton: string;
	customMoveDownButton: string;
	customEditButton: string;
	customDeleteButton: string;
	customModalAddTitle: string;
	customModalEditTitle: string;
	customClassNameName: string;
	customClassNameDesc: string;
	customClassNamePlaceholder: string;
	customLabelName: string;
	customLabelDesc: string;
	customLabelPlaceholder: string;
	customCssName: string;
	customCssDesc: string;
	customCssPlaceholder: string;
	customPreviewCaption: string;
	customPreviewText: string;
	customEditClassHint: string;
	customSaveButton: string;
	customCancelButton: string;
	customDeleteConfirmTitle: string;
	customDeleteConfirmText: string;
	customErrorClassNameInvalid: string;
	customErrorClassNameReserved: string;
	customErrorClassNameDuplicate: string;
	customErrorLabelRequired: string;
	customErrorCssEmpty: string;
	customErrorCssInvalid: string;
	createTemplateCommand: string;
	templatePathMissing: string;
	templateCreateFailed: string;
	refreshSemanticCommand: string;
	semanticBlockUpToDate: string;
	aiAnnotateMenu: string;
	aiAnnotateCommand: string;
	aiNoSemantics: string;
	aiWorking: string;
	aiWorkingProgress: string;
	aiAlreadyRunning: string;
	aiNoSuggestions: string;
	aiApplied: string;
	aiFailed: string;
	aiParseFailed: string;
	aiTimeout: string;
	aiEmptyResponse: string;
	aiInvalidUrl: string;
	aiHttpError: string;
	aiDocumentChanged: string;
}

export const UI_TEXT: Record<Locale, UiText> = {
	zh: {
		menuTitle: '文字样式',
		removeItem: '移除强调标记',
		applyCommand: '样式：{label}',
		removeCommand: '样式：移除强调标记',
		settingsVocabularyName: '词表笔记路径',
		settingsVocabularyHeading: '词表与语义',
		settingsVocabularyDesc:
			'留空则不写入词表引用；填写如 词表/样式词表.md（可省略 .md）',
		settingsVocabularyPlaceholder: '如：词表/样式词表',
		settingsVocabularyValid: '已找到：{path}',
		settingsVocabularyMissing: '未找到笔记：{path}',
		settingsVocabularyNote:
			'「语义」列是插件与 AI 的唯一语义来源：只有语义非空的类名才会写入笔记末尾的语义块，也才会被 AI 自动标注使用；插件不内置任何默认语义，留空即表示不使用该样式。',
		settingsAiHeading: 'AI 自动标注',
		settingsAiEnableName: '启用 AI 自动标注',
		settingsAiEnableDesc:
			'关闭时，右键菜单与命令面板都不会出现 AI 标注操作。',
		settingsAiNote:
			'仅支持 OpenAI 兼容接口（POST {接口地址}/chat/completions）。执行时会把所选文字与词表语义发送到该接口；API Key 以明文保存在本库插件数据（data.json）中，无需鉴权的本地服务（如 Ollama）可留空。AI 只能使用词表中语义非空的类名，插件不内置默认语义。',
		settingsAiBaseUrlName: '接口地址 Base URL',
		settingsAiBaseUrlDesc:
			'OpenAI 兼容服务的基础地址，例如 https://api.deepseek.com/v1 或 http://localhost:11434/v1；已带 /chat/completions 时按原样使用。',
		settingsAiBaseUrlPlaceholder: 'https://api.deepseek.com/v1',
		settingsAiKeyName: 'API Key',
		settingsAiKeyDesc:
			'可留空（例如本地 Ollama）；填写后会以 Authorization: Bearer 头发送。',
		settingsAiKeyPlaceholder: 'sk-...（可留空）',
		settingsAiModelName: '模型名称',
		settingsAiModelDesc:
			'发送给接口的 model 字段，例如 deepseek-chat 或 llama3.1。',
		settingsAiModelPlaceholder: 'deepseek-chat',
		settingsAiReady:
			'已就绪：右键菜单「文字样式」里的「AI 自动标注」和命令面板的「AI 标注选区」已可用。',
		settingsAiNotReady:
			'已开启，但还需要填写接口地址和模型名称，AI 标注才会出现。',
		aiPrivacyNotice:
			'AI 自动标注已开启：选中文字后执行标注，会把所选文字与词表语义发送到所配置的接口。',
		settingsCustomHeading: '自定义样式',
		customGroupTitle: '自定义',
		settingsCustomNote:
			'自定义样式直接保存在插件设置里，不需要手写 CSS 文件。每个样式包含类名、显示名称和 CSS 声明（只写声明，插件自动包成 .类名 { … }，不支持选择器或花括号）。它们会出现在右键「文字样式 → 自定义」分组里，不进入命令面板；要让 AI 自动标注使用，可点击下方「同步到词表笔记」补齐类名行，再填写「语义」。',
		settingsCustomEmpty: '还没有自定义样式。点击下方按钮添加。',
		customAddButton: '添加自定义样式',
		customSyncVocabularyButton: '同步到词表笔记',
		customSyncNoStyles: '还没有自定义样式可同步。',
		customSyncVocabularyMissing:
			'未找到词表笔记：{path}（请先在上方设置正确路径或运行「创建词表模板」）',
		customSyncUpToDate: '词表笔记已包含所有自定义样式，无需同步。',
		customSyncAdded: '已同步到词表笔记：新增 {added} 行。',
		customSyncUpdated: '已同步到词表笔记：更新 {updated} 行预览。',
		customSyncAddedAndUpdated:
			'已同步到词表笔记：新增 {added} 行，更新 {updated} 行预览。',
		customMoveUpButton: '上移',
		customMoveDownButton: '下移',
		customEditButton: '编辑',
		customDeleteButton: '删除',
		customModalAddTitle: '添加自定义样式',
		customModalEditTitle: '编辑自定义样式',
		customClassNameName: '类名',
		customClassNameDesc:
			'只能使用小写字母、数字和连字符，并以字母开头；不能与内置样式同名。对应标记中的 .类名。',
		customClassNamePlaceholder: '如 callout-warn',
		customLabelName: '显示名称',
		customLabelDesc: '显示在右键菜单里的文字（会用该样式渲染预览）。',
		customLabelPlaceholder: '如：待确认提示',
		customCssName: 'CSS 声明',
		customCssDesc:
			'只写声明，不要写选择器或花括号；会自动包裹为 .类名 { … }。',
		customCssPlaceholder: 'background: #fff3bf;\nborder-radius: 4px;',
		customPreviewCaption: '预览',
		customPreviewText: '预览文字',
		customEditClassHint: '提示：修改类名不会更新已有笔记里的旧标记。',
		customSaveButton: '保存',
		customCancelButton: '取消',
		customDeleteConfirmTitle: '删除自定义样式',
		customDeleteConfirmText:
			'确定删除「{label}」(.{className}) 吗？已应用该样式的笔记会保留标记文字，但不再有样式效果。',
		customErrorClassNameInvalid:
			'类名只能包含小写字母、数字和连字符，并以字母开头。',
		customErrorClassNameReserved: '不能使用内置样式类名 .{name}。',
		customErrorClassNameDuplicate: '已存在同名自定义样式 .{name}。',
		customErrorLabelRequired: '请填写显示名称。',
		customErrorCssEmpty: '请填写 CSS 声明。',
		customErrorCssInvalid: 'CSS 声明不能包含 { 或 }，也不能包含 </style。',
		createTemplateCommand: '创建词表模板',
		templatePathMissing: '请先在设置里填写词表笔记路径',
		templateCreateFailed:
			'无法创建词表笔记：{path}（请确认所在文件夹已存在）',
		refreshSemanticCommand: '样式：按词表刷新本文语义',
		semanticBlockUpToDate: '本文的语义注释已是最新',
		aiAnnotateMenu: 'AI 自动标注',
		aiAnnotateCommand: 'AI 标注选区',
		aiNoSemantics:
			'词表里还没有语义非空的样式，无法 AI 标注；请先在词表笔记里填写「语义」列。',
		aiWorking: 'AI 标注中…',
		aiWorkingProgress: 'AI 标注中…（{current}/{total}）',
		aiAlreadyRunning: '当前笔记已有 AI 标注正在进行，请稍候。',
		aiNoSuggestions: 'AI 没有给出可应用的标注。',
		aiApplied: 'AI 标注：写入 {count} 处',
		aiFailed: 'AI 标注失败：{message}',
		aiParseFailed: '模型返回的内容无法解析为标注 JSON',
		aiTimeout: '请求超时（60 秒）',
		aiEmptyResponse: '模型返回了空内容',
		aiInvalidUrl: '接口地址格式无效（需以 http:// 或 https:// 开头）',
		aiHttpError: '接口返回 HTTP {status}',
		aiDocumentChanged: '标注期间文档已变化，已取消写入。',
	},
	en: {
		menuTitle: 'Text styles',
		removeItem: 'Remove emphasis',
		applyCommand: 'Style: {label}',
		removeCommand: 'Style: Remove emphasis',
		settingsVocabularyName: 'Vocabulary note path',
		settingsVocabularyHeading: 'Vocabulary & semantics',
		settingsVocabularyDesc:
			'Leave empty to skip the vocabulary reference; e.g. Vocabulary/style-notes.md (the .md suffix is optional)',
		settingsVocabularyPlaceholder: 'e.g. Vocabulary/style-notes',
		settingsVocabularyValid: 'Found: {path}',
		settingsVocabularyMissing: 'Not found: {path}',
		settingsVocabularyNote:
			'The "Meaning" column is the only source of semantics for the plugin and AI: only classes with a non-empty meaning are written to the note\'s semantic block and offered to AI annotation. The plugin ships no built-in defaults; leave a row blank to exclude that style.',
		settingsAiHeading: 'AI annotation',
		settingsAiEnableName: 'Enable AI annotation',
		settingsAiEnableDesc:
			'When off, no AI annotation action appears in the context menu or command palette.',
		settingsAiNote:
			'OpenAI-compatible endpoints only (POST {base URL}/chat/completions). Running it sends the selected text and vocabulary meanings to that endpoint; the API key is stored in plain text in this vault\'s plugin data (data.json), and may be left empty for local unauthenticated services such as Ollama. AI can only use classes with non-empty meanings in the vocabulary note; no built-in semantics are assumed.',
		settingsAiBaseUrlName: 'Base URL',
		settingsAiBaseUrlDesc:
			'Base URL of an OpenAI-compatible service, e.g. https://api.deepseek.com/v1 or http://localhost:11434/v1; a URL already ending in /chat/completions is used as-is.',
		settingsAiBaseUrlPlaceholder: 'https://api.deepseek.com/v1',
		settingsAiKeyName: 'API key',
		settingsAiKeyDesc:
			'Optional (e.g. local Ollama); when set, it is sent as an Authorization: Bearer header.',
		settingsAiKeyPlaceholder: 'sk-... (optional)',
		settingsAiModelName: 'Model',
		settingsAiModelDesc:
			'The model field sent to the endpoint, e.g. deepseek-chat or llama3.1.',
		settingsAiModelPlaceholder: 'deepseek-chat',
		settingsAiReady:
			'Ready: "AI annotate selection" is available at the end of the "Text styles" context menu and in the command palette.',
		settingsAiNotReady:
			'Enabled, but the base URL and model are still required before AI annotation appears.',
		aiPrivacyNotice:
			'AI annotation enabled: running it will send the selected text and vocabulary meanings to the configured endpoint.',
		settingsCustomHeading: 'Custom styles',
		customGroupTitle: 'Custom',
		settingsCustomNote:
			'Custom styles live in the plugin settings, so no CSS file is needed. Each style has a class name, a display label and CSS declarations (declarations only — the plugin wraps them as .class { … }; selectors and braces are not supported). They appear in the right-click "Text styles → Custom" group and are not added to the command palette. To let AI annotation use one, click "Sync to vocabulary note" below to append its row, then fill in the Meaning column.',
		settingsCustomEmpty:
			'No custom styles yet. Use the button below to add one.',
		customAddButton: 'Add custom style',
		customSyncVocabularyButton: 'Sync to vocabulary note',
		customSyncNoStyles: 'No custom styles to sync yet.',
		customSyncVocabularyMissing:
			'Vocabulary note not found: {path} (check the path above or run "Create vocabulary template" first)',
		customSyncUpToDate:
			'The vocabulary note already includes all custom styles.',
		customSyncAdded: 'Synced to vocabulary note: added {added} row(s).',
		customSyncUpdated:
			'Synced to vocabulary note: updated {updated} preview(s).',
		customSyncAddedAndUpdated:
			'Synced to vocabulary note: added {added} row(s) and updated {updated} preview(s).',
		customMoveUpButton: 'Move up',
		customMoveDownButton: 'Move down',
		customEditButton: 'Edit',
		customDeleteButton: 'Delete',
		customModalAddTitle: 'Add custom style',
		customModalEditTitle: 'Edit custom style',
		customClassNameName: 'Class name',
		customClassNameDesc:
			'Lowercase letters, digits and hyphens only, starting with a letter; must not match a built-in style. Used as .class-name in marks.',
		customClassNamePlaceholder: 'e.g. callout-warn',
		customLabelName: 'Display name',
		customLabelDesc:
			'Text shown in the context menu (rendered with the style as preview).',
		customLabelPlaceholder: 'e.g. Needs attention',
		customCssName: 'CSS declarations',
		customCssDesc:
			'Declarations only, no selectors or braces; wrapped automatically as .class { … }.',
		customCssPlaceholder: 'background: #fff3bf;\nborder-radius: 4px;',
		customPreviewCaption: 'Preview',
		customPreviewText: 'Preview text',
		customEditClassHint:
			'Note: changing the class name does not update existing marks in notes.',
		customSaveButton: 'Save',
		customCancelButton: 'Cancel',
		customDeleteConfirmTitle: 'Delete custom style',
		customDeleteConfirmText:
			'Delete "{label}" (.{className})? Existing marks in notes keep their text but lose the style.',
		customErrorClassNameInvalid:
			'Class name may contain only lowercase letters, digits and hyphens, and must start with a letter.',
		customErrorClassNameReserved:
			'Cannot use the built-in style class .{name}.',
		customErrorClassNameDuplicate:
			'A custom style named .{name} already exists.',
		customErrorLabelRequired: 'Enter a display name.',
		customErrorCssEmpty: 'Enter CSS declarations.',
		customErrorCssInvalid:
			'CSS declarations cannot contain { or }, or </style.',
		createTemplateCommand: 'Create vocabulary template',
		templatePathMissing: 'Set the vocabulary note path in settings first',
		templateCreateFailed:
			'Cannot create vocabulary note: {path} (make sure its folder exists)',
		refreshSemanticCommand: 'Style: Refresh note semantics from vocabulary',
		semanticBlockUpToDate: 'The semantic block is already up to date',
		aiAnnotateMenu: 'AI annotate selection',
		aiAnnotateCommand: 'AI annotate selection',
		aiNoSemantics:
			'The vocabulary note has no non-empty meanings yet. Fill in the Meaning column first.',
		aiWorking: 'Annotating with AI…',
		aiWorkingProgress: 'Annotating with AI… ({current}/{total})',
		aiAlreadyRunning:
			'AI annotation is already running for this note. Please wait.',
		aiNoSuggestions: 'AI returned no applicable annotations.',
		aiApplied: 'AI annotation: added {count} mark(s)',
		aiFailed: 'AI annotation failed: {message}',
		aiParseFailed: 'The model response could not be parsed as annotation JSON',
		aiTimeout: 'Request timed out (60 seconds)',
		aiEmptyResponse: 'The model returned empty content',
		aiInvalidUrl: 'Invalid base URL (must start with http:// or https://)',
		aiHttpError: 'Endpoint returned HTTP {status}',
		aiDocumentChanged:
			'The note changed during annotation; nothing was written.',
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

export function customStyleErrorText(
	error: CustomStyleError,
	locale: Locale,
	className: string,
): string {
	const text = UI_TEXT[locale];
	switch (error) {
		case 'classNameInvalid':
			return text.customErrorClassNameInvalid;
		case 'classNameReserved':
			return text.customErrorClassNameReserved.replace('{name}', className);
		case 'classNameDuplicate':
			return text.customErrorClassNameDuplicate.replace('{name}', className);
		case 'labelRequired':
			return text.customErrorLabelRequired;
		case 'cssEmpty':
			return text.customErrorCssEmpty;
		case 'cssInvalid':
			return text.customErrorCssInvalid;
	}
}

import { App, Editor, MarkdownView, Notice, TFile } from 'obsidian';
import {
	applyTextEdits,
	buildMarkText,
	buildSystemPrompt,
	buildUserPrompt,
	collectUnsafeRanges,
	isAiReady,
	parseAiResponse,
	planBatches,
	resolveAllowedClasses,
	sliceUnsafeRanges,
	validateSuggestions,
	type AiConfig,
	type ChatMessage,
	type RawSuggestion,
	type Suggestion,
	type TextEdit,
} from './ai-annotate';
import { AiRequestError, requestChatCompletion } from './ai-client';
import { currentLocale, noticeText, UI_TEXT } from './locale';
import { ensureVocabularyReference } from './vocabulary-reference';
import {
	loadVocabularySemantics,
	mapEditsBackThrough,
	planSemanticEdits,
} from './semantic-sync';
import type { CustomStyle } from './custom-styles';

export interface AiAnnotateSettings extends AiConfig {
	vocabularyPath: string;
	customStyles: readonly CustomStyle[];
}

const MAX_REQUESTS_PER_BATCH = 2;

/** 防止同一个编辑器实例并发触发多次 AI 标注，避免重复消耗 token 与冲突写入。 */
const activeEditors = new WeakSet<Editor>();

function resolveTargetFile(app: App, editor: Editor): TFile | null {
	let matched: TFile | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (
			matched === null &&
			leaf.view instanceof MarkdownView &&
			leaf.view.editor === editor
		) {
			matched = leaf.view.file;
		}
	});
	return matched ?? app.workspace.getActiveFile();
}

function isEditorAttached(
	app: App,
	editor: Editor,
	expectedFile: TFile | null,
): boolean {
	let attached = false;
	app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.view instanceof MarkdownView && leaf.view.editor === editor) {
			if (expectedFile === null || leaf.view.file === expectedFile) {
				attached = true;
			}
		}
	});
	return attached;
}

function collectNoteTags(app: App, file: TFile | null): string[] {
	if (!file) return [];
	const cache = app.metadataCache.getFileCache(file);
	if (!cache) return [];

	const tags = new Set<string>();
	const addTag = (raw: string): void => {
		const cleaned = raw.trim().replace(/^#/, '');
		if (cleaned.length > 0) tags.add(cleaned);
	};
	const addValue = (value: unknown): void => {
		if (typeof value === 'string') {
			for (const part of value.split(/[,\s]+/)) addTag(part);
		} else if (Array.isArray(value)) {
			for (const entry of value) {
				if (typeof entry === 'string') addTag(entry);
			}
		}
	};

	addValue(cache.frontmatter?.tags);
	for (const tag of cache.tags ?? []) addTag(tag.tag);
	return [...tags].slice(0, 30);
}

function describeAiError(error: unknown, locale: 'zh' | 'en'): string {
	const text = UI_TEXT[locale];
	if (error instanceof AiRequestError) {
		switch (error.code) {
			case 'timeout':
				return text.aiTimeout;
			case 'invalid-url':
				return text.aiInvalidUrl;
			case 'http': {
				const status = text.aiHttpError.replace(
					'{status}',
					String(error.status ?? '?'),
				);
				if (error.detail.length === 0) return status;
				return locale === 'zh'
					? `${status}（${error.detail}）`
					: `${status} (${error.detail})`;
			}
			case 'invalid-response':
				return text.aiEmptyResponse;
		}
	}
	return error instanceof Error ? error.message : String(error);
}

async function requestSuggestions(
	config: AiConfig,
	messages: readonly ChatMessage[],
	locale: 'zh' | 'en',
): Promise<RawSuggestion[]> {
	for (let attempt = 1; ; attempt += 1) {
		const content = await requestChatCompletion(config, messages);
		const parsed = parseAiResponse(content);
		if (parsed !== null) return parsed;
		if (attempt >= MAX_REQUESTS_PER_BATCH) {
			throw new Error(UI_TEXT[locale].aiParseFailed);
		}
	}
}

/**
 * 对选区运行 AI 自动标注：
 * 分批请求（串行）→ 逐条机械校验 → 写入前核对原文未变 → 一次事务提交
 * （标记变更 + 语义块同步，Ctrl+Z 一步撤销）。任一批失败则零写入。
 */
export async function runAiAnnotate(
	app: App,
	getSettings: () => AiAnnotateSettings,
	editor: Editor,
): Promise<void> {
	const locale = currentLocale();
	const text = UI_TEXT[locale];
	const settings = getSettings();
	if (!isAiReady(settings)) return;

	if (activeEditors.has(editor)) {
		new Notice(text.aiAlreadyRunning);
		return;
	}

	const fromRaw = editor.posToOffset(editor.getCursor('from'));
	const toRaw = editor.posToOffset(editor.getCursor('to'));
	const selectionFrom = Math.min(fromRaw, toRaw);
	const selectionTo = Math.max(fromRaw, toRaw);
	const value = editor.getValue();
	const selectedText = value.slice(selectionFrom, selectionTo);
	if (selectedText.trim().length === 0) {
		new Notice(noticeText('select-text', locale));
		return;
	}

	const targetFile = resolveTargetFile(app, editor);
	activeEditors.add(editor);
	let working: Notice | null = null;
	try {
		const meanings = await loadVocabularySemantics(
			app,
			settings.vocabularyPath,
			targetFile,
		);
		const allowedClasses = resolveAllowedClasses(
			meanings,
			settings.customStyles,
			locale,
		);
		if (allowedClasses.length === 0) {
			new Notice(text.aiNoSemantics);
			return;
		}

		const batches = planBatches(selectedText);
		if (batches.length === 0) {
			new Notice(noticeText('select-text', locale));
			return;
		}

		const config: AiConfig = {
			aiEnabled: settings.aiEnabled,
			aiBaseUrl: settings.aiBaseUrl,
			aiApiKey: settings.aiApiKey,
			aiModel: settings.aiModel,
		};
		const allowedSet = new Set(
			allowedClasses.map((item) => item.className),
		);
		const systemPrompt = buildSystemPrompt(allowedClasses, locale);
		const tags = collectNoteTags(app, targetFile);
		// 基于整篇文档计算安全区，避免局部选区或跨批代码块丢失外层上下文。
		const fullDocUnsafe = collectUnsafeRanges(value);

		working = new Notice(text.aiWorking, 0);
		const suggestions: Suggestion[] = [];
		try {
			for (let i = 0; i < batches.length; i += 1) {
				const batch = batches[i]!;
				if (batches.length > 1) {
					working.setMessage(
						text.aiWorkingProgress
							.replace('{current}', String(i + 1))
							.replace('{total}', String(batches.length)),
					);
				}
				const messages: ChatMessage[] = [
					{ role: 'system', content: systemPrompt },
					{
						role: 'user',
						content: buildUserPrompt(batch.text, tags, locale),
					},
				];
				const raw = await requestSuggestions(config, messages, locale);
				const batchDocStart = selectionFrom + batch.offset;
				const batchUnsafe = sliceUnsafeRanges(
					fullDocUnsafe,
					batchDocStart,
					batchDocStart + batch.text.length,
				);
				const validated = validateSuggestions(
					batch.text,
					raw,
					allowedSet,
					batchUnsafe,
				);
				for (const item of validated) {
					suggestions.push({
						...item,
						from: item.from + batch.offset,
						to: item.to + batch.offset,
					});
				}
			}
		} catch (error) {
			working.hide();
			working = null;
			new Notice(
				text.aiFailed.replace(
					'{message}',
					describeAiError(error, locale),
				),
			);
			return;
		}
		working.hide();
		working = null;

		if (suggestions.length === 0) {
			new Notice(text.aiNoSuggestions);
			return;
		}

		// 写入前二次校验（L5）：原视图被关闭/切换了文件，或请求期间文档变了就整批放弃。
		if (!isEditorAttached(app, editor, targetFile)) {
			new Notice(text.aiDocumentChanged);
			return;
		}
		const currentValue = editor.getValue();
		if (
			selectionFrom < 0 ||
			selectionTo > currentValue.length ||
			currentValue.slice(selectionFrom, selectionTo) !== selectedText
		) {
			new Notice(text.aiDocumentChanged);
			return;
		}

		const edits: TextEdit[] = suggestions
			.map((suggestion) => {
				const from = selectionFrom + suggestion.from;
				const to = selectionFrom + suggestion.to;
				return {
					from,
					to,
					text: buildMarkText(
						currentValue.slice(from, to),
						suggestion.classes,
					),
				};
			})
			.sort((a, b) => a.from - b.from);

		const semanticEdits = planSemanticEdits(
			applyTextEdits(currentValue, edits),
			meanings,
			false,
		);
		const mappedSemanticEdits =
			semanticEdits === null
				? []
				: (mapEditsBackThrough(semanticEdits, edits) ?? []);

		const combined: TextEdit[] = [...edits, ...mappedSemanticEdits].sort(
			(a, b) => a.from - b.from,
		);

		editor.transaction({
			changes: combined.map((edit) => ({
				from: editor.offsetToPos(edit.from),
				to: editor.offsetToPos(edit.to),
				text: edit.text,
			})),
		});
		new Notice(
			text.aiApplied.replace('{count}', String(suggestions.length)),
		);
		void ensureVocabularyReference(
			app,
			settings.vocabularyPath,
			locale,
			targetFile,
		);
	} finally {
		working?.hide();
		activeEditors.delete(editor);
	}
}

import { App, Notice, TFile, Vault } from 'obsidian';
import {
	hasVocabularyReference,
	linkTargetPath,
	normalizeVaultPath,
	referenceValue,
	syncCustomStylesInVocabulary,
	vocabularyFilePath,
	vocabularyTemplate,
	VOCABULARY_KEY,
} from './vocabulary';
import { Locale } from './style-registry';
import type { CustomStyle } from './custom-styles';
import { UI_TEXT, vocabularyMissingNotice } from './locale';

export function resolveVocabularyFile(
	vault: Vault,
	rawPath: string,
): TFile | null {
	const normalized = normalizeVaultPath(rawPath);
	if (normalized === null) return null;
	const direct = vault.getAbstractFileByPath(normalized);
	if (direct instanceof TFile) {
		return direct.extension.toLowerCase() === 'md' ? direct : null;
	}
	if (normalized.toLowerCase().endsWith('.md')) return null;
	const withSuffix = vault.getAbstractFileByPath(`${normalized}.md`);
	return withSuffix instanceof TFile ? withSuffix : null;
}

export async function ensureVocabularyReference(
	app: App,
	vocabularyPath: string,
	locale: Locale,
	targetFile?: TFile | null,
): Promise<void> {
	const file =
		targetFile !== undefined ? targetFile : app.workspace.getActiveFile();
	if (!file) return;
	// 异步等待后原文件可能已被删除或替换，避免误操作无效引用
	if (app.vault.getAbstractFileByPath(file.path) !== file) return;

	const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
	if (hasVocabularyReference(frontmatter)) {
		const value: unknown = frontmatter?.[VOCABULARY_KEY];
		const target = linkTargetPath(value);
		if (
			target === null ||
			resolveVocabularyFile(app.vault, target) === null
		) {
			new Notice(
				vocabularyMissingNotice(
					locale,
					String((value as string) ?? ''),
				),
			);
		}
		return;
	}

	const vocabulary = resolveVocabularyFile(app.vault, vocabularyPath);
	if (!vocabulary) return;

	await app.fileManager.processFrontMatter(file, (data) => {
		const fm = data as Record<string, unknown>;
		if (hasVocabularyReference(fm)) return;
		fm[VOCABULARY_KEY] = referenceValue(vocabulary.path);
	});
}

export async function openOrCreateVocabularyTemplate(
	app: App,
	vocabularyPath: string,
	locale: Locale,
	customStyles: readonly CustomStyle[] = [],
): Promise<void> {
	const path = vocabularyFilePath(vocabularyPath);
	if (path === null) {
		new Notice(UI_TEXT[locale].templatePathMissing);
		return;
	}

	const existing = app.vault.getAbstractFileByPath(path);
	let file: TFile;
	if (existing instanceof TFile) {
		file = existing;
	} else {
		try {
			file = await app.vault.create(
				path,
				vocabularyTemplate(locale, path, customStyles),
			);
		} catch {
			new Notice(
				UI_TEXT[locale].templateCreateFailed.replace('{path}', path),
			);
			return;
		}
	}
	await app.workspace.getLeaf(true).openFile(file);
}

/**
 * 将自定义样式增量同步到已存在的词表笔记（不覆盖用户已填的「语义」，也不删除旧行）。
 */
export async function syncCustomStylesToVocabulary(
	app: App,
	vocabularyPath: string,
	locale: Locale,
	customStyles: readonly CustomStyle[],
): Promise<void> {
	const text = UI_TEXT[locale];
	if (customStyles.length === 0) {
		new Notice(text.customSyncNoStyles);
		return;
	}

	const normalized = normalizeVaultPath(vocabularyPath);
	if (normalized === null) {
		new Notice(text.templatePathMissing);
		return;
	}

	const file = resolveVocabularyFile(app.vault, vocabularyPath);
	if (!file) {
		new Notice(
			text.customSyncVocabularyMissing.replace('{path}', normalized),
		);
		return;
	}

	let added = 0;
	let updated = 0;
	await app.vault.process(file, (content) => {
		const result = syncCustomStylesInVocabulary(
			content,
			customStyles,
			locale,
		);
		added = result.added;
		updated = result.updated;
		return added > 0 || updated > 0 ? result.content : content;
	});

	if (added > 0 && updated > 0) {
		new Notice(
			text.customSyncAddedAndUpdated
				.replace('{added}', String(added))
				.replace('{updated}', String(updated)),
		);
	} else if (added > 0) {
		new Notice(text.customSyncAdded.replace('{added}', String(added)));
	} else if (updated > 0) {
		new Notice(
			text.customSyncUpdated.replace('{updated}', String(updated)),
		);
	} else {
		new Notice(text.customSyncUpToDate);
	}
}

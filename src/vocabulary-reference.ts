import { App, Notice, TFile, Vault } from 'obsidian';
import {
	hasVocabularyReference,
	linkTargetPath,
	normalizeVaultPath,
	referenceValue,
	vocabularyFilePath,
	vocabularyTemplate,
	VOCABULARY_KEY,
} from './vocabulary';
import { Locale } from './style-registry';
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
): Promise<void> {
	const file = app.workspace.getActiveFile();
	if (!file) return;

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
			file = await app.vault.create(path, vocabularyTemplate(locale, path));
		} catch {
			new Notice(
				UI_TEXT[locale].templateCreateFailed.replace('{path}', path),
			);
			return;
		}
	}
	await app.workspace.getLeaf(true).openFile(file);
}

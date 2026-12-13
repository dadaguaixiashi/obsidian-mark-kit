import { App, PluginSettingTab, Setting } from 'obsidian';
import EmphasisPlugin from './main';
import { currentLocale, UI_TEXT } from './locale';
import { Locale } from './style-registry';
import { normalizeVaultPath } from './vocabulary';
import { resolveVocabularyFile } from './vocabulary-reference';

/** The settings this plugin saves. */
export interface EmphasisSettings {
	/** Vault-relative path to the note that defines style meanings. */
	vocabularyPath: string;
}

/** The value of each setting until the user changes it. */
export const DEFAULT_SETTINGS: EmphasisSettings = {
	vocabularyPath: '',
};

/** The plugin's tab in the Obsidian settings window. */
export class EmphasisSettingTab extends PluginSettingTab {
	plugin: EmphasisPlugin;

	constructor(app: App, plugin: EmphasisPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Builds the tab's content each time the user opens it. */
	display(): void {
		const { containerEl } = this;

		containerEl.empty();
		const locale = currentLocale();

		const vocabularySetting = new Setting(containerEl)
			.setName(UI_TEXT[locale].settingsVocabularyName)
			.addText((input) =>
				input
					.setPlaceholder(
						UI_TEXT[locale].settingsVocabularyPlaceholder,
					)
					.setValue(this.plugin.settings.vocabularyPath)
					.onChange(async (value) => {
						this.plugin.settings.vocabularyPath = value;
						await this.plugin.saveSettings();
						this.showVocabularyStatus(
							vocabularySetting,
							value,
							locale,
						);
					}),
			);
		this.showVocabularyStatus(
			vocabularySetting,
			this.plugin.settings.vocabularyPath,
			locale,
		);
	}

	private showVocabularyStatus(
		setting: Setting,
		value: string,
		locale: Locale,
	): void {
		const text = UI_TEXT[locale];
		const normalized = normalizeVaultPath(value);
		if (normalized === null) {
			setting.setDesc(text.settingsVocabularyDesc);
			return;
		}
		const file = resolveVocabularyFile(this.app.vault, value);
		setting.setDesc(
			file
				? text.settingsVocabularyValid.replace('{path}', file.path)
				: text.settingsVocabularyMissing.replace('{path}', normalized),
		);
	}
}

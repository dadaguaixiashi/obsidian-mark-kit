import { Plugin } from 'obsidian';
import {
	DEFAULT_SETTINGS,
	EmphasisSettings,
	EmphasisSettingTab,
} from './settings';
import { renderEmphasisInElement } from './render';
import { emphasisExtension } from './live-preview';
import { registerCommands, registerContextMenu } from './context-menu';
import { currentLocale, UI_TEXT } from './locale';
import { openOrCreateVocabularyTemplate } from './vocabulary-reference';

/**
 * The plugin's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link EmphasisPlugin.onload}.
 */
export default class EmphasisPlugin extends Plugin {
	/** The current settings, loaded in {@link EmphasisPlugin.onload}. */
	settings!: EmphasisSettings;

	/**
	 * Called when the plugin is enabled. Register commands, views and
	 * event handlers here, so Obsidian can remove them when the plugin
	 * is disabled.
	 */
	async onload() {
		await this.loadSettings();

		const locale = currentLocale();
		this.addCommand({
			id: 'create-vocabulary-template',
			name: UI_TEXT[locale].createTemplateCommand,
			callback: () => {
				void openOrCreateVocabularyTemplate(
					this.app,
					this.settings.vocabularyPath,
					locale,
				);
			},
		});

		this.addSettingTab(new EmphasisSettingTab(this.app, this));

		this.registerMarkdownPostProcessor((el, ctx) => {
			renderEmphasisInElement(el, ctx.sourcePath);
		});
		this.registerEditorExtension(emphasisExtension);
		registerContextMenu(this, () => this.settings.vocabularyPath);
		registerCommands(this, () => this.settings.vocabularyPath);
	}

	/**
	 * Called when the plugin is disabled. Anything registered with the
	 * `register*` helpers is cleaned up automatically.
	 */
	onunload() {}

	/**
	 * Loads the saved settings, filling in a default for every value that
	 * has not been saved yet.
	 */
	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<EmphasisSettings>,
		);
	}

	/** Saves the current settings to the plugin's `data.json`. */
	async saveSettings() {
		await this.saveData(this.settings);
	}
}

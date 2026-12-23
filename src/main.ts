import { Plugin } from 'obsidian';
import {
	EmphasisSettingTab,
	normalizeLoadedSettings,
	type EmphasisSettings,
} from './settings';
import { renderEmphasisInElement } from './render';
import { emphasisExtension } from './live-preview';
import { registerCommands, registerContextMenu } from './context-menu';
import { currentLocale, UI_TEXT } from './locale';
import { openOrCreateVocabularyTemplate } from './vocabulary-reference';
import {
	buildCustomStylesCss,
	createDynamicStyleSheet,
	type DynamicStyleSheet,
} from './custom-styles';
import { isAiReady } from './ai-annotate';
import { runAiAnnotate } from './ai-action';

/**
 * The plugin's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link EmphasisPlugin.onload}.
 */
export default class EmphasisPlugin extends Plugin {
	/** The current settings, loaded in {@link EmphasisPlugin.onload}. */
	settings!: EmphasisSettings;

	private customStyleSheets = new Map<Document, DynamicStyleSheet>();
	private aiCommandRegistered = false;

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
					this.settings.customStyles,
				);
			},
		});

		this.setupCustomStyles();
		this.addSettingTab(new EmphasisSettingTab(this.app, this));

		this.registerMarkdownPostProcessor((el, ctx) => {
			renderEmphasisInElement(el, ctx.sourcePath);
		});
		this.registerEditorExtension(emphasisExtension);
		registerContextMenu(this, () => this.settings);
		registerCommands(this, () => this.settings.vocabularyPath);
		this.refreshAiCommand();
	}

	/**
	 * Called when the plugin is disabled. Anything registered with the
	 * `register*` helpers is cleaned up automatically.
	 */
	onunload() {
		this.disposeAllCustomStyleSheets();
	}

	/**
	 * Loads the saved settings, filling in a default for every value that
	 * has not been saved yet.
	 */
	async loadSettings() {
		this.settings = normalizeLoadedSettings(
			(await this.loadData()) as Partial<EmphasisSettings> | null,
		);
	}

	/** Saves the current settings to the plugin's `data.json`. */
	async saveSettings() {
		await this.saveData(this.settings);
	}

	/** Creates constructable stylesheets for the main window and popout windows. */
	private setupCustomStyles(): void {
		this.attachCustomStylesToDocument(document);
		this.app.workspace.iterateAllLeaves((leaf) => {
			const doc = leaf.view.containerEl.ownerDocument;
			if (doc !== document) this.attachCustomStylesToDocument(doc);
		});
		this.registerEvent(
			this.app.workspace.on('window-open', (_workspaceWin, win) => {
				this.attachCustomStylesToDocument(win.document);
			}),
		);
		this.registerEvent(
			this.app.workspace.on('window-close', (_workspaceWin, win) => {
				this.detachCustomStylesFromDocument(win.document);
			}),
		);
		this.register(() => this.disposeAllCustomStyleSheets());
		this.refreshCustomStyles();
	}

	private attachCustomStylesToDocument(doc: Document): void {
		if (this.customStyleSheets.has(doc)) return;
		const sheet = createDynamicStyleSheet(doc);
		if (sheet === null) return;
		sheet.setCss(buildCustomStylesCss(this.settings.customStyles));
		this.customStyleSheets.set(doc, sheet);
	}

	private detachCustomStylesFromDocument(doc: Document): void {
		const sheet = this.customStyleSheets.get(doc);
		if (!sheet) return;
		sheet.dispose();
		this.customStyleSheets.delete(doc);
	}

	private disposeAllCustomStyleSheets(): void {
		for (const sheet of this.customStyleSheets.values()) {
			sheet.dispose();
		}
		this.customStyleSheets.clear();
	}

	/** Rebuilds injected CSS from settings across every open window. */
	refreshCustomStyles(): void {
		const css = buildCustomStylesCss(this.settings.customStyles);
		for (const sheet of this.customStyleSheets.values()) {
			sheet.setCss(css);
		}
	}

	/**
	 * Adds the AI command when enabled and configured, and removes/hides it otherwise.
	 * Uses `editorCheckCallback` plus a runtime check for `removeCommand` (added in 1.7.2)
	 * so `minAppVersion` stays compatible down to 1.4.4.
	 */
	refreshAiCommand(): void {
		const ready = isAiReady(this.settings);
		if (ready && !this.aiCommandRegistered) {
			this.addCommand({
				id: 'ai-annotate',
				name: UI_TEXT[currentLocale()].aiAnnotateCommand,
				editorCheckCallback: (checking, editor) => {
					if (!isAiReady(this.settings)) return false;
					if (!checking) {
						void runAiAnnotate(
							this.app,
							() => this.settings,
							editor,
						);
					}
					return true;
				},
			});
			this.aiCommandRegistered = true;
		} else if (!ready && this.aiCommandRegistered) {
			const maybeRemove = (
				this as unknown as { removeCommand?: (id: string) => void }
			).removeCommand;
			if (typeof maybeRemove === 'function') {
				maybeRemove.call(this, 'ai-annotate');
				this.aiCommandRegistered = false;
			}
		}
	}
}

import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import EmphasisPlugin from './main';
import { currentLocale, UI_TEXT } from './locale';
import { Locale } from './style-registry';
import { normalizeVaultPath } from './vocabulary';
import {
	resolveVocabularyFile,
	syncCustomStylesToVocabulary,
} from './vocabulary-reference';
import {
	normalizeStoredCustomStyles,
	type CustomStyle,
} from './custom-styles';
import { isAiReady } from './ai-annotate';
import { ConfirmModal } from './confirm-modal';
import { CustomStyleModal } from './custom-style-modal';

/** The settings this plugin saves. */
export interface EmphasisSettings {
	/** Vault-relative path to the note that defines style meanings. */
	vocabularyPath: string;
	/** Whether AI annotation is enabled; off hides every AI entry point. */
	aiEnabled: boolean;
	/** Base URL of an OpenAI-compatible endpoint (may include /chat/completions). */
	aiBaseUrl: string;
	/** Bearer token; empty means no Authorization header (local services). */
	aiApiKey: string;
	/** Model name sent in the request body. */
	aiModel: string;
	/** User-defined styles stored in data.json and injected as CSS. */
	customStyles: CustomStyle[];
}

/** A fresh copy of the defaults (customStyles is never shared). */
export function createDefaultSettings(): EmphasisSettings {
	return {
		vocabularyPath: '',
		aiEnabled: false,
		aiBaseUrl: '',
		aiApiKey: '',
		aiModel: '',
		customStyles: [],
	};
}

/** The value of each setting until the user changes it. */
export const DEFAULT_SETTINGS: EmphasisSettings = createDefaultSettings();

export function normalizeLoadedSettings(
	loaded: Partial<EmphasisSettings> | null | undefined,
): EmphasisSettings {
	const defaults = createDefaultSettings();
	const data = loaded ?? {};
	return {
		vocabularyPath:
			typeof data.vocabularyPath === 'string' ? data.vocabularyPath : '',
		aiEnabled: data.aiEnabled === true,
		aiBaseUrl: typeof data.aiBaseUrl === 'string' ? data.aiBaseUrl : '',
		aiApiKey: typeof data.aiApiKey === 'string' ? data.aiApiKey : '',
		aiModel: typeof data.aiModel === 'string' ? data.aiModel : '',
		customStyles: normalizeStoredCustomStyles(data.customStyles ?? defaults.customStyles),
	};
}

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
		const text = UI_TEXT[locale];
		const settings = this.plugin.settings;

		// ---------- 词表与语义 ----------
		new Setting(containerEl)
			.setName(text.settingsVocabularyHeading)
			.setHeading();

		const vocabularySetting = new Setting(containerEl)
			.setName(text.settingsVocabularyName)
			.addText((input) =>
				input
					.setPlaceholder(text.settingsVocabularyPlaceholder)
					.setValue(settings.vocabularyPath)
					.onChange(async (value) => {
						settings.vocabularyPath = value;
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
			settings.vocabularyPath,
			locale,
		);
		containerEl.createEl('p', {
			cls: 'mk-settings-note',
			text: text.settingsVocabularyNote,
		});

		// ---------- AI 自动标注 ----------
		new Setting(containerEl).setName(text.settingsAiHeading).setHeading();
		new Setting(containerEl)
			.setName(text.settingsAiEnableName)
			.setDesc(text.settingsAiEnableDesc)
			.addToggle((toggle) =>
				toggle.setValue(settings.aiEnabled).onChange(async (value) => {
					settings.aiEnabled = value;
					await this.plugin.saveSettings();
					this.plugin.refreshAiCommand();
					if (value) new Notice(text.aiPrivacyNotice);
					this.display();
				}),
			);
		containerEl.createEl('p', {
			cls: 'mk-settings-note',
			text: text.settingsAiNote,
		});
		if (settings.aiEnabled) {
			this.displayAiFields(containerEl, locale);
		}

		// ---------- 自定义样式 ----------
		new Setting(containerEl)
			.setName(text.settingsCustomHeading)
			.setHeading();
		containerEl.createEl('p', {
			cls: 'mk-settings-note',
			text: text.settingsCustomNote,
		});
		if (settings.customStyles.length === 0) {
			containerEl.createEl('p', {
				cls: 'mk-settings-note mk-settings-empty',
				text: text.settingsCustomEmpty,
			});
		} else {
			settings.customStyles.forEach((style, index) => {
				this.displayCustomStyleRow(
					containerEl,
					style,
					index,
					settings.customStyles.length,
					locale,
				);
			});
		}
		new Setting(containerEl)
			.addButton((button) =>
				button
					.setButtonText(text.customSyncVocabularyButton)
					.setDisabled(settings.customStyles.length === 0)
					.onClick(() => {
						void syncCustomStylesToVocabulary(
							this.app,
							settings.vocabularyPath,
							locale,
							settings.customStyles,
						);
					}),
			)
			.addButton((button) =>
				button
					.setButtonText(text.customAddButton)
					.setCta()
					.onClick(() => this.openCustomStyleModal(null, locale)),
			);
	}

	private displayAiFields(containerEl: HTMLElement, locale: Locale): void {
		const settings = this.plugin.settings;
		const text = UI_TEXT[locale];
		const plugin = this.plugin;
		let statusEl: HTMLElement | null = null;

		const updateStatus = (): void => {
			if (statusEl === null) return;
			const ready = isAiReady(settings);
			statusEl.setText(
				ready ? text.settingsAiReady : text.settingsAiNotReady,
			);
			statusEl.classList.toggle('is-ready', ready);
			statusEl.classList.toggle('is-pending', !ready);
		};

		const onChanged = async (): Promise<void> => {
			await plugin.saveSettings();
			plugin.refreshAiCommand();
			updateStatus();
		};

		new Setting(containerEl)
			.setName(text.settingsAiBaseUrlName)
			.setDesc(text.settingsAiBaseUrlDesc)
			.addText((input) =>
				input
					.setPlaceholder(text.settingsAiBaseUrlPlaceholder)
					.setValue(settings.aiBaseUrl)
					.onChange(async (value) => {
						settings.aiBaseUrl = value;
						await onChanged();
					}),
			);

		new Setting(containerEl)
			.setName(text.settingsAiKeyName)
			.setDesc(text.settingsAiKeyDesc)
			.addText((input) => {
				input.inputEl.type = 'password';
				input.inputEl.autocomplete = 'off';
				input
					.setPlaceholder(text.settingsAiKeyPlaceholder)
					.setValue(settings.aiApiKey)
					.onChange(async (value) => {
						settings.aiApiKey = value;
						await onChanged();
					});
			});

		new Setting(containerEl)
			.setName(text.settingsAiModelName)
			.setDesc(text.settingsAiModelDesc)
			.addText((input) =>
				input
					.setPlaceholder(text.settingsAiModelPlaceholder)
					.setValue(settings.aiModel)
					.onChange(async (value) => {
						settings.aiModel = value;
						await onChanged();
					}),
			);

		statusEl = containerEl.createEl('p', {
			cls: 'mk-settings-status',
		});
		updateStatus();
	}

	private displayCustomStyleRow(
		containerEl: HTMLElement,
		style: CustomStyle,
		index: number,
		total: number,
		locale: Locale,
	): void {
		const text = UI_TEXT[locale];
		const cssPreview = style.css.replace(/\s+/g, ' ');
		const desc =
			cssPreview.length > 80 ? `${cssPreview.slice(0, 80)}…` : cssPreview;
		const row = new Setting(containerEl)
			.setName(
				createFragment((fragment) => {
					fragment.createSpan({
						cls: ['mk-menu-preview', style.className],
						text: style.label,
					});
				}),
			)
			.setDesc(`.${style.className} — ${desc}`);

		if (total > 1) {
			row.addExtraButton((button) =>
				button
					.setIcon('arrow-up')
					.setTooltip(text.customMoveUpButton)
					.setDisabled(index === 0)
					.onClick(() => {
						void this.moveCustomStyle(index, index - 1);
					}),
			).addExtraButton((button) =>
				button
					.setIcon('arrow-down')
					.setTooltip(text.customMoveDownButton)
					.setDisabled(index === total - 1)
					.onClick(() => {
						void this.moveCustomStyle(index, index + 1);
					}),
			);
		}

		row.addButton((button) =>
			button
				.setButtonText(text.customEditButton)
				.onClick(() => this.openCustomStyleModal(style, locale)),
		).addButton((button) =>
			button
				.setButtonText(text.customDeleteButton)
				.setWarning()
				.onClick(() => this.confirmDeleteCustomStyle(style, locale)),
		);
	}

	private async moveCustomStyle(from: number, to: number): Promise<void> {
		const styles = [...this.plugin.settings.customStyles];
		if (
			from < 0 ||
			to < 0 ||
			from >= styles.length ||
			to >= styles.length ||
			from === to
		) {
			return;
		}
		const [moved] = styles.splice(from, 1);
		if (!moved) return;
		styles.splice(to, 0, moved);
		this.plugin.settings.customStyles = styles;
		await this.plugin.saveSettings();
		this.plugin.refreshCustomStyles();
		this.display();
	}

	private openCustomStyleModal(
		original: CustomStyle | null,
		locale: Locale,
	): void {
		const modal = new CustomStyleModal(this.app, {
			locale,
			existing: [...this.plugin.settings.customStyles],
			original,
			onSubmit: async (style) => {
				const styles = [...this.plugin.settings.customStyles];
				if (original !== null) {
					const index = styles.findIndex(
						(entry) => entry.className === original.className,
					);
					if (index >= 0) styles[index] = style;
					else styles.push(style);
				} else {
					styles.push(style);
				}
				this.plugin.settings.customStyles = styles;
				await this.plugin.saveSettings();
				this.plugin.refreshCustomStyles();
				this.display();
			},
		});
		modal.open();
	}

	private confirmDeleteCustomStyle(style: CustomStyle, locale: Locale): void {
		const text = UI_TEXT[locale];
		new ConfirmModal(this.app, {
			title: text.customDeleteConfirmTitle,
			message: text.customDeleteConfirmText
				.replace('{label}', style.label)
				.replace('{className}', style.className),
			confirmText: text.customDeleteButton,
			cancelText: text.customCancelButton,
			onConfirm: async () => {
				this.plugin.settings.customStyles =
					this.plugin.settings.customStyles.filter(
						(entry) => entry.className !== style.className,
					);
				await this.plugin.saveSettings();
				this.plugin.refreshCustomStyles();
				this.display();
			},
		}).open();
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

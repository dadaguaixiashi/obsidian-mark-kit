import { App, Modal, Setting } from 'obsidian';
import {
	buildClassRuleCss,
	createDynamicStyleSheet,
	isSafeCssDeclarations,
	normalizeCustomStyle,
	validateCustomStyle,
	type CustomStyle,
	type CustomStyleError,
	type DynamicStyleSheet,
} from './custom-styles';
import { customStyleErrorText, UI_TEXT } from './locale';
import type { Locale } from './style-registry';

export interface CustomStyleModalOptions {
	locale: Locale;
	existing: readonly CustomStyle[];
	original: CustomStyle | null;
	onSubmit: (style: CustomStyle) => void | Promise<void>;
}

/** 弹窗实时预览专用类名，避免与已保存规则或后台笔记互相串扰。 */
const PREVIEW_CLASS = 'mk-custom-preview-live';

/** 添加 / 编辑一个自定义样式。保存前做与读取时一致的校验，并实时预览效果。 */
export class CustomStyleModal extends Modal {
	private readonly locale: Locale;
	private draft: CustomStyle;
	private previewSheet: DynamicStyleSheet | null = null;
	private previewSpanEl!: HTMLSpanElement;
	private errorEl!: HTMLElement;

	constructor(app: App, private readonly options: CustomStyleModalOptions) {
		super(app);
		this.locale = options.locale;
		this.draft = options.original
			? { ...options.original }
			: { className: '', label: '', css: '' };
	}

	onOpen(): void {
		const text = UI_TEXT[this.locale];
		const { contentEl } = this;
		contentEl.addClass('mk-custom-style-modal');
		this.titleEl.setText(
			this.options.original
				? text.customModalEditTitle
				: text.customModalAddTitle,
		);
		this.previewSheet = createDynamicStyleSheet(contentEl.ownerDocument);

		new Setting(contentEl)
			.setName(text.customClassNameName)
			.setDesc(text.customClassNameDesc)
			.addText((input) => {
				input
					.setPlaceholder(text.customClassNamePlaceholder)
					.setValue(this.draft.className)
					.onChange((value) => {
						this.draft.className = value;
						this.clearError();
						this.updatePreview();
					});
				input.inputEl.spellcheck = false;
			});

		new Setting(contentEl)
			.setName(text.customLabelName)
			.setDesc(text.customLabelDesc)
			.addText((input) =>
				input
					.setPlaceholder(text.customLabelPlaceholder)
					.setValue(this.draft.label)
					.onChange((value) => {
						this.draft.label = value;
						this.clearError();
						this.updatePreview();
					}),
			);

		new Setting(contentEl)
			.setName(text.customCssName)
			.setDesc(text.customCssDesc)
			.addTextArea((area) => {
				area
					.setPlaceholder(text.customCssPlaceholder)
					.setValue(this.draft.css);
				area.inputEl.rows = 5;
				area.onChange((value) => {
					this.draft.css = value;
					this.clearError();
					this.updatePreview();
				});
			});

		const previewBox = contentEl.createDiv({
			cls: 'mk-custom-preview-box',
		});
		previewBox.createDiv({
			cls: 'mk-custom-preview-caption',
			text: text.customPreviewCaption,
		});
		this.previewSpanEl = previewBox.createSpan({
			cls: 'mk-menu-preview',
		});

		if (this.options.original !== null) {
			contentEl.createEl('p', {
				cls: 'mk-settings-note mk-custom-modal-hint',
				text: text.customEditClassHint,
			});
		}

		this.errorEl = contentEl.createEl('p', {
			cls: 'mk-settings-error',
		});
		this.errorEl.hide();

		new Setting(contentEl)
			.setClass('mk-modal-actions')
			.addButton((button) =>
				button
					.setButtonText(text.customCancelButton)
					.onClick(() => this.close()),
			)
			.addButton((button) =>
				button
					.setButtonText(text.customSaveButton)
					.setCta()
					.onClick(() => {
						void this.handleSave();
					}),
			);

		this.updatePreview();
	}

	onClose(): void {
		this.contentEl.empty();
		this.previewSheet?.dispose();
		this.previewSheet = null;
	}

	private updatePreview(): void {
		const text = UI_TEXT[this.locale];
		const label = this.draft.label.trim() || text.customPreviewText;
		this.previewSpanEl.setText(label);

		const css = this.draft.css.trim();
		if (css.length === 0 || !isSafeCssDeclarations(css)) {
			this.previewSpanEl.className = 'mk-menu-preview';
			this.previewSheet?.setCss('');
			return;
		}

		this.previewSpanEl.className = `mk-menu-preview ${PREVIEW_CLASS}`;
		this.previewSheet?.setCss(buildClassRuleCss(PREVIEW_CLASS, css));
	}

	private async handleSave(): Promise<void> {
		const normalized = normalizeCustomStyle(this.draft);
		const error: CustomStyleError | null = validateCustomStyle(
			normalized,
			this.options.existing,
			this.options.original?.className,
		);
		if (error !== null) {
			this.showError(
				customStyleErrorText(error, this.locale, normalized.className),
			);
			return;
		}
		this.close();
		await this.options.onSubmit(normalized);
	}

	private showError(message: string): void {
		this.errorEl.setText(message);
		this.errorEl.show();
	}

	private clearError(): void {
		this.errorEl.setText('');
		this.errorEl.hide();
	}
}

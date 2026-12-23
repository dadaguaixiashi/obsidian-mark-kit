import { App, Modal, Setting } from 'obsidian';

export interface ConfirmModalOptions {
	title: string;
	message: string;
	confirmText: string;
	cancelText: string;
	onConfirm: () => void | Promise<void>;
}

/** 通用确认弹窗：危险操作前让用户明确确认。 */
export class ConfirmModal extends Modal {
	constructor(
		app: App,
		private readonly options: ConfirmModalOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.options.title);
		this.contentEl.createEl('p', {
			cls: 'mk-confirm-message',
			text: this.options.message,
		});
		new Setting(this.contentEl)
			.addButton((button) =>
				button
					.setButtonText(this.options.cancelText)
					.onClick(() => this.close()),
			)
			.addButton((button) =>
				button
					.setButtonText(this.options.confirmText)
					.setWarning()
					.onClick(() => {
						this.close();
						void this.options.onConfirm();
					}),
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

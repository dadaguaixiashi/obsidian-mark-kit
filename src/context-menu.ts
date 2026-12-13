import { App, Editor, EditorChange, Menu, Notice, Plugin } from 'obsidian';
import { OpPlan, planApply, planRemove } from './edit-ops';
import {
	GROUP_ORDER,
	GROUP_TITLES,
	labelOf,
	Locale,
	STYLES,
	StyleDefinition,
	StyleGroup,
} from './style-registry';
import { currentLocale, noticeText, UI_TEXT } from './locale';
import { ensureVocabularyReference } from './vocabulary-reference';
import { SemanticBlockEdit } from './semantic-block';
import {
	loadVocabularySemantics,
	mapEditsBack,
	mapOffsetThroughEdits,
	planSemanticEdits,
} from './semantic-sync';

const MENU_SECTION = 'text-emphasis';

interface LegacyMenuItem {
	setSubmenu?: () => Menu;
}

let submenuSupport: boolean | undefined;

function supportSubmenu(): boolean {
	if (submenuSupport === undefined) {
		const probeMenu = new Menu();
		let candidate: (() => Menu) | undefined;
		probeMenu.addItem((item) => {
			item.setTitle('Probe');
			candidate = (item as unknown as LegacyMenuItem).setSubmenu;
		});
		submenuSupport = typeof candidate === 'function';
	}
	return submenuSupport;
}

function planForEditor(
	editor: Editor,
	planner: (lineText: string, from: number, to: number) => OpPlan,
): OpPlan {
	const from = editor.getCursor('from');
	const to = editor.getCursor('to');
	if (from.line !== to.line) {
		return { kind: 'notice', notice: 'complete-selection' };
	}
	return planner(editor.getLine(from.line), from.ch, to.ch);
}

type ReplacePlan = Extract<OpPlan, { kind: 'replace' }>;

/**
 * 把样式变更和注释块变更合并进一次事务提交，保证 Ctrl+Z 一步同时还原两者。
 *
 * 注释块的变更是在「样式改完之后」的文本上算出来的，而 transaction 的多个
 * 变更必须按原文档坐标给出，所以这里要做一次坐标回推。
 */
function commit(
	editor: Editor,
	plan: ReplacePlan,
	defaults: ReadonlyMap<string, string>,
): void {
	const line = editor.getCursor('from').line;
	const original = editor.getValue();
	const styleEdit: SemanticBlockEdit = {
		from: editor.posToOffset({ line, ch: plan.from }),
		to: editor.posToOffset({ line, ch: plan.to }),
		text: plan.text,
	};
	const nextText =
		original.slice(0, styleEdit.from) +
		styleEdit.text +
		original.slice(styleEdit.to);

	const changes: EditorChange[] = [
		{
			from: { line, ch: plan.from },
			to: { line, ch: plan.to },
			text: plan.text,
		},
	];

	const semanticEdits = planSemanticEdits(nextText, defaults, false);
	let applied: readonly SemanticBlockEdit[] = [];
	if (semanticEdits !== null) {
		const mapped = mapEditsBack(semanticEdits, styleEdit);
		// 映射失败说明注释块和被编辑的标记重叠，本次放弃同步，不做危险替换
		if (mapped !== null) {
			applied = semanticEdits;
			for (const edit of mapped) {
				changes.push({
					from: editor.offsetToPos(edit.from),
					to: editor.offsetToPos(edit.to),
					text: edit.text,
				});
			}
		}
	}

	editor.transaction({ changes });

	// 选区按「全部变更之后」的坐标算：注释块被整块删除时后面的行会上移
	const selectionFrom = mapOffsetThroughEdits(
		styleEdit.from + (plan.selectionFrom - plan.from),
		applied,
	);
	const selectionTo = mapOffsetThroughEdits(
		styleEdit.from + (plan.selectionTo - plan.from),
		applied,
	);
	editor.setSelection(
		editor.offsetToPos(selectionFrom),
		editor.offsetToPos(selectionTo),
	);
}

export async function applyStyle(
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
	className: string,
): Promise<void> {
	const locale = currentLocale();
	const early = planForEditor(editor, (lineText, from, to) =>
		planApply(lineText, from, to, className),
	);
	if (early.kind === 'notice') {
		new Notice(noticeText(early.notice, locale));
		return;
	}

	const defaults = await loadVocabularySemantics(app, getVocabularyPath());

	// await 之后光标可能已经移动，重新取一次计划，保证偏移量对应的是当前文档
	const plan = planForEditor(editor, (lineText, from, to) =>
		planApply(lineText, from, to, className),
	);
	if (plan.kind === 'notice') {
		new Notice(noticeText(plan.notice, locale));
		return;
	}

	commit(editor, plan, defaults);
	void ensureVocabularyReference(app, getVocabularyPath(), locale);
}

export async function removeStyle(
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
): Promise<void> {
	const locale = currentLocale();
	const early = planForEditor(editor, planRemove);
	if (early.kind === 'notice') {
		new Notice(noticeText(early.notice, locale));
		return;
	}

	const defaults = await loadVocabularySemantics(app, getVocabularyPath());

	const plan = planForEditor(editor, planRemove);
	if (plan.kind === 'notice') {
		new Notice(noticeText(plan.notice, locale));
		return;
	}

	commit(editor, plan, defaults);
}

/** 强制用词表默认值重写本文的语义注释，覆盖块内的手改语义。 */
export async function refreshSemanticBlock(
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
): Promise<void> {
	const locale = currentLocale();
	const defaults = await loadVocabularySemantics(app, getVocabularyPath());
	const edits = planSemanticEdits(editor.getValue(), defaults, true);

	if (edits === null || edits.length === 0) {
		new Notice(UI_TEXT[locale].semanticBlockUpToDate);
		return;
	}

	editor.transaction({
		changes: edits.map((edit) => ({
			from: editor.offsetToPos(edit.from),
			to: editor.offsetToPos(edit.to),
			text: edit.text,
		})),
	});
}

function addStyleItem(
	menu: Menu,
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
	locale: Locale,
	style: StyleDefinition,
): void {
	menu.addItem((item) => {
		item.setTitle(labelOf(style.label, locale))
			.setSection(MENU_SECTION)
			.onClick(() => {
				void applyStyle(app, getVocabularyPath, editor, style.className);
			});
	});
}

function fillGroup(
	submenu: Menu,
	group: StyleGroup,
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
	locale: Locale,
): void {
	const groupStyles = STYLES.filter((style) => style.group === group);
	if (group === 'animation') {
		const loops = groupStyles.filter((style) => style.subgroup === 'loop');
		const enters = groupStyles.filter((style) => style.subgroup === 'enter');
		for (const style of loops) {
			addStyleItem(submenu, app, getVocabularyPath, editor, locale, style);
		}
		if (loops.length > 0 && enters.length > 0) submenu.addSeparator();
		for (const style of enters) {
			addStyleItem(submenu, app, getVocabularyPath, editor, locale, style);
		}
		return;
	}
	for (const style of groupStyles) {
		addStyleItem(submenu, app, getVocabularyPath, editor, locale, style);
	}
}

function fillMenu(
	target: Menu,
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
	locale: Locale,
): void {
	const canNest = supportSubmenu();
	for (const group of GROUP_ORDER) {
		const groupStyles = STYLES.filter((style) => style.group === group);
		if (groupStyles.length === 0) continue;

		// 兜底：不支持子菜单时用分组头 + 平铺 + 分隔线
		if (!canNest) {
			target.addItem((item) => {
				item.setTitle(labelOf(GROUP_TITLES[group], locale))
					.setIsLabel(true)
					.setSection(MENU_SECTION);
			});
			for (const style of groupStyles) {
				addStyleItem(target, app, getVocabularyPath, editor, locale, style);
			}
			target.addSeparator();
			continue;
		}

		// 单条目组（圆角/渐变）直列
		if (groupStyles.length === 1) {
			for (const style of groupStyles) {
				addStyleItem(target, app, getVocabularyPath, editor, locale, style);
			}
			continue;
		}

		// 多条目组 → 二级子菜单；运行时取不到 setSubmenu 就地平铺该组
		let groupItem: LegacyMenuItem | undefined;
		target.addItem((item) => {
			item.setTitle(labelOf(GROUP_TITLES[group], locale)).setSection(
				MENU_SECTION,
			);
			groupItem = item as unknown as LegacyMenuItem;
		});
		const submenu = groupItem?.setSubmenu?.();
		if (submenu) {
			fillGroup(
				submenu,
				group,
				app,
				getVocabularyPath,
				editor,
				locale,
			);
		} else {
			for (const style of groupStyles) {
				addStyleItem(target, app, getVocabularyPath, editor, locale, style);
			}
		}
	}

	target.addItem((item) => {
		item.setTitle(UI_TEXT[locale].removeItem)
			.setSection(MENU_SECTION)
			.onClick(() => {
				void removeStyle(app, getVocabularyPath, editor);
			});
	});
}

export function registerContextMenu(
	plugin: Plugin,
	getVocabularyPath: () => string,
): void {
	plugin.registerEvent(
		plugin.app.workspace.on('editor-menu', (menu, editor) => {
			const locale = currentLocale();
			if (supportSubmenu()) {
				let parentItem: LegacyMenuItem | undefined;
				menu.addItem((item) => {
					item.setTitle(UI_TEXT[locale].menuTitle).setSection(
						MENU_SECTION,
					);
					parentItem = item as unknown as LegacyMenuItem;
				});
				const submenu = parentItem?.setSubmenu?.();
				if (submenu) {
					fillMenu(
						submenu,
						plugin.app,
						getVocabularyPath,
						editor,
						locale,
					);
					return;
				}
			}
			fillMenu(menu, plugin.app, getVocabularyPath, editor, locale);
		}),
	);
}

export function registerCommands(
	plugin: Plugin,
	getVocabularyPath: () => string,
): void {
	const locale = currentLocale();
	for (const style of STYLES) {
		plugin.addCommand({
			id: `apply-${style.className}`,
			name: UI_TEXT[locale].applyCommand.replace(
				'{label}',
				labelOf(style.label, locale),
			),
			editorCallback: (editor) => {
				void applyStyle(
					plugin.app,
					getVocabularyPath,
					editor,
					style.className,
				);
			},
		});
	}
	plugin.addCommand({
		id: 'remove-emphasis',
		name: UI_TEXT[locale].removeCommand,
		editorCallback: (editor) => {
			void removeStyle(plugin.app, getVocabularyPath, editor);
		},
	});
	plugin.addCommand({
		id: 'refresh-semantic-block',
		name: UI_TEXT[locale].refreshSemanticCommand,
		editorCallback: (editor) => {
			void refreshSemanticBlock(plugin.app, getVocabularyPath, editor);
		},
	});
}

import { App, Editor, EditorChange, Menu, Notice, Plugin } from 'obsidian';
import { OpPlan, planApply, planRemove } from './edit-ops';
import type { CustomStyle } from './custom-styles';
import type { EmphasisSettings } from './settings';
import { isAiReady } from './ai-annotate';
import { runAiAnnotate } from './ai-action';
import {
	GROUP_ICONS,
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

/** 顶级「文字样式」父项与「移除强调标记」的图标（lucide 名）。 */
const MENU_ICON = 'brush';
const REMOVE_ICON = 'eraser';
const CUSTOM_GROUP_ICON = 'paintbrush';
const AI_ICON = 'wand-sparkles';

interface LegacyMenuItem {
	setSubmenu?: () => Menu;
}

/**
 * 强制菜单用 DOM 渲染。Obsidian 在 macOS 默认启用原生菜单，原生菜单会丢弃
 * 图标和自定义标题；设为 DOM 后图标与样式预览才能显示。
 * 只影响传入的菜单实例：Windows/Linux 默认已是 DOM 菜单，调用无副作用。
 */
function forceDomMenu(menu: Menu): Menu {
	menu.setUseNativeMenu(false);
	return menu;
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

	const targetFile = app.workspace.getActiveFile();
	const defaults = await loadVocabularySemantics(
		app,
		getVocabularyPath(),
		targetFile,
	);

	// await 之后光标可能已经移动，重新取一次计划，保证偏移量对应的是当前文档
	const plan = planForEditor(editor, (lineText, from, to) =>
		planApply(lineText, from, to, className),
	);
	if (plan.kind === 'notice') {
		new Notice(noticeText(plan.notice, locale));
		return;
	}

	commit(editor, plan, defaults);
	void ensureVocabularyReference(app, getVocabularyPath(), locale, targetFile);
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

	const targetFile = app.workspace.getActiveFile();
	const defaults = await loadVocabularySemantics(
		app,
		getVocabularyPath(),
		targetFile,
	);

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

/**
 * 菜单项标签直接用样式自己的 CSS 类渲染，让颜色 / 荧光 / 装饰 / 动画
 * 一眼看到实际效果（而不是用一个通用的小图标）。
 *
 * 进入动画（pop/rise/flip/typewriter）依赖阅读视图后处理器生成的
 * `.em-char` 子节点，菜单里没有拆字节点，套类只会看到静止文字，
 * 所以这 4 个保持纯文本返回。
 */
function previewTitle(
	className: string,
	label: string,
	enter: boolean,
): string | DocumentFragment {
	if (enter) return label;
	return createFragment((fragment) => {
		fragment.createSpan({
			cls: ['mk-menu-preview', className],
			text: label,
		});
	});
}

function addStyleItem(
	menu: Menu,
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
	locale: Locale,
	style: StyleDefinition,
	icon?: string,
): void {
	menu.addItem((item) => {
		item.setTitle(
			previewTitle(
				style.className,
				labelOf(style.label, locale),
				style.group === 'animation' && style.subgroup === 'enter',
			),
		)
			.setSection(MENU_SECTION)
			.onClick(() => {
				void applyStyle(app, getVocabularyPath, editor, style.className);
			});
		if (icon !== undefined) item.setIcon(icon);
	});
}

function addCustomStyleItem(
	menu: Menu,
	app: App,
	getVocabularyPath: () => string,
	editor: Editor,
	locale: Locale,
	style: CustomStyle,
	icon?: string,
): void {
	const label = style.label;
	menu.addItem((item) => {
		item.setTitle(previewTitle(style.className, label, false))
			.setSection(MENU_SECTION)
			.onClick(() => {
				void applyStyle(app, getVocabularyPath, editor, style.className);
			});
		if (icon !== undefined) item.setIcon(icon);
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
	getSettings: () => EmphasisSettings,
	editor: Editor,
	locale: Locale,
): void {
	const getVocabularyPath = (): string => getSettings().vocabularyPath;
	const canNest = supportSubmenu();
	for (const group of GROUP_ORDER) {
		const groupStyles = STYLES.filter((style) => style.group === group);
		if (groupStyles.length === 0) continue;

		// 兜底：不支持子菜单时用分组头 + 平铺 + 分隔线
		if (!canNest) {
			target.addItem((item) => {
				item.setTitle(labelOf(GROUP_TITLES[group], locale))
					.setIsLabel(true)
					.setSection(MENU_SECTION)
					.setIcon(GROUP_ICONS[group]);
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
				addStyleItem(
					target,
					app,
					getVocabularyPath,
					editor,
					locale,
					style,
					GROUP_ICONS[group],
				);
			}
			continue;
		}

		// 多条目组 → 二级子菜单；运行时取不到 setSubmenu 就地平铺该组
		let groupItem: LegacyMenuItem | undefined;
		target.addItem((item) => {
			item.setTitle(labelOf(GROUP_TITLES[group], locale))
				.setSection(MENU_SECTION)
				.setIcon(GROUP_ICONS[group]);
			groupItem = item as unknown as LegacyMenuItem;
		});
		const submenu = groupItem?.setSubmenu?.();
		if (submenu) {
			fillGroup(
				forceDomMenu(submenu),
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

	const customStyles = getSettings().customStyles;
	if (customStyles.length > 0) {
		if (!canNest) {
			target.addItem((item) => {
				item.setTitle(UI_TEXT[locale].customGroupTitle)
					.setIsLabel(true)
					.setSection(MENU_SECTION)
					.setIcon(CUSTOM_GROUP_ICON);
			});
			for (const style of customStyles) {
				addCustomStyleItem(
					target,
					app,
					getVocabularyPath,
					editor,
					locale,
					style,
				);
			}
			target.addSeparator();
		} else {
			let customItem: LegacyMenuItem | undefined;
			target.addItem((item) => {
				item.setTitle(UI_TEXT[locale].customGroupTitle)
					.setSection(MENU_SECTION)
					.setIcon(CUSTOM_GROUP_ICON);
				customItem = item as unknown as LegacyMenuItem;
			});
			const submenu = customItem?.setSubmenu?.();
			if (submenu) {
				const customSubmenu = forceDomMenu(submenu);
				for (const style of customStyles) {
					addCustomStyleItem(
						customSubmenu,
						app,
						getVocabularyPath,
						editor,
						locale,
						style,
					);
				}
			} else {
				for (const style of customStyles) {
					addCustomStyleItem(
						target,
						app,
						getVocabularyPath,
						editor,
						locale,
						style,
					);
				}
			}
		}
	}

	target.addItem((item) => {
		item.setTitle(UI_TEXT[locale].removeItem)
			.setSection(MENU_SECTION)
			.setIcon(REMOVE_ICON)
			.onClick(() => {
				void removeStyle(app, getVocabularyPath, editor);
			});
	});

	if (isAiReady(getSettings())) {
		target.addSeparator();
		target.addItem((item) => {
			item.setTitle(UI_TEXT[locale].aiAnnotateMenu)
				.setSection(MENU_SECTION)
				.setIcon(AI_ICON)
				.onClick(() => {
					void runAiAnnotate(app, getSettings, editor);
				});
		});
	}
}

export function registerContextMenu(
	plugin: Plugin,
	getSettings: () => EmphasisSettings,
): void {
	plugin.registerEvent(
		plugin.app.workspace.on('editor-menu', (menu, editor) => {
			forceDomMenu(menu);
			const locale = currentLocale();
			if (supportSubmenu()) {
				let parentItem: LegacyMenuItem | undefined;
				menu.addItem((item) => {
					item.setTitle(UI_TEXT[locale].menuTitle)
						.setSection(MENU_SECTION)
						.setIcon(MENU_ICON);
					parentItem = item as unknown as LegacyMenuItem;
				});
				const submenu = parentItem?.setSubmenu?.();
				if (submenu) {
					fillMenu(
						forceDomMenu(submenu),
						plugin.app,
						getSettings,
						editor,
						locale,
					);
					return;
				}
			}
			fillMenu(menu, plugin.app, getSettings, editor, locale);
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

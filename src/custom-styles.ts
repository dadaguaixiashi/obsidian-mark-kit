import { STYLES } from './style-registry';

/** 一个用户自定义样式：在笔记里写作 `[文字]{.className}`。 */
export interface CustomStyle {
	className: string;
	label: string;
	css: string;
}

export const CUSTOM_STYLE_CLASS_PATTERN = /^[a-z][a-z0-9-]*$/;

export type CustomStyleError =
	| 'classNameInvalid'
	| 'classNameReserved'
	| 'classNameDuplicate'
	| 'labelRequired'
	| 'cssEmpty'
	| 'cssInvalid';

export interface DynamicStyleSheet {
	setCss(css: string): void;
	dispose(): void;
}

/**
 * 用 constructable stylesheet 动态注入自定义样式（不创建 <style> 元素，
 * 符合 Obsidian 插件规范，可随时替换规则并在卸载时移除）。
 * 使用目标文档所属窗口的 CSSStyleSheet 构造器以兼容 Obsidian 独立弹出窗口。
 * 运行环境不支持时返回 null，自定义样式不生效但不影响其他功能。
 */
export function createDynamicStyleSheet(
	doc: Document = document,
): DynamicStyleSheet | null {
	const StyleSheetCtor =
		doc.defaultView?.CSSStyleSheet ??
		(typeof CSSStyleSheet !== 'undefined' ? CSSStyleSheet : undefined);
	if (typeof StyleSheetCtor !== 'function') return null;
	let sheet: CSSStyleSheet;
	try {
		sheet = new StyleSheetCtor();
	} catch {
		return null;
	}
	if (typeof sheet.replaceSync !== 'function') return null;
	try {
		doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
	} catch {
		return null;
	}
	return {
		setCss(css: string): void {
			try {
				sheet.replaceSync(css);
			} catch {
				// 窗口可能正在关闭
			}
		},
		dispose(): void {
			try {
				doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(
					(entry) => entry !== sheet,
				);
			} catch {
				// 弹出窗口已销毁时忽略
			}
		},
	};
}

export function normalizeCustomStyle(input: CustomStyle): CustomStyle {
	return {
		className: input.className.trim(),
		label: input.label.trim(),
		css: input.css.trim(),
	};
}

export function isSafeCssDeclarations(css: string): boolean {
	// 声明会被包进 `.类名 { ... }`；花括号或 </style 会逃出规则作用域。
	return !/[{}]/.test(css) && !/<\/style/i.test(css);
}

export function isReservedClassName(className: string): boolean {
	return STYLES.some((style) => style.className === className);
}

export function validateCustomStyle(
	input: CustomStyle,
	existing: readonly CustomStyle[],
	editingClassName?: string,
): CustomStyleError | null {
	const { className, label, css } = normalizeCustomStyle(input);
	if (!CUSTOM_STYLE_CLASS_PATTERN.test(className)) return 'classNameInvalid';
	if (isReservedClassName(className)) return 'classNameReserved';
	if (
		existing.some(
			(style) =>
				style.className === className &&
				style.className !== editingClassName,
		)
	) {
		return 'classNameDuplicate';
	}
	if (label.length === 0) return 'labelRequired';
	if (css.length === 0) return 'cssEmpty';
	if (!isSafeCssDeclarations(css)) return 'cssInvalid';
	return null;
}

/** 读取历史 data.json 时的防御性清洗：非法/重复条目直接丢弃。 */
export function normalizeStoredCustomStyles(value: unknown): CustomStyle[] {
	if (!Array.isArray(value)) return [];
	const result: CustomStyle[] = [];
	const seen = new Set<string>();
	for (const item of value) {
		if (item === null || typeof item !== 'object') continue;
		const record = item as Record<string, unknown>;
		const raw: CustomStyle = {
			className:
				typeof record.className === 'string' ? record.className : '',
			label: typeof record.label === 'string' ? record.label : '',
			css: typeof record.css === 'string' ? record.css : '',
		};
		const style = normalizeCustomStyle(raw);
		if (validateCustomStyle(style, result) !== null) continue;
		if (seen.has(style.className)) continue;
		seen.add(style.className);
		result.push(style);
	}
	return result;
}

/** 将单条声明体包进指定类名（供正式注入与弹窗隔离预览共用）。 */
export function buildClassRuleCss(className: string, css: string): string {
	const body = css
		.split(/\r?\n/)
		.map((line) => `\t${line}`)
		.join('\n');
	return `.${className} {\n${body}\n}`;
}

/** 生成注入到页面里的 CSS：每条声明规则的作用域都限定在自己的类名上。 */
export function buildCustomStylesCss(styles: readonly CustomStyle[]): string {
	return styles
		.map((style) => buildClassRuleCss(style.className, style.css))
		.join('\n\n');
}

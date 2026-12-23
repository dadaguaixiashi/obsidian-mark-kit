export type StyleGroup =
	| 'color'
	| 'background'
	| 'decoration'
	| 'typography'
	| 'radius'
	| 'gradient'
	| 'animation';
export type Locale = 'zh' | 'en';

export interface StyleLabel {
	zh: string;
	en: string;
}

export interface StyleDefinition {
	className: string;
	group: StyleGroup;
	label: StyleLabel;
	subgroup?: 'loop' | 'enter';
}

export const GROUP_ORDER: readonly StyleGroup[] = [
	'color',
	'background',
	'decoration',
	'typography',
	'radius',
	'gradient',
	'animation',
];

export const GROUP_TITLES: Record<StyleGroup, StyleLabel> = {
	color: { zh: '文字颜色', en: 'Text color' },
	background: { zh: '荧光背景', en: 'Highlight' },
	decoration: { zh: '文字装饰', en: 'Decoration' },
	typography: { zh: '排版', en: 'Typography' },
	radius: { zh: '圆角胶囊', en: 'Rounded' },
	gradient: { zh: '渐变', en: 'Gradient' },
	animation: { zh: '动画', en: 'Animation' },
};

/** 分组在右键菜单里的 lucide 图标名。 */
export const GROUP_ICONS: Record<StyleGroup, string> = {
	color: 'palette',
	background: 'highlighter',
	decoration: 'underline',
	typography: 'type',
	radius: 'pill',
	gradient: 'blend',
	animation: 'sparkles',
};

export const STYLES: readonly StyleDefinition[] = [
	{ className: 'red', group: 'color', label: { zh: '红色', en: 'Red' } },
	{
		className: 'orange',
		group: 'color',
		label: { zh: '橙色', en: 'Orange' },
	},
	{ className: 'green', group: 'color', label: { zh: '绿色', en: 'Green' } },
	{ className: 'blue', group: 'color', label: { zh: '蓝色', en: 'Blue' } },
	{
		className: 'purple',
		group: 'color',
		label: { zh: '紫色', en: 'Purple' },
	},
	{ className: 'pink', group: 'color', label: { zh: '粉色', en: 'Pink' } },
	{
		className: 'hl-yellow',
		group: 'background',
		label: { zh: '黄色荧光', en: 'Yellow highlight' },
	},
	{
		className: 'hl-green',
		group: 'background',
		label: { zh: '绿色荧光', en: 'Green highlight' },
	},
	{
		className: 'hl-pink',
		group: 'background',
		label: { zh: '粉色荧光', en: 'Pink highlight' },
	},
	{
		className: 'hl-blue',
		group: 'background',
		label: { zh: '蓝色荧光', en: 'Blue highlight' },
	},
	{
		className: 'hl-orange',
		group: 'background',
		label: { zh: '橙色荧光', en: 'Orange highlight' },
	},
	{
		className: 'underline',
		group: 'decoration',
		label: { zh: '下划线', en: 'Underline' },
	},
	{
		className: 'double-strike',
		group: 'decoration',
		label: { zh: '双删除线', en: 'Double strikethrough' },
	},
	{
		className: 'half-strike',
		group: 'decoration',
		label: { zh: '半删除线', en: 'Half strikethrough' },
	},
	{
		className: 'wavy-underline',
		group: 'decoration',
		label: { zh: '波浪线', en: 'Wavy underline' },
	},
	{
		className: 'outline',
		group: 'decoration',
		label: { zh: '轮廓', en: 'Outline' },
	},

	{
		className: 'rounded',
		group: 'radius',
		label: { zh: '圆角胶囊', en: 'Rounded' },
	},
	{
		className: 'superscript',
		group: 'typography',
		label: { zh: '上标', en: 'Superscript' },
	},
	{
		className: 'subscript',
		group: 'typography',
		label: { zh: '下标', en: 'Subscript' },
	},
	{
		className: 'small-caps',
		group: 'typography',
		label: { zh: '小型大写', en: 'Small caps' },
	},
	{
		className: 'gradient',
		group: 'gradient',
		label: { zh: '渐变', en: 'Gradient' },
	},
	// 动画 · 循环
	{
		className: 'shake',
		group: 'animation',
		subgroup: 'loop',
		label: { zh: '抖动', en: 'Shake' },
	},
	{
		className: 'wave',
		group: 'animation',
		subgroup: 'loop',
		label: { zh: '波浪', en: 'Wave' },
	},
	{
		className: 'blink',
		group: 'animation',
		subgroup: 'loop',
		label: { zh: '闪烁', en: 'Blink' },
	},
	{
		className: 'glow',
		group: 'animation',
		subgroup: 'loop',
		label: { zh: '霓虹呼吸', en: 'Glow' },
	},
	{
		className: 'glitch',
		group: 'animation',
		subgroup: 'loop',
		label: { zh: '故障闪变', en: 'Glitch' },
	},
	{
		className: 'shimmer',
		group: 'animation',
		subgroup: 'loop',
		label: { zh: '彩虹流光', en: 'Shimmer' },
	},
	// 动画 · 进入
	{
		className: 'pop',
		group: 'animation',
		subgroup: 'enter',
		label: { zh: '逐字弹出', en: 'Pop' },
	},
	{
		className: 'rise',
		group: 'animation',
		subgroup: 'enter',
		label: { zh: '逐字浮现', en: 'Rise' },
	},
	{
		className: 'flip',
		group: 'animation',
		subgroup: 'enter',
		label: { zh: '逐字翻转', en: 'Flip' },
	},
	{
		className: 'typewriter',
		group: 'animation',
		subgroup: 'enter',
		label: { zh: '打字机', en: 'Typewriter' },
	},
];

export function styleByClass(className: string): StyleDefinition | undefined {
	return STYLES.find((style) => style.className === className);
}

export function labelOf(label: StyleLabel, locale: Locale): string {
	return label[locale];
}

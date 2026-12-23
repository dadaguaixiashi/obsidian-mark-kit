import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const bundleDir = process.env.MARK_KIT_TEST_BUNDLE_DIR;
const load = (name) => import(pathToFileURL(join(bundleDir, `${name}.mjs`)).href);

const {
	buildClassRuleCss,
	buildCustomStylesCss,
	createDynamicStyleSheet,
	normalizeStoredCustomStyles,
	validateCustomStyle,
} = await load('custom-styles');
const { syncCustomStylesInVocabulary, vocabularyTemplate } =
	await load('vocabulary');
const { parseEmphasis } = await load('parser');
const { parseVocabularySemantics } = await load('semantic-block');

describe('Custom style validation and normalization', () => {
	const existing = [
		{ className: 'callout-warn', label: '警告', css: 'color: orange;' },
	];

	it('validates className format, reserved names, duplicates, label and CSS safety', () => {
		assert.equal(
			validateCustomStyle(
				{ className: 'callout-ok', label: '通过', css: 'color: green;' },
				existing,
			),
			null,
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'BadName', label: 'A', css: 'color: red;' },
				existing,
			),
			'classNameInvalid',
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'red', label: '红', css: 'color: red;' },
				existing,
			),
			'classNameReserved',
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'callout-warn', label: '重复', css: 'color: red;' },
				existing,
			),
			'classNameDuplicate',
		);
		// Editing the same style keeps its own className valid
		assert.equal(
			validateCustomStyle(
				{ className: 'callout-warn', label: '警告2', css: 'color: red;' },
				existing,
				'callout-warn',
			),
			null,
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'note-a', label: '  ', css: 'color: red;' },
				existing,
			),
			'labelRequired',
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'note-a', label: 'A', css: '  ' },
				existing,
			),
			'cssEmpty',
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'note-a', label: 'A', css: 'color: red; } body {' },
				existing,
			),
			'cssInvalid',
		);
		assert.equal(
			validateCustomStyle(
				{ className: 'note-a', label: 'A', css: 'color: red; </style>' },
				existing,
			),
			'cssInvalid',
		);
	});

	it('drops invalid, reserved, and duplicate entries when loading data.json', () => {
		const cleaned = normalizeStoredCustomStyles([
			null,
			{ className: 'red', label: '内置', css: 'color: red;' },
			{ className: 'my-tag', label: '标签', css: 'background: #eee;' },
			{ className: 'my-tag', label: '重复', css: 'color: blue;' },
			{ className: 'bad-css', label: '坏', css: 'a { color: red; }' },
		]);
		assert.deepEqual(cleaned, [
			{ className: 'my-tag', label: '标签', css: 'background: #eee;' },
		]);
	});
});

describe('Custom style CSS generation and popout stylesheet injection', () => {
	it('builds scoped rules for production and isolated modal preview', () => {
		assert.equal(
			buildClassRuleCss('mk-custom-preview-live', 'color: red;\nfont-weight: bold;'),
			'.mk-custom-preview-live {\n\tcolor: red;\n\tfont-weight: bold;\n}',
		);
		assert.equal(
			buildCustomStylesCss([
				{ className: 'tag-a', label: 'A', css: 'color: red;' },
				{ className: 'tag-b', label: 'B', css: 'color: blue;' },
			]),
			'.tag-a {\n\tcolor: red;\n}\n\n.tag-b {\n\tcolor: blue;\n}',
		);
	});

	it('constructs stylesheet from doc.defaultView.CSSStyleSheet for popout windows', () => {
		class PopoutCSSStyleSheet {
			constructor() {
				this.css = '';
			}
			replaceSync(css) {
				this.css = css;
			}
		}
		const popoutDoc = {
			defaultView: { CSSStyleSheet: PopoutCSSStyleSheet },
			adoptedStyleSheets: [],
		};
		const sheet = createDynamicStyleSheet(popoutDoc);
		assert.ok(sheet !== null);
		assert.equal(popoutDoc.adoptedStyleSheets.length, 1);
		assert.ok(popoutDoc.adoptedStyleSheets[0] instanceof PopoutCSSStyleSheet);

		sheet.setCss('.tag-a {\n\tcolor: red;\n}');
		assert.equal(
			popoutDoc.adoptedStyleSheets[0].css,
			'.tag-a {\n\tcolor: red;\n}',
		);

		sheet.dispose();
		assert.equal(popoutDoc.adoptedStyleSheets.length, 0);
	});
});

describe('Vocabulary template with custom styles', () => {
	it('sanitizes pipes, brackets, and line breaks in custom labels', () => {
		const template = vocabularyTemplate('zh', '词表.md', [
			{
				className: 'callout-warn',
				label: '待确认|标签[1]\n第二行',
				css: 'background: #fff3bf;',
			},
		]);
		const row = template
			.split('\n')
			.find((line) => line.includes('.callout-warn'));
		assert.ok(row !== undefined);
		assert.equal(
			row,
			'|  | .callout-warn | [待确认｜标签［1］ 第二行]{.callout-warn} |',
		);
		assert.equal(parseEmphasis(row).length, 1);
		assert.equal(
			parseVocabularySemantics(row.replace('|  |', '| 需复核 |')).get(
				'callout-warn',
			),
			'需复核',
		);
	});

	it('syncCustomStylesInVocabulary appends a new custom section when missing and is idempotent', () => {
		const base = [
			'# 样式词表',
			'',
			'## 文字颜色',
			'',
			'| 语义（请填写） | 类名 | 样式名（实际效果） |',
			'| --- | --- | --- |',
			'| 重点 | .red | [红色]{.red} |',
		].join('\n');

		const styles = [
			{ className: 'callout-warn', label: '警告', css: 'color: orange;' },
			{ className: 'note-tip', label: '提示', css: 'color: teal;' },
		];

		const first = syncCustomStylesInVocabulary(base, styles, 'zh');
		assert.equal(first.added, 2);
		assert.equal(first.updated, 0);
		assert.ok(first.content.includes('## 自定义样式'));
		assert.ok(first.content.includes('|  | .callout-warn | [警告]{.callout-warn} |'));
		assert.ok(first.content.includes('|  | .note-tip | [提示]{.note-tip} |'));
		assert.equal(parseVocabularySemantics(first.content).get('red'), '重点');

		// Idempotent on second run
		const second = syncCustomStylesInVocabulary(first.content, styles, 'zh');
		assert.equal(second.added, 0);
		assert.equal(second.updated, 0);
		assert.equal(second.content, first.content);
	});

	it('syncCustomStylesInVocabulary preserves user meanings, updates preview labels, keeps deleted rows, and inserts inside existing custom section', () => {
		const existingDoc = [
			'# 样式词表',
			'',
			'## 自定义样式',
			'',
			'| 语义（请填写） | 类名 | 样式名（实际效果） |',
			'| --- | --- | --- |',
			'| 人工手写语义 | .callout-warn | [旧名称]{.callout-warn} |',
			'| 已删除样式的语义 | .removed-old | [旧样式]{.removed-old} |',
			'',
			'## 备注',
			'保留尾部内容',
		].join('\n');

		const styles = [
			{ className: 'callout-warn', label: '新名称', css: 'color: orange;' },
			{ className: 'fresh-style', label: '新增样式', css: 'color: blue;' },
		];

		const synced = syncCustomStylesInVocabulary(existingDoc, styles, 'zh');
		assert.equal(synced.added, 1);
		assert.equal(synced.updated, 1);
		assert.ok(
			synced.content.includes(
				'| 人工手写语义 | .callout-warn | [新名称]{.callout-warn} |',
			),
		);
		assert.ok(
			synced.content.includes(
				'| 已删除样式的语义 | .removed-old | [旧样式]{.removed-old} |',
			),
		);
		// New row must appear before "## 备注"
		assert.ok(
			synced.content.indexOf('.fresh-style') <
				synced.content.indexOf('## 备注'),
		);
		const meanings = parseVocabularySemantics(synced.content);
		assert.equal(meanings.get('callout-warn'), '人工手写语义');
		assert.equal(meanings.get('removed-old'), '已删除样式的语义');
	});

	it('syncCustomStylesInVocabulary avoids duplicates across other sections and preserves CRLF', () => {
		const crlfDoc = [
			'# Style vocabulary',
			'',
			'## Text color',
			'',
			'| Meaning | Class | Preview |',
			'| --- | --- | --- |',
			'| Custom placed here | .callout-warn | [Warn]{.callout-warn} |',
			'',
		].join('\r\n');

		const synced = syncCustomStylesInVocabulary(
			crlfDoc,
			[
				{ className: 'callout-warn', label: 'Warn', css: 'color: orange;' },
				{ className: 'new-badge', label: 'Badge', css: 'color: green;' },
			],
			'en',
		);
		assert.equal(synced.added, 1);
		assert.equal(synced.updated, 0);
		assert.ok(synced.content.includes('\r\n## Custom styles\r\n'));
		assert.equal(synced.content.match(/\.callout-warn/g)?.length, 2); // class cell + preview mark on 1 row only
	});
});

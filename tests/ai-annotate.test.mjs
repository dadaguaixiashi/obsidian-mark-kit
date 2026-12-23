import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const bundleDir = process.env.MARK_KIT_TEST_BUNDLE_DIR;
const load = (name) => import(pathToFileURL(join(bundleDir, `${name}.mjs`)).href);

const {
	MAX_SUGGESTIONS_PER_BATCH,
	applyTextEdits,
	buildChatBody,
	buildMarkText,
	chatCompletionsUrl,
	collectUnsafeRanges,
	isAiReady,
	parseAiResponse,
	planBatches,
	resolveAllowedClasses,
	sliceUnsafeRanges,
	validateSuggestions,
} = await load('ai-annotate');
const { mapEditsBackThrough, planSemanticEdits } = await load('semantic-sync');

const allowed = new Set(['red', 'blue', 'hl-yellow', 'shake', 'wave', 'callout-warn']);

describe('AI config and URL helpers', () => {
	it('requires aiEnabled, baseUrl and model; allows empty apiKey', () => {
		assert.equal(
			isAiReady({
				aiEnabled: false,
				aiBaseUrl: 'https://api.example.com/v1',
				aiApiKey: 'sk-123',
				aiModel: 'gpt-4o-mini',
			}),
			false,
		);
		assert.equal(
			isAiReady({
				aiEnabled: true,
				aiBaseUrl: 'http://localhost:11434/v1',
				aiApiKey: '',
				aiModel: 'llama3.1',
			}),
			true,
		);
		assert.equal(
			isAiReady({
				aiEnabled: true,
				aiBaseUrl: '   ',
				aiApiKey: '',
				aiModel: 'llama3.1',
			}),
			false,
		);
	});

	it('normalizes chat/completions URL and forces stream: false', () => {
		assert.equal(
			chatCompletionsUrl('https://api.deepseek.com/v1/'),
			'https://api.deepseek.com/v1/chat/completions',
		);
		assert.equal(
			chatCompletionsUrl('https://api.deepseek.com/v1/chat/completions'),
			'https://api.deepseek.com/v1/chat/completions',
		);
		assert.equal(buildChatBody('deepseek-chat', []).stream, false);
	});

	it('intersects known (built-in + custom) classes with non-empty meanings only', () => {
		const meanings = new Map([
			['red', '重要'],
			['blue', '   '],
			['callout-warn', '待确认'],
			['unknown-class', '未注册'],
		]);
		const classes = resolveAllowedClasses(
			meanings,
			[{ className: 'callout-warn', label: '警告', css: 'color: orange;' }],
			'zh',
		);
		assert.deepEqual(
			classes.map((c) => c.className),
			['red', 'callout-warn'],
		);
	});
});

describe('parseAiResponse (L1/L2/L3 dirty-response gate)', () => {
	it('accepts pure JSON array, empty array, fenced JSON, and single-array wrapper', () => {
		assert.deepEqual(
			parseAiResponse('[{"quote":"重点","classes":["red"]}]'),
			[{ quote: '重点', classes: ['red'] }],
		);
		assert.deepEqual(parseAiResponse('[]'), []);
		assert.deepEqual(
			parseAiResponse('```json\n[{"quote":"重点","classes":["red"]}]\n```'),
			[{ quote: '重点', classes: ['red'] }],
		);
		assert.deepEqual(
			parseAiResponse('{"items":[{"quote":"重点","classes":["red"]}]}'),
			[{ quote: '重点', classes: ['red'] }],
		);
	});

	it('handles reasoning <think> blocks and prose-wrapped JSON safely', () => {
		assert.deepEqual(
			parseAiResponse(
				'<think>\nAnalyzing [brackets]...\n</think>\n[{"quote":"结论","classes":["red"]}]',
			),
			[{ quote: '结论', classes: ['red'] }],
		);
		// Truncated/unclosed <think> must fail instead of extracting inner brackets
		assert.equal(
			parseAiResponse(
				'<think>\nConsidering [{"quote":"结论","classes":["red"]}]',
			),
			null,
		);
		assert.deepEqual(
			parseAiResponse(
				'好的，标注如下：\n[{"quote":"结论","classes":["red"]}]\n已完成。',
			),
			[{ quote: '结论', classes: ['red'] }],
		);
		assert.deepEqual(
			parseAiResponse(
				'[Note] Output: [{"quote":"结论","classes":["red"]}]',
			),
			[{ quote: '结论', classes: ['red'] }],
		);
	});

	it('rejects G1/G2/G3 malformed shapes, refusals, truncation and bad item types', () => {
		assert.equal(parseAiResponse(''), null);
		assert.equal(parseAiResponse('   '), null);
		assert.equal(parseAiResponse('抱歉，我无法完成此请求。'), null);
		assert.equal(
			parseAiResponse('[{"quote":"截断","classes":["red"'),
			null,
		);
		// G1: multiple arrays in wrapper object
		assert.equal(
			parseAiResponse(
				'{"a":[{"quote":"x","classes":["red"]}],"b":[]}',
			),
			null,
		);
		// Single object (not array wrapper)
		assert.equal(
			parseAiResponse('{"quote":"x","classes":["red"]}'),
			null,
		);
		assert.equal(parseAiResponse('{"quote":"x","classes":[]}'), null);
		// G3: wrong field types -> 0 valid entries in non-empty array -> null
		assert.equal(
			parseAiResponse('[{"quote":123,"classes":["red"]}]'),
			null,
		);
		assert.equal(
			parseAiResponse('[{"quote":"ok","classes":"red"}]'),
			null,
		);
		assert.equal(
			parseAiResponse('[{"quote":"ok","classes":[123]}]'),
			null,
		);
	});

	it('caps raw parsed items at 100', () => {
		const many = Array.from({ length: 120 }, (_, i) => ({
			quote: `item-${i}`,
			classes: ['red'],
		}));
		const parsed = parseAiResponse(JSON.stringify(many));
		assert.equal(parsed?.length, 100);
	});
});

describe('validateSuggestions (L4 semantic & region-safety gate)', () => {
	it('enforces class whitelist, dot stripping, dedup, same-group exclusion, and custom coexistence', () => {
		const text = '这是一段关键结论与待确认内容。';
		const suggestions = validateSuggestions(
			text,
			[
				{
					quote: '关键结论',
					classes: ['.red', 'blue', 'red', 'unknown', 'callout-warn'],
				},
				{
					quote: '待确认内容',
					classes: ['shake', 'wave', 'hl-yellow'],
				},
			],
			allowed,
		);
		assert.deepEqual(
			suggestions.map((s) => ({ quote: s.quote, classes: s.classes })),
			[
				{ quote: '关键结论', classes: ['red', 'callout-warn'] },
				{ quote: '待确认内容', classes: ['shake', 'hl-yellow'] },
			],
		);
	});

	it('rejects G5 syntax-breaking quotes ([ ] { } line breaks)', () => {
		const text = '普通[含方括号]与{含花括号}\n跨行文本';
		const suggestions = validateSuggestions(
			text,
			[
				{ quote: '[含方括号]', classes: ['red'] },
				{ quote: '{含花括号}', classes: ['red'] },
				{ quote: '跨行\n文本', classes: ['red'] },
				{ quote: '普通', classes: ['red'] },
			],
			allowed,
		);
		assert.deepEqual(
			suggestions.map((s) => s.quote),
			['普通'],
		);
	});

	it('protects G6 unsafe regions: frontmatter, fences, comments, inline code, links, existing marks', () => {
		const doc = [
			'---',
			'title: 标题词',
			'---',
			'```js',
			'const x = "代码词";',
			'```',
			'````md',
			'```',
			'嵌套代码词',
			'```',
			'````',
			'%% 注释词 %%',
			'行内 `行内词` 文本',
			'维基 [[链接词]] 与 [外链词](https://example.com)',
			'已有 [已标词]{.red} 标记',
			'正文里的 安全词 应该被标。',
		].join('\n');

		const suggestions = validateSuggestions(
			doc,
			[
				{ quote: '标题词', classes: ['red'] },
				{ quote: '代码词', classes: ['red'] },
				{ quote: '嵌套代码词', classes: ['red'] },
				{ quote: '注释词', classes: ['red'] },
				{ quote: '行内词', classes: ['red'] },
				{ quote: '链接词', classes: ['red'] },
				{ quote: '外链词', classes: ['red'] },
				{ quote: '已标词', classes: ['blue'] },
				{ quote: '安全词', classes: ['red'] },
			],
			allowed,
		);
		assert.deepEqual(
			suggestions.map((s) => s.quote),
			['安全词'],
		);
	});

	it('does not let %% inside fenced code block swallow following normal text', () => {
		const doc = '```text\n%% fake comment\n```\n\n真正结论';
		const suggestions = validateSuggestions(
			doc,
			[
				{ quote: 'fake comment', classes: ['red'] },
				{ quote: '真正结论', classes: ['red'] },
			],
			allowed,
		);
		assert.deepEqual(
			suggestions.map((s) => s.quote),
			['真正结论'],
		);
	});

	it('protects Markdown heading/blockquote/list prefixes and table pipes while allowing inner text', () => {
		const doc = [
			'## 章节标题',
			'> 引用内容',
			'- [ ] 任务条目',
			'1. 有序条目',
			'| 列一 | 列二 |',
			'| --- | --- |',
			'| 表格值 | 备注 |',
		].join('\n');

		const suggestions = validateSuggestions(
			doc,
			[
				{ quote: '## 章节标题', classes: ['red'] },
				{ quote: '章节标题', classes: ['red'] },
				{ quote: '> 引用内容', classes: ['red'] },
				{ quote: '引用内容', classes: ['red'] },
				{ quote: '- [ ] 任务条目', classes: ['red'] },
				{ quote: '任务条目', classes: ['red'] },
				{ quote: '1. 有序条目', classes: ['red'] },
				{ quote: '有序条目', classes: ['red'] },
				{ quote: '列一 | 列二', classes: ['red'] },
				{ quote: '表格值', classes: ['red'] },
			],
			allowed,
		);
		assert.deepEqual(
			suggestions.map((s) => s.quote),
			['章节标题', '引用内容', '任务条目', '有序条目', '表格值'],
		);
	});

	it('uses full-document unsafe ranges for partial selections and multi-batch code blocks', () => {
		// Partial selection inside existing mark
		const doc1 = '前文 [包含核心词的旧标记]{.red} 后文';
		const from1 = doc1.indexOf('核心词');
		const to1 = from1 + '核心词'.length;
		const sliced1 = sliceUnsafeRanges(collectUnsafeRanges(doc1), from1, to1);
		assert.equal(
			validateSuggestions(
				doc1.slice(from1, to1),
				[{ quote: '核心词', classes: ['blue'] }],
				allowed,
				sliced1,
			).length,
			0,
		);

		// Multi-paragraph fenced code block split across batches
		const doc2 = '引子\n\n```js\nconst a = "批一代码";\n\nconst b = "批二代码";\n```\n\n批外正文';
		const batches = planBatches(doc2, 24);
		assert.ok(batches.length >= 2);
		const fullUnsafe = collectUnsafeRanges(doc2);
		const quotes = [];
		for (const batch of batches) {
			const batchUnsafe = sliceUnsafeRanges(
				fullUnsafe,
				batch.offset,
				batch.offset + batch.text.length,
			);
			const validated = validateSuggestions(
				batch.text,
				[
					{ quote: '批一代码', classes: ['red'] },
					{ quote: '批二代码', classes: ['red'] },
					{ quote: '批外正文', classes: ['red'] },
				],
				allowed,
				batchUnsafe,
			);
			for (const item of validated) quotes.push(item.quote);
		}
		assert.deepEqual(quotes, ['批外正文']);
	});

	it('handles repeated quotes (G4), overlaps, and per-batch 50-item cap (G7)', () => {
		const text = '`重点` 不是这里，第一处 重点 在这，第二处 重点 不重复标。还有 重叠片段示例。';
		const suggestions = validateSuggestions(
			text,
			[
				{ quote: '重点', classes: ['red'] },
				{ quote: '重点', classes: ['blue'] }, // duplicate quote skipped
				{ quote: '重叠片段', classes: ['red'] },
				{ quote: '片段示例', classes: ['blue'] }, // overlaps accepted
			],
			allowed,
		);
		assert.equal(suggestions.length, 2);
		assert.equal(suggestions[0].quote, '重点');
		assert.equal(suggestions[0].from, text.indexOf('第一处 重点') + 4);
		assert.equal(suggestions[1].quote, '重叠片段');

		// 50-item cap
		const words = Array.from({ length: 65 }, (_, i) => `词${i}`).join(' ');
		const rawMany = Array.from({ length: 65 }, (_, i) => ({
			quote: `词${i}`,
			classes: ['red'],
		}));
		const capped = validateSuggestions(words, rawMany, allowed);
		assert.equal(capped.length, MAX_SUGGESTIONS_PER_BATCH);
	});
});

describe('planBatches & multi-edit semantic sync mapping', () => {
	it('splits LF and CRLF paragraphs contiguously without breaking surrogate pairs', () => {
		const crlf = '第一段\r\n\r\n第二段\r\n\r\n第三段';
		const batches = planBatches(crlf, 8);
		assert.equal(batches.length, 3);
		assert.equal(batches.map((b) => b.text).join(''), crlf);
		assert.equal(batches[1].offset, '第一段\r\n\r\n'.length);

		// Hard split with emoji surrogate pair
		const emoji = '😀😀😀😀😀';
		const hardBatches = planBatches(emoji, 3);
		assert.equal(hardBatches.map((b) => b.text).join(''), emoji);
		for (const batch of hardBatches) {
			// No broken lone high surrogate at end of batch
			const lastCode = batch.text.charCodeAt(batch.text.length - 1);
			assert.ok(lastCode < 0xd800 || lastCode > 0xdbff);
		}
	});

	it('maps semantic block edits back through multiple AI text edits for single-transaction apply', () => {
		const original = '第一句关键点，第二句待确认';
		const edits = [
			{
				from: original.indexOf('关键点'),
				to: original.indexOf('关键点') + 3,
				text: buildMarkText('关键点', ['red']),
			},
			{
				from: original.indexOf('待确认'),
				to: original.indexOf('待确认') + 3,
				text: buildMarkText('待确认', ['callout-warn']),
			},
		];
		const afterMarks = applyTextEdits(original, edits);
		const meanings = new Map([
			['red', '重要'],
			['callout-warn', '待确认'],
		]);
		const semanticEdits = planSemanticEdits(afterMarks, meanings, false);
		assert.ok(semanticEdits !== null && semanticEdits.length === 1);
		const mapped = mapEditsBackThrough(semanticEdits, edits);
		assert.ok(mapped !== null);

		const combined = [...edits, ...mapped].sort((a, b) => a.from - b.from);
		const finalDoc = applyTextEdits(original, combined);
		assert.equal(
			finalDoc,
			'第一句[关键点]{.red}，第二句[待确认]{.callout-warn}\n\n%% emphasis-styles\n.red = 重要\n.callout-warn = 待确认\n%%',
		);
	});
});

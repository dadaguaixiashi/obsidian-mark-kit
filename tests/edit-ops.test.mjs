import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const bundleDir = process.env.MARK_KIT_TEST_BUNDLE_DIR;
const load = (name) => import(pathToFileURL(join(bundleDir, `${name}.mjs`)).href);

const { parseEmphasis } = await load('parser');
const { planApply, planRemove } = await load('edit-ops');

describe('Emphasis parsing and editing operations', () => {
	it('parses built-in and custom classes', () => {
		const marks = parseEmphasis('普通 [重点]{.red .callout-warn} 结尾');
		assert.equal(marks.length, 1);
		assert.deepEqual(marks[0].classes, ['red', 'callout-warn']);
	});

	it('replaces same-group built-in classes while keeping custom classes intact', () => {
		const line = '这是 [示例]{.red .callout-warn} 文本';
		const cursorInside = line.indexOf('示例') + 1;

		const toBlue = planApply(line, cursorInside, cursorInside, 'blue');
		assert.equal(toBlue.kind, 'replace');
		assert.equal(toBlue.text, '[示例]{.callout-warn .blue}');

		const addCustom = planApply(
			'这是 [示例]{.red} 文本',
			line.indexOf('示例') + 1,
			line.indexOf('示例') + 1,
			'callout-warn',
		);
		assert.equal(addCustom.kind, 'replace');
		assert.equal(addCustom.text, '[示例]{.red .callout-warn}');
	});

	it('removes emphasis marks cleanly and rejects partial overlaps', () => {
		const line = '前 [重点]{.red} 后';
		const inside = line.indexOf('重点') + 1;
		const removed = planRemove(line, inside, inside);
		assert.equal(removed.kind, 'replace');
		assert.equal(removed.text, '重点');

		const partial = planApply(line, 0, inside, 'blue');
		assert.deepEqual(partial, {
			kind: 'notice',
			notice: 'complete-selection',
		});
	});
});

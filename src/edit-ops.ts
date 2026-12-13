import { EmphasisMark, parseEmphasis } from './parser';
import { styleByClass } from './style-registry';

export type OpNotice =
	| 'select-text'
	| 'complete-selection'
	| 'unsupported-chars'
	| 'no-mark';

export type OpPlan =
	| {
			kind: 'replace';
			from: number;
			to: number;
			text: string;
			selectionFrom: number;
			selectionTo: number;
	  }
	| {
			kind: 'notice';
			notice: OpNotice;
	  };

type MarkLookup =
	| { kind: 'update'; mark: EmphasisMark }
	| { kind: 'notice'; notice: OpNotice }
	| null;

function findMarkForSelection(
	marks: EmphasisMark[],
	from: number,
	to: number,
): MarkLookup {
	if (from === to) {
		const mark = marks.find((m) => m.start < from && from < m.end);
		return mark
			? { kind: 'update', mark }
			: { kind: 'notice', notice: 'select-text' };
	}
	for (const mark of marks) {
		const exactInner = from === mark.textStart && to === mark.textEnd;
		const exactSpan = from === mark.start && to === mark.end;
		if (exactInner || exactSpan) return { kind: 'update', mark };
	}

	const overlaps = marks.some((m) => from < m.end && to > m.start);
	if (overlaps) return { kind: 'notice', notice: 'complete-selection' };
	return null;
}

function mergeClasses(existing: string[], className: string): string[] {
	const group = styleByClass(className)?.group;
	const conflicts = existing.filter(
		(c) =>
			c !== className &&
			group !== undefined &&
			styleByClass(c)?.group === group,
	);
	if (existing.includes(className) && conflicts.length === 0) return existing;
	const kept = existing.filter(
		(c) =>
			c !== className &&
			!(group !== undefined && styleByClass(c)?.group === group),
	);
	return [...kept, className];
}

function buildMark(inner: string, classes: string[]): string {
	return `[${inner}]{${classes.map((c) => `.${c}`).join(' ')}}`;
}

function replaceMark(
	lineText: string,
	mark: EmphasisMark,
	classes: string[],
): OpPlan {
	const inner = lineText.slice(mark.textStart, mark.textEnd);
	return {
		kind: 'replace',
		from: mark.start,
		to: mark.end,
		text: buildMark(inner, classes),
		selectionFrom: mark.start + 1,
		selectionTo: mark.start + 1 + inner.length,
	};
}

export function planApply(
	lineText: string,
	from: number,
	to: number,
	className: string,
): OpPlan {
	const marks = parseEmphasis(lineText);
	const lookup = findMarkForSelection(marks, from, to);
	if (lookup === null) {
		const selected = lineText.slice(from, to);
		if (/[[\]\n]/.test(selected)) {
			return { kind: 'notice', notice: 'unsupported-chars' };
		}
		return {
			kind: 'replace',
			from,
			to,
			text: buildMark(selected, [className]),
			selectionFrom: from + 1,
			selectionTo: from + 1 + selected.length,
		};
	}
	if (lookup.kind === 'notice') return lookup;
	return replaceMark(
		lineText,
		lookup.mark,
		mergeClasses(lookup.mark.classes, className),
	);
}

export function planRemove(lineText: string, from: number, to: number): OpPlan {
	const marks = parseEmphasis(lineText);
	const lookup = findMarkForSelection(marks, from, to);
	if (lookup === null) return { kind: 'notice', notice: 'no-mark' };
	if (lookup.kind === 'notice') {
		return {
			kind: 'notice',
			notice: lookup.notice === 'select-text' ? 'no-mark' : lookup.notice,
		};
	}
	const { mark } = lookup;
	const inner = lineText.slice(mark.textStart, mark.textEnd);
	return {
		kind: 'replace',
		from: mark.start,
		to: mark.end,
		text: inner,
		selectionFrom: mark.start,
		selectionTo: mark.start + inner.length,
	};
}

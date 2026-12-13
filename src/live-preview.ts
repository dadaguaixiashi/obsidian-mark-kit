import { EditorSelection, RangeSetBuilder } from '@codemirror/state';
import {
	Decoration,
	DecorationSet,
	EditorView,
	ViewPlugin,
	ViewUpdate,
} from '@codemirror/view';
import { parseEmphasis } from './parser';

const FENCE_LINE = /^\s*(```|~~~)/;
const MD_LINK_LABEL = /\[([^[\]]*)\]\(/g;
const HIDDEN = Decoration.replace({});

const styleCache = new Map<string, Decoration>();

function styleFor(classes: string[]): Decoration {
	const key = classes.join(' ');
	let decoration = styleCache.get(key);
	if (!decoration) {
		decoration = Decoration.mark({ class: key });
		styleCache.set(key, decoration);
	}
	return decoration;
}

function insideInlineCode(text: string, offset: number): boolean {
	let ticks = 0;
	for (let i = 0; i < offset; i++) {
		if (text[i] === '`') ticks++;
	}
	return ticks % 2 === 1;
}

function insideLink(text: string, offset: number): boolean {
	let wikiStart = text.indexOf('[[', 0);
	while (wikiStart !== -1) {
		const wikiEnd = text.indexOf(']]', wikiStart + 2);
		if (wikiEnd === -1) break;
		if (offset > wikiStart && offset < wikiEnd + 2) return true;
		wikiStart = text.indexOf('[[', wikiEnd + 2);
	}
	for (const match of text.matchAll(MD_LINK_LABEL)) {
		const labelStart = match.index + 1;
		const labelEnd = labelStart + match[1]!.length;
		if (offset >= labelStart && offset < labelEnd) return true;
	}
	return false;
}

function decorateLine(
	builder: RangeSetBuilder<Decoration>,
	from: number,
	text: string,
	selection: EditorSelection,
): void {
	for (const mark of parseEmphasis(text)) {
		if (insideInlineCode(text, mark.start)) continue;
		if (insideLink(text, mark.start)) continue;
		const markFrom = from + mark.start;
		const markTo = from + mark.end;
		const touched = selection.ranges.some(
			(range) => range.from <= markTo && range.to >= markFrom,
		);
		if (touched) continue;
		builder.add(markFrom, from + mark.textStart, HIDDEN);
		builder.add(
			from + mark.textStart,
			from + mark.textEnd,
			styleFor(mark.classes),
		);
		builder.add(from + mark.textEnd, markTo, HIDDEN);
	}
}

function buildDecorations(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const doc = view.state.doc;
	const selection = view.state.selection;
	let inFence = false;
	let lineNo = 1;
	for (const visible of view.visibleRanges) {
		const firstLine = doc.lineAt(visible.from).number;
		const lastLine = doc.lineAt(visible.to).number;
		while (lineNo < firstLine) {
			if (FENCE_LINE.test(doc.line(lineNo).text)) inFence = !inFence;
			lineNo++;
		}
		for (; lineNo <= lastLine; lineNo++) {
			const line = doc.line(lineNo);
			if (FENCE_LINE.test(line.text)) {
				inFence = !inFence;
				continue;
			}
			if (inFence) continue;
			decorateLine(builder, line.from, line.text, selection);
		}
	}
	return builder.finish();
}

export const emphasisExtension = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;

		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}

		update(update: ViewUpdate) {
			if (
				update.docChanged ||
				update.selectionSet ||
				update.viewportChanged
			) {
				this.decorations = buildDecorations(update.view);
			}
		}
	},
	{
		decorations: (plugin) => plugin.decorations,
	},
);

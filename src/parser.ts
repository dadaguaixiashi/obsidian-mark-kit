export interface EmphasisMark {
	start: number;
	end: number;
	textStart: number;
	textEnd: number;
	classes: string[];
}

const MARK_PATTERN = /\[([^[\]\n]+)\]\{((?:\s*\.[a-z][a-z0-9-]*)+)\s*\}/g;

export function parseEmphasis(text: string): EmphasisMark[] {
	const marks: EmphasisMark[] = [];
	for (const m of text.matchAll(MARK_PATTERN)) {
		const start = m.index;
		const textStart = start + 1;
		const textEnd = textStart + m[1]!.length;
		marks.push({
			start,
			end: start + m[0].length,
			textStart,
			textEnd,
			classes: m[2]!
				.trim()
				.split(/\s+/)
				.map((token) => token.slice(1)),
		});
	}
	return marks;
}

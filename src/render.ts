import { parseEmphasis } from './parser';

const SKIPPED_TAGS = new Set(['CODE', 'PRE', 'A']);

/** 需要逐字拆分的类：4 个进入类 + wave（阅读视图逐字错峰才是真波浪）。 */
const SPLIT_CLASSES = new Set(['pop', 'rise', 'flip', 'typewriter', 'wave']);

/**
 * 渐变类不参与逐字拆分。
 *
 * 渐变靠 background-clip:text + text-fill-color:transparent 绘制：把字拆成
 * inline-block 子 span 后，外层的渐变裁不到子元素里的字形，而 transparent
 * 又会继承下去，整段文字既没颜色又透明，看起来就是「消失/发黑」。
 * 组合时渐变优先，拆分类退化为整段效果（见 styles.css 的并列动画声明）。
 */
const GRADIENT_CLASSES = new Set(['gradient', 'shimmer']);

/** 进入动画类：只应播放一次，重渲染时必须停掉。 */
const ENTER_CLASSES = new Set(['pop', 'rise', 'flip', 'typewriter']);

const SPLIT_MARK = 'em-split';
/** 标记「本次不再播放进入动画」，样式见 styles.css 的 .em-static 规则。 */
const STATIC_MARK = 'em-static';
const CHAR_CLASS = 'em-char';
const WORD_CLASS = 'em-word';

/** 每字错峰间隔（毫秒），用于 pop / rise / flip。 */
const STAGGER_MS = 40;

/** 打字机单独放慢：按 40ms/字，5 个字 180ms 就播完，看不出「逐字敲出」。 */
const TYPEWRITER_STAGGER_MS = 70;

/**
 * 错峰总上限（毫秒）。
 *
 * 长文本按间隔累加会到好几秒，期间整段文字都是透明的（进入动画起始态）。
 * 超过上限的字共用最大延迟，避免「点了样式半天看不见字」。
 */
const MAX_STAGGER_MS = 1200;

/** 进入动画里最长的一段（em-flip 0.5s），保险定时器按它估算。 */
const ENTER_MAX_DURATION_MS = 500;
const SAFETY_MARGIN_MS = 400;

/**
 * wave 的相位参数。
 *
 * wave 是无限循环，不能像进入动画那样「延迟累加」——周期 1.6s 配 40ms/字，
 * 相邻字相位只差 2.5%，整段会像一块板一起上下浮动，看不出波浪。
 * 这里把一个周期均分成 WAVE_PHASES 份，第 n 个字取第 n % WAVE_PHASES 份，
 * 相位绕回后首尾相接，波形才能持续往前传。
 *
 * WAVE_PERIOD_MS 必须与 styles.css 里 em-wave 的时长保持一致。
 */
const WAVE_PERIOD_MS = 1600;
const WAVE_PHASES = 8;

/** CJK 字符逐字可断行；其余非空白连续字符合成一个「单词」保持不拆断。 */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;
const WHITESPACE = /^\s+$/;

/** 同一渲染批次内，相邻 block 后处理的最大间隔。 */
const PASS_WINDOW_MS = 250;

/** view 元素被重建时的兜底：同一笔记短时间内不重播。 */
const REPLAY_GUARD_MS = 3000;

/** 已经播过进入动画的预览容器；容器在同一次打开期间不会被重建。 */
const playedViews = new WeakSet<Element>();
/** 正在渲染中的容器：同一批次的多个 block 都要播。 */
const pendingViews = new WeakSet<Element>();
const lastAnimatedAt = new Map<string, number>();

let segmenter: Intl.Segmenter | null | undefined;

/** 按字素切分，不拆坏 emoji 和组合字形；运行时不可用时回退到码点。 */
function graphemes(text: string): string[] {
	if (segmenter === undefined) {
		segmenter =
			typeof Intl.Segmenter === 'function'
				? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
				: null;
	}
	if (segmenter === null) return Array.from(text);
	return Array.from(segmenter.segment(text), (part) => part.segment);
}

function isVisible(el: Element): boolean {
	return el.getClientRects().length > 0;
}

/**
 * 本次渲染要不要播放进入动画。
 *
 * 阅读视图每次重渲染都会重建 DOM（写文件、切视图、改笔记都会触发），
 * 新建的 .em-char 等于一条新动画，于是「只播一次」变成了反复重播，
 * 延迟大的末尾几个字还会一直停在透明态。所以按预览容器记账：
 *
 * - 容器已经播过 → 不播（静态显示）
 * - 容器正在渲染中（同一批次的其他 block）→ 播
 * - 容器不可见（预渲染、折叠）→ 不记账，等它真正显示时再播
 * - 容器被重建（拿不到旧标记）→ 用 sourcePath + 时间窗兜底
 */
function shouldAnimate(root: HTMLElement, sourcePath: string): boolean {
	const view = root.closest('.markdown-preview-view');
	if (view !== null) {
		if (playedViews.has(view)) return false;
		if (pendingViews.has(view)) return true;
	}

	const now = Date.now();
	const last = sourcePath === '' ? undefined : lastAnimatedAt.get(sourcePath);
	if (last !== undefined && now - last < REPLAY_GUARD_MS) return false;

	// 没有预览容器（导出、悬浮窗等一次性渲染）：只靠时间窗兜底。
	if (view === null) {
		if (sourcePath !== '') lastAnimatedAt.set(sourcePath, now);
		return true;
	}

	pendingViews.add(view);
	setTimeout(() => {
		pendingViews.delete(view);
		// 容器不可见说明这次是预渲染，记账会让「真正显示时」不再播放。
		if (!isVisible(view)) return;
		playedViews.add(view);
		if (sourcePath !== '') lastAnimatedAt.set(sourcePath, Date.now());
	}, PASS_WINDOW_MS);
	return true;
}

export function renderEmphasisInElement(
	root: HTMLElement,
	sourcePath = '',
): void {
	const doc = root.ownerDocument;
	const animate = shouldAnimate(root, sourcePath);
	const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const nodes: Text[] = [];
	while (walker.nextNode()) {
		const node = walker.currentNode as Text;
		if (!isInsideSkippedElement(node, root)) nodes.push(node);
	}
	for (const node of nodes) renderTextNode(doc, node, animate);
}

function isInsideSkippedElement(node: Text, root: HTMLElement): boolean {
	for (
		let el = node.parentElement;
		el !== null && el !== root;
		el = el.parentElement
	) {
		if (SKIPPED_TAGS.has(el.tagName)) return true;
	}
	return false;
}

function renderTextNode(doc: Document, node: Text, animate: boolean): void {
	const text = node.nodeValue ?? '';
	const marks = parseEmphasis(text);
	if (marks.length === 0) return;
	const fragment = doc.createDocumentFragment();
	let cursor = 0;
	for (const mark of marks) {
		if (mark.start > cursor)
			fragment.append(text.slice(cursor, mark.start));
		const span = doc.createElement('span');
		span.className = mark.classes.join(' ');
		const inner = text.slice(mark.textStart, mark.textEnd);
		const hasGradient = mark.classes.some((className) =>
			GRADIENT_CLASSES.has(className),
		);
		if (
			!hasGradient &&
			mark.classes.some((className) => SPLIT_CLASSES.has(className))
		) {
			span.classList.add(SPLIT_MARK);
			const maxDelay = appendSplitContent(
				doc,
				span,
				inner,
				mark.classes.includes('wave'),
				mark.classes.includes('typewriter'),
			);
			const isEnter = mark.classes.some((className) =>
				ENTER_CLASSES.has(className),
			);
			if (!animate) {
				span.classList.add(STATIC_MARK);
			} else if (isEnter) {
				scheduleSafetyReveal(span, maxDelay);
			}
		} else {
			span.textContent = inner;
		}
		fragment.append(span);
		cursor = mark.end;
	}
	if (cursor < text.length) fragment.append(text.slice(cursor));
	node.replaceWith(fragment);
}

/**
 * 保险：动画窗口结束后强制显示。
 *
 * 进入动画靠「延迟期内 opacity: 0」逐字隐藏，只要动画没跑完字就不可见。
 * 正常情况下动画必然结束，但重渲染、标签页切后台等都会把结束时间推后，
 * 表现为「少了几个字」。这里到点直接关掉动画，保证不会有字永久透明。
 */
function scheduleSafetyReveal(span: HTMLElement, maxDelay: number): void {
	setTimeout(
		() => span.classList.add(STATIC_MARK),
		maxDelay + ENTER_MAX_DURATION_MS + SAFETY_MARGIN_MS,
	);
}

/**
 * 把标记内容逐字拆成子 span，并给每字内联 animation-delay 做错峰。
 *
 * 西文连续字符包一层 .em-word（white-space: nowrap）：逐字 inline-block 之后
 * 浏览器会在任意两字之间断行，不处理的话单词会被从中间拆开。
 * CJK 本来就逐字可断，直接挂 .em-char；空白保持纯文本节点，不参与动画。
 *
 * @param isWave wave 走相位回绕（负 delay，立即进入循环中段），
 *               其余进入类走累加延迟（正 delay，等前一个字播完再播）。
 * @returns 本次用到的最大延迟（毫秒），供保险定时器估算结束时间。
 */
function appendSplitContent(
	doc: Document,
	span: HTMLElement,
	inner: string,
	isWave: boolean,
	isTypewriter: boolean,
): number {
	const step = isTypewriter ? TYPEWRITER_STAGGER_MS : STAGGER_MS;
	let index = 0;
	let maxDelay = 0;
	let word: HTMLElement | null = null;

	for (const grapheme of graphemes(inner)) {
		if (WHITESPACE.test(grapheme)) {
			word = null;
			span.append(grapheme);
			continue;
		}

		const char = doc.createElement('span');
		char.className = CHAR_CLASS;
		char.textContent = grapheme;
		if (isWave) {
			char.style.animationDelay = `${-((index % WAVE_PHASES) / WAVE_PHASES) * WAVE_PERIOD_MS}ms`;
		} else {
			const delay = Math.min(index * step, MAX_STAGGER_MS);
			char.style.animationDelay = `${delay}ms`;
			if (delay > maxDelay) maxDelay = delay;
		}
		index += 1;

		if (CJK.test(grapheme)) {
			word = null;
			span.append(char);
			continue;
		}

		if (word === null) {
			word = doc.createElement('span');
			word.className = WORD_CLASS;
			span.append(word);
		}
		word.append(char);
	}

	return maxDelay;
}

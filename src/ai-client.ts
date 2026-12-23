import { requestUrl } from 'obsidian';
import {
	buildChatBody,
	chatCompletionsUrl,
	type AiConfig,
	type ChatMessage,
} from './ai-annotate';

export type AiClientErrorCode =
	| 'timeout'
	| 'invalid-url'
	| 'http'
	| 'invalid-response';

export class AiRequestError extends Error {
	readonly code: AiClientErrorCode;
	readonly status: number | null;
	readonly detail: string;

	constructor(
		code: AiClientErrorCode,
		message: string,
		options: { status?: number | null; detail?: string } = {},
	) {
		super(message);
		this.name = 'AiRequestError';
		this.code = code;
		this.status = options.status ?? null;
		this.detail = options.detail ?? '';
	}
}

export const AI_TIMEOUT_MS = 60000;

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function extractServerDetail(text: string): string {
	const trimmed = text.trim();
	if (trimmed.length === 0) return '';
	try {
		const data = JSON.parse(trimmed) as unknown;
		if (isRecord(data)) {
			const error = data.error;
			if (typeof error === 'string') return error;
			if (isRecord(error) && typeof error.message === 'string') {
				return error.message;
			}
			if (typeof data.message === 'string') return data.message;
		}
	} catch {
		// 非 JSON 错误体，按截断文本展示
	}
	return trimmed.length > 200 ? `${trimmed.slice(0, 200)}…` : trimmed;
}

function extractMessageContent(responseText: string): string | null {
	let data: unknown;
	try {
		data = JSON.parse(responseText) as unknown;
	} catch {
		return null;
	}
	if (!isRecord(data)) return null;
	const choices = data.choices;
	if (!Array.isArray(choices) || choices.length === 0) return null;
	const first: unknown = choices[0];
	if (!isRecord(first)) return null;
	const message = first.message;
	if (!isRecord(message)) return null;
	const content = message.content;
	if (typeof content === 'string') return content;
	if (Array.isArray(content)) {
		return content
			.map((part) =>
				isRecord(part) && typeof part.text === 'string' ? part.text : '',
			)
			.join('');
	}
	return null;
}

/**
 * 调用 OpenAI 兼容的 /chat/completions。用 Obsidian 的 requestUrl 绕开 CORS，
 * Key 留空时不发 Authorization 头（兼容本地 Ollama 等无鉴权服务）。
 */
export async function requestChatCompletion(
	config: AiConfig,
	messages: readonly ChatMessage[],
	timeoutMs = AI_TIMEOUT_MS,
): Promise<string> {
	const url = chatCompletionsUrl(config.aiBaseUrl);
	if (url.length === 0 || !/^https?:\/\//i.test(url)) {
		throw new AiRequestError('invalid-url', 'Invalid endpoint URL');
	}

	const headers: Record<string, string> = {
		'Content-Type': 'application/json',
	};
	const apiKey = config.aiApiKey.trim();
	if (apiKey.length > 0) headers.Authorization = `Bearer ${apiKey}`;

	const body = JSON.stringify(buildChatBody(config.aiModel, messages));
	let timer: number | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = window.setTimeout(() => {
			reject(new AiRequestError('timeout', 'Request timed out'));
		}, timeoutMs);
	});

	try {
		const response = await Promise.race([
			requestUrl({
				url,
				method: 'POST',
				contentType: 'application/json',
				headers,
				body,
				throw: false,
			}),
			timeout,
		]);

		if (response.status < 200 || response.status >= 300) {
			throw new AiRequestError('http', 'Endpoint returned an error', {
				status: response.status,
				detail: extractServerDetail(response.text),
			});
		}

		const content = extractMessageContent(response.text);
		if (content === null || content.trim().length === 0) {
			throw new AiRequestError(
				'invalid-response',
				'Response contained no message content',
			);
		}
		return content;
	} finally {
		if (timer !== undefined) window.clearTimeout(timer);
	}
}

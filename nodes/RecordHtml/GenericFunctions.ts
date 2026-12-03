import type {
	IBinaryData,
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';
import { version } from '../../package.json';
import {
	DEFAULT_API_URL,
	describeApiError,
	isActive,
	videoFileName,
	type ApiErrorBody,
	type Recording,
} from './helpers';

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

/** Tells the API which integration calls, so RecordHTML can see what its n8n nodes are used for. */
const USER_AGENT = `RecordHTML-n8n/${version}`;

export interface ApiResponse {
	status: number;
	body: IDataObject;
	headers: IDataObject;
}

/** One call to `/v1`, with the credential's key. Answers of 400 and above are returned, not thrown. */
export async function apiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	options: { body?: IDataObject; qs?: IDataObject; headers?: IDataObject } = {},
): Promise<ApiResponse> {
	const credentials = await this.getCredentials('recordHtmlApi');
	const baseUrl = String(credentials.baseUrl || DEFAULT_API_URL).replace(/\/+$/, '');
	try {
		const response = (await this.helpers.httpRequestWithAuthentication.call(this, 'recordHtmlApi', {
			method,
			url: `${baseUrl}/v1${path}`,
			body: options.body,
			qs: options.qs,
			headers: { 'User-Agent': USER_AGENT, ...options.headers },
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		})) as { statusCode: number; body?: unknown; headers?: IDataObject };
		const body =
			response.body && typeof response.body === 'object' ? (response.body as IDataObject) : {};
		return { status: response.statusCode, body, headers: response.headers ?? {} };
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, {
			message: 'RecordHTML could not be reached',
			description:
				"Check your network and the 'API URL' of the RecordHTML credential, then try again.",
		});
	}
}

export function apiError(this: Context, response: ApiResponse, itemIndex?: number): NodeApiError {
	const { message, description } = describeApiError(response.status, response.body as ApiErrorBody);
	return new NodeApiError(this.getNode(), response.body as JsonObject, {
		message,
		description,
		httpCode: String(response.status),
		itemIndex,
	});
}

/** `apiRequest` that throws for an answer of 400 or above. */
export async function apiCall(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	options: { body?: IDataObject; qs?: IDataObject; headers?: IDataObject; itemIndex?: number } = {},
): Promise<IDataObject> {
	const response = await apiRequest.call(this, method, path, options);
	if (response.status >= 400) throw apiError.call(this, response, options.itemIndex);
	return response.body;
}

/**
 * Starts a recording. An account records a few at a time, so with many items the API answers
 * "too many in progress" until an earlier one finishes: that is waited out here, up to the
 * deadline, instead of failing the item.
 */
export async function startRecording(
	this: IExecuteFunctions,
	body: IDataObject,
	options: { idempotencyKey?: string; deadline: number; itemIndex: number },
): Promise<Recording> {
	const headers = options.idempotencyKey
		? { 'Idempotency-Key': options.idempotencyKey }
		: undefined;
	for (;;) {
		const response = await apiRequest.call(this, 'POST', '/jobs', { body, headers });
		const busy =
			response.status === 429 &&
			['too_many_active_jobs', 'rate_limited'].includes(String(response.body.error));
		if (busy && Date.now() < options.deadline) {
			const retryAfter = Number(response.headers['retry-after']);
			await sleep(
				Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000, 30_000),
			);
			continue;
		}
		if (response.status >= 400) throw apiError.call(this, response, options.itemIndex);
		return response.body as Recording;
	}
}

/** Polls until the recording has reached its final state, or throws once the deadline has passed. */
export async function waitForRecording(
	this: IExecuteFunctions,
	id: string,
	options: { deadline: number; itemIndex: number },
): Promise<Recording> {
	let delay = 2000;
	for (;;) {
		const recording = (await apiCall.call(this, 'GET', `/jobs/${id}`, {
			itemIndex: options.itemIndex,
		})) as Recording;
		if (!isActive(recording)) return recording;
		if (Date.now() + delay > options.deadline) {
			throw new NodeOperationError(this.getNode(), 'The recording is still in progress', {
				description: `It keeps going (${recording.status}, ${recording.progress}%) and you are only charged once. Raise 'Max Wait Time' in Options, or turn off 'Wait for Completion' and continue from a RecordHTML Trigger node. Recording: ${recording.pageUrl}`,
				itemIndex: options.itemIndex,
			});
		}
		await sleep(delay);
		delay = Math.min(Math.round(delay * 1.5), 10_000);
	}
}

/** A recording that ended without a video stops the item; its credits were returned by the API. */
export function assertReady(
	this: IExecuteFunctions,
	recording: Recording,
	itemIndex: number,
): void {
	if (recording.status === 'ready') return;
	throw new NodeOperationError(
		this.getNode(),
		recording.error
			? `The recording did not finish: ${recording.error.message}`
			: `The recording is ${recording.status}`,
		{
			description: `${recording.status === 'failed' ? 'Its credits were returned. ' : ''}Details: ${recording.pageUrl}`,
			itemIndex,
		},
	);
}

/** The finished video as binary data. The link is signed and short-lived, so it is fetched without the API key. */
export async function downloadVideo(
	this: IExecuteFunctions | IWebhookFunctions,
	recording: Recording,
	itemIndex?: number,
): Promise<IBinaryData> {
	const url = recording.video?.url;
	if (!url) {
		throw new NodeOperationError(this.getNode(), 'The video is not available', {
			description: `The recording is ${recording.status}. A video can be downloaded once the recording is ready, until it is deleted or expires.`,
			itemIndex,
		});
	}
	const data = (await this.helpers.httpRequest({
		method: 'GET',
		url,
		encoding: 'arraybuffer',
		json: false,
	})) as ArrayBuffer;
	return await this.helpers.prepareBinaryData(
		Buffer.from(data),
		videoFileName(recording),
		recording.video?.contentType ?? undefined,
	);
}

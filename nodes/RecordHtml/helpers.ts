import { createHmac, timingSafeEqual } from 'crypto';
import type { IDataObject } from 'n8n-workflow';

/**
 * The parts of the nodes that need no n8n context: the request a node's fields describe, the
 * short form of a recording, what an API answer means for the person building the workflow,
 * and the check of a webhook's signature.
 */

export const SITE_URL = 'https://recordhtml.com';
export const DEFAULT_API_URL = 'https://api.recordhtml.com';

/** A recording that is still on its way: anything else is its final state. */
export const ACTIVE_STATUSES = ['queued', 'running', 'storing'];

export interface RecordingError {
	kind: string;
	code: string;
	message: string;
}

/** A recording as the API returns it (its `PublicJob`); fields may be added. */
export interface Recording extends IDataObject {
	id: string;
	status: string;
	progress: number;
	createdAt: string;
	finishedAt: string | null;
	request: IDataObject & {
		url: string;
		width: number;
		height: number;
		durationSec: number;
		format?: string;
	};
	error: RecordingError | null;
	report: (IDataObject & { durationSec: number | null; bytes: number | null }) | null;
	video: {
		url: string | null;
		expiresAt: string | null;
		bytes: number | null;
		contentType: string | null;
	} | null;
	credits: number | null;
	pageUrl: string;
}

export interface ApiErrorBody extends IDataObject {
	error?: string;
	message?: string;
	issues?: Array<{ path: string; message: string }>;
	reasons?: string[];
	credits?: { needed: number; balance: number };
}

export const isActive = (recording: Pick<Recording, 'status'>) =>
	ACTIVE_STATUSES.includes(recording.status);

/** Drops what a collection leaves empty, so the API only sees fields that were set. */
function compact(fields: IDataObject): IDataObject {
	const out: IDataObject = {};
	for (const [key, value] of Object.entries(fields)) {
		if (value === undefined || value === null || value === '') continue;
		out[key] = value;
	}
	return out;
}

const rectangle = (value: unknown, keys: string[]): IDataObject | undefined => {
	const first = (value as { value?: IDataObject } | undefined)?.value;
	if (!first) return undefined;
	return Object.fromEntries(keys.map((key) => [key, first[key]]));
};

export interface RecordingFields {
	source: string;
	url?: string;
	html?: string;
	width: number;
	height: number;
	durationSec: number;
	format: string;
	options: IDataObject;
}

/** The body of `POST /v1/jobs` (and `/v1/jobs/estimate`) for a node's fields. */
export function recordingRequest(fields: RecordingFields): IDataObject {
	const o = fields.options;
	const clicks = ((o.clicks as { click?: IDataObject[] } | undefined)?.click ?? []).map((click) =>
		compact({
			type: 'click',
			text: click.text,
			selector: click.selector,
			afterMs: click.afterMs === 0 ? undefined : click.afterMs,
		}),
	);
	const extra =
		typeof o.extraFields === 'string'
			? (JSON.parse(o.extraFields) as IDataObject)
			: ((o.extraFields as IDataObject | undefined) ?? {});
	return {
		...compact({
			...(fields.source === 'html' ? { html: fields.html } : { url: fields.url }),
			width: fields.width,
			height: fields.height,
			durationSec: fields.durationSec,
			format: fields.format,
			fps: o.fps,
			transparent: o.transparent,
			audio: o.audio,
			loop: o.loop,
			maxSizeMb: o.maxSizeMb,
			sync: o.sync,
			startAt: o.startDelayMs,
			markerWaitSec: o.markerWaitSec,
			crf: o.crf,
			bitrateMbps: o.bitrateMbps,
			bitrateMode: o.bitrateMode,
			pixelFormat: o.pixelFormat,
			crop: rectangle(o.crop, ['x', 'y', 'width', 'height']),
			outputSize: rectangle(o.outputSize, ['width', 'height']),
			fit: o.fit,
			background: o.background,
			renderer: o.renderer,
			actions: clicks.length ? clicks : undefined,
		}),
		...extra,
	};
}

/** The ten fields most workflows use, flat; the full recording has the request and the report too. */
export function simplifyRecording(recording: Recording): IDataObject {
	return {
		id: recording.id,
		status: recording.status,
		videoUrl: recording.video?.url ?? null,
		videoUrlExpiresAt: recording.video?.expiresAt ?? null,
		contentType: recording.video?.contentType ?? null,
		fileSizeBytes: recording.video?.bytes ?? null,
		durationSec: recording.report?.durationSec ?? recording.request.durationSec,
		credits: recording.credits,
		pageUrl: recording.pageUrl,
		error: recording.error?.message ?? null,
	};
}

const EXTENSIONS: Record<string, string> = {
	'video/mp4': 'mp4',
	'video/webm': 'webm',
	'video/quicktime': 'mov',
	'image/gif': 'gif',
};

/** `recording-4c1f0e1e.mp4`: the file's type decides the ending, then the requested format. */
export function videoFileName(recording: Recording): string {
	const extension =
		EXTENSIONS[recording.video?.contentType ?? ''] ?? recording.request.format ?? 'mp4';
	return `recording-${recording.id.slice(0, 8)}.${extension}`;
}

const issueList = (body: ApiErrorBody) =>
	(body.issues ?? [])
		.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
		.join('; ');

/** What an API answer of 400 or above means, and what to do about it. */
export function describeApiError(
	status: number,
	body: ApiErrorBody,
): { message: string; description: string } {
	const code = body.error ?? '';
	const fallback = body.message ?? `RecordHTML answered ${status}`;
	switch (code) {
		case 'invalid_api_key':
			return {
				message: 'The API key was not accepted',
				description: `Create a key at ${SITE_URL}/settings/api and paste it into the RecordHTML credential.`,
			};
		case 'account_disabled':
			return {
				message: 'This RecordHTML account is disabled',
				description: `Contact RecordHTML at ${SITE_URL}/contact.`,
			};
		case 'insufficient_credits':
			return {
				message: body.credits
					? `Not enough credits: this recording needs ${body.credits.needed} and the account has ${body.credits.balance}`
					: 'Not enough credits for this recording',
				description: `Add credits or change your plan at ${SITE_URL}/billing, then run the workflow again.`,
			};
		case 'invalid_job':
		case 'bad_request':
		case 'invalid_webhook_url':
			return {
				message: issueList(body) || fallback,
				description: 'Change the fields named above and run the node again.',
			};
		case 'limit_exceeded':
			return {
				message: `Beyond the limits of this account${issueList(body) ? `: ${issueList(body)}` : ''}`,
				description: `Shorten or shrink the recording, or see the plans at ${SITE_URL}/pricing.`,
			};
		case 'exceeds_capacity':
			return {
				message: `Too large to record${body.reasons?.length ? `: ${body.reasons.join('; ')}` : ''}`,
				description: 'Lower the size, frame rate or duration.',
			};
		case 'too_many_active_jobs':
			return {
				message: 'Too many recordings are in progress for this account',
				description: `Wait for one to finish (turn on 'Wait for Completion'), or see the plans at ${SITE_URL}/pricing for more recordings at a time.`,
			};
		case 'daily_limit':
			return { message: fallback, description: 'The count resets over 24 hours.' };
		case 'rate_limited':
			return {
				message: 'Too many requests to RecordHTML',
				description: 'Wait a minute and run the node again.',
			};
		case 'not_found':
			return {
				message: 'No such recording in this account',
				description:
					"Check the 'Recording' field: it takes the ID of a recording made with this account.",
			};
		case 'not_ready':
			return {
				message: 'The video is not available',
				description:
					"The recording is not ready yet, or its video was deleted or expired. Use 'Get' to see its status.",
			};
		case 'idempotency_conflict':
			return {
				message: "The 'Idempotency Key' was already used for a different recording",
				description:
					'Use a key that is unique to each recording, for example the execution ID and the item index.',
			};
		case 'uploads_disabled':
		case 'upload_failed':
			return {
				message: 'The HTML could not be published for recording',
				description: 'Try again in a moment, or record a URL instead.',
			};
		case 'too_many_webhooks':
			return {
				message: 'This account has the most webhooks it can have',
				description: `Remove unused ones under Webhooks at ${SITE_URL}/settings/api.`,
			};
		default:
			return {
				message: fallback,
				description:
					status >= 500
						? 'The recording service did not answer as expected. Try again in a moment.'
						: '',
			};
	}
}

/** `x-signature` is `sha256=` and the hex HMAC-SHA256 of `${x-timestamp}.${raw body}`, keyed with the webhook's secret. */
export function verifySignature(
	secret: string,
	timestamp: string | undefined,
	signature: string | undefined,
	rawBody: Buffer | string,
	now = Date.now(),
	toleranceSec = 300,
): boolean {
	if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
	if (Math.abs(now / 1000 - Number(timestamp)) > toleranceSec) return false;
	const expected = Buffer.from(
		`sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex')}`,
	);
	const received = Buffer.from(signature);
	return expected.length === received.length && timingSafeEqual(expected, received);
}

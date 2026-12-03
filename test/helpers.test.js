'use strict';

const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { test } = require('node:test');
const {
	describeApiError,
	recordingRequest,
	simplifyRecording,
	verifySignature,
	videoFileName,
} = require('../dist/nodes/RecordHtml/helpers.js');

const base = {
	source: 'url',
	url: 'https://example.com/ad/',
	width: 300,
	height: 250,
	durationSec: 8,
	format: 'mp4',
};

test('a request carries only the fields that were set', () => {
	assert.deepEqual(recordingRequest({ ...base, options: {} }), {
		url: 'https://example.com/ad/',
		width: 300,
		height: 250,
		durationSec: 8,
		format: 'mp4',
	});
});

test('options map onto the API request, with false and zero kept', () => {
	const request = recordingRequest({
		...base,
		source: 'html',
		url: undefined,
		html: '<h1>Hi</h1>',
		format: 'gif',
		options: {
			fps: '12',
			loop: false,
			startDelayMs: 0,
			sync: 'markers',
			crop: { value: { x: 0, y: 10, width: 200, height: 100 } },
			outputSize: { value: { width: 400, height: 200 } },
			clicks: {
				click: [
					{ text: 'Play', selector: '', afterMs: 0 },
					{ text: '', selector: '#go', afterMs: 500 },
				],
			},
			extraFields: '{ "player": "broadsign", "fps": "15" }',
		},
	});
	assert.deepEqual(request, {
		html: '<h1>Hi</h1>',
		width: 300,
		height: 250,
		durationSec: 8,
		format: 'gif',
		fps: '15',
		loop: false,
		sync: 'markers',
		startAt: 0,
		crop: { x: 0, y: 10, width: 200, height: 100 },
		outputSize: { width: 400, height: 200 },
		actions: [
			{ type: 'click', text: 'Play' },
			{ type: 'click', selector: '#go', afterMs: 500 },
		],
		player: 'broadsign',
	});
	assert.equal('url' in request, false);
	assert.throws(
		() => recordingRequest({ ...base, options: { extraFields: '{nope' } }),
		SyntaxError,
	);
});

const ready = {
	id: '4c1f0e1e-8f0a-4a52-9d1b-2f5f3c6b9a10',
	status: 'ready',
	progress: 100,
	createdAt: '2026-10-22T09:14:03.120Z',
	finishedAt: '2026-10-22T09:14:41.877Z',
	request: base,
	error: null,
	report: { durationSec: 7.5, bytes: 102584 },
	video: {
		url: 'https://files.example/v.mp4',
		expiresAt: '2026-10-22T10:14:52.004Z',
		bytes: 102584,
		contentType: 'video/mp4',
	},
	renderer: 'cpu',
	credits: 1,
	pageUrl: 'https://recordhtml.com/jobs/4c1f0e1e-8f0a-4a52-9d1b-2f5f3c6b9a10',
};

test('the simplified recording is ten flat fields', () => {
	const simple = simplifyRecording(ready);
	assert.equal(Object.keys(simple).length, 10);
	assert.deepEqual(simple, {
		id: ready.id,
		status: 'ready',
		videoUrl: 'https://files.example/v.mp4',
		videoUrlExpiresAt: '2026-10-22T10:14:52.004Z',
		contentType: 'video/mp4',
		fileSizeBytes: 102584,
		durationSec: 7.5,
		credits: 1,
		pageUrl: ready.pageUrl,
		error: null,
	});
	const failed = {
		...ready,
		status: 'failed',
		video: null,
		report: null,
		error: { kind: 'creative', code: 'load_timeout', message: 'the page did not load' },
	};
	assert.deepEqual(
		{ ...simplifyRecording(failed) },
		{
			...simple,
			status: 'failed',
			videoUrl: null,
			videoUrlExpiresAt: null,
			contentType: null,
			fileSizeBytes: null,
			durationSec: 8,
			error: 'the page did not load',
		},
	);
});

test('the file name follows the file type, then the requested format', () => {
	assert.equal(videoFileName(ready), 'recording-4c1f0e1e.mp4');
	assert.equal(
		videoFileName({ ...ready, video: { ...ready.video, contentType: 'video/quicktime' } }),
		'recording-4c1f0e1e.mov',
	);
	assert.equal(
		videoFileName({
			...ready,
			video: { ...ready.video, contentType: null },
			request: { ...base, format: 'gif' },
		}),
		'recording-4c1f0e1e.gif',
	);
});

test('API answers become a message and a next step', () => {
	assert.deepEqual(
		describeApiError(400, {
			error: 'invalid_job',
			issues: [
				{ path: 'width', message: 'must be an even number' },
				{ path: '', message: 'send either url or html' },
			],
		}).message,
		'width: must be an even number; send either url or html',
	);
	const credits = describeApiError(402, {
		error: 'insufficient_credits',
		credits: { needed: 3, balance: 1 },
	});
	assert.match(credits.message, /needs 3 and the account has 1/);
	assert.match(credits.description, /recordhtml\.com\/billing/);
	assert.match(
		describeApiError(403, {
			error: 'limit_exceeded',
			issues: [{ path: 'durationSec', message: 'at most 60' }],
		}).message,
		/durationSec: at most 60/,
	);
	assert.match(
		describeApiError(422, { error: 'exceeds_capacity', reasons: ['needs 9 GB of memory'] }).message,
		/needs 9 GB of memory/,
	);
	assert.equal(describeApiError(503, {}).message, 'RecordHTML answered 503');
	assert.equal(
		describeApiError(418, { error: 'teapot', message: 'short and stout' }).message,
		'short and stout',
	);
	// n8n's guideline: say what happened without these words
	for (const code of [
		'invalid_api_key',
		'insufficient_credits',
		'invalid_job',
		'limit_exceeded',
		'too_many_active_jobs',
		'not_found',
		'not_ready',
		'idempotency_conflict',
		'too_many_webhooks',
		'rate_limited',
	]) {
		const { message, description } = describeApiError(400, { error: code });
		assert.doesNotMatch(`${message} ${description}`, /\b(error|problem|failure|mistake)\b/i, code);
		assert.ok(description, code);
	}
});

test('a webhook is trusted only with a fresh, matching signature', () => {
	const secret = 'whsec_test';
	const body = Buffer.from('{"event":"job.ready"}');
	const now = Date.parse('2026-12-01T12:00:00Z');
	const timestamp = String(now / 1000);
	const signature = `sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')}`;
	assert.equal(verifySignature(secret, timestamp, signature, body, now), true);
	assert.equal(verifySignature(secret, timestamp, signature, body.toString('utf8'), now), true);
	assert.equal(verifySignature('whsec_other', timestamp, signature, body, now), false);
	assert.equal(
		verifySignature(secret, timestamp, signature, Buffer.from('{"event":"job.failed"}'), now),
		false,
	);
	assert.equal(verifySignature(secret, timestamp, signature, body, now + 301_000), false);
	assert.equal(verifySignature(secret, undefined, signature, body, now), false);
	assert.equal(verifySignature(secret, timestamp, undefined, body, now), false);
	assert.equal(verifySignature(secret, 'soon', signature, body, now), false);
});

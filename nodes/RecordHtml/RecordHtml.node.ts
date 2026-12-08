import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	apiCall,
	assertReady,
	downloadVideo,
	startRecording,
	waitForRecording,
} from './GenericFunctions';
import { recordingRequest, simplifyRecording, type Recording } from './helpers';
import { recordingFields, recordingOperations } from './RecordingDescription';

const GET_WAIT_MS = 600_000;
const PAGE_SIZE = 100;

/** The fields of Create and Estimate, as the request the API takes. */
function requestOf(context: IExecuteFunctions, i: number): IDataObject {
	const source = context.getNodeParameter('source', i) as string;
	try {
		return recordingRequest({
			source,
			url: source === 'url' ? (context.getNodeParameter('url', i) as string) : undefined,
			html: source === 'html' ? (context.getNodeParameter('html', i) as string) : undefined,
			width: context.getNodeParameter('width', i) as number,
			height: context.getNodeParameter('height', i) as number,
			durationSec: context.getNodeParameter('durationSec', i) as number,
			format: context.getNodeParameter('format', i) as string,
			options: context.getNodeParameter('options', i, {}) as IDataObject,
		});
	} catch (error) {
		throw new NodeOperationError(
			context.getNode(),
			"'Extra Request Fields (JSON)' is not valid JSON",
			{
				description: (error as Error).message,
				itemIndex: i,
			},
		);
	}
}

export class RecordHtml implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'RecordHTML',
		name: 'recordHtml',
		icon: { light: 'file:recordhtml.svg', dark: 'file:recordhtml.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Record web pages and HTML as MP4, WebM, MOV or GIF video',
		defaults: {
			name: 'RecordHTML',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'recordHtmlApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Recording', value: 'recording' },
				],
				default: 'recording',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get',
						value: 'get',
						action: 'Get account',
						description: 'Retrieve the credits left, the plan and the limits of the account',
					},
				],
				default: 'get',
			},
			...recordingOperations,
			...recordingFields,
		],
	};

	methods = {
		listSearch: {
			/** The account's recordings, newest first, a page at a time. */
			async searchRecordings(
				this: ILoadOptionsFunctions,
				_filter?: string,
				paginationToken?: string,
			): Promise<INodeListSearchResult> {
				const page = (await apiCall.call(this, 'GET', '/jobs', {
					qs: { limit: 50, ...(paginationToken ? { cursor: paginationToken } : {}) },
				})) as { items: Recording[]; nextCursor: string | null };
				return {
					results: page.items.map((recording) => {
						const { width, height, format } = recording.request;
						const when = recording.createdAt.slice(0, 16).replace('T', ' ');
						return {
							name: `${when} · ${width}×${height} ${format ?? 'mp4'} · ${recording.status}`,
							value: recording.id,
							url: recording.pageUrl,
						};
					}),
					paginationToken: page.nextCursor ?? undefined,
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		const failed = (error: unknown, i: number): void => {
			if (!this.continueOnFail()) throw error;
			returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
		};
		const output = (recording: Recording, i: number): IDataObject =>
			this.getNodeParameter('simplify', i, true) ? simplifyRecording(recording) : recording;

		if (resource === 'recording' && operation === 'create') {
			// Start every recording first: they record side by side on RecordHTML while this node waits.
			const started: Array<{ i: number; recording: Recording; deadline: number }> = [];
			for (let i = 0; i < items.length; i++) {
				try {
					const runOptions = this.getNodeParameter('runOptions', i, {}) as IDataObject;
					// unset: 10 minutes, or twice the video plus 5 minutes for a long one (it records in real time, then encodes)
					const durationSec = Number(this.getNodeParameter('durationSec', i, 0));
					const deadline = Date.now() + Number(runOptions.maxWaitSec ?? Math.max(600, durationSec * 2 + 300)) * 1000;
					const recording = await startRecording.call(this, requestOf(this, i), {
						idempotencyKey: (runOptions.idempotencyKey as string | undefined) || undefined,
						deadline,
						itemIndex: i,
					});
					started.push({ i, recording, deadline });
				} catch (error) {
					failed(error, i);
				}
			}
			for (const { i, recording, deadline } of started) {
				try {
					if (!this.getNodeParameter('wait', i, true)) {
						returnData.push({ json: output(recording, i), pairedItem: { item: i } });
						continue;
					}
					const done = await waitForRecording.call(this, recording.id, { deadline, itemIndex: i });
					assertReady.call(this, done, i);
					const item: INodeExecutionData = { json: output(done, i), pairedItem: { item: i } };
					if (this.getNodeParameter('download', i, false)) {
						const field = this.getNodeParameter('binaryPropertyName', i, 'data') as string;
						item.binary = { [field]: await downloadVideo.call(this, done, i) };
					}
					returnData.push(item);
				} catch (error) {
					failed(error, i);
				}
			}
			return [returnData];
		}

		for (let i = 0; i < items.length; i++) {
			try {
				if (resource === 'account') {
					returnData.push({
						json: await apiCall.call(this, 'GET', '/me', { itemIndex: i }),
						pairedItem: { item: i },
					});
				} else if (operation === 'estimate') {
					const estimate = await apiCall.call(this, 'POST', '/jobs/estimate', {
						body: requestOf(this, i),
						itemIndex: i,
					});
					returnData.push({ json: estimate, pairedItem: { item: i } });
				} else if (operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
					const limit = returnAll ? Infinity : (this.getNodeParameter('limit', i, 50) as number);
					const filters = this.getNodeParameter('filters', i, {}) as { status?: string[] };
					const status = filters.status?.length ? filters.status.join(',') : undefined;
					let cursor: string | null = null;
					let count = 0;
					do {
						const page = (await apiCall.call(this, 'GET', '/jobs', {
							qs: {
								limit: Math.min(PAGE_SIZE, limit - count),
								...(status ? { status } : {}),
								...(cursor ? { cursor } : {}),
							},
							itemIndex: i,
						})) as { items: Recording[]; nextCursor: string | null };
						for (const recording of page.items)
							returnData.push({ json: output(recording, i), pairedItem: { item: i } });
						count += page.items.length;
						cursor = page.nextCursor;
					} while (cursor && count < limit);
				} else {
					const id = this.getNodeParameter('recordingId', i, '', { extractValue: true }) as string;
					if (operation === 'get') {
						let recording = (await apiCall.call(this, 'GET', `/jobs/${id}`, {
							itemIndex: i,
						})) as Recording;
						const options = this.getNodeParameter('options', i, {}) as IDataObject;
						if (options.wait) {
							recording = await waitForRecording.call(this, id, {
								deadline: Date.now() + GET_WAIT_MS,
								itemIndex: i,
							});
						}
						returnData.push({ json: output(recording, i), pairedItem: { item: i } });
					} else if (operation === 'download') {
						const recording = (await apiCall.call(this, 'GET', `/jobs/${id}`, {
							itemIndex: i,
						})) as Recording;
						const field = this.getNodeParameter('binaryPropertyName', i, 'data') as string;
						returnData.push({
							json: output(recording, i),
							binary: { [field]: await downloadVideo.call(this, recording, i) },
							pairedItem: { item: i },
						});
					} else if (operation === 'delete') {
						await apiCall.call(this, 'DELETE', `/jobs/${id}`, { itemIndex: i });
						returnData.push({ json: { deleted: true }, pairedItem: { item: i } });
					} else {
						throw new NodeOperationError(
							this.getNode(),
							`The operation "${operation}" is not supported`,
							{ itemIndex: i },
						);
					}
				}
			} catch (error) {
				failed(error, i);
			}
		}
		return [returnData];
	}
}

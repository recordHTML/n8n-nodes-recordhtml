import type {
	IDataObject,
	IHookFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { apiError, apiRequest, downloadVideo } from './GenericFunctions';
import { simplifyRecording, verifySignature, type Recording } from './helpers';

const sameEvents = (a: unknown, b: unknown) =>
	Array.isArray(a) && Array.isArray(b) && [...a].sort().join() === [...b].sort().join();

export class RecordHtmlTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'RecordHTML Trigger',
		name: 'recordHtmlTrigger',
		icon: { light: 'file:recordhtml.svg', dark: 'file:recordhtml.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when a RecordHTML recording is ready or did not finish',
		defaults: {
			name: 'RecordHTML Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'recordHtmlApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: [
					{
						name: 'Recording Failed',
						value: 'job.failed',
						description: 'A recording did not finish; its credits were returned',
					},
					{
						name: 'Recording Ready',
						value: 'job.ready',
						description: 'The video of a recording is stored and can be downloaded',
					},
				],
				default: ['job.ready'],
				description:
					'Which recordings of the account start the workflow, whether they were made in n8n, the web app, the API or an AI assistant',
			},
			{
				displayName: 'Download Video',
				name: 'download',
				type: 'boolean',
				default: false,
				description:
					'Whether to add the video file of a ready recording to the output, for nodes that upload or send files',
			},
			{
				displayName: 'Put Output File in Field',
				name: 'binaryPropertyName',
				type: 'string',
				required: true,
				displayOptions: { show: { download: [true] } },
				default: 'data',
				placeholder: 'e.g. data',
				hint: 'The name of the output binary field to put the video in',
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (!data.webhookId) return false;
				const response = await apiRequest.call(
					this,
					'GET',
					`/webhooks/${data.webhookId as string}`,
				);
				if (response.status === 404) {
					delete data.webhookId;
					delete data.webhookSecret;
					return false;
				}
				if (response.status >= 400) throw apiError.call(this, response);
				// the address or the events changed since it was registered: register anew
				const upToDate =
					response.body.url === this.getNodeWebhookUrl('default') &&
					sameEvents(response.body.events, this.getNodeParameter('events'));
				if (!upToDate)
					await apiRequest.call(this, 'DELETE', `/webhooks/${data.webhookId as string}`);
				return upToDate && !!data.webhookSecret;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const response = await apiRequest.call(this, 'POST', '/webhooks', {
					body: {
						url: this.getNodeWebhookUrl('default'),
						events: this.getNodeParameter('events') as string[],
					},
				});
				if (response.status === 400 && response.body.error === 'invalid_webhook_url') {
					const error = apiError.call(this, response);
					error.message = `RecordHTML cannot call this n8n instance: ${error.message}`;
					error.description =
						'RecordHTML calls the webhook address of this node from the internet, so it has to be public and use https. On a local n8n, set N8N_WEBHOOK_URL (WEBHOOK_URL before n8n 3) to a public address such as a tunnel, or use the RecordHTML node with Wait for Completion instead.';
					throw error;
				}
				if (response.status >= 400) throw apiError.call(this, response);
				const data = this.getWorkflowStaticData('node');
				data.webhookId = response.body.id;
				data.webhookSecret = response.body.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.webhookId) {
					const response = await apiRequest.call(
						this,
						'DELETE',
						`/webhooks/${data.webhookId as string}`,
					);
					// already gone is fine
					if (response.status >= 400 && response.status !== 404) return false;
				}
				delete data.webhookId;
				delete data.webhookSecret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		const headers = this.getHeaderData();
		const secret = this.getWorkflowStaticData('node').webhookSecret as string | undefined;
		const rawBody = (request as unknown as { rawBody?: Buffer | string }).rawBody;
		const signed =
			!!secret &&
			!!rawBody &&
			verifySignature(
				secret,
				headers['x-timestamp'] as string | undefined,
				headers['x-signature'] as string | undefined,
				rawBody,
			);
		if (!signed) {
			this.getResponseObject().status(401).json({ error: 'invalid_signature' });
			return { noWebhookResponse: true };
		}

		const body = this.getBodyData() as { event?: string; job?: Recording };
		const events = this.getNodeParameter('events') as string[];
		if (!body.job || !body.event || !events.includes(body.event))
			return { webhookResponse: { received: true } };

		const recording = body.job;
		const json: IDataObject = {
			event: body.event,
			...(this.getNodeParameter('simplify', true) ? simplifyRecording(recording) : recording),
		};
		const item: INodeExecutionData = { json };
		if (this.getNodeParameter('download', false) && recording.status === 'ready') {
			const field = this.getNodeParameter('binaryPropertyName', 'data') as string;
			item.binary = { [field]: await downloadVideo.call(this, recording) };
		}
		return { workflowData: [[item]] };
	}
}

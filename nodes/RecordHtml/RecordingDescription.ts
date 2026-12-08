import type { INodeProperties } from 'n8n-workflow';

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

export const recordingOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['recording'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create recording',
				description: 'Record a web page or your own HTML as a video or GIF',
			},
			{
				name: 'Delete',
				value: 'delete',
				action: 'Delete recording',
				description: 'Delete the stored video of a recording permanently',
			},
			{
				name: 'Download',
				value: 'download',
				action: 'Download recording',
				description: 'Fetch the finished video file of a recording',
			},
			{
				name: 'Estimate',
				value: 'estimate',
				action: 'Estimate recording',
				description: 'Check a recording and what it would cost in credits, without recording',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get recording',
				description: 'Retrieve a recording, with a fresh link to its video',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many recordings',
				description: 'Retrieve a list of recordings',
			},
		],
		default: 'create',
	},
];

const forRequest = { show: { resource: ['recording'], operation: ['create', 'estimate'] } };
const forCreate = { show: { resource: ['recording'], operation: ['create'] } };

/** What to record: shared by Create and Estimate. */
const requestFields: INodeProperties[] = [
	{
		displayName: 'Source',
		name: 'source',
		type: 'options',
		noDataExpression: true,
		displayOptions: forRequest,
		options: [
			{
				name: 'Web Page',
				value: 'url',
				description: 'Record a page that is public on the internet',
			},
			{
				name: 'HTML',
				value: 'html',
				description:
					'Record HTML from this workflow, for example written by an AI or a template node',
			},
		],
		default: 'url',
	},
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		required: true,
		displayOptions: { show: { ...forRequest.show, source: ['url'] } },
		default: '',
		placeholder: 'e.g. https://example.com/banner/',
		description:
			'The page to record. It is opened from the internet, so localhost and private networks cannot be reached.',
	},
	{
		displayName: 'HTML',
		name: 'html',
		type: 'string',
		typeOptions: { rows: 8 },
		required: true,
		displayOptions: { show: { ...forRequest.show, source: ['html'] } },
		default: '',
		placeholder: 'e.g. <!doctype html><html>…</html>',
		description:
			'One complete page, up to 2 MB, with its CSS and JavaScript inline. Load images, fonts and video from public URLs.',
	},
	{
		displayName: 'Width',
		name: 'width',
		type: 'number',
		typeOptions: { minValue: 16, maxValue: 7680 },
		required: true,
		displayOptions: forRequest,
		default: 1280,
		description: 'Width of the browser window in pixels, an even number',
	},
	{
		displayName: 'Height',
		name: 'height',
		type: 'number',
		typeOptions: { minValue: 16, maxValue: 7680 },
		required: true,
		displayOptions: forRequest,
		default: 720,
		description: 'Height of the browser window in pixels, an even number',
	},
	{
		displayName: 'Duration (Seconds)',
		name: 'durationSec',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 600, numberPrecision: 2 },
		required: true,
		displayOptions: forRequest,
		default: 10,
		description:
			'How long to record. A page that calls trim_end() ends its video earlier, so this is then the longest it can be.',
	},
	{
		displayName: 'Format',
		name: 'format',
		type: 'options',
		displayOptions: forRequest,
		options: [
			{ name: 'GIF', value: 'gif', description: 'Animated GIF, without sound' },
			{ name: 'MOV', value: 'mov', description: 'ProRes, for video editors' },
			{ name: 'MP4', value: 'mp4', description: 'H.264, plays everywhere' },
			{ name: 'WebM', value: 'webm', description: 'VP9, can be transparent' },
		],
		default: 'mp4',
	},
];

const waitFields: INodeProperties[] = [
	{
		displayName: 'Wait for Completion',
		name: 'wait',
		type: 'boolean',
		displayOptions: forCreate,
		default: true,
		description:
			'Whether to wait until the video is ready before the workflow continues. Turn off to continue right away and pick the result up with a RecordHTML Trigger node.',
	},
	{
		displayName: 'Download Video',
		name: 'download',
		type: 'boolean',
		displayOptions: { show: { ...forCreate.show, wait: [true] } },
		default: false,
		description:
			'Whether to add the finished video file to the output, for nodes that upload or send files',
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		displayOptions: { show: { ...forCreate.show, wait: [true], download: [true] } },
		default: 'data',
		placeholder: 'e.g. data',
		hint: 'The name of the output binary field to put the video in',
	},
];

const requestOptions: INodeProperties = {
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add option',
	displayOptions: forRequest,
	default: {},
	options: [
		{
			displayName: 'Background Color',
			name: 'background',
			type: 'color',
			default: '#000000',
			description:
				"The color around the picture when 'Output Size' has another shape and 'Fit' is Contain",
		},
		{
			displayName: 'Bitrate (Mbps)',
			name: 'bitrateMbps',
			type: 'number',
			typeOptions: { minValue: 1, maxValue: 100, numberPrecision: 1 },
			default: 8,
			description: "A target bitrate for MP4 and WebM, instead of 'Quality (CRF)'",
		},
		{
			displayName: 'Bitrate Mode',
			name: 'bitrateMode',
			type: 'options',
			options: [
				{
					name: 'Constant',
					value: 'cbr',
					description: 'The same rate throughout, as some ad and signage networks require',
				},
				{ name: 'Variable', value: 'vbr', description: 'More bits where the picture needs them' },
			],
			default: 'vbr',
			description: "How 'Bitrate (Mbps)' is applied",
		},
		{
			displayName: 'Clicks Before Recording',
			name: 'clicks',
			type: 'fixedCollection',
			typeOptions: { multipleValues: true },
			placeholder: 'Add click',
			default: {},
			description:
				'Clicks to make on the page, in order, for pages that wait for a Play button. The video starts at the first click.',
			options: [
				{
					displayName: 'Click',
					name: 'click',
					values: [
						{
							displayName: 'Text',
							name: 'text',
							type: 'string',
							default: '',
							placeholder: 'e.g. Play',
							description: 'The visible text or label of the element to click',
						},
						{
							displayName: 'CSS Selector',
							name: 'selector',
							type: 'string',
							default: '',
							placeholder: 'e.g. #start',
							description:
								"A CSS selector of the element to click, instead of or tried before 'Text'",
						},
						{
							displayName: 'Wait Before (Milliseconds)',
							name: 'afterMs',
							type: 'number',
							typeOptions: { minValue: 0, maxValue: 60000 },
							default: 0,
							description:
								'How long to wait after the page has loaded, or after the previous click',
						},
					],
				},
			],
		},
		{
			displayName: 'Crop',
			name: 'crop',
			type: 'fixedCollection',
			placeholder: 'Add crop',
			default: {},
			description: 'Keep only a rectangle of the browser window, in pixels (even numbers)',
			options: [
				{
					displayName: 'Rectangle',
					name: 'value',
					values: [
						{
							displayName: 'Left',
							name: 'x',
							type: 'number',
							typeOptions: { minValue: 0 },
							default: 0,
						},
						{
							displayName: 'Top',
							name: 'y',
							type: 'number',
							typeOptions: { minValue: 0 },
							default: 0,
						},
						{
							displayName: 'Width',
							name: 'width',
							type: 'number',
							typeOptions: { minValue: 16 },
							default: 300,
						},
						{
							displayName: 'Height',
							name: 'height',
							type: 'number',
							typeOptions: { minValue: 16 },
							default: 250,
						},
					],
				},
			],
		},
		{
			displayName: 'Extra Request Fields (JSON)',
			name: 'extraFields',
			type: 'json',
			default: '{}',
			description:
				'Any other field of the RecordHTML API request, merged over the fields above. See https://recordhtml.com/docs/api#request.',
		},
		{
			displayName: 'Fit',
			name: 'fit',
			type: 'options',
			options: [
				{
					name: 'Contain',
					value: 'contain',
					description: 'Show everything, with the background color around it',
				},
				{ name: 'Cover', value: 'cover', description: 'Fill the frame and cut what does not fit' },
				{ name: 'Fill', value: 'fill', description: 'Stretch to the frame' },
			],
			default: 'contain',
			description: "How the picture is placed when 'Output Size' has another shape",
		},
		{
			displayName: 'Frame Rate',
			name: 'fps',
			type: 'options',
			options: [
				{ name: '10 (GIF Only)', value: '10' },
				{ name: '12 (GIF Only)', value: '12' },
				{ name: '15', value: '15' },
				{ name: '20 (GIF Only)', value: '20' },
				{ name: '23.976', value: '23.976' },
				{ name: '24', value: '24' },
				{ name: '25', value: '25' },
				{ name: '29.97', value: '29.97' },
				{ name: '30', value: '30' },
				{ name: '59.94', value: '59.94' },
				{ name: '60', value: '60' },
			],
			default: '30',
			description: 'Frames per second. A GIF takes whole numbers up to 30.',
		},
		{
			displayName: 'Loop',
			name: 'loop',
			type: 'boolean',
			default: true,
			description: 'Whether a GIF plays again and again (GIF only)',
		},
		{
			displayName: 'Marker Wait (Seconds)',
			name: 'markerWaitSec',
			type: 'number',
			typeOptions: { minValue: 0, maxValue: 60 },
			default: 10,
			description: 'How long to wait after the page has loaded for it to call trim_start()',
		},
		{
			displayName: 'Max File Size (MB)',
			name: 'maxSizeMb',
			type: 'number',
			typeOptions: { minValue: 0.05, numberPrecision: 2 },
			default: 10,
			description:
				'Keep the file under this size by lowering the quality as needed, never the size or the length. Not for MOV.',
		},
		{
			displayName: 'Output Size',
			name: 'outputSize',
			type: 'fixedCollection',
			placeholder: 'Add output size',
			default: {},
			description:
				'Scale the video to another size than the browser window, in pixels (even numbers)',
			options: [
				{
					displayName: 'Size',
					name: 'value',
					values: [
						{
							displayName: 'Width',
							name: 'width',
							type: 'number',
							typeOptions: { minValue: 16 },
							default: 1280,
						},
						{
							displayName: 'Height',
							name: 'height',
							type: 'number',
							typeOptions: { minValue: 16 },
							default: 720,
						},
					],
				},
			],
		},
		{
			displayName: 'Pixel Format',
			name: 'pixelFormat',
			type: 'options',
			options: [
				{ name: 'YUV 4:2:0', value: 'yuv420p', description: 'Plays everywhere' },
				{ name: 'YUV 4:2:2', value: 'yuv422p' },
				{ name: 'YUV 4:4:4', value: 'yuv444p', description: 'Full color detail, for editing' },
			],
			default: 'yuv420p',
			description: 'How much color detail the video keeps',
		},
		{
			displayName: 'Quality (CRF)',
			name: 'crf',
			type: 'number',
			typeOptions: { minValue: 10, maxValue: 35 },
			default: 18,
			description: 'Constant quality for MP4 and WebM: lower is better and larger',
		},
		{
			displayName: 'Record Audio',
			name: 'audio',
			type: 'boolean',
			default: true,
			description: 'Whether to record the sound the page plays (MP4, WebM and MOV)',
		},
		{
			displayName: 'Renderer',
			name: 'renderer',
			type: 'options',
			options: [
				{
					name: 'Automatic',
					value: 'auto',
					description: 'Moves heavy pages to the GPU when needed',
				},
				{ name: 'CPU', value: 'cpu' },
				{
					name: 'GPU',
					value: 'gpu',
					description: 'For large blurs, video and WebGL at large sizes',
				},
			],
			default: 'auto',
			description: 'What draws the page',
		},
		{
			displayName: 'Start Delay (Milliseconds)',
			name: 'startDelayMs',
			type: 'number',
			typeOptions: { minValue: 0, maxValue: 120000 },
			default: 0,
			description: 'Skip this much of the page before the video starts',
		},
		{
			displayName: 'Start Recording',
			name: 'sync',
			type: 'options',
			options: [
				{
					name: 'At the Marker',
					value: 'markers',
					description:
						'When the page calls trim_start(); the recording stops with a message if it never does',
				},
				{
					name: 'Automatically',
					value: 'auto',
					description: 'When the page calls trim_start(), or when it has loaded if it does not',
				},
				{
					name: 'When the Page Has Loaded',
					value: 'load',
					description: 'At the load event, ignoring markers',
				},
			],
			default: 'auto',
			description: 'Where the video begins',
		},
		{
			displayName: 'Transparent Background',
			name: 'transparent',
			type: 'boolean',
			default: true,
			description:
				'Whether to keep the transparency of the page as an alpha channel (WebM, MOV and GIF)',
		},
	],
};

const createOptions: INodeProperties = {
	displayName: 'Run Options',
	name: 'runOptions',
	type: 'collection',
	placeholder: 'Add option',
	displayOptions: forCreate,
	default: {},
	options: [
		{
			displayName: 'Idempotency Key',
			name: 'idempotencyKey',
			type: 'string',
			default: '',
			placeholder: 'e.g. order-1042',
			description:
				'A text that is unique to this recording, such as an order number or the execution ID with the item index. Running the node again with the same key returns the recording it made instead of recording and charging again.',
		},
		{
			displayName: 'Max Wait Time (Seconds)',
			name: 'maxWaitSec',
			type: 'number',
			typeOptions: { minValue: 10, maxValue: 3600 },
			default: 600,
			description:
				"How long 'Wait for Completion' waits for one recording, the wait for a free slot included, before the item stops with a message. The recording itself keeps going. Unset, it waits 10 minutes, or twice the duration plus 5 minutes for a recording longer than 2.5 minutes.",
		},
	],
};

const recordingLocator: INodeProperties = {
	displayName: 'Recording',
	name: 'recordingId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	displayOptions: { show: { resource: ['recording'], operation: ['get', 'delete', 'download'] } },
	description: 'The recording to work with',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'searchRecordings', searchable: false },
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. 4c1f0e1e-8f0a-4a52-9d1b-2f5f3c6b9a10',
			validation: [
				{
					type: 'regex',
					properties: { regex: `^${UUID}$`, errorMessage: 'Not a valid recording ID' },
				},
			],
		},
		{
			displayName: 'By URL',
			name: 'url',
			type: 'string',
			placeholder: 'e.g. https://recordhtml.com/jobs/4c1f0e1e-8f0a-4a52-9d1b-2f5f3c6b9a10',
			extractValue: { type: 'regex', regex: `/jobs/(${UUID})` },
			validation: [
				{
					type: 'regex',
					properties: {
						regex: `/jobs/${UUID}`,
						errorMessage: "Not the address of a recording's page",
					},
				},
			],
		},
	],
};

const getFields: INodeProperties[] = [
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		displayOptions: { show: { resource: ['recording'], operation: ['get'] } },
		default: {},
		options: [
			{
				displayName: 'Wait for Completion',
				name: 'wait',
				type: 'boolean',
				default: false,
				description:
					'Whether to wait until a recording that is still in progress has finished, for up to 10 minutes',
			},
		],
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		displayOptions: { show: { resource: ['recording'], operation: ['download'] } },
		default: 'data',
		placeholder: 'e.g. data',
		hint: 'The name of the output binary field to put the video in',
	},
];

const listFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		displayOptions: { show: { resource: ['recording'], operation: ['getAll'] } },
		default: false,
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		displayOptions: {
			show: { resource: ['recording'], operation: ['getAll'], returnAll: [false] },
		},
		default: 50,
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add filter',
		displayOptions: { show: { resource: ['recording'], operation: ['getAll'] } },
		default: {},
		options: [
			{
				displayName: 'Status',
				name: 'status',
				type: 'multiOptions',
				options: [
					{ name: 'Deleted', value: 'deleted' },
					{ name: 'Expired', value: 'expired' },
					{ name: 'Failed', value: 'failed' },
					{ name: 'Queued', value: 'queued' },
					{ name: 'Ready', value: 'ready' },
					{ name: 'Running', value: 'running' },
					{ name: 'Storing', value: 'storing' },
				],
				default: ['ready'],
				description:
					'Only recordings in one of these states. Without it, everything but deleted recordings.',
			},
		],
	},
];

const simplify: INodeProperties = {
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	displayOptions: {
		show: { resource: ['recording'], operation: ['create', 'get', 'getAll', 'download'] },
	},
	default: true,
	description: 'Whether to return a simplified version of the response instead of the raw data',
};

export const recordingFields: INodeProperties[] = [
	...requestFields,
	...waitFields,
	recordingLocator,
	...getFields,
	...listFields,
	requestOptions,
	createOptions,
	simplify,
];

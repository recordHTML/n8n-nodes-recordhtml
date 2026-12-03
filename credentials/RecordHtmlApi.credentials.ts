import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class RecordHtmlApi implements ICredentialType {
	name = 'recordHtmlApi';

	displayName = 'RecordHTML API';

	icon = {
		light: 'file:../nodes/RecordHtml/recordhtml.svg',
		dark: 'file:../nodes/RecordHtml/recordhtml.dark.svg',
	} as const;

	documentationUrl = 'https://recordhtml.com/n8n#connect';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. rh_live_…',
			description:
				'Create a key under API keys in your RecordHTML account settings. It is shown once, so paste it here right away.',
		},
		{
			displayName: 'API URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.recordhtml.com',
			description: 'Leave as it is unless RecordHTML support gave you another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/v1/account',
			method: 'GET',
		},
	};
}

import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow'

export class ModelPopApi implements ICredentialType {
  name = 'modelPopApi'
  displayName = 'ModelPop AI API'
  documentationUrl = 'https://modelpop.dev/docs/guide/authentication.html'

  properties: INodeProperties[] = [
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      description: 'Your ModelPop AI API key (sk-...) from https://modelpop.dev',
    },
    {
      displayName: 'Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://modelpop.dev/v1',
      required: true,
      description: 'ModelPop AI API root URL (default: https://modelpop.dev/v1)',
    },
  ]

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        Authorization: '=Bearer {{$credentials.apiKey}}',
      },
    },
  }

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl}}',
      url: '/models',
      method: 'GET',
    },
  }
}

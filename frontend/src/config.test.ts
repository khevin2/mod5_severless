import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from './config';

const configurationVariables = [
  'VITE_AWS_REGION',
  'VITE_COGNITO_USER_POOL_ID',
  'VITE_COGNITO_CLIENT_ID',
  'VITE_API_BASE_URL',
] as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('readConfig', () => {
  it('rejects missing configuration independently of local .env files', () => {
    for (const name of configurationVariables) vi.stubEnv(name, '');
    expect(() => readConfig()).toThrow('Application configuration is incomplete');
  });

  it('reads explicit deployment configuration', () => {
    vi.stubEnv('VITE_AWS_REGION', 'eu-north-1');
    vi.stubEnv('VITE_COGNITO_USER_POOL_ID', 'eu-north-1_example');
    vi.stubEnv('VITE_COGNITO_CLIENT_ID', 'client-id');
    vi.stubEnv('VITE_API_BASE_URL', 'https://example.execute-api.eu-north-1.amazonaws.com/dev/v1/');

    expect(readConfig()).toEqual({
      region: 'eu-north-1',
      userPoolId: 'eu-north-1_example',
      clientId: 'client-id',
      apiBaseUrl: 'https://example.execute-api.eu-north-1.amazonaws.com/dev/v1',
    });
  });
});

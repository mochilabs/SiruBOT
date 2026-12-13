import { afterEach, describe, expect, it, vi } from 'vitest';
import { TICKET_TRANSCRIPT_BUCKET } from '@sirubot/utils';
import { setConfigForTesting } from '../lib/config.ts';
import { makeTestConfig } from '../lib/config.testing.ts';
import { createDataApiClient } from './dataApiClient.ts';

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

afterEach(() => {
	setConfigForTesting(null);
	vi.unstubAllGlobals();
});

describe('dataApiClient storage route mapping', () => {
	it('TICKET_TRANSCRIPT_BUCKET 업로드를 /v1/storage/transcripts/... 경로로 보낸다', async () => {
		setConfigForTesting(makeTestConfig({ DATA_API_URL: 'http://data-api.local:3002', AUTH_KEY: 'secret-key' }));
		const fetchMock = vi.fn().mockResolvedValue(Response.json({ key: '123/abc.json.gz', url: null }, { status: 201 }));
		vi.stubGlobal('fetch', fetchMock);

		const client = createDataApiClient({ logger });
		const result = await client.uploadObject(TICKET_TRANSCRIPT_BUCKET, '123/abc.json.gz', new Uint8Array([1, 2, 3]), 'application/gzip');

		expect(result).toEqual({ key: '123/abc.json.gz', url: null });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(url).toBe('http://data-api.local:3002/v1/storage/transcripts/123/abc.json.gz');
		expect(init.method).toBe('PUT');
		expect(init.headers).toMatchObject({
			'content-type': 'application/gzip',
			authorization: 'secret-key'
		});
	});
});

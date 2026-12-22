import { beforeEach, describe, expect, it, vi } from 'vitest';

type ConnectOptions = { hostname: string; host?: string; protocol?: string; servername?: string | null };
type ConnectCallback = (error: Error | null, socket: unknown) => void;

const mocks = vi.hoisted(() => ({
	lookup: vi.fn(),
	socketConnect: vi.fn(),
	guard: undefined as undefined | ((options: unknown, callback: unknown) => void)
}));

vi.mock('node:dns/promises', () => ({ lookup: mocks.lookup }));
vi.mock('undici', () => ({
	Agent: class {
		public constructor(options: { connect: (options: unknown, callback: unknown) => void }) {
			mocks.guard = options.connect;
		}
	},
	buildConnector: () => mocks.socketConnect
}));

const { parseHttpUrl, safeFetch } = await import('./safeFetch.ts');

function openSocket(options: ConnectOptions): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const callback: ConnectCallback = (error, socket) => (error ? reject(error) : resolve(socket));
		mocks.guard!(options, callback);
	});
}

beforeEach(() => {
	mocks.lookup.mockReset();
	mocks.socketConnect.mockReset();
	mocks.socketConnect.mockImplementation((_options: ConnectOptions, callback: ConnectCallback) => callback(null, 'socket'));
});

describe('연결 단계 SSRF 가드', () => {
	it('확인한 IP로 직접 연결하고 SNI는 원래 호스트 이름을 써요', async () => {
		mocks.lookup.mockResolvedValue([
			{ address: '2606:4700:4700::1111', family: 6 },
			{ address: '1.1.1.1', family: 4 }
		]);
		await expect(openSocket({ hostname: 'example.com', protocol: 'https:' })).resolves.toBe('socket');
		expect(mocks.socketConnect.mock.calls[0]![0]).toMatchObject({ hostname: '1.1.1.1', servername: 'example.com' });
	});

	it.each(['1.1.1.1', '2606:4700:4700::1111', '[2606:4700:4700::1111]'])('IP 주소 %s 는 SNI로 보내지 않아요', async (hostname) => {
		mocks.lookup.mockResolvedValue([{ address: hostname.replace(/[[\]]/g, ''), family: hostname.includes(':') ? 6 : 4 }]);
		await openSocket({ hostname, protocol: 'https:', servername: null });
		expect(mocks.socketConnect.mock.calls[0]![0].servername ?? null).toBeNull();
	});

	it.each(['127.0.0.1', '::ffff:0:127.0.0.1', '2002:7f00:1::', 'fec0::1'])('DNS 응답에 %s 가 섞여 있으면 연결하지 않아요', async (address) => {
		mocks.lookup.mockResolvedValue([
			{ address: '1.1.1.1', family: 4 },
			{ address, family: address.includes(':') ? 6 : 4 }
		]);
		await expect(openSocket({ hostname: 'rebind.example.com' })).rejects.toThrow('내부 주소는 조회할 수 없어요.');
		expect(mocks.socketConnect).not.toHaveBeenCalled();
	});

	it('리다이렉트로 내부 주소에 연결하려 하면 조회 전에 막아요', async () => {
		await expect(openSocket({ hostname: '169.254.169.254' })).rejects.toThrow('내부 주소는 조회할 수 없어요.');
		expect(mocks.lookup).not.toHaveBeenCalled();
	});

	it('조회에 실패하면 연결하지 않아요', async () => {
		mocks.lookup.mockRejectedValue(new Error('ENOTFOUND'));
		await expect(openSocket({ hostname: 'missing.example.com' })).rejects.toThrow('호스트를 찾지 못했어요.');
	});
});

describe('parseHttpUrl', () => {
	it('http(s) 공인 주소만 받아요', () => {
		expect(parseHttpUrl(' https://example.com/a ').href).toBe('https://example.com/a');
		expect(() => parseHttpUrl('nope')).toThrow('올바른 URL이 아니에요.');
		expect(() => parseHttpUrl('file:///etc/passwd')).toThrow('http/https 주소만 조회할 수 있어요.');
		expect(() => parseHttpUrl('http://0x7f.1/')).toThrow('내부 주소는 조회할 수 없어요.');
	});

	it('내부 주소면 요청을 보내지 않아요', () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		expect(() => safeFetch('http://[2002:7f00:1::]/')).toThrow('내부 주소는 조회할 수 없어요.');
		expect(fetchSpy).not.toHaveBeenCalled();
		fetchSpy.mockRestore();
	});
});

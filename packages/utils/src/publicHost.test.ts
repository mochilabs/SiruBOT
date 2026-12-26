import { describe, expect, it } from 'vitest';
import { assertPublicHost, isInternalHost, isPublicHttpUrl } from './publicHost.ts';

const INTERNAL_HOSTS = {
	'사설·특수 IPv4': [
		'0.0.0.0',
		'10.0.0.1',
		'100.64.0.1',
		'127.0.0.1',
		'169.254.169.254',
		'172.16.0.1',
		'172.31.255.255',
		'192.0.0.1',
		'192.168.0.1',
		'198.18.0.1',
		'224.0.0.1',
		'255.255.255.255'
	],
	'문서용·폐기된 IPv4': ['192.0.2.1', '198.51.100.1', '203.0.113.1', '192.88.99.1'],
	'비정규 IPv4 표기': ['127.1', '0177.0.0.1', '0x7f.0.0.1', '0x7f000001', '2130706433', '127.0.0.01', '1.2.3.256', '8.8.8'],
	'루프백과 미지정 IPv6': ['::1', '::', '[::1]', '0:0:0:0:0:0:0:001', '0000:0000:0000:0000:0000:0000:0000:0001'],
	'사설·링크로컬·멀티캐스트 IPv6': ['fc00::1', 'fd12:3456::1', 'fe80::1', 'fe80::1%eth0', 'fec0::1', 'ff02::1'],
	'IPv4를 품은 IPv6': [
		'::ffff:127.0.0.1',
		'::ffff:7f00:1',
		'0000:0000:0000:0000:0000:ffff:7f00:0001',
		'::ffff:0:127.0.0.1',
		'::ffff:0:8.8.8.8',
		'::127.0.0.1',
		'2002:7f00:1::',
		'2002:808:808::',
		'64:ff9b::7f00:1',
		'0064:ff9b::7f00:1',
		'64:ff9b:1::808:808'
	],
	'문서용·터널·폐기용 IPv6': ['100::1', '2001::1', '2001:0:1::1', '2001:20::1', '2001:db8::1', '3fff::1', '5f00::1'],
	'깨진 IPv6': ['1::2::3', '1:2:3', '2606:4700::12345', ':::', '2606:4700:0:0:0:0:0:0:1', '::1.2.3.999'],
	'내부 이름': ['', 'localhost', 'localhost.', 'api.localhost', 'printer.local', 'metadata.google.internal', 'redis']
};

const PUBLIC_HOSTS = [
	'example.com',
	'example.com.',
	'EXAMPLE.com',
	'1.1.1.1',
	'8.8.8.8',
	'172.32.0.1',
	'100.128.0.1',
	'2606:4700:4700::1111',
	'[2606:4700:4700::1111]',
	'2001:4860:4860::8888',
	'::ffff:8.8.8.8',
	'64:ff9b::808:808',
	'1.example.com',
	'xn--9t4b11yi5a.com'
];

describe('isInternalHost', () => {
	for (const [group, hosts] of Object.entries(INTERNAL_HOSTS)) {
		it.each(hosts)(`${group}: %s 를 막아요`, (host) => {
			expect(isInternalHost(host)).toBe(true);
			expect(() => assertPublicHost(host)).toThrow('내부 주소는 조회할 수 없어요.');
		});
	}

	it.each(PUBLIC_HOSTS)('공인 주소 %s 는 통과해요', (host) => {
		expect(isInternalHost(host)).toBe(false);
	});
});

describe('isPublicHttpUrl', () => {
	it.each(['https://example.com/a', 'http://1.1.1.1/', ' https://[2606:4700:4700::1111]/ '])('%s 를 허용해요', (url) => {
		expect(isPublicHttpUrl(url)).toBe(true);
	});

	it.each([
		'javascript:alert(1)',
		'ftp://example.com/',
		'not a url',
		'http://127.1/',
		'http://[::ffff:0:127.0.0.1]/',
		'http://[2002:7f00:1::]/',
		'http://[fec0::1]/',
		'http://[2001::1]/'
	])('%s 를 거절해요', (url) => {
		expect(isPublicHttpUrl(url)).toBe(false);
	});
});

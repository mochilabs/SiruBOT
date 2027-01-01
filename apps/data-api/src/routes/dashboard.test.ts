import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerDashboard } from './dashboard.ts';

describe('dashboard route security', () => {
	it('보안 헤더를 설정하고 localStorage 대신 sessionStorage를 사용해요', async () => {
		const fastify = Fastify({ logger: false });
		registerDashboard(fastify);

		const res = await fastify.inject({ method: 'GET', url: '/dashboard' });

		expect(res.statusCode).toBe(200);
		expect(res.headers['content-security-policy']).toContain("default-src 'self'");
		expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
		expect(res.headers['x-frame-options']).toBe('DENY');
		expect(res.headers['x-content-type-options']).toBe('nosniff');
		expect(res.headers['cache-control']).toBe('no-store');
		expect(res.body).toContain("sessionStorage.getItem('dataapi_key')");
		expect(res.body).not.toContain('localStorage');

		await fastify.close();
	});
});

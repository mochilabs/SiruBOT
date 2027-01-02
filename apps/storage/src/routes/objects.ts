import type { FastifyInstance, FastifyReply, preHandlerAsyncHookHandler } from 'fastify';
import { ASSET_ALLOWED_MIME_TYPES, ASSET_BUCKET, ASSET_MAX_BYTES, sniffImageMime, TICKET_TRANSCRIPT_BUCKET } from '@sirubot/utils';
import { isEncryptedBytes } from '@sirubot/utils/secretBox';
import { ObjectPathError, ObjectStore, INVALID_OBJECT_PATH_MESSAGE, contentTypeForKey } from '../services/objectStore.ts';

interface ObjectRouteOptions {
	store: ObjectStore;
	guard: preHandlerAsyncHookHandler;
	publicUrl: string;
}

interface UploadContext {
	store: ObjectStore;
	reply: FastifyReply;
	bucket: string;
	key: string;
	bytes: Uint8Array;
}

type ObjectParams = { bucket: string; '*': string };
type StoreCallResult<T> = { ok: true; value: T } | { ok: false; reply: FastifyReply };

const MAX_LIST_KEYS = 1000;
const NOT_FOUND_MESSAGE = '파일을 찾을 수 없어요.';
const PUBLIC_BUCKETS: ReadonlySet<string> = new Set([ASSET_BUCKET]);
const TRANSCRIPT_EXTENSION = '.json.gz';
const TRANSCRIPT_MIME = 'application/gzip';
const TRANSCRIPT_MAX_BYTES = 16 * 1024 * 1024;

async function storeCall<T>(reply: FastifyReply, run: () => Promise<T>): Promise<StoreCallResult<T>> {
	try {
		return { ok: true, value: await run() };
	} catch (error) {
		if (error instanceof ObjectPathError) return { ok: false, reply: reply.code(400).send({ error: INVALID_OBJECT_PATH_MESSAGE }) };
		throw error;
	}
}

function parseMaxKeys(raw: string | undefined): number {
	const parsed = Number.parseInt(raw ?? '', 10);
	return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, MAX_LIST_KEYS) : MAX_LIST_KEYS;
}

function publicObjectUrl(publicUrl: string, bucket: string, key: string): string {
	return `${publicUrl.replace(/\/+$/, '')}/${bucket}/${key}`;
}

function isGzip(bytes: Uint8Array): boolean {
	return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

function formatEtag(etag: string): string {
	return `"${etag}"`;
}

function matchesIfNoneMatch(header: string | string[] | undefined, etag: string): boolean {
	if (!header) return false;
	const rawHeader = Array.isArray(header) ? header.join(',') : header;
	const quoted = formatEtag(etag);
	return rawHeader.split(',').some((raw) => {
		const token = raw.trim();
		if (token === '*') return true;
		const normalized = token.startsWith('W/') ? token.slice(2).trim() : token;
		return normalized === quoted || normalized === etag;
	});
}

async function uploadTranscript({ store, reply, bucket, key, bytes }: UploadContext) {
	if (!key.endsWith(TRANSCRIPT_EXTENSION)) return reply.code(400).send({ error: `대화 기록은 ${TRANSCRIPT_EXTENSION} 형식이어야 해요.` });
	if (bytes.length > TRANSCRIPT_MAX_BYTES) return reply.code(413).send({ error: '대화 기록이 너무 커요. 최대 16MB까지 올릴 수 있어요.' });
	// data-api는 대화록을 봉인해서 넘겨요. 그래서 gzip 평문과 봉인 본문을 둘 다 받아요.
	if (!isGzip(bytes) && !isEncryptedBytes(bytes)) return reply.code(400).send({ error: '유효한 gzip 파일이 아니에요.' });

	const put = await storeCall(reply, () => store.put(bucket, key, bytes, TRANSCRIPT_MIME));
	if (!put.ok) return put.reply;
	const { size, etag } = put.value;
	return reply.code(201).send({ bucket, key: put.value.key, size, contentType: TRANSCRIPT_MIME, etag });
}

async function uploadImage({ store, reply, bucket, key, bytes }: UploadContext, publicUrl: string) {
	if (bytes.length > ASSET_MAX_BYTES) return reply.code(413).send({ error: '이미지가 너무 커요. 최대 8MB까지 올릴 수 있어요.' });

	const mime = sniffImageMime(bytes);
	if (!mime || !ASSET_ALLOWED_MIME_TYPES.has(mime)) return reply.code(400).send({ error: 'PNG, JPEG, WebP, GIF 이미지만 지원해요.' });
	if (contentTypeForKey(key) !== mime) return reply.code(400).send({ error: '이미지 형식과 확장자가 맞지 않아요.' });

	const put = await storeCall(reply, () => store.put(bucket, key, bytes, mime));
	if (!put.ok) return put.reply;
	const { size, etag } = put.value;
	return reply
		.code(201)
		.send({ bucket, key: put.value.key, size, contentType: mime, etag, url: publicObjectUrl(publicUrl, bucket, put.value.key) });
}

export async function registerObjectRoutes(fastify: FastifyInstance, options: ObjectRouteOptions): Promise<void> {
	const { store, guard, publicUrl } = options;

	fastify.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => {
		done(null, body);
	});

	fastify.put<{ Params: ObjectParams }>(
		'/:bucket/*',
		{ preHandler: guard, bodyLimit: Math.max(ASSET_MAX_BYTES, TRANSCRIPT_MAX_BYTES) },
		async (request, reply) => {
			const { bucket } = request.params;
			const key = request.params['*'];
			const body: unknown = request.body;
			if (body === undefined || (Buffer.isBuffer(body) && body.length === 0))
				return reply.code(400).send({ error: '빈 파일은 올릴 수 없어요.' });
			if (!Buffer.isBuffer(body)) return reply.code(400).send({ error: '파일 본문이 필요해요.' });

			const upload: UploadContext = { store, reply, bucket, key, bytes: new Uint8Array(body) };
			return bucket === TICKET_TRANSCRIPT_BUCKET ? uploadTranscript(upload) : uploadImage(upload, publicUrl);
		}
	);

	fastify.get<{ Params: ObjectParams }>('/:bucket/*', async (request, reply) => {
		const { bucket } = request.params;
		// Only explicitly public buckets are served unauthenticated; any other bucket needs the storage key.
		const isPrivate = !PUBLIC_BUCKETS.has(bucket);
		if (isPrivate) {
			await guard.call(fastify, request, reply);
			if (reply.sent) return reply;
		}

		const ifNoneMatch = request.headers['if-none-match'];
		const cacheControl = isPrivate ? 'private, no-store' : 'public, max-age=86400';
		if (ifNoneMatch) {
			const head = await storeCall(reply, () => store.head(bucket, request.params['*']));
			if (!head.ok) return head.reply;
			if (!head.value) return reply.code(404).send({ error: NOT_FOUND_MESSAGE });
			if (matchesIfNoneMatch(ifNoneMatch, head.value.etag)) {
				return reply.code(304).header('etag', formatEtag(head.value.etag)).header('cache-control', cacheControl).send();
			}
		}

		const get = await storeCall(reply, () => store.get(bucket, request.params['*']));
		if (!get.ok) return get.reply;
		if (!get.value) return reply.code(404).send({ error: NOT_FOUND_MESSAGE });
		const etagHeader = formatEtag(get.value.etag);
		if (matchesIfNoneMatch(ifNoneMatch, get.value.etag)) {
			return reply.code(304).header('etag', etagHeader).header('cache-control', cacheControl).send();
		}
		if (isPrivate) {
			return reply
				.header('content-type', get.value.contentType)
				.header('x-content-type-options', 'nosniff')
				.header('content-disposition', 'attachment')
				.header('cache-control', cacheControl)
				.header('etag', etagHeader)
				.send(Buffer.from(get.value.bytes));
		}
		return reply
			.header('content-type', get.value.contentType)
			.header('x-content-type-options', 'nosniff')
			.header('content-disposition', 'inline')
			.header('cache-control', cacheControl)
			.header('etag', etagHeader)
			.send(Buffer.from(get.value.bytes));
	});

	fastify.get<{ Params: { bucket: string }; Querystring: { prefix?: string; 'max-keys'?: string } }>(
		'/:bucket',
		{ preHandler: guard },
		async (request, reply) => {
			const prefix = request.query.prefix ?? '';
			if (prefix.includes('..')) return reply.code(400).send({ error: INVALID_OBJECT_PATH_MESSAGE });
			const maxKeys = parseMaxKeys(request.query['max-keys']);

			const list = await storeCall(reply, () => store.list(request.params.bucket, prefix, maxKeys));
			if (!list.ok) return list.reply;
			return reply.send({ contents: list.value.items, isTruncated: list.value.truncated, prefix });
		}
	);

	fastify.delete<{ Params: ObjectParams }>('/:bucket/*', { preHandler: guard }, async (request, reply) => {
		const removal = await storeCall(reply, () => store.delete(request.params.bucket, request.params['*']));
		if (!removal.ok) return removal.reply;
		if (!removal.value) return reply.code(404).send({ error: NOT_FOUND_MESSAGE });
		return reply.code(204).send();
	});
}

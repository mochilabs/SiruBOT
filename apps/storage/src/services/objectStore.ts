import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const LIST_STAT_CONCURRENCY = 16;

export interface StoredObject {
	key: string;
	size: number;
	contentType: string;
	lastModified: string;
	etag: string;
}

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const MIME_BY_EXT: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
	gz: 'application/gzip'
};

export function contentTypeForKey(key: string): string {
	const ext = path.extname(key).slice(1).toLowerCase();
	return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

// Codes that mean "no such object" for a path a client can choose freely.
const MISSING_CODES = new Set(['ENOENT', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG']);

function isMissing(error: unknown): boolean {
	return MISSING_CODES.has((error as NodeJS.ErrnoException).code ?? '');
}

export const INVALID_OBJECT_PATH_MESSAGE = '경로가 올바르지 않아요.';

export class ObjectPathError extends Error {}

function resolveSegments(root: string, segments: string[]): string {
	for (const segment of segments) {
		// SAFE_SEGMENT는 'a..b'를 통과시키므로 '..' 포함 여부를 따로 막아요.
		if (!SAFE_SEGMENT.test(segment) || segment.includes('..')) throw new ObjectPathError(INVALID_OBJECT_PATH_MESSAGE);
	}
	const full = path.resolve(root, ...segments);
	if (!full.startsWith(path.resolve(root) + path.sep)) throw new ObjectPathError(INVALID_OBJECT_PATH_MESSAGE);
	return full;
}

function resolveObjectPath(root: string, bucket: string, key: string): string {
	const keySegments = key.split('/');
	if (keySegments.some((segment) => segment.length === 0)) throw new ObjectPathError(INVALID_OBJECT_PATH_MESSAGE);
	return resolveSegments(root, [bucket, ...keySegments]);
}

function resolveBucketDir(root: string, bucket: string): string {
	return resolveSegments(root, [bucket]);
}

export class ObjectStore {
	constructor(private readonly root: string) {}

	async put(bucket: string, key: string, bytes: Uint8Array, contentType: string): Promise<StoredObject> {
		const full = resolveObjectPath(this.root, bucket, key);
		const dir = path.dirname(full);
		await mkdir(dir, { recursive: true });
		const tmp = path.join(dir, `.tmp-${process.pid}-${randomUUID()}`);
		let written: Awaited<ReturnType<typeof stat>>;
		try {
			await writeFile(tmp, bytes);
			// rename 뒤에 읽으면 같은 키에 낀 다른 쓰기의 정보를 읽을 수 있어 옮기기 전에 읽어요.
			written = await stat(tmp);
			await rename(tmp, full);
		} catch (error) {
			await unlink(tmp).catch(() => undefined);
			throw error;
		}
		return this.meta(bucket, key, written.size, contentType, written.mtime);
	}

	async head(bucket: string, key: string): Promise<StoredObject | null> {
		const full = resolveObjectPath(this.root, bucket, key);
		try {
			const st = await stat(full);
			if (!st.isFile()) return null;
			return this.meta(bucket, key, st.size, contentTypeForKey(key), st.mtime);
		} catch (error) {
			if (isMissing(error)) return null;
			throw error;
		}
	}

	async get(bucket: string, key: string): Promise<{ bytes: Uint8Array; contentType: string; etag: string } | null> {
		const full = resolveObjectPath(this.root, bucket, key);
		try {
			const [bytes, st] = await Promise.all([readFile(full), stat(full)]);
			const meta = this.meta(bucket, key, st.size, contentTypeForKey(key), st.mtime);
			return { bytes, contentType: meta.contentType, etag: meta.etag };
		} catch (error) {
			// A missing object is a 404; permission or IO errors must not masquerade as one.
			if (isMissing(error)) return null;
			throw error;
		}
	}

	async delete(bucket: string, key: string): Promise<boolean> {
		const full = resolveObjectPath(this.root, bucket, key);
		try {
			await unlink(full);
			return true;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
			throw error;
		}
	}

	async list(bucket: string, prefix: string, maxKeys: number): Promise<{ items: StoredObject[]; truncated: boolean }> {
		const base = resolveBucketDir(this.root, bucket);
		const matches: { entryRel: string; entryPath: string }[] = [];
		const walk = async (dir: string, rel: string): Promise<void> => {
			let entries;
			try {
				entries = await readdir(dir, { withFileTypes: true });
			} catch {
				return;
			}
			for (const entry of entries) {
				// Skip hidden entries (including in-flight .tmp-* staging files from put()).
				if (entry.name.startsWith('.')) continue;
				const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
				const entryPath = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					// A prefix can only match below a directory that is a prefix of it.
					if (!prefix || prefix.startsWith(`${entryRel}/`) || entryRel.startsWith(prefix)) await walk(entryPath, entryRel);
				} else if (!prefix || entryRel.startsWith(prefix)) {
					matches.push({ entryRel, entryPath });
				}
			}
		};
		await walk(base, '');
		matches.sort((a, b) => a.entryRel.localeCompare(b.entryRel));
		const truncated = matches.length > maxKeys;
		const selected = matches.slice(0, maxKeys);
		const results: (StoredObject | null)[] = new Array(selected.length);
		let nextIndex = 0;
		const workerCount = Math.min(LIST_STAT_CONCURRENCY, selected.length);
		await Promise.all(
			Array.from({ length: workerCount }, async () => {
				while (nextIndex < selected.length) {
					const idx = nextIndex++;
					const { entryRel, entryPath } = selected[idx];
					try {
						const st = await stat(entryPath);
						results[idx] = this.meta(bucket, entryRel, st.size, contentTypeForKey(entryRel), st.mtime);
					} catch (error) {
						if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
							results[idx] = null;
							continue;
						}
						throw error;
					}
				}
			})
		);
		return { items: results.filter((item): item is StoredObject => item !== null), truncated };
	}

	private meta(bucket: string, key: string, size: number, contentType: string, lastModified: Date): StoredObject {
		return {
			key,
			size,
			contentType,
			lastModified: lastModified.toISOString(),
			etag: createHash('sha256').update(`${bucket}/${key}:${size}:${lastModified.getTime()}`).digest('hex').slice(0, 32)
		};
	}
}

import { ensureAppEmojisLoaded, setAppEmojiIdMap } from '@sirubot/utils';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, parse } from 'node:path';
import type { ClientApplication } from 'discord.js';
import { AppError } from '../lib/appError.ts';
import type { AppLogger } from '../lib/appLogger.ts';
import type { Stoppable } from '../lib/lifecycle.ts';

const NAME_REGEX = /^[a-z0-9_]{2,32}$/;
const MAX_IMAGE_BYTES = 256 * 1024;
const IMAGE_EXTENSIONS = new Set(['.png', '.gif']);

interface EmojiSource {
	name: string;
	path: string;
}

export interface AppEmojiManagerDeps {
	logger: AppLogger;
	getApplication: () => ClientApplication | null | undefined;
}

export interface EmojiUploadResult {
	created: number;
	failed: number;
}

export class AppEmojiManager implements Stoppable {
	public readonly name = '앱 이모지 재동기화';
	private refreshScheduled = false;
	private refreshTimer: ReturnType<typeof setTimeout> | null = null;
	private stopped = false;
	private uploading = false;

	public constructor(private readonly deps: AppEmojiManagerDeps) {}

	/** 앱 이모지를 조회하지 못했으면 null이에요. */
	public async sync(upload: boolean): Promise<EmojiUploadResult | null> {
		return upload ? this.exclusively(() => this.refresh(true)) : this.refresh(false);
	}

	/** 두 업로드가 겹치면 같은 이모지를 서로 지우거나 두 번 올려요. */
	private async exclusively<T>(upload: () => Promise<T>): Promise<T> {
		if (this.uploading) throw new AppError('conflict', '이미 이모지를 올리고 있어요. 끝난 뒤에 다시 눌러 주세요.', { ephemeral: true });
		this.uploading = true;
		try {
			return await upload();
		} finally {
			this.uploading = false;
		}
	}

	private async refresh(upload: boolean): Promise<EmojiUploadResult | null> {
		await ensureAppEmojisLoaded();

		const application = this.deps.getApplication();
		if (!application) return null;

		let map: Record<string, string> = {};
		try {
			const emojis = await application.emojis.fetch();
			for (const emoji of emojis.values()) map[emoji.name] = emoji.id;
		} catch (error) {
			this.deps.logger.warn(`[appEmoji] 앱 이모지 조회 실패 (${this.describe(error)}) — 커밋 매핑으로 진행`);
			if (!upload) this.scheduleRefresh();
			return null;
		}

		const result = upload ? await this.uploadMissing(application, map) : { created: 0, failed: 0 };

		if (Object.keys(map).length) {
			setAppEmojiIdMap(map);
		}
		// 다른 샤드는 shard 0의 신규 이모지 업로드보다 먼저 조회할 수 있어 한 번 더 동기화한다.
		if (!upload) this.scheduleRefresh();
		return result;
	}

	private scheduleRefresh(): void {
		if (this.stopped || this.refreshScheduled) return;
		this.refreshScheduled = true;
		this.refreshTimer = setTimeout(
			() =>
				void this.sync(false).catch((error) => {
					this.deps.logger.warn(`[appEmoji] 지연 재동기화 실패 (${this.describe(error)})`);
				}),
			30_000
		);
		this.refreshTimer.unref?.();
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		if (this.refreshTimer) clearTimeout(this.refreshTimer);
		this.refreshTimer = null;
	}

	private async uploadMissing(application: ClientApplication, map: Record<string, string>): Promise<EmojiUploadResult> {
		const dir = await this.sourceDir();
		if (!dir) return { created: 0, failed: 0 };

		let created = 0;
		let failed = 0;
		for (const { name, path } of await this.sources(dir)) {
			if (map[name]) continue;

			try {
				const buffer = await readFile(path);
				if (buffer.byteLength > MAX_IMAGE_BYTES) {
					failed++;
					continue;
				}
				const createdEmoji = await application.emojis.create({ name, attachment: buffer });
				map[createdEmoji.name] = createdEmoji.id;
				created++;
				this.deps.logger.info(`[appEmoji] :${name}: 등록 (id ${createdEmoji.id})`);
			} catch (error) {
				failed++;
				this.deps.logger.warn(`[appEmoji] :${name}: 업로드 실패 (${this.describe(error)})`);
			}
		}
		if (created > 0) this.deps.logger.info(`[appEmoji] 미등록 이모지 ${created}개 자동 등록 완료`);
		return { created, failed };
	}

	private async sources(dir: string): Promise<EmojiSource[]> {
		return (await readdir(dir))
			.filter((file) => IMAGE_EXTENSIONS.has(extname(file)))
			.map((file) => ({ name: parse(file).name, path: join(dir, file) }))
			.filter(({ name }) => NAME_REGEX.test(name))
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	private async sourceDir(): Promise<string | null> {
		const candidates = [
			join(process.cwd(), 'resources', 'emoji_replacement'),
			join(process.cwd(), '..', '..', 'resources', 'emoji_replacement'),
			join(process.cwd(), 'apps', 'bot', 'resources', 'emoji_replacement'),
			join('/app', 'resources', 'emoji_replacement')
		];
		for (const dir of candidates) {
			try {
				await readdir(dir);
				return dir;
			} catch {}
		}
		return null;
	}

	private describe(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}

	public async list(): Promise<Array<{ id: string; name: string }>> {
		const application = this.deps.getApplication();
		if (!application) return [];
		const emojis = await application.emojis.fetch();
		return [...emojis.values()].map((emoji) => ({ id: emoji.id, name: emoji.name })).sort((a, b) => a.name.localeCompare(b.name));
	}

	/** 아직 안 올린 이모지 수예요. 이모지 그림 폴더가 없으면 null이에요. */
	public async countMissing(registered: Iterable<string>): Promise<number | null> {
		const dir = await this.sourceDir();
		if (!dir) return null;
		const known = new Set(registered);
		return (await this.sources(dir)).filter(({ name }) => !known.has(name)).length;
	}

	public async forceReupload(): Promise<EmojiUploadResult> {
		return this.exclusively(() => this.replaceAll());
	}

	private async replaceAll(): Promise<EmojiUploadResult> {
		const application = this.deps.getApplication();
		if (!application) throw new Error('application unavailable');
		const dir = await this.sourceDir();
		if (!dir) throw new Error('emoji source dir not found');

		const existing = await application.emojis.fetch();
		let deleted = 0;
		for (const emoji of existing.values()) {
			try {
				await application.emojis.delete(emoji.id);
				deleted++;
			} catch (error) {
				this.deps.logger.warn(`[appEmoji] :${emoji.name}: 삭제 실패 (${this.describe(error)})`);
			}
		}

		const map: Record<string, string> = {};
		let created = 0;
		let failed = 0;
		for (const { name, path } of await this.sources(dir)) {
			try {
				const buffer = await readFile(path);
				if (buffer.byteLength > MAX_IMAGE_BYTES) {
					failed++;
					continue;
				}
				const emoji = await application.emojis.create({ name, attachment: buffer });
				map[emoji.name] = emoji.id;
				created++;
			} catch (error) {
				failed++;
				this.deps.logger.warn(`[appEmoji] :${name}: 재등록 실패 (${this.describe(error)})`);
			}
		}

		setAppEmojiIdMap(map);
		await this.saveIdMap(map);

		this.deps.logger.info(`[appEmoji] 강제 재업로드 완료: 삭제 ${deleted} / 생성 ${created} / 실패 ${failed}`);
		return { created, failed };
	}

	private async saveIdMap(map: Record<string, string>): Promise<void> {
		const payload = `${JSON.stringify(map, null, 2)}\n`;
		const targets = [
			join(process.cwd(), 'resources', 'emoji_replacement', 'emoji-ids.json'),
			join(process.cwd(), 'resources', 'emoji-ids.json'),
			join(process.cwd(), 'apps', 'bot', 'resources', 'emoji-ids.json'),
			join('/app', 'resources', 'emoji_replacement', 'emoji-ids.json')
		];
		for (const path of targets) {
			try {
				await writeFile(path, payload, 'utf-8');
				this.deps.logger.info(`[appEmoji] 매핑 저장: ${path}`);
			} catch {}
		}
	}
}

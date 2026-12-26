import { Events, version as frameworkVersion, Listener } from '@sapphire/framework';
import { ApplyOptions } from '@sapphire/decorators';
import type { StoreRegistryValue } from '@sapphire/pieces';
import { versionInfo, isDev } from '@sirubot/utils';
import { Prisma } from '@sirubot/prisma';

import { version as discordJsVersion } from 'discord.js';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { blue, gray, green, magenta, magentaBright, white, yellow } from 'colorette';
import figlet from 'figlet';

@ApplyOptions<Listener.Options>({ event: Events.ClientReady })
export class ReadyEvent extends Listener {
	private readonly style = isDev ? yellow : blue;

	public override async run() {
		// once: true는 CoreReady와 Piece.unload() 경합(UNLOADED_PIECE)이 날 수 있어 수동 비활성화해요.
		this.enabled = false;

		// 배너를 그리는 사이 새로 들어온 서버는 guildCreate가 환영 메시지와 함께 처리해요.
		const seenAt = new Date();
		const presentGuilds = this.container.client.guilds.cache.map(({ id, joinedAt }) => ({ id, joinedAt: joinedAt ?? null }));

		await this.printBanner().catch((error) => this.container.logger.error('Failed to print banner:', error));

		const shard = this.container.shardInfo;
		const shouldUpload = !shard || shard.shardIds.includes(0);
		await this.container.appEmojiManager?.sync(shouldUpload);

		this.container.botActivity.start();
		this.container.usageRecorder.start();
		this.container.guildJobScheduler.start();
		await this.container.guildLifecycle
			.backfillPresent(presentGuilds, seenAt)
			.catch((error: unknown) => this.container.logger.error(`[onboarding] 서버 가입 기록 채우기 실패: ${error}`));
		await this.container.birthday
			?.reconcile([...this.container.client.guilds.cache.keys()])
			.catch((error: unknown) => this.container.logger.warn(`[birthday] 작업 복구 실패: ${error}`));
		await this.container.ticketService
			.resumeInterruptedCloses(this.container.client.guilds.cache)
			.catch((error: unknown) => this.container.logger.error(`[ticket] 중단된 마감 복구 실패: ${error}`));
	}

	private async printBanner() {
		const packageJSONPath = await readFile(join(process.cwd(), 'package.json'), { encoding: 'utf-8' }).catch(() => null);
		const packageJSON = packageJSONPath ? JSON.parse(packageJSONPath) : null;
		const success = green('+');

		const llc = isDev ? magentaBright : white;
		const blc = isDev ? magenta : blue;

		const versions = {
			Version:
				versionInfo.getVersion() == 'unknown'
					? versionInfo.getGitFullHash()
					: versionInfo.getVersion() + ' (' + versionInfo.getGitHash() + ')',
			Branch: versionInfo.getGitBranch() + (versionInfo.isGitDirty() ? ' (dirty)' : ''),
			'Node.js': process.version,
			Prisma: Prisma.prismaVersion.client,
			'Sapphire Framework': frameworkVersion,
			'Discord.js': discordJsVersion,
			'Lavalink Client': packageJSON?.dependencies?.['lavalink-client'] || 'unknown'
		};

		const maxKeyLen = Math.max(...Object.keys(versions).map((k) => k.length));

		const banner = `\n${figlet.textSync('SiruBOT', { font: 'Standard' })}
${Object.entries(versions)
	.map(([key, value]) => `${key.padEnd(maxKeyLen)}    : ${magentaBright(value)}`)
	.join('\n')}
[${success}] Gateway Ready
${isDev ? `${blc('<')}${llc('/')}${blc('>')} ${llc('DEVELOPMENT MODE 🛠️')}` : `${blc('<')}${llc('/')}${blc('>')} ${llc('PRODUCTION MODE 🚀')}`}
${this.getStoreDebugInformation()}`;

		this.container.logger.info(banner);
	}

	private getStoreDebugInformation() {
		const { client } = this.container;
		const stores = [...client.stores.values()];
		const last = stores.pop();
		if (!last) return '';

		const storesInfo = [];
		for (const store of stores) storesInfo.push(this.styleStore(store, false));
		storesInfo.push(this.styleStore(last, true));

		return storesInfo.join('\n');
	}

	private styleStore(store: StoreRegistryValue, last: boolean) {
		return gray(`${last ? '└─' : '├─'} Loaded ${this.style(store.size.toString().padEnd(3, ' '))} ${store.name}.`);
	}
}

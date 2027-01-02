import { container, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { AttachmentBuilder, MessageFlags, type RepliableInteraction } from 'discord.js';
import { fetchOhaasaKo } from '../../../services/dataApiClient.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import type { DailyHoroscope } from '../../../services/types.ts';
import { buildOhaasaCardRequest, buildOhaasaTopCardRequest } from '../application/ohaasaCardPayload.ts';
import { ZODIAC_MAP } from '@sirubot/utils/dataApiContract';
import { getZodiacFromDate } from '../application/ohaasaService.ts';
import { addFortuneControls, addSharedFortuneControls, formatOhaasaDate, ohaasaSingleLines, ohaasaTopLines, ohaasaView } from './views/ohaasa.ts';

async function loadDaily(): Promise<DailyHoroscope> {
	try {
		return await fetchOhaasaKo();
	} catch (error) {
		container.logger.warn(`[ohaasa] fetch failed: ${error instanceof Error ? error.message : String(error)}`);
		throw new UserError({
			identifier: 'ohaasa_fetch_failed',
			message: `${emoji('error')} 운세 정보를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.`,
			context: { ephemeral: true }
		});
	}
}

async function renderFortune(pick: string) {
	const daily = await loadDaily();
	const date = formatOhaasaDate(daily.date);
	const target = daily.horoscopes.find((item) => item.zodiacCode === pick);
	if (pick !== 'top' && !target) {
		throw new UserError({
			identifier: 'ohaasa_horoscope_not_found',
			message: `${emoji('error')} ${ZODIAC_MAP[pick]?.ko ?? '해당 별자리'}의 오늘 운세를 찾을 수 없어요.`,
			context: { ephemeral: true }
		});
	}
	const png = await (
		target
			? container.dataApi.renderOhaasaCard(buildOhaasaCardRequest(target, date))
			: container.dataApi.renderOhaasaTopCard(buildOhaasaTopCardRequest(daily.horoscopes, date))
	).catch(() => null);
	const name = `ohaasa-${pick}.png`;
	const lines = target ? ohaasaSingleLines(daily, target, !!png) : ohaasaTopLines(daily, !!png);
	return { view: ohaasaView(lines, png ? name : null), files: png ? [new AttachmentBuilder(png, { name })] : [] };
}

/** defer를 마친, 나만 보는 답장에 운세를 띄워요. 고른 별자리가 없으면 등록한 생일의 별자리를, 그것도 없으면 TOP 3을 보여줘요. */
export async function showFortune(interaction: RepliableInteraction, picked?: string | null): Promise<void> {
	const [profile, canSetBirthday] = await Promise.all([
		container.userProfile.getProfile(interaction.user.id),
		isModuleEnabled(container.guildService, interaction.guildId, 'community')
	]);
	const own = profile?.birthMonth != null && profile.birthDay != null ? getZodiacFromDate(profile.birthMonth, profile.birthDay) : null;
	const pick = picked ?? own ?? 'top';
	const { view, files } = await renderFortune(pick);
	await container.screenTurns.edit(interaction, {
		flags: MessageFlags.IsComponentsV2,
		components: [addFortuneControls(view, { pick, showBirthdayLink: own === null && canSetBirthday })],
		files,
		attachments: [],
		allowedMentions: { parse: [] }
	});
}

/** 새 답장으로 오늘의 운세를 열어요. 누른 사람만 봐요. */
export async function openFortune(interaction: RepliableInteraction, picked?: string | null): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showFortune(interaction, picked);
}

export async function sharedFortune(sharerId: string, pick: string) {
	const { view, files } = await renderFortune(pick);
	return {
		flags: MessageFlags.IsComponentsV2 as const,
		components: [addSharedFortuneControls(view, sharerId)],
		files,
		allowedMentions: { parse: [] as never[] }
	};
}

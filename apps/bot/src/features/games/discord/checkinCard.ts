import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { kstParts } from '@sirubot/utils/kst';
import { MessageFlags, type ButtonInteraction, type ContainerBuilder, type Guild, type RepliableInteraction } from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { isBadgeDay } from '../application/attendance.ts';
import { alreadyCheckedInView, calendarView, checkinView, joinedView, rankingView } from './views/checkin.ts';

const payload = (view: ContainerBuilder) => ({
	flags: MessageFlags.IsComponentsV2 as const,
	components: [view],
	allowedMentions: { parse: [] as never[] }
});

/** 출석하고 결과를 채널에 올려요. 오늘 이미 출석했으면 나만 보게 알려요. */
export async function openCheckin(interaction: RepliableInteraction): Promise<void> {
	const { guildId, user } = interaction;
	if (!guildId) throw new AppError('invalid_input', `${emoji('error')} 출석은 서버에서만 할 수 있어요.`, { ephemeral: true });
	// 한 번 보낸 답장은 나만 보기로 바꿀 수 없어서, 답장하기 전에 확인해요.
	const checkedIn = await container.attendance.hasCheckedIn(guildId, user.id);
	await interaction.deferReply(checkedIn ? { flags: [MessageFlags.Ephemeral] } : {});
	const { alreadyCheckedIn, streak, previousBest } = await container.attendance.checkIn(guildId, user.id);
	await interaction.editReply(payload(alreadyCheckedIn ? alreadyCheckedInView(streak) : checkinView({ userId: user.id, streak, previousBest })));
}

/** 다른 사람의 카드에서 출석해요. 배지를 받는 날만 채널에도 올려요. */
export async function joinCheckin(interaction: ButtonInteraction<'cached'>): Promise<void> {
	const { guildId, user } = interaction;
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const { alreadyCheckedIn, streak, previousBest } = await container.attendance.checkIn(guildId, user.id);
	await interaction.editReply(payload(alreadyCheckedIn ? alreadyCheckedInView(streak) : joinedView(streak)));
	if (!alreadyCheckedIn && isBadgeDay(streak)) await interaction.followUp(payload(checkinView({ userId: user.id, streak, previousBest })));
}

/** 채널 카드에서 누르면 새 답장으로, 나만 보는 화면에서 누르면 그 자리에서 바꿔요. */
async function showPrivately(interaction: ButtonInteraction<'cached'>, draw: () => Promise<ContainerBuilder>): Promise<void> {
	if (!interaction.message.flags.has(MessageFlags.Ephemeral)) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await interaction.editReply(payload(await draw()));
		return;
	}
	await container.screenTurns.run(interaction, async () => {
		await interaction.deferUpdate();
		await container.screenTurns.edit(interaction, payload(await draw()));
	});
}

/** month는 202612 같은 수예요. 없거나 앞으로 올 달이면 이번 달을 보여줘요. */
export async function showCalendar(interaction: ButtonInteraction<'cached'>, month?: number): Promise<void> {
	const now = kstParts();
	const current = now.year * 100 + now.month + 1;
	const asked = month !== undefined && month % 100 >= 1 && month % 100 <= 12 ? Math.min(month, current) : current;
	await showPrivately(interaction, async () => {
		const [data, showFortuneLink] = await Promise.all([
			container.attendance.monthOf(interaction.guildId, interaction.user.id, Math.floor(asked / 100), (asked % 100) - 1),
			isModuleEnabled(container.guildService, interaction.guildId, 'fun')
		]);
		return calendarView(data, { showFortuneLink });
	});
}

async function membersOf(guild: Guild, userIds: string[]) {
	const missing = userIds.filter((id) => !guild.members.cache.has(id));
	const fetched = missing.length > 0 ? await guild.members.fetch({ user: missing }) : undefined;
	return new Map(
		userIds.flatMap((id) => {
			const member = guild.members.cache.get(id) ?? fetched?.get(id);
			return member ? [[id, member.displayName] as const] : [];
		})
	);
}

export async function showRanking(interaction: ButtonInteraction<'cached'>): Promise<void> {
	await showPrivately(interaction, async () => {
		const names = new Map<string, string>();
		const { top, me } = await container.attendance.ranking(interaction.guildId, interaction.user.id, async (userIds) => {
			const members = await membersOf(interaction.guild, userIds);
			for (const [id, name] of members) names.set(id, name);
			return new Set(members.keys());
		});
		return rankingView({ top: top.map(({ userId, streak }) => ({ name: names.get(userId)!, streak })), me });
	});
}

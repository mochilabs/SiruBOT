import { MessageFlags, type AttachmentBuilder, type ContainerBuilder, type GuildMember, type RepliableInteraction } from 'discord.js';

export const sentView = (view: ContainerBuilder, files: AttachmentBuilder[] = []) => ({
	flags: MessageFlags.IsComponentsV2 as const,
	components: [view],
	files,
	allowedMentions: { parse: [] as never[] }
});

/** 보던 화면을 바꿔요. 앞 화면에 붙인 그림은 떼어내요. */
export const replacedView = (view: ContainerBuilder, files: AttachmentBuilder[] = []) => ({
	...sentView(view, files),
	attachments: [] as never[]
});

export async function findMember(interaction: RepliableInteraction, userId: string): Promise<GuildMember | null> {
	if (!interaction.inCachedGuild()) return null;
	const { members } = interaction.guild;
	return members.cache.get(userId) ?? (await members.fetch(userId).catch(() => null));
}

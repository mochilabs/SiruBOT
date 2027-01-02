import { emoji } from '@sirubot/utils';
import { PermissionFlagsBits, type RepliableInteraction } from 'discord.js';
import { AppError } from './appError.ts';

export const missingPermissionMessage = (permission = '서버 관리'): string =>
	`${emoji('error')} ${permission} 권한이 필요해요. 서버 관리자에게 부탁해 주세요.`;

export const canManageGuild = (interaction: Pick<RepliableInteraction<'cached'>, 'memberPermissions'>): boolean =>
	interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild);

/** 화면을 연 뒤에 권한이 바뀔 수 있어서, 버튼을 누를 때마다 다시 확인해요. */
export function assertCanManageGuild(interaction: Pick<RepliableInteraction<'cached'>, 'memberPermissions'>): void {
	if (canManageGuild(interaction)) return;
	throw new AppError('forbidden', missingPermissionMessage(), { ephemeral: true });
}

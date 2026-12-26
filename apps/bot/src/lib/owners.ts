import { emoji } from '@sirubot/utils';
import { AppError } from './appError.ts';
import { getConfig } from './config.ts';

export const isOwner = (userId: string): boolean => getConfig().discord.owners.includes(userId);

/** 명령 프리컨디션은 버튼과 입력창을 막아 주지 않아서, 누를 때마다 여기서 다시 확인해요. */
export function assertBotOwner(interaction: { user: { id: string } }): void {
	if (isOwner(interaction.user.id)) return;
	throw new AppError('forbidden', `${emoji('error')} 봇 소유자만 사용할 수 있어요.`, { ephemeral: true });
}

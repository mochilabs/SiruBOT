import { PermissionFlagsBits } from 'discord.js';

/** 셀프 부여 시 관리자급 권한 상승을 일으키는 위험 권한 */
export const DANGEROUS_ROLE_PERMISSIONS: ReadonlyArray<readonly [bigint, string]> = [
	[PermissionFlagsBits.Administrator, '관리자'],
	[PermissionFlagsBits.ManageGuild, '서버 관리'],
	[PermissionFlagsBits.ManageRoles, '역할 관리'],
	[PermissionFlagsBits.ManageChannels, '채널 관리'],
	[PermissionFlagsBits.ManageWebhooks, '웹후크 관리'],
	[PermissionFlagsBits.ManageMessages, '메시지 관리'],
	[PermissionFlagsBits.ManageNicknames, '별명 관리'],
	[PermissionFlagsBits.KickMembers, '멤버 추방'],
	[PermissionFlagsBits.BanMembers, '멤버 차단'],
	[PermissionFlagsBits.ModerateMembers, '멤버 타임아웃'],
	[PermissionFlagsBits.MentionEveryone, '@everyone 멘션']
];

export function dangerousRolePermission(permissions: bigint): string | null {
	return DANGEROUS_ROLE_PERMISSIONS.find(([flag]) => (permissions & flag) === flag)?.[1] ?? null;
}

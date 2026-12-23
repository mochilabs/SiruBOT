import { notice } from '../../../../lib/notice.ts';
import { ApplyOptions } from '@sapphire/decorators';
import { Subcommand } from '@sapphire/plugin-subcommands';
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonStyle,
	ChatInputCommandInteraction,
	MessageFlags,
	type ButtonInteraction
} from 'discord.js';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { openAiMemoryPanel } from '../aiMemoryPanel.ts';
import { aiMemoryId } from '../customIds.ts';
import { emoji } from '@sirubot/utils';
import { deleteAccountData, purgeUserData, summarizeUserData } from '../../application/userDataService.ts';
import { confirmAction } from '../../../../lib/confirmation.ts';

async function eraseCloneVoices(
	tts: { isEnabled(): boolean; deleteOwnedClones(userId: string): Promise<{ deleted: number; failed: number }> } | undefined,
	userId: string
): Promise<string | null> {
	if (!tts?.isEnabled()) return null;
	try {
		const { deleted, failed } = await tts.deleteOwnedClones(userId);
		if (failed > 0) return `-# 복제 음성 ${deleted}개를 지웠고 ${failed}개는 지우지 못했어요. \`/tts 음성 삭제\`로 직접 지워 주세요.`;
		return deleted > 0 ? `-# 복제 음성 ${deleted}개도 TTS 서버에서 지웠어요.` : null;
	} catch {
		return '-# TTS 서버에 연결하지 못해 복제 음성은 지우지 못했어요. 나중에 `/tts 음성 삭제`로 직접 지워 주세요.';
	}
}

@ApplyOptions<Subcommand.Options>({
	enabled: true,
	name: 'privacy',
	description: 'View or delete the data I store about you.',
	fullCategory: ['일반'],
	subcommands: [
		{ name: 'view', chatInputRun: 'chatInputView' },
		{ name: 'forget', chatInputRun: 'chatInputForget' },
		{ name: 'delete-account', chatInputRun: 'chatInputDeleteAccount' }
	]
})
export class PrivacyCommand extends Subcommand {
	public override registerApplicationCommands(registry: Subcommand.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '개인정보' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 데이터를 확인하거나 지워요. (AI 기억, 프로필, 게임 전적)' })
				.addSubcommand((sub) =>
					sub
						.setName('view')
						.setNameLocalizations({ ko: '보기' })
						.setDescription('Show what data I store about you.')
						.setDescriptionLocalizations({ ko: '저장된 내 데이터 종류와 개수를 보여줘요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('forget')
						.setNameLocalizations({ ko: '삭제' })
						.setDescription('Delete my stored data.')
						.setDescriptionLocalizations({ ko: '저장된 내 데이터를 지워요. 되돌릴 수 없어요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('delete-account')
						.setNameLocalizations({ ko: '탈퇴' })
						.setDescription('Delete everything I store about you, including playlists and dashboard login.')
						.setDescriptionLocalizations({ ko: '플레이리스트와 대시보드 로그인까지 내 데이터를 모두 지워요. 되돌릴 수 없어요.' })
				);
		});
	}

	public async chatInputView(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const summary = await summarizeUserData(this.container.db, interaction.user.id);

		const lines = [
			`### ${emoji('lock')} 저장된 내 데이터`,
			'',
			`${emoji('robot')} AI 장기 기억: ${summary.memoryFacts}개`,
			`${emoji('speech')} AI 단기 기억: ${summary.shortTermTurns}개${summary.hasShortTermSummary ? ' (대화 요약 포함)' : ''}`,
			`${emoji('cake')} 프로필 생일: ${summary.hasBirthday ? '등록됨' : '없음'}`,
			`${emoji('pin')} 프로필 소개: ${summary.hasIntro ? '등록됨' : '없음'}`,
			`${emoji('music_note')} 채팅 TTS 설정: ${summary.ttsSettings}개 서버`,
			`${emoji('gamepad')} 게임 전적: ${summary.gameRecords}건`,
			`${emoji('cake')} 생일 축하를 켠 서버: ${summary.birthdayOptIns}곳`,
			`${emoji('party')} 나눔 참여 기록: ${summary.giveawayEntries}건`,
			`${emoji('music_note')} 플레이리스트: ${summary.playlists}개 · EQ 프리셋: ${summary.eqPresets}개`,
			`${emoji('music_note')} 음악 이용 기록: ${summary.listeningHistory}건`,
			`${emoji('lock')} 대시보드 로그인 정보: ${summary.hasDashboardLogin ? '저장됨 (암호화)' : '없음'}`,
			'',
			'-# 채널 AI 대화 기록에는 회원님이 보낸 메시지가 섞여 있어요. 이 기록은 서버 단위로만 지울 수 있고, 90일 동안 쓰이지 않으면 자동으로 지워져요.',
			'-# 채널 기록은 서버 관리자에게 요청해 주세요. /설정의 AI 채팅 페이지에서 대화 기록을 초기화할 수 있어요.',
			'-# /개인정보 삭제는 개인 설정(AI 기억, 생일, 소개, TTS 설정, 게임 전적)만 지워요. 플레이리스트와 로그인 정보까지 모두 지우려면 /개인정보 탈퇴를 실행해 주세요.'
		];

		const view = notice(lines.join('\n')).addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId(aiMemoryId.encode('open')).setLabel('내 AI 기억 보기·관리').setStyle(ButtonStyle.Secondary)
			)
		);
		const message = await interaction.editReply({ flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] }, components: [view] });
		createComponentSession<ButtonInteraction>(message, {
			owner: { userId: interaction.user.id, accept: (component) => aiMemoryId.decode(component.customId)?.action === 'open' },
			time: 5 * 60_000,
			onCollect: async (button) => {
				await openAiMemoryPanel(button, { memory: this.container.aiMemoryService, logger: this.container.logger });
			},
			logger: this.container.logger
		});
	}

	public async chatInputForget(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const summary = await summarizeUserData(this.container.db, interaction.user.id);
		if (
			!(await confirmAction(
				interaction,
				'내 개인 설정을 삭제할까요?',
				`AI 장기 기억 ${summary.memoryFacts}개 · 단기 기억 ${summary.shortTermTurns}개${summary.hasShortTermSummary ? '(대화 요약 포함)' : ''}\n생일·소개 · TTS 설정 ${summary.ttsSettings}개 서버 · 게임 전적 ${summary.gameRecords}건 · 생일 축하 ${summary.birthdayOptIns}곳 · 나눔 참여 ${summary.giveawayEntries}건\nTTS 복제 음성(있다면 모두)\n\n모든 서버에 걸친 위 데이터를 삭제하며 되돌릴 수 없어요.\n채널 AI 기록, 플레이리스트, 즐겨찾기, 음악 이용 기록은 유지돼요.`
			))
		)
			return;
		const result = await purgeUserData(this.container.db, interaction.user.id);
		this.container.ttsUserSettings?.forgetUser(interaction.user.id);
		const cloneLine = await eraseCloneVoices(this.container.ttsService, interaction.user.id);

		await interaction.editReply({
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] },
			components: [
				notice(
					[
						`${emoji('trash')} 확인한 개인 설정과 AI 기억·게임 전적을 지웠어요.`,
						`-# AI 기억 ${result.memoryRows} · 프로필 ${result.profileRows} · TTS 설정 ${result.ttsRows} · 게임 전적 ${result.gameRecords}건 · 생일 축하 ${result.birthdayOptIns}곳 · 나눔 참여 ${result.giveawayEntries}건 삭제`,
						...(cloneLine ? [cloneLine] : [])
					].join('\n')
				)
			]
		});
	}

	public async chatInputDeleteAccount(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const summary = await summarizeUserData(this.container.db, interaction.user.id);
		if (
			!(await confirmAction(
				interaction,
				'시루봇에서 탈퇴할까요?',
				`AI 기억 · 생일·소개 · TTS 설정 ${summary.ttsSettings}개 서버 · 게임 전적 ${summary.gameRecords}건 · 생일 축하 ${summary.birthdayOptIns}곳 · 나눔 참여 ${summary.giveawayEntries}건 · TTS 복제 음성(있다면 모두)\n플레이리스트 ${summary.playlists}개 · EQ 프리셋 ${summary.eqPresets}개 · 대시보드 로그인 정보\n\n모든 서버에 걸친 위 데이터를 지우고, 음악 이용 기록에서 회원님 연결을 끊어요. 되돌릴 수 없어요.\n서버 소유 기록(티켓, 채널 AI 대화 기록)은 서버 관리자가 관리해요.`
			))
		)
			return;
		const result = await deleteAccountData(this.container.db, interaction.user.id);
		this.container.ttsUserSettings?.forgetUser(interaction.user.id);
		const cloneLine = await eraseCloneVoices(this.container.ttsService, interaction.user.id);

		await interaction.editReply({
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] },
			components: [
				notice(
					[
						`${emoji('trash')} 저장된 내 데이터를 모두 지웠어요.`,
						`-# 계정 ${result.userRows} · AI 기억 ${result.memoryRows} · TTS 설정 ${result.ttsRows} · 나눔 참여 ${result.giveawayEntries}건 · 로그인 정보 ${result.dashboardTokens} 삭제, 음악 이용 기록 ${result.historyDetached}건 연결 해제`,
						...(cloneLine ? [cloneLine] : []),
						'-# 대시보드는 열려 있는 창에서 다시 로그인하면 새로 가입돼요.'
					].join('\n')
				)
			]
		});
	}
}

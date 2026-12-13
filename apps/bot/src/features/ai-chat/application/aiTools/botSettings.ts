import type { Guild } from 'discord.js';
import type { ChannelToggle, TextChannelMode } from '../../../../services/guildSettings/types.ts';
import type { AiToolDeps } from './deps.ts';
import type { AiTool } from './types.ts';
import {
	boundedInt,
	channelToggle,
	isNoneValue,
	isSet,
	requireGuild,
	requireManageGuildPermission,
	resolveCategoryChannel,
	resolveRole,
	resolveTextChannel,
	resolveVoiceChannel
} from './botSettingsResolvers.ts';
import { describeSettingLines } from './summary.ts';

type SettingApply = () => Promise<unknown>;

interface BotSettingSpec {
	key: string;
	label: string;
	property: Record<string, unknown>;
	plan(raw: unknown, guild: Guild, guildId: string): SettingApply | null;
}

function channelToggleInfo(toggle: ChannelToggle) {
	return {
		default_enabled: toggle.enabled,
		enabled_channel_count: toggle.enabledChannelIds.length,
		disabled_channel_count: toggle.disabledChannelIds.length
	};
}

export function createBotSettingsTools(
	deps: Pick<AiToolDeps, 'guildService' | 'settings' | 'tempVoice' | 'getClient' | 'musicPort' | 'syncTextChannelPanel'>
): AiTool[] {
	const botSettingsGetTool: AiTool = {
		name: 'bot_settings_get',
		effect: 'read',
		description:
			'현재 서버의 봇 설정(기본 텍스트/음성 채널, 기본 채널 채팅 입력 재생 설정, DJ 역할, 임시 음성방(JTC), AI 채팅 기본값, 채팅 TTS, 숫자 세기 채널 등)을 조회해요. 모든 사용자가 조회할 수 있어요.',
		properties: {},
		required: [],
		status: '시루가 봇 설정을 확인하는 중..',
		execute: async (_args, ctx) => {
			const guildId = requireGuild(ctx);
			const guild = deps.getClient()?.guilds?.cache?.get(guildId);

			const [guildConfig, aiSettings, ttsSettings, chatToolSettings] = await Promise.all([
				deps.guildService.getGuild(guildId),
				deps.settings.getAiSettings(guildId),
				deps.settings.getTtsSettings(guildId),
				deps.settings.getChatToolSettings(guildId)
			]);

			const defaultText = guildConfig.textChannelId ? guild?.channels?.cache?.get(guildConfig.textChannelId) : null;
			const defaultVoice = guildConfig.voiceChannelId ? guild?.channels?.cache?.get(guildConfig.voiceChannelId) : null;
			const djRole = guildConfig.djRoleId ? guild?.roles?.cache?.get(guildConfig.djRoleId) : null;
			const jtcCategory = guildConfig.jtcCategoryId ? guild?.channels?.cache?.get(guildConfig.jtcCategoryId) : null;
			const countingChannel = chatToolSettings.countingChannelId ? guild?.channels?.cache?.get(chatToolSettings.countingChannelId) : null;

			return JSON.stringify({
				status: 'ok',
				channels: {
					default_text: defaultText
						? { id: defaultText.id, name: defaultText.name }
						: guildConfig.textChannelId
							? { id: guildConfig.textChannelId, name: null }
							: null,
					default_voice: defaultVoice
						? { id: defaultVoice.id, name: defaultVoice.name }
						: guildConfig.voiceChannelId
							? { id: guildConfig.voiceChannelId, name: null }
							: null
				},
				text_input: {
					enabled: guildConfig.textChannelInputPlay,
					mode: guildConfig.textChannelMode,
					delete_input: guildConfig.textChannelDeleteInput
				},
				dj_role: djRole ? { id: djRole.id, name: djRole.name } : guildConfig.djRoleId ? { id: guildConfig.djRoleId, name: null } : null,
				jtc: {
					enabled: guildConfig.jtcEnabled,
					category: jtcCategory
						? { id: jtcCategory.id, name: jtcCategory.name }
						: guildConfig.jtcCategoryId
							? { id: guildConfig.jtcCategoryId, name: null }
							: null,
					template: guildConfig.jtcTemplate,
					user_limit: guildConfig.jtcUserLimit,
					marker_channel_id: guildConfig.jtcMarkerChannelId
				},
				ai: channelToggleInfo(aiSettings),
				tts: {
					...channelToggleInfo(ttsSettings),
					volume: guildConfig.ttsVolume,
					duck: guildConfig.ttsDuckLevel
				},
				counting: {
					enabled: chatToolSettings.countingEnabled,
					channel: countingChannel
						? { id: countingChannel.id, name: countingChannel.name }
						: chatToolSettings.countingChannelId
							? { id: chatToolSettings.countingChannelId, name: null }
							: null
				}
			});
		}
	};

	const named = (ch: { id: string; name: string }) => ({ id: ch.id, name: ch.name });
	const settings: BotSettingSpec[] = [
		{
			key: 'default_text_channel',
			label: '기본 텍스트 채널',
			property: { type: 'string', description: '기본 텍스트 채널 이름, 멘션(<#...>), 또는 ID ("none" 또는 null이면 해제)' },
			plan: (raw, guild, guildId) => {
				const ch = isNoneValue(raw) ? null : resolveTextChannel(guild, String(raw));
				return async () => {
					const previous = await deps.settings.getDefaultTextChannel(guildId);
					await deps.settings.setDefaultTextChannel(guildId, ch?.id ?? null);
					await deps.syncTextChannelPanel?.(guildId, previous);
					return ch ? named(ch) : null;
				};
			}
		},
		{
			key: 'default_voice_channel',
			label: '기본 음성 채널',
			property: { type: 'string', description: '기본 음성 채널 이름, 멘션(<#...>), 또는 ID ("none" 또는 null이면 해제)' },
			plan: (raw, guild, guildId) => {
				const ch = isNoneValue(raw) ? null : resolveVoiceChannel(guild, String(raw));
				return async () => {
					await deps.settings.setDefaultVoiceChannel(guildId, ch?.id ?? null);
					return ch ? named(ch) : null;
				};
			}
		},
		{
			key: 'text_input_play',
			label: '기본 채널 채팅 입력 재생',
			property: { type: 'boolean', description: '기본 텍스트 채널에서 채팅으로 입력한 곡 제목·링크를 바로 재생할지 여부' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const enabled = Boolean(raw);
				return async () => {
					await deps.settings.setTextChannelInputPlay(guildId, enabled);
					await deps.syncTextChannelPanel?.(guildId, await deps.settings.getDefaultTextChannel(guildId));
					return enabled;
				};
			}
		},
		{
			key: 'text_input_mode',
			label: '채팅 입력 재생 모드',
			property: { type: 'string', enum: ['play', 'select'], description: '채팅 입력 재생 모드 (play: 즉시 재생, select: 검색 목록에서 선택)' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const mode = String(raw);
				if (!['play', 'select'].includes(mode)) throw new Error('채팅 입력 재생 모드는 play 또는 select 중 하나여야 해요.');
				return () => deps.settings.setTextChannelMode(guildId, mode as TextChannelMode);
			}
		},
		{
			key: 'text_delete_input',
			label: '패널 모드',
			property: {
				type: 'boolean',
				description:
					'패널 모드 여부 — 켜면 기본 채널에 플레이어 패널을 메시지 1개로 고정하고, 사용자가 입력한 메시지는 처리 후 삭제해요 (채팅 입력 재생이 켜져 있어야 해요)'
			},
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const deleteInput = Boolean(raw);
				return async () => {
					await deps.settings.setTextChannelDeleteInput(guildId, deleteInput);
					await deps.syncTextChannelPanel?.(guildId, await deps.settings.getDefaultTextChannel(guildId));
					return deleteInput;
				};
			}
		},
		{
			key: 'dj_role',
			label: 'DJ 역할',
			property: { type: 'string', description: 'DJ 역할 이름, 멘션(<@&...>), 또는 ID ("none" 또는 null이면 해제)' },
			plan: (raw, guild, guildId) => {
				const role = isNoneValue(raw) ? null : resolveRole(guild, String(raw));
				return async () => {
					await deps.settings.setDJRole(guildId, role?.id ?? null);
					return role ? named(role) : null;
				};
			}
		},
		{
			key: 'jtc_category',
			label: '임시 음성방 카테고리',
			property: { type: 'string', description: '임시 음성방이 생성될 카테고리 이름 또는 ID' },
			plan: (raw, guild, guildId) => {
				if (!isSet(raw)) return null;
				const category = resolveCategoryChannel(guild, String(raw));
				return async () => {
					await deps.tempVoice.setupMarkerChannel(guildId, category.id);
					return named(category);
				};
			}
		},
		{
			key: 'jtc_enabled',
			label: '임시 음성방',
			property: { type: 'boolean', description: '임시 음성방(JTC: Join to Create) 기능 활성화 여부' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const enabled = Boolean(raw);
				return async () => {
					await deps.settings.setJtcEnabled(guildId, enabled);
					return enabled;
				};
			}
		},
		{
			key: 'jtc_template',
			label: '임시 음성방 이름 템플릿',
			property: { type: 'string', description: '임시 음성방 이름 템플릿 (예: {user}님의 방, 최대 100자)' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const template = String(raw).slice(0, 100);
				return async () => {
					await deps.settings.setJtcTemplate(guildId, template);
					return template;
				};
			}
		},
		{
			key: 'jtc_user_limit',
			label: '임시 음성방 인원 제한',
			property: { type: 'integer', description: '임시 음성방 기본 인원 제한 (0은 무제한, 1~99)' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const limit = boundedInt(raw, 0, 99, '임시 음성방 인원 제한');
				return async () => {
					await deps.settings.setJtcUserLimit(guildId, limit);
					return limit;
				};
			}
		},
		{
			key: 'ai_default_enabled',
			label: 'AI 채팅 서버 기본값',
			property: {
				type: 'boolean',
				description:
					'AI 채팅 서버 기본값. true면 따로 끄지 않은 모든 채널(새 채널 포함)에서 켜지고, false면 따로 켠 채널에서만 켜져요. 채널별 값은 ai_channel_toggle로 바꿔요.'
			},
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				if (typeof raw !== 'boolean') throw new Error('AI 채팅 서버 기본값은 true 또는 false여야 해요.');
				return async () => (await deps.settings.setFeatureDefaultEnabled(guildId, 'ai', raw)).enabled;
			}
		},
		{
			key: 'ai_channel_toggle',
			label: 'AI 채팅 채널',
			property: {
				type: 'object',
				properties: {
					channel: { type: 'string', description: '채널 이름, 멘션, 또는 ID' },
					enabled: { type: 'boolean', description: 'AI 채팅 활성화 여부' }
				},
				required: ['channel', 'enabled'],
				description: '특정 채널의 AI 채팅 켜기/끄기. 그 채널 값만 바뀌고 다른 채널과 서버 기본값은 그대로예요.'
			},
			plan: (raw, guild, guildId) => {
				const toggle = channelToggle(raw, guild);
				if (!toggle) return null;
				return async () => {
					const res = await deps.settings.setChannelFeatureEnabled(guildId, 'ai', toggle.channel.id, toggle.enabled);
					return { channel: named(toggle.channel), enabled: toggle.enabled, server_default_enabled: res.enabled };
				};
			}
		},
		{
			key: 'tts_volume',
			label: '채팅 TTS 음량',
			property: { type: 'integer', description: '채팅 TTS 음량 (0~150)' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const volume = boundedInt(raw, 0, 150, '채팅 TTS 음량');
				return async () => (await deps.settings.updateTtsVolume(guildId, volume)).volume;
			}
		},
		{
			key: 'tts_duck',
			label: '채팅 TTS 더킹',
			property: { type: 'integer', description: '채팅 TTS 시 음악 더킹(볼륨 낮춤) 레벨 (0~100)' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const duck = boundedInt(raw, 0, 100, '채팅 TTS 더킹');
				return async () => (await deps.settings.updateTtsDuck(guildId, duck)).ttsDuckLevel;
			}
		},
		{
			key: 'tts_channel_toggle',
			label: '채팅 TTS 채널',
			property: {
				type: 'object',
				properties: {
					channel: { type: 'string', description: '채널 이름, 멘션, 또는 ID' },
					enabled: { type: 'boolean', description: 'TTS 낭독 활성화 여부' }
				},
				required: ['channel', 'enabled'],
				description: '특정 채널의 채팅 TTS 낭독 켜기/끄기. 그 채널 값만 바뀌고 다른 채널과 서버 기본값은 그대로예요.'
			},
			plan: (raw, guild, guildId) => {
				const toggle = channelToggle(raw, guild);
				if (!toggle) return null;
				return async () => {
					const res = await deps.settings.setChannelFeatureEnabled(guildId, 'tts', toggle.channel.id, toggle.enabled);
					return { channel: named(toggle.channel), enabled: toggle.enabled, server_default_enabled: res.enabled };
				};
			}
		},
		{
			key: 'counting_enabled',
			label: '숫자 세기',
			property: { type: 'boolean', description: '숫자 세기(카운팅) 활성화 여부' },
			plan: (raw, _guild, guildId) => {
				if (!isSet(raw)) return null;
				const enabled = Boolean(raw);
				return () => deps.settings.setCountingEnabled(guildId, enabled);
			}
		},
		{
			key: 'counting_channel',
			label: '숫자 세기 채널',
			property: { type: 'string', description: '숫자 세기 채널 이름, 멘션, 또는 ID ("none" 또는 null이면 해제)' },
			plan: (raw, guild, guildId) => {
				const ch = isNoneValue(raw) ? null : resolveTextChannel(guild, String(raw));
				return async () => {
					await deps.settings.setCountingChannel(guildId, ch?.id ?? null);
					return ch ? named(ch) : null;
				};
			}
		}
	];
	const settingLabels = Object.fromEntries(settings.map((setting) => [setting.key, setting.label]));

	const botSettingsSetTool: AiTool = {
		name: 'bot_settings_set',
		effect: 'settings',
		description:
			'서버의 봇 설정을 변경해요. 서버 관리(ManageGuild) 권한이 필요해요. ' +
			'지정한 항목만 변경돼요. 기본 채널(default_text_channel, default_voice_channel), 채팅 입력 재생(text_input_play, text_input_mode: play|select, text_delete_input), ' +
			'DJ 역할(dj_role), 임시 음성방(jtc_enabled, jtc_category, jtc_template, jtc_user_limit), AI 정책(ai_default_enabled, ai_channel_toggle), ' +
			'채팅 TTS(tts_volume, tts_duck, tts_channel_toggle), 카운팅(counting_enabled, counting_channel). ' +
			'채널이나 역할을 해제하려면 null 또는 "none"을 넘기세요.',
		properties: Object.fromEntries(settings.map((setting) => [setting.key, setting.property])),
		required: [],
		summarize: (args) => `서버 봇 설정 변경\n${describeSettingLines(args, settingLabels)}`,
		status: '시루가 봇 설정을 변경하는 중..',
		execute: async (args, ctx) => {
			const guildId = requireGuild(ctx);
			requireManageGuildPermission(ctx, deps.musicPort);

			const guild = deps.getClient()?.guilds?.cache?.get(guildId);
			if (!guild) {
				throw new Error('서버 정보를 찾을 수 없어요.');
			}

			// Resolve every field before writing any, so a bad value never leaves the change half-applied.
			const planned: [string, SettingApply][] = [];
			for (const setting of settings) {
				if (args[setting.key] === undefined) continue;
				const apply = setting.plan(args[setting.key], guild, guildId);
				if (apply) planned.push([setting.key, apply]);
			}
			if (planned.length === 0) {
				throw new Error('변경할 봇 설정 항목이 지정되지 않았어요.');
			}

			const updated: Record<string, unknown> = {};
			for (const [key, apply] of planned) updated[key] = await apply();

			return JSON.stringify({
				status: 'ok',
				updated
			});
		}
	};

	return [botSettingsGetTool, botSettingsSetTool];
}

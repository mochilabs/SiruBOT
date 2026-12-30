import { addSeparator, createContainer, emoji, WARN_COLOR } from '@sirubot/utils';
import { DEFAULT_SPATIAL_AUDIO, SPATIAL_LEVELS, SPATIAL_SOUNDS, type SpatialAudioState } from '@sirubot/utils/audioFilters';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { spatialId } from '../customIds.ts';

/** 머리 주위로 소리가 퍼지는 그림이에요. 세기만큼 물결이 켜지고, 꺼져 있으면 모두 회색이에요. */
function picture({ enabled, level }: SpatialAudioState): string {
	const waves = enabled ? SPATIAL_LEVELS.findIndex(({ id }) => id === level) + 1 : 0;
	const left = [emoji('spatial_l0'), emoji('spatial_l1'), emoji('spatial_l2'), emoji('spatial_l3')];
	const right = [emoji('spatial_r0'), emoji('spatial_r1'), emoji('spatial_r2'), emoji('spatial_r3')];
	return `${left[waves]}${emoji('user')}${right[waves]}`;
}

const button = (customId: string, label: string, style: ButtonStyle = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const backButton = () => button(spatialId.encode('back'), '필터로');

export function spatialView(spatial: SpatialAudioState = DEFAULT_SPATIAL_AUDIO) {
	const { enabled } = spatial;
	const current = SPATIAL_SOUNDS.find((sound) => sound.id === spatial.sound) ?? SPATIAL_SOUNDS[0];
	const container = createContainer().addTextDisplayComponents((text) =>
		text.setContent(
			[
				`### ${emoji('headphone')} 공간 음향`,
				`## ${picture(spatial)} ${enabled ? current.label : '꺼짐'}`,
				enabled ? `${current.description}.` : '켜면 음악이 머리 주위로 넓게 퍼져 들려요.'
			].join('\n')
		)
	);
	addSeparator(container);
	container.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(spatialId.encode('sound'))
				.setPlaceholder(enabled ? '소리를 골라요' : '소리를 고르면 바로 켜져요')
				.addOptions(
					SPATIAL_SOUNDS.map(({ id, label, description }) => ({ label, value: id, description, default: enabled && id === current.id }))
				)
		)
	);
	if (enabled) {
		container.addActionRowComponents(
			row(
				...SPATIAL_LEVELS.map(({ id, label }) =>
					button(spatialId.encode('level', { level: id }), label, id === spatial.level ? ButtonStyle.Primary : ButtonStyle.Secondary)
				)
			),
			row(button(spatialId.encode('off'), '끄기'), backButton())
		);
	} else {
		container.addActionRowComponents(row(button(spatialId.encode('on'), '켜기', ButtonStyle.Primary), backButton()));
	}
	return container.addTextDisplayComponents((text) => text.setContent('-# 같이 듣는 모두에게 적용돼요. 이어폰이나 헤드폰에서 잘 들려요.'));
}

/** `retryId`는 실패한 동작을 그대로 다시 하는 버튼 ID예요. */
export function spatialFailedView(retryId: string) {
	return notice('### 공간 음향을 바꾸지 못했어요\n음악은 지금 소리 그대로 나와요. 잠시 후 다시 시도해 주세요.', WARN_COLOR).addActionRowComponents(
		row(button(retryId, '다시 시도', ButtonStyle.Primary), backButton())
	);
}

export function spatialUnsupportedView() {
	return notice(
		'### 지금은 공간 음향을 쓸 수 없어요\n연결된 음악 서버가 아직 지원하지 않아요. 다른 필터는 쓸 수 있어요.',
		WARN_COLOR
	).addActionRowComponents(row(backButton()));
}

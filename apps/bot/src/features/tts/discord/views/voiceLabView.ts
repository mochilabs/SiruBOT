import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	LabelBuilder,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder,
	type OverflowMenuBuilder
} from 'discord.js';
import { emoji, emojiProgressBar, WARN_COLOR } from '@sirubot/utils';
import { kstParts } from '@sirubot/utils/kst';
import { overflowMenu } from '../../../../lib/overflowMenu.ts';
import { commandCode } from '../../../../lib/commandMention.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import {
	LAB_CANDIDATE_COUNT,
	LAB_DAILY_LIMIT,
	LAB_DESCRIPTION_MAX,
	LAB_DESCRIPTION_MIN,
	LAB_NAME_MAX,
	LAB_VOICE_LIMIT,
	type LabForm,
	type LabProblem
} from '../../application/voiceLab.ts';
import type { LabDesign, LabLanguage, LabVoice } from '../../application/voiceLabClient.ts';
import { ttsId, voiceLabId } from '../customIds.ts';

export const LAB_FIELDS = { description: 'description', language: 'language', name: 'name' } as const;

/** 후보가 읽는 문장은 라우터(`sample_script`)가 정해요. 바뀌면 여기도 맞춰 주세요. */
const LANGUAGES: Record<LabLanguage, { label: string; sample: string }> = {
	ko: { label: '한국어', sample: '안녕하세요, 만나서 반가워요. 오늘도 잘 부탁드려요.' },
	ja: { label: '일본어', sample: 'はじめまして、お会いできて嬉しいです。今日もよろしくお願いします。' },
	en: { label: '영어', sample: "Hello, it's nice to meet you. I'm glad we can talk today." }
};

const DESCRIPTION_EXAMPLE = '새벽 라디오 진행자 같은 40대 남자, 낮고 울리는 목소리로 천천히 말해요';

type Control = ButtonBuilder | StringSelectMenuBuilder | OverflowMenuBuilder;

const button = (customId: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const listButton = (label = '목록으로', style = ButtonStyle.Secondary) => button(voiceLabId.encode('list'), label, style);
const createButton = (label: string, style = ButtonStyle.Primary) => button(voiceLabId.encode('create'), label, style);
const homeButton = () => button(ttsId.encode('home'), '내 목소리로');
const resumeButton = () => button(voiceLabId.encode('resume'), '만들던 후보 보기');

interface Screen {
	lines: Array<string | null>;
	rows?: Control[][];
	footer?: string;
	accentColor?: number;
}

function screen({ lines, rows = [], footer, accentColor }: Screen): ContainerBuilder {
	const view = notice(lines.filter((line) => line !== null).join('\n'), accentColor);
	if (rows.length > 0) view.addSeparatorComponents((line) => line);
	for (const row of rows) view.addActionRowComponents(new ActionRowBuilder<Control>().addComponents(row));
	if (footer) view.addTextDisplayComponents((text) => text.setContent(`-# ${footer}`));
	return view;
}

const quote = (description: string) => `> ${escapeText(description.replace(/\s+/g, ' '))}`;
const leftText = (left: number) => (left > 0 ? `오늘 ${left}번 더 만들 수 있어요` : '오늘 만들 수 있는 횟수를 다 썼어요');

function madeText(voice: LabVoice): string {
	if (!voice.madeAt) return '내가 만든 목소리';
	const { month, day } = kstParts(voice.madeAt);
	return `${month + 1}월 ${day}일에 만듦`;
}

export interface LabListProps {
	voices: LabVoice[];
	usedVoiceId: string | null;
	left: number;
	hasDraft: boolean;
}

export function labListView({ voices, usedVoiceId, left, hasDraft }: LabListProps): ContainerBuilder {
	const extra = hasDraft ? [resumeButton()] : [];
	if (voices.length === 0) {
		return screen({
			lines: [
				`### ${emoji('mic')} 나만의 목소리를 만들어요`,
				`원하는 목소리를 글로 설명하면 후보 ${LAB_CANDIDATE_COUNT}개를 만들어 줘요. 듣고 마음에 드는 하나를 골라 이름을 붙이면 돼요.`
			],
			rows: [[createButton('만들기'), ...extra, homeButton()]],
			footer: `만든 목소리는 나만 쓸 수 있어요. ${leftText(left)}`
		});
	}
	return screen({
		lines: [
			`### ${emoji('mic')} 내가 만든 목소리 ${voices.length}/${LAB_VOICE_LIMIT}`,
			...voices.map((voice) => `**${escapeText(voice.name)}**${voice.id === usedVoiceId ? ', 이 서버에서 쓰는 중' : ''}\n-# ${madeText(voice)}`)
		],
		rows: [
			[
				new StringSelectMenuBuilder()
					.setCustomId(voiceLabId.encode('pick'))
					.setPlaceholder('듣거나 바꿀 목소리를 골라요')
					.addOptions(
						voices.slice(0, 25).map((voice) => ({
							label: truncateText(voice.name, 100),
							value: voice.key,
							description: voice.id === usedVoiceId ? '이 서버에서 쓰는 중' : madeText(voice)
						}))
					)
			],
			[createButton('새로 만들기'), ...extra, homeButton()]
		],
		footer: `나만 쓸 수 있어요. ${leftText(left)}`
	});
}

export function labForm(last: LabForm | null): ModalBuilder {
	const description = new TextInputBuilder()
		.setCustomId(LAB_FIELDS.description)
		.setStyle(TextInputStyle.Paragraph)
		.setMinLength(LAB_DESCRIPTION_MIN)
		.setMaxLength(LAB_DESCRIPTION_MAX)
		.setPlaceholder(DESCRIPTION_EXAMPLE);
	if (last) description.setValue(last.description);
	const language = last?.language ?? 'ko';
	return new ModalBuilder()
		.setCustomId(voiceLabId.encode('form'))
		.setTitle('목소리 만들기')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('어떤 목소리인가요?')
				.setDescription('나이, 성별, 높낮이, 말투를 입력해 주세요. 실제 사람 이름은 쓸 수 없어요')
				.setTextInputComponent(description),
			new LabelBuilder()
				.setLabel('들어 볼 언어')
				.setDescription('고른 언어로 후보가 같은 문장을 읽어요')
				.setStringSelectMenuComponent(
					new StringSelectMenuBuilder()
						.setCustomId(LAB_FIELDS.language)
						.addOptions(Object.entries(LANGUAGES).map(([value, { label }]) => ({ label, value, default: value === language })))
				)
		)
		.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# 설명은 AI가 확인하고 영어로 바꿔서 써요.'));
}

const nameLabel = (input: TextInputBuilder) =>
	new LabelBuilder()
		.setLabel('이름')
		.setDescription(`${LAB_NAME_MAX}자까지 쓸 수 있어요`)
		.setTextInputComponent(input.setCustomId(LAB_FIELDS.name).setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(LAB_NAME_MAX));

export function labNameForm(designId: string, candidate: number): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(voiceLabId.encode('nameForm', { designId, candidate }))
		.setTitle(`${candidate}번 목소리 저장`)
		.addLabelComponents(nameLabel(new TextInputBuilder().setPlaceholder('새벽 라디오')));
}

export function labRenameForm(voiceKey: string, name: string | null): ModalBuilder {
	const input = new TextInputBuilder();
	if (name) input.setValue(name);
	return new ModalBuilder()
		.setCustomId(voiceLabId.encode('renameForm', { voiceKey }))
		.setTitle('목소리 이름 바꾸기')
		.addLabelComponents(nameLabel(input));
}

export const labCheckingView = () => notice(`${emoji('hourglass')} 설명을 확인하고 있어요.`);

export function labProgressView(design: LabDesign, description: string): ContainerBuilder {
	const stop = [button(voiceLabId.encode('stop', { designId: design.id }), '그만두기')];
	if (design.status === 'queued' && design.queuePosition > 0) {
		return screen({
			lines: [
				`### ${emoji('hourglass')} 차례를 기다리고 있어요`,
				`앞에 ${design.queuePosition}명 있어요. 차례가 오면 저절로 시작해요.`,
				emojiProgressBar(0),
				quote(description)
			],
			rows: [stop],
			footer: `이 화면을 닫아도 계속 만들어요. ${commandCode('tts')}에서 다시 열 수 있어요`
		});
	}
	const total = design.candidates.length;
	const ready = design.candidates.filter(({ status }) => status === 'ready').length;
	const processed = design.candidates.filter(({ status }) => status !== 'pending').length;
	return screen({
		lines: [`### ${emoji('hourglass')} 후보 ${total}개 중 ${ready}개를 만들었어요`, emojiProgressBar(processed / total), quote(description)],
		rows: [stop],
		footer: '먼저 만든 후보는 아래 메시지에서 바로 들을 수 있어요'
	});
}

/** Components V2 메시지에는 음성 재생기가 안 붙어서, 듣는 메시지는 일반 글로 보내요. */
export const labListenText = (language: LabLanguage) => `**후보 듣기** ${emoji('headphone')}\n> ${LANGUAGES[language].sample}`;
export const labPreviewText = (voice: LabVoice) => `**${escapeText(voice.name)}** ${emoji('headphone')}`;

export function labPickView(design: LabDesign, description: string, left: number): ContainerBuilder {
	const failed = design.candidates.filter(({ status }) => status !== 'ready').map(({ id }) => id);
	const ready = design.candidates.length - failed.length;
	const designId = design.id;
	return screen({
		lines: [
			`### ${emoji('mic')} ${failed.length > 0 ? `후보 ${ready}개 중에서 골라 주세요` : '어떤 목소리가 마음에 드나요?'}`,
			`${failed.length > 0 ? `${failed.join(', ')}번은 만들지 못했어요. ` : ''}아래 메시지에서 듣고 번호를 골라 주세요.`,
			quote(description)
		],
		rows: [
			design.candidates.map(({ id, status }) =>
				button(voiceLabId.encode('choose', { designId, candidate: id }), `${id}번`).setDisabled(status !== 'ready')
			),
			[createButton('다시 만들기', ButtonStyle.Secondary), button(voiceLabId.encode('stop', { designId }), '고르지 않기')]
		],
		footer: `후보는 <t:${design.expiresAt}:R> 사라져요. ${leftText(left)}`
	});
}

export function labSavedView(voice: LabVoice): ContainerBuilder {
	return screen({
		lines: [`### ${emoji('success')} ${escapeText(voice.name)} 목소리를 저장했어요`, '이제 채팅을 이 목소리로 읽을 수 있어요.'],
		rows: [[button(voiceLabId.encode('use', { voiceKey: voice.key }), '이 서버에서 쓰기', ButtonStyle.Primary), listButton()]]
	});
}

export function labVoiceView(voice: LabVoice, used: boolean): ContainerBuilder {
	const fields = { voiceKey: voice.key };
	return screen({
		lines: [
			`### ${emoji('mic')} ${escapeText(voice.name)}`,
			`${emoji(used ? 'status_on' : 'status_off')} ${used ? '이 서버에서 쓰는 중' : '이 서버에서 쓰지 않음'}`,
			voice.available ? null : '목소리 서버가 쉬고 있어서 지금은 기본 음성으로 읽어요.',
			`-# ${madeText(voice)}`
		],
		rows: [
			[
				used
					? button(voiceLabId.encode('unuse', fields), '기본 음성으로')
					: button(voiceLabId.encode('use', fields), '이 서버에서 쓰기', ButtonStyle.Primary),
				button(voiceLabId.encode('listen', fields), '들어 보기'),
				listButton(),
				overflowMenu(
					{ items: [{ label: '이름 바꾸기', icon: emoji('speech'), to: { customId: voiceLabId.encode('rename', fields) } }] },
					{ items: [{ label: '지우기', icon: emoji('trash'), danger: true, to: { customId: voiceLabId.encode('remove', fields) } }] }
				)
			]
		]
	});
}

export function labRemoveView(voice: LabVoice): ContainerBuilder {
	const fields = { voiceKey: voice.key };
	return screen({
		lines: [
			`### ${emoji('warning')} ${escapeText(voice.name)} 목소리를 지울까요?`,
			'되돌릴 수 없어요. 이 목소리를 쓰던 서버에서는 기본 음성으로 읽어요.'
		],
		rows: [[button(voiceLabId.encode('confirmRemove', fields), '지우기', ButtonStyle.Danger), button(voiceLabId.encode('view', fields), '취소')]],
		accentColor: WARN_COLOR
	});
}

export function labExpiredView(): ContainerBuilder {
	return screen({
		lines: [`### ${emoji('clock')} 후보가 사라졌어요`, '만든 지 30분이 지나면 후보를 지워요. 같은 설명으로 다시 만들 수 있어요.'],
		rows: [[createButton('다시 만들기'), listButton()]]
	});
}

const NOT_COUNTED = '-# 하루 횟수는 줄지 않았어요';

/** `resetAt`은 하루 횟수가 다시 채워지는 때예요. */
export function labProblemView(problem: LabProblem, resetAt: Date): ContainerBuilder {
	switch (problem) {
		case 'blocked':
			return screen({
				lines: [
					`### ${emoji('error')} 이 설명으로는 만들 수 없어요`,
					'실제 사람을 흉내 내거나 불쾌한 내용이 있으면 만들지 않아요. 이름 대신 나이, 높낮이, 말투로 설명해 주세요.',
					NOT_COUNTED
				],
				rows: [[createButton('다시 쓰기'), listButton()]]
			});
		case 'full':
			return screen({
				lines: [
					`### ${emoji('info')} 목소리를 더 저장할 수 없어요`,
					`한 사람이 ${LAB_VOICE_LIMIT}개까지 가질 수 있어요. 안 쓰는 목소리를 지우면 새로 만들 수 있어요.`
				],
				rows: [[listButton('목록에서 고르기', ButtonStyle.Primary)]]
			});
		case 'daily':
			return screen({
				lines: [
					`### ${emoji('clock')} 오늘은 다 만들었어요`,
					`하루에 ${LAB_DAILY_LIMIT}번 만들 수 있어요. <t:${Math.floor(resetAt.getTime() / 1000)}:R> 다시 만들 수 있어요.`
				],
				rows: [[listButton()]]
			});
		case 'busy':
			return screen({
				lines: [`### ${emoji('hourglass')} 이미 목소리를 만들고 있어요`, '한 번에 하나씩 만들 수 있어요.'],
				rows: [[button(voiceLabId.encode('resume'), '만드는 화면 열기', ButtonStyle.Primary), listButton()]]
			});
		case 'crowded':
			return screen({
				lines: [`### ${emoji('hourglass')} 지금은 기다리는 사람이 많아요`, '몇 분 뒤에 다시 시도해 주세요.', NOT_COUNTED],
				rows: [[createButton('다시 하기'), listButton()]]
			});
		case 'tooOften':
			return screen({
				lines: [
					`### ${emoji('clock')} 잠깐 쉬었다가 해 주세요`,
					'짧은 시간에 여러 번 시도했어요. 10분 뒤에 다시 시도해 주세요.',
					NOT_COUNTED
				],
				rows: [[listButton()]]
			});
		case 'down':
			return screen({
				lines: [
					`### ${emoji('error')} 지금은 목소리를 만들 수 없어요`,
					'목소리 서버가 쉬고 있어요. 잠시 후 다시 시도해 주세요. 채팅은 기본 음성으로 읽어요.'
				],
				rows: [[homeButton()]]
			});
		case 'failed':
			return screen({
				lines: [
					`### ${emoji('error')} 후보를 만들지 못했어요`,
					'잠시 후 다시 시도해 주세요. 계속 안 되면 설명을 조금 바꿔 보세요.',
					NOT_COUNTED
				],
				rows: [[createButton('다시 만들기'), listButton()]]
			});
	}
}

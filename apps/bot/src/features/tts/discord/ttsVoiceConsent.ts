import { emoji } from '@sirubot/utils';
import type { ConfirmOptions } from '../../../lib/confirmation.ts';
import type { TtsVoice, TtsVoiceVisibility } from '../application/ttsService.ts';
import { josa } from '../../../lib/josa.ts';
import { TTS_PANEL_LANGUAGES } from './views/ttsView.ts';

export const TTS_VOICE_VISIBILITY_LABELS: Record<TtsVoiceVisibility, string> = { private: '나만 쓰기', public: '모두에게 공개' };

function formatMegabytes(bytes: number): string {
	return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export interface CloneConsentInput {
	name: string;
	filename: string;
	sizeBytes: number;
	visibility: TtsVoiceVisibility | undefined;
	languages: readonly string[];
}

export function cloneConsentOptions(input: CloneConsentInput): ConfirmOptions {
	const visibilityLine =
		input.visibility === 'public'
			? '**모두에게 공개**로 만들면 시루봇이 있는 **모든 서버의 누구나** 이 목소리로 낭독할 수 있어요.'
			: '지금은 나만 쓸 수 있어요. 나중에 공개하면 모든 서버의 누구나 쓸 수 있어요.';
	return {
		title: `${emoji('warning')} 음성을 복제하기 전에 꼭 읽어 주세요`,
		body: [
			{
				bullets: [
					'내 목소리이거나 **목소리 주인에게 복제 동의를 받은 경우에만** 진행해 주세요. 다른 사람의 목소리를 허락 없이 복제하면 권리 침해나 사칭이 될 수 있어요.',
					'복제한 음성의 사용과 그 결과에 대한 **모든 책임은 복제한 회원님에게 있어요.**',
					'올린 오디오 파일은 음성 합성을 위해 시루봇의 TTS 서버로 보내지고, 이 복제 음성을 지울 때까지 보관돼요.',
					visibilityLine
				]
			}
		],
		summary: `이름 **${input.name}** · 파일 ${input.filename} (${formatMegabytes(input.sizeBytes)}) · ${TTS_VOICE_VISIBILITY_LABELS[input.visibility ?? 'private']} · 언어 ${voiceLanguagesText(input.languages)}`,
		acknowledgement: '버튼을 누르면 위 내용을 확인하고 동의한 것으로 봐요.',
		confirmLabel: '동의하고 복제하기',
		confirmStyle: 'primary'
	};
}

export function publicVisibilityOptions(voiceName: string): ConfirmOptions {
	return {
		title: '이 음성을 모두에게 공개할까요?',
		body: [
			{
				bullets: [
					`공개하면 시루봇이 있는 모든 서버의 누구나 **${voiceName}** 음성으로 낭독할 수 있어요.`,
					'목소리 주인이 공개 사용까지 동의했는지 확인해 주세요. 책임은 회원님에게 있어요.'
				]
			}
		],
		confirmLabel: '공개하기',
		confirmStyle: 'primary'
	};
}

export function deleteVoiceOptions(voice: TtsVoice | undefined, ownedByRequester: boolean): ConfirmOptions {
	const name = voice?.name ?? '선택한 복제 음성';
	return {
		title: `복제 음성 **${name}**${josa(name, '을/를')} 지울까요?`,
		body: [
			{
				bullets: [
					'TTS 서버에 있는 원본 오디오도 함께 지워지고 되돌릴 수 없어요.',
					'이 음성을 고른 설정은 기본 음성으로 읽어요.',
					...(voice?.visibility === 'public' ? ['공개 음성이라 다른 사람도 더 이상 쓸 수 없어요.'] : []),
					...(ownedByRequester ? [] : ['다른 사람이 만든 음성이에요. 운영자 권한으로 지워요.'])
				]
			}
		],
		confirmLabel: '지우기'
	};
}

export function voiceLanguagesText(codes: readonly string[]): string {
	return codes.map((code) => TTS_PANEL_LANGUAGES.find((language) => code.startsWith(language.code))?.label ?? code).join(', ');
}

export function voiceSummary(voice: TtsVoice): string {
	return [voice.visibility ? TTS_VOICE_VISIBILITY_LABELS[voice.visibility] : null, voiceLanguagesText(voice.languages) || null]
		.filter((part) => part !== null)
		.join(' · ');
}

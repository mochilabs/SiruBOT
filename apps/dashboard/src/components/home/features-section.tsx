"use client";

import { AutomixStage } from "@/components/home/automix-stage";
import { type ChapterFeature, FeatureChapter } from "@/components/home/feature-chapter";
import { AccentThemePreview } from "@/components/home/previews/accent-theme-preview";
import { AiChatPreview } from "@/components/home/previews/ai-chat-preview";
import { AudioFilterPreview } from "@/components/home/previews/audio-filter-preview";
import { ChatTtsPreview } from "@/components/home/previews/chat-tts-preview";
import { BotProfilePreview, EmojiMakerPreview, LinkEmbedPreview } from "@/components/home/previews/chat-utils-previews";
import { CustomCommandPreview } from "@/components/home/previews/custom-command-preview";
import { MemberGreetingPreview } from "@/components/home/previews/member-greeting-preview";
import { PlayerPreview } from "@/components/home/previews/player-preview";
import { SocialAlertPreview } from "@/components/home/previews/social-alert-preview";
import { WebPlayerMock } from "@/components/home/previews/web-player-mock";
import { SiruIcon } from "@/components/home/siru-icon";
import { StackedPreviews } from "@/components/home/stacked-previews";
import type { SiruIconName } from "@/lib/brand-assets";

const FEATURE_GROUPS: ReadonlyArray<{ icon: SiruIconName; name: string; features: readonly string[] }> = [
	{
		icon: "headphone",
		name: "음악",
		features: ["웹 실시간 플레이어", "오토믹스 · 크로스페이드", "10밴드 EQ · 오디오 필터", "싱크 가사", "추천곡 자동재생", "스폰서 구간 건너뛰기", "플레이리스트 · 즐겨찾기", "채팅 TTS"],
	},
	{
		icon: "dashboard",
		name: "서버 운영",
		features: ["웹 대시보드 · 통계", "역할 패널", "문의 티켓", "임시 음성 채널", "입장 · 퇴장 환영 카드", "예약 메시지", "커스텀 명령어", "서버별 봇 프로필"],
	},
	{
		icon: "speech",
		name: "AI · 소식",
		features: ["AI 대화", "대화 기억", "AI 도구 실행", "YouTube · Twitch · Chzzk 알림", "날씨", "택배 조회", "별자리 운세", "프로필 카드"],
	},
	{
		icon: "gamepad",
		name: "커뮤니티 · 놀이",
		features: ["추첨 이벤트", "스타보드", "생일 알림", "출석 체크", "숫자 세기", "주사위 · 가위바위보", "숫자 맞히기", "이모지 만들기"],
	},
];

const section = "border-t border-border-subtle py-20 sm:py-28";
const container = "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8";

const MUSIC: readonly ChapterFeature[] = [
	{ title: "곡이 바뀌어도 흐름은 그대로", description: "오토믹스가 두 곡의 박자를 맞추고, 곡마다 어울리는 전환 효과를 골라 이어 붙여요.", preview: <AutomixStage /> },
	{
		title: "10밴드 EQ로 내 취향대로",
		description: "베이스 부스트, 나이트코어, 노래방 같은 필터를 한 번에 바꾸고, 싱크 가사가 곡 속도에 맞춰 따라와요.",
		preview: <AudioFilterPreview />,
	},
	{
		title: "재생도 설정도 웹에서 바로",
		description: "Discord에서 쓰던 플레이어를 브라우저에서도 그대로 써요. 재생, 건너뛰기, 대기열을 명령어 없이 바꿔요.",
		steps: 2,
		preview: (step) => (
			<StackedPreviews
				active={step}
				cards={[
					{ label: "웹 플레이어", content: <WebPlayerMock /> },
					{ label: "Discord", content: <PlayerPreview /> },
				]}
			/>
		),
	},
	{ title: "마이크 없이도 같이 떠들어요", description: "채팅을 음성 채널에서 읽어줘요. 노래가 나오는 중에도 곡 위에 겹쳐 들려요.", preview: <ChatTtsPreview /> },
];

const CHAT: readonly ChapterFeature[] = [
	{ title: "말로 부탁해도 알아들어요", description: "시루를 멘션하면 대화 맥락을 기억하고 음악, 날씨, 택배 조회를 직접 실행해요.", preview: <AiChatPreview /> },
	{ title: "설명만 쓰면 이모지가 나와요", description: "AI가 후보 네 개를 그려주고, 마음에 드는 걸 골라 바로 서버 이모지로 등록해요.", preview: <EmojiMakerPreview /> },
	{ title: "안 뜨던 링크 미리보기도", description: "X, Instagram, Pixiv 링크를 올리면 시루가 내용이 보이는 카드로 고쳐 보여줘요.", preview: <LinkEmbedPreview /> },
];

const SERVER: readonly ChapterFeature[] = [
	{ title: "좋아하는 방송, 바로 알려줘요", description: "YouTube 새 영상, Twitch와 치지직 방송 시작을 원하는 채널에 알려요.", preview: <SocialAlertPreview /> },
	{
		title: "우리 서버만의 시루로",
		description: "자주 하는 안내는 커스텀 명령어로 만들고, 봇 이름과 프로필도 서버마다 따로 꾸며요.",
		steps: 2,
		preview: (step) => (
			<StackedPreviews
				active={step}
				cards={[
					{ label: "커스텀 명령어", content: <CustomCommandPreview /> },
					{ label: "봇 프로필", content: <BotProfilePreview /> },
				]}
			/>
		),
	},
	{ title: "시루 색도 우리 서버에 맞게", description: "음악 카드, 버튼, 진행 바에 쓰이는 강조 색을 여섯 가지 중에서 골라요.", preview: <AccentThemePreview /> },
	{ title: "움직이는 환영 카드로 인사해요", description: "GIF 배경을 올리면 새 멤버를 움직이는 카드로 맞아요. 글자, 아바타, 배경은 웹에서 바로 바꿔요.", preview: <MemberGreetingPreview /> },
];

export function FeaturesSection() {
	return (
		<div id="features">
			<FeatureChapter icon="headphone" name="음악" title="음악은 끊기지 않게." features={MUSIC} />
			<FeatureChapter icon="speech" name="AI · 채팅" title="채팅방이 더 똑똑해져요." features={CHAT} />
			<FeatureChapter icon="dashboard" name="서버 꾸미기" title="우리 서버답게 꾸며요." features={SERVER} />

			<section className={section}>
				<div className={container}>
					<h2 className="break-keep text-2xl font-black tracking-[-0.035em] text-foreground sm:text-4xl">시루가 할 수 있는 일</h2>
					<div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-12 lg:grid-cols-4 lg:gap-x-10">
						{FEATURE_GROUPS.map((group) => (
							<div key={group.name} className="min-w-0">
								<h3 className="flex items-center gap-2 text-base font-extrabold text-foreground">
									<SiruIcon name={group.icon} size={20} />
									{group.name}
								</h3>
								<ul className="mt-4 space-y-3 border-t border-border-subtle pt-4">
									{group.features.map((feature) => (
										<li key={feature} className="break-keep text-sm font-medium text-muted-foreground">
											{feature}
										</li>
									))}
								</ul>
							</div>
						))}
					</div>
				</div>
			</section>
		</div>
	);
}

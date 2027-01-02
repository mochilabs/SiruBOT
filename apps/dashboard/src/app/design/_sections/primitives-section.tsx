"use client";

import { useState } from "react";
import { Home, Search, Settings, Volume2 } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import { Field } from "@/components/primitives/field";
import { SectionLabel } from "@/components/primitives/section-label";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { StatusDot } from "@/components/primitives/status-dot";
import { FeatureRow } from "@/components/servers/feature-list";
import { getFeature } from "@/components/servers/feature-registry";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ColorPicker } from "@/components/ui/color-picker";
import { DateTimePicker, TimePicker } from "@/components/ui/date-time-picker";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { Input } from "@/components/ui/input";
import { SkeletonCard, SkeletonCircle, SkeletonLine } from "@/components/ui/skeleton";
import { RangeSlider, Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { kstNow } from "@/lib/date-time";

import { SectionHeader, Showcase, ShowcaseRow } from "./shared";

const REPEAT_OPTIONS = [
	{ value: "off", label: "반복 없음" },
	{ value: "track", label: "한 곡" },
	{ value: "queue", label: "전체" },
] as const;

const REPEAT_DESCRIPTIONS: Record<(typeof REPEAT_OPTIONS)[number]["value"], string> = {
	off: "대기열이 끝나면 재생을 멈춰요.",
	track: "지금 재생 중인 곡을 계속 반복해요.",
	queue: "대기열의 곡을 처음부터 다시 반복해요.",
};

const SCOPE_OPTIONS = [
	{ value: "all", label: "모든 채널" },
	{ value: "channels", label: "특정 채널" },
] as const;

const DEMO_WELCOME_FEATURE = getFeature("welcome");
const DEMO_STARBOARD_FEATURE = getFeature("starboard");
const DEMO_MUSIC_FEATURE = getFeature("music");

const tabItems = [
	{ value: "overview", label: "개요", icon: <Home size={14} /> },
	{ value: "settings", label: "설정", icon: <Settings size={14} /> },
	{ value: "logs", label: "로그", badge: <Badge size="sm">3</Badge> },
];

export function PrimitivesSection() {
	const [switchVal, setSwitchVal] = useState(true);
	const [sliderVal, setSliderVal] = useState(120);
	const [runAt, setRunAt] = useState(() => kstNow(90));
	const [sendTime, setSendTime] = useState("09:00");
	const [cooldownVal, setCooldownVal] = useState(30);
	const [fillOffset, setFillOffset] = useState(12);
	const [fillCrossfade, setFillCrossfade] = useState(3000);
	const [fillRange, setFillRange] = useState<[number, number]>([20, 60]);
	const [dismissableDemo, setDismissableDemo] = useState(true);
	const [accentColor, setAccentColor] = useState("#ffdaff");
	const [selectedEmoji, setSelectedEmoji] = useState<string | null>("🎮");
	const [requiredEmoji, setRequiredEmoji] = useState<string | null>("✅");
	const [repeatMode, setRepeatMode] = useState<(typeof REPEAT_OPTIONS)[number]["value"]>("off");
	const [scopeMode, setScopeMode] = useState<(typeof SCOPE_OPTIONS)[number]["value"]>("all");
	const [openedFeature, setOpenedFeature] = useState<string | null>(null);

	return (
		<>
			<SectionHeader
				id="primitives"
				title="Primitives"
				description="shadcn 기반 UI 컴포넌트"
			/>
			<Showcase className="space-y-8">
				<ShowcaseRow label="Button variants">
					<Button>default</Button>
					<Button variant="primary">primary</Button>
					<Button variant="secondary">secondary</Button>
					<Button variant="ghost">ghost</Button>
					<Button variant="danger">danger</Button>
					<Button variant="outline">outline</Button>
					<Button variant="icon" icon={<Settings size={18} />} aria-label="설정" />
					<Button variant="state-toggle" active>
						active
					</Button>
					<Button variant="cta">cta</Button>
					<Button variant="link">link</Button>
				</ShowcaseRow>

				<ShowcaseRow label="Button sizes">
					<Button size="sm">sm</Button>
					<Button size="md">md</Button>
					<Button size="lg">lg</Button>
				</ShowcaseRow>

				<ShowcaseRow label="Card" block>
					<div className="flex flex-wrap items-start gap-4 rounded-card bg-background p-4">
						<Card className="max-w-xs">
							<CardHeader>
								<CardTitle>Card title</CardTitle>
								<CardDescription>Card description</CardDescription>
							</CardHeader>
							<CardContent>
								<p className="text-sm text-muted-foreground">카드 콘텐츠 영역</p>
							</CardContent>
							<CardFooter>
								<Button size="sm">확인</Button>
							</CardFooter>
						</Card>
						<Card variant="muted" className="max-w-xs">
							<CardHeader>
								<CardTitle>Muted</CardTitle>
							</CardHeader>
							<CardContent>
								<p className="text-sm text-muted-foreground">bg-muted</p>
							</CardContent>
						</Card>
						<Card variant="raised" className="max-w-xs">
							<CardHeader>
								<CardTitle>Raised</CardTitle>
							</CardHeader>
							<CardContent>
								<p className="text-sm text-muted-foreground">shadow-sm</p>
							</CardContent>
						</Card>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="Input / Textarea">
					<Input placeholder="텍스트 입력" className="max-w-xs" />
					<Input placeholder="비활성화" disabled className="max-w-xs" />
					<Input defaultValue="잘못된 값" aria-invalid className="max-w-xs" />
					<Textarea aria-label="여러 줄 입력 예시" placeholder="여러 줄 입력" className="max-w-md" />
				</ShowcaseRow>

				<ShowcaseRow label="ColorPicker" block>
					<div className="grid items-start gap-4 sm:grid-cols-2">
						<Field label="강조색" description="팔레트를 드래그하거나 HEX로 입력해요.">
							<ColorPicker value={accentColor} label="강조색" onChange={setAccentColor} />
						</Field>
						<Field label="비활성화">
							<ColorPicker value="#a3416f" label="비활성 색" onChange={() => {}} disabled />
						</Field>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="DateTimePicker · TimePicker" block>
					<div className="grid items-start gap-4 sm:grid-cols-3">
						<Field label="일시 (한국 시간)" description="지금부터 1분 뒤 ~ 30일 안만 고를 수 있어요.">
							{({ id, describedBy }) => (
								<DateTimePicker id={id} aria-describedby={describedBy} value={runAt} onChange={setRunAt} min={kstNow(1)} max={kstNow(60 * 24 * 30)} />
							)}
						</Field>
						<Field label="보내는 시각" description="날짜 없이 시각만 골라요.">
							{({ id, describedBy }) => <TimePicker id={id} aria-describedby={describedBy} value={sendTime} onChange={setSendTime} />}
						</Field>
						<Field label="비활성화">
							{({ id }) => <DateTimePicker id={id} value="" onChange={() => {}} disabled />}
						</Field>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="EmojiPicker" block>
					<div className="grid items-start gap-4 sm:grid-cols-3">
						<Field label="선택 이모지" description="카테고리, 검색, 붙여넣기로 유니코드 이모지를 고를 수 있어요.">
							<EmojiPicker value={selectedEmoji} onChange={setSelectedEmoji} />
						</Field>
						<Field label="필수 이모지" description="반응형 역할 패널처럼 지우기를 숨길 때 써요.">
							<EmojiPicker value={requiredEmoji} onChange={setRequiredEmoji} required />
						</Field>
						<Field label="비활성화">
							<EmojiPicker value="🔔" onChange={() => {}} disabled />
						</Field>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="Field" block>
					<div className="grid items-start gap-4 sm:grid-cols-3">
						<Field label="기본 필드" description="설명 문구가 아래에 표시돼요.">
							{({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} placeholder="값 입력" />}
						</Field>
						<Field label="필수 필드" required>
							{({ id, invalid }) => <Input id={id} aria-invalid={invalid || undefined} placeholder="반드시 입력" />}
						</Field>
						<Field label="오류 필드" error="값이 올바르지 않아요.">
							{({ id, describedBy, invalid }) => (
								<Input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} defaultValue="오류" />
							)}
						</Field>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="Badge">
					<Badge>default</Badge>
					<Badge variant="primary">primary</Badge>
					<Badge variant="success" dot>
						success
					</Badge>
					<Badge variant="warning" dot>
						warning
					</Badge>
					<Badge variant="danger" dot>
						danger
					</Badge>
					<Badge variant="info">info</Badge>
					<Badge variant="discord">BOT</Badge>
					{dismissableDemo ? (
						<Badge variant="primary" dismissible onDismiss={() => setDismissableDemo(false)}>
							dismissible
						</Badge>
					) : (
						<Button size="sm" variant="ghost" onClick={() => setDismissableDemo(true)}>
							배지 되돌리기
						</Button>
					)}
				</ShowcaseRow>

				<ShowcaseRow label="StatusDot">
					<StatusDot status="ready" label="READY" />
					<StatusDot status="idle" label="IDLE" />
					<StatusDot status="connecting" label="CONNECTING" />
					<StatusDot status="disconnected" label="DISCONNECTED" />
					<StatusDot status="errored" label="ERRORED" />
					<div className="flex items-center gap-2">
						<StatusDot size="sm" status="ready" />
						<StatusDot size="md" status="ready" />
						<StatusDot size="lg" status="ready" />
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="SectionLabel">
					<SectionLabel as="p">최근 재생</SectionLabel>
					<SectionLabel as="p">플레이리스트</SectionLabel>
					<SectionLabel as="p" className="px-0">
						패딩 없음
					</SectionLabel>
				</ShowcaseRow>

				<ShowcaseRow label="EmptyState" block>
					<div className="grid items-start gap-4 md:grid-cols-2">
						<EmptyState title="아직 곡이 없어요." description="플레이리스트를 채워보세요." />
						<EmptyState
							size="sm"
							icon={Search}
							title="검색 결과가 없어요."
							description="다른 검색어로 다시 찾아보세요."
							action={<Button size="sm">다시 검색</Button>}
							secondaryAction={<Button size="sm" variant="ghost">초기화</Button>}
						/>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="Avatar">
					<Avatar fallback="시" size="xs" />
					<Avatar fallback="시" size="sm" />
					<Avatar fallback="시" size="md" ring />
					<Avatar fallback="시" size="lg" ring />
					<Avatar fallback="A" size="md" status="online" />
					<Avatar fallback="B" size="md" status="idle" />
					<Avatar fallback="C" size="md" status="dnd" />
					<Avatar fallback="D" size="md" status="offline" />
				</ShowcaseRow>

				<ShowcaseRow label="Skeleton" block>
					<div className="rounded-card bg-background p-4">
						<div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
							<SkeletonCard lines={3} avatar />
							<SkeletonCard lines={2} avatar={false} />
						</div>
						<div className="mt-4 flex items-center gap-3">
							<SkeletonLine width="200px" />
							<SkeletonCircle size="h-12 w-12" />
						</div>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="Tabs">
					<Tabs defaultValue="overview">
						<TabsList>
							{tabItems.map((item) => (
								<TabsTrigger key={item.value} value={item.value}>
									<span className="inline-flex items-center gap-1.5">
										{item.icon}
										{item.label}
										{item.badge}
									</span>
								</TabsTrigger>
							))}
						</TabsList>
						<TabsContent value="overview">
							<p className="text-sm text-muted-foreground">개요 패널 내용이에요.</p>
						</TabsContent>
						<TabsContent value="settings">
							<p className="text-sm text-muted-foreground">설정 패널 내용이에요.</p>
						</TabsContent>
						<TabsContent value="logs">
							<p className="text-sm text-muted-foreground">로그 패널 내용이에요.</p>
						</TabsContent>
					</Tabs>
				</ShowcaseRow>

				<ShowcaseRow label="Slider" block>
					<div className="grid w-full gap-8 sm:grid-cols-2">
						<div className="space-y-6">
							<Slider value={sliderVal} onChange={setSliderVal} max={150} reference={100} resetValue={10} label="음악 볼륨" description="100% 기준선, 넘으면 진하게. 두 번 누르면 기본값(10%)." formatValue={(v) => `${v}%`} />
							<Slider value={fillCrossfade} onChange={setFillCrossfade} min={500} max={15000} step={100} label="겹치기 길이" formatValue={(v) => `${(v / 1000).toFixed(1)}초`} />
							<Slider value={cooldownVal} onChange={setCooldownVal} max={60} step={5} label="쿨다운 (12칸 이하면 눈금)" formatValue={(v) => `${v}초`} />
							<RangeSlider value={fillRange} onChange={setFillRange} label="범위" formatValue={(v) => `${v}%`} />
							<Slider value={40} disabled label="비활성" formatValue={(v) => `${v}%`} />
						</div>
						<div className="space-y-6">
							<Slider value={fillOffset} onChange={setFillOffset} min={-40} max={40} size="sm" label="가로 위치 (sm, 0 기준)" formatValue={(v) => `${v}px`} />
							<Field label="Field 안 (hideLabel)" description="라벨을 숨기면 값이 알약 옆에 붙어요.">
								<Slider value={cooldownVal} onChange={setCooldownVal} max={60} step={5} label="쿨다운" hideLabel formatValue={(v) => `${v}초`} />
							</Field>
							<div className="max-w-60">
								<Slider value={sliderVal} onChange={setSliderVal} max={150} label="볼륨" icon={<Volume2 size={16} />} formatValue={(v) => `${v}%`} />
							</div>
						</div>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="Switch">
					<Switch checked={switchVal} onChange={setSwitchVal} label="알림 받기" />
					<Switch checked={!switchVal} onChange={(v) => setSwitchVal(!v)} label="자동 재생" />
					<Switch checked disabled label="활성화" size="sm" />
					<Switch checked={false} disabled label="비활성화" size="sm" />
				</ShowcaseRow>

				<ShowcaseRow label="SegmentedControl" block>
					<div className="flex flex-wrap items-start gap-6">
						<Field label="반복 모드" description={REPEAT_DESCRIPTIONS[repeatMode]}>
							<SegmentedControl label="반복 모드" value={repeatMode} options={REPEAT_OPTIONS} onChange={setRepeatMode} />
						</Field>
						<Field label="동작 범위 (sm)">
							<SegmentedControl label="동작 범위" size="sm" value={scopeMode} options={SCOPE_OPTIONS} onChange={setScopeMode} />
						</Field>
						<Field label="비활성화">
							<SegmentedControl label="비활성 세그먼트" value="off" options={REPEAT_OPTIONS} onChange={() => {}} disabled />
						</Field>
					</div>
				</ShowcaseRow>

				<ShowcaseRow label="FeatureRow (기능 목록 행)" block>
					<ul className="space-y-0.5 rounded-card bg-background p-2">
						<FeatureRow
							feature={DEMO_WELCOME_FEATURE}
							status={{ text: "#환영, 카드 이미지", tone: "default" }}
							onOpen={() => setOpenedFeature(DEMO_WELCOME_FEATURE.label)}
						/>
						<FeatureRow
							feature={DEMO_STARBOARD_FEATURE}
							status={{ text: "채널을 골라 주세요", tone: "warning" }}
							onOpen={() => setOpenedFeature(DEMO_STARBOARD_FEATURE.label)}
						/>
						<FeatureRow
							feature={DEMO_MUSIC_FEATURE}
							status={{ text: "볼륨 10%, 반복 없음, 추천곡 끔", tone: "default" }}
							onOpen={() => setOpenedFeature(DEMO_MUSIC_FEATURE.label)}
						/>
					</ul>
					<p className="mt-2 text-xs text-muted-foreground">
						{openedFeature ? `${openedFeature} 행을 눌렀어요.` : "행을 누르면 기능 화면으로 가요. 켜고 끄기는 기능 화면 헤더에서 해요."}
					</p>
				</ShowcaseRow>
			</Showcase>
		</>
	);
}

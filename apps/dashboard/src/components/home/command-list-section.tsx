import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

const FEATURED_COMMANDS = [
	{ cmd: "/재생", desc: "제목이나 링크로 음성 채널에 노래를 재생해요." },
	{ cmd: "/현재곡", desc: "재생 중인 곡 정보와 조작 컨트롤러를 띄워요." },
	{ cmd: "/대기열", desc: "대기 중인 곡 목록을 보고 순서를 관리해요." },
	{ cmd: "/음악 필터", desc: "10밴드 EQ와 나이트코어·8D 필터를 적용해요." },
	{ cmd: "@시루", desc: "맥락을 기억하는 AI 시루와 대화하고 도구를 실행해요." },
	{ cmd: "/tts", desc: "음성 채널 채팅을 시루가 목소리로 읽어줘요." },
] as const;

export function CommandListSection() {
	return (
		<section id="commands" className="relative border-t border-border-subtle py-16 sm:py-24">
			<div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
				<div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
					<div className="space-y-1.5">
						<h2 className="break-keep text-2xl font-black tracking-[-0.035em] text-foreground sm:text-3xl">
							대표 명령어
						</h2>
						<p className="break-keep text-sm font-medium text-muted-foreground">
							Discord 채팅창에 <span className="font-bold text-primary-text">/</span>만 입력하면 바로 자동완성으로 쓸 수 있어요.
						</p>
					</div>

					<Link
						href="/servers"
						className="group inline-flex min-h-11 shrink-0 items-center gap-1 self-start text-sm font-bold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:self-auto"
					>
						<span>전체 명령어·설정 보기</span>
						<ArrowUpRight
							size={15}
							aria-hidden
							className="transition-transform duration-fast group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
						/>
					</Link>
				</div>

				<ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{FEATURED_COMMANDS.map((item) => (
						<li
							key={item.cmd}
							className="rounded-card bg-surface-1 p-4 ring-1 ring-border-subtle"
						>
							<p className="text-sm font-extrabold text-primary-text">{item.cmd}</p>
							<p className="mt-1 break-keep text-xs font-medium leading-relaxed text-muted-foreground">
								{item.desc}
							</p>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

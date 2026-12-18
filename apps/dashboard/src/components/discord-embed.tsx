import { getAppBaseUrl } from "@/lib/discord-embed";

/**
 * React가 <link>를 <head>로 끌어올리므로 어디서든 렌더 가능(인라인 <script>는 불가).
 * 요청 헤더를 읽으면 라우트 전체가 동적 렌더링이 되므로 빌드 시점의 앱 URL을 쓴다.
 */
export function DiscordEmbedLink({ name }: { name: string }) {
	return <link rel="discord:component-embed" type="application/json" href={`${getAppBaseUrl()}/embeds/${name}.json`} />;
}

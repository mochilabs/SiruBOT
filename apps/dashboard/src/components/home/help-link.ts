// 서포트 서버 주소가 없는 환경에서는 GitHub 이슈로 안내해요.
const SUPPORT_SERVER = process.env.NEXT_PUBLIC_SUPPORT_SERVER;

export const HELP_LINK = SUPPORT_SERVER
	? { href: SUPPORT_SERVER, label: "서포트 서버 가기" }
	: { href: "https://github.com/mochiLabs/SiruBOT/issues", label: "GitHub에 남기기" };

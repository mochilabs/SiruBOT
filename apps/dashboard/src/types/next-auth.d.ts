import { type DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      isAdmin?: boolean;
    } & DefaultSession["user"];
    // 봇 초대와 로그인을 한 번에 했을 때 Discord 토큰 응답이 알려 준 서버
    invitedGuildId?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    accessTokenExpires?: number; // epoch ms
    refreshRetryAt?: number; // 일시적 갱신 실패 후 재시도 쿨다운 (epoch ms)
    id?: string;
    invitedGuildId?: string;
  }
}

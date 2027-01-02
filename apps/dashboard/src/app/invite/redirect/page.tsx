import { InviteRedirectClient } from "./invite-redirect-client";

interface InviteRedirectPageProps {
  searchParams: Promise<{ error?: string; guild_id?: string; state?: string }>;
}

export default async function InviteRedirectPage({ searchParams }: InviteRedirectPageProps) {
  const { error, guild_id: guildId, state } = await searchParams;
  return <InviteRedirectClient error={error ?? null} guildId={guildId ?? null} state={state ?? null} />;
}

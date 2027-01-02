import { redirect } from "next/navigation";

import Container from "@/components/container";
import { auth } from "@/lib/auth";
import { loginPath } from "@/lib/login-path";
import { fetchProfileHoroscope, getProfileActivity, getProfileBirthday } from "@/lib/profile-stats";

import { ProfileView } from "./profile-view";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect(loginPath("/profile"));
  }

  const userId = session.user.id;
  const birthdayPromise = getProfileBirthday(userId);
  // The fortune only needs the zodiac, so it runs alongside the activity queries.
  const fortunePromise = birthdayPromise.then((birthday) => (birthday.zodiac ? fetchProfileHoroscope(birthday.zodiac) : null));
  const [birthday, activity, fortune] = await Promise.all([birthdayPromise, getProfileActivity(userId), fortunePromise]);

  return (
    <Container>
      <ProfileView
        user={{
          id: userId,
          name: session.user.name ?? userId,
          image: session.user.image ?? null,
          isAdmin: session.user.isAdmin === true,
        }}
        birthday={birthday}
        fortune={fortune}
        music={activity.music}
        games={activity.games}
        attendance={activity.attendance}
      />
    </Container>
  );
}

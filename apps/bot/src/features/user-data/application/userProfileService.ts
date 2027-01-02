import type { PrismaClient } from '@sirubot/prisma';
import { isValidBirthday } from '@sirubot/utils/birthday';
import type { Attendance, GameRecords } from '../../games/index.ts';
import { buildProfileCardData, type ProfileCardData } from './profileCardData.ts';

export { isValidBirthday };

export function isValidIntro(intro: string): boolean {
	const trimmed = intro.trim();
	return trimmed.length >= 1 && trimmed.length <= 120;
}

export interface UserProfileDeps {
	db: PrismaClient;
	getGameRecords: () => Pick<GameRecords, 'getRpsStats' | 'getGuessBest'>;
	getAttendance: () => Pick<Attendance, 'currentStreak'>;
}

export class UserProfileService {
	public constructor(private readonly deps: UserProfileDeps) {}

	public getProfile(userId: string) {
		return this.deps.db.user.findUnique({ where: { id: userId } });
	}

	public async setBirthday(userId: string, month: number, day: number): Promise<boolean> {
		if (!isValidBirthday(month, day)) return false;
		await this.deps.db.user.upsert({
			where: { id: userId },
			create: { id: userId, birthMonth: month, birthDay: day },
			update: { birthMonth: month, birthDay: day }
		});
		return true;
	}

	public async clearBirthday(userId: string): Promise<boolean> {
		const profile = await this.getProfile(userId);
		if (!profile || profile.birthMonth == null || profile.birthDay == null) return false;
		await this.deps.db.user.update({
			where: { id: userId },
			data: { birthMonth: null, birthDay: null }
		});
		return true;
	}

	public async setIntro(userId: string, intro: string): Promise<boolean> {
		const trimmed = intro.trim();
		if (!isValidIntro(trimmed)) return false;
		await this.deps.db.user.upsert({
			where: { id: userId },
			create: { id: userId, intro: trimmed },
			update: { intro: trimmed }
		});
		return true;
	}

	public async clearIntro(userId: string): Promise<boolean> {
		const profile = await this.getProfile(userId);
		if (!profile?.intro) return false;
		await this.deps.db.user.update({ where: { id: userId }, data: { intro: null } });
		return true;
	}

	public buildCardData(targetUserId: string, viewerUserId: string, guildId: string | null): Promise<ProfileCardData> {
		return buildProfileCardData(
			{
				db: this.deps.db,
				gameRecords: this.deps.getGameRecords(),
				attendance: this.deps.getAttendance(),
				getProfile: (id) => this.getProfile(id)
			},
			targetUserId,
			viewerUserId,
			guildId
		);
	}
}

import { BoundedMap } from '@sirubot/utils/boundedMap';

const REMEMBERED_MESSAGES = 10_000;

/** 이 프로세스가 버튼을 받는 메시지예요. 여기 없는 세션 화면은 봇이 다시 켜지기 전에 그린 것이라 버튼을 받을 곳이 없어요. */
export class SessionMessages {
	private readonly known = new BoundedMap<string, true>(REMEMBERED_MESSAGES);

	public remember(messageId: string): void {
		this.known.set(messageId, true);
	}

	public has(messageId: string): boolean {
		return this.known.has(messageId);
	}
}

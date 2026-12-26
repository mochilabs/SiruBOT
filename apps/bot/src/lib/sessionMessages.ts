import { BoundedMap } from '@sirubot/utils/boundedMap';

const REMEMBERED_MESSAGES = 10_000;

/** 이 프로세스가 버튼을 받는 메시지예요. 여기 없는 세션 화면은 봇이 다시 켜지기 전에 그렸거나 시간이 지나 끝난 것이라 버튼을 받을 곳이 없어요. */
export class SessionMessages {
	private readonly known = new BoundedMap<string, symbol>(REMEMBERED_MESSAGES);

	/** 돌려준 값은 이 메시지를 맡은 세션의 표시예요. 끝날 때 `forget`에 넘겨요. */
	public remember(messageId: string): symbol {
		const claim = Symbol(messageId);
		this.known.set(messageId, claim);
		return claim;
	}

	/** 그사이 새 세션이 같은 메시지를 맡았으면 그대로 둬요. */
	public forget(messageId: string, claim: symbol): void {
		if (this.known.get(messageId) === claim) this.known.delete(messageId);
	}

	public has(messageId: string): boolean {
		return this.known.has(messageId);
	}
}

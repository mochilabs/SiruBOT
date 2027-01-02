/** 응답의 상태와 코드를 정해서 알리는 실패예요. 회로 차단기에는 세지 않아요. */
export class CrawlError extends Error {
	public constructor(
		public readonly status: number,
		public readonly code: string,
		message: string
	) {
		super(message);
		this.name = 'CrawlError';
	}
}

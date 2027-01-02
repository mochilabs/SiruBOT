import { describe, expect, it } from 'vitest';
import { libraryId } from '../customIds.ts';
import { playlistImportFeedback, playlistImportModal, playlistLibraryView } from './playlist.ts';

const playlists = Array.from({ length: 12 }, (_, index) => ({
	id: `p${index}`,
	name: `목록 ${index}`,
	description: '즐겨 듣는 노래',
	_count: { tracks: 30 }
}));
const entries = Array.from({ length: 30 }, (_, index) => ({ id: `entry${index}`, track: { title: `곡 ${index}`, artist: '가수' } }));
type Lists = Parameters<typeof playlistLibraryView>[2];
type Detail = Parameters<typeof playlistLibraryView>[3];

describe('플레이리스트 Components V2 보관함', () => {
	it('홈은 5개씩 표시하고 안정적인 ID로 목록을 선택해요', () => {
		const json = playlistLibraryView('test-session', { kind: 'list', page: 2 }, playlists as Lists, null).toJSON();
		expect(json.type).toBe(17);
		const serialized = JSON.stringify(json);
		expect(serialized).toContain('p10');
		expect(serialized).not.toContain('"p9"');
		expect(serialized).toContain('새 플레이리스트');
	});
	it('뒤쪽 곡도 페이지로 접근하고 삭제 선택에는 DB 항목 ID를 써요', () => {
		const detail = { playlist: playlists[0], tracks: entries } as unknown as Detail;
		const json = JSON.stringify(
			playlistLibraryView('test-session', { kind: 'tracks', playlistId: 'p0', page: 5 }, playlists as Lists, detail).toJSON()
		);
		expect(json).toContain('entry25');
		expect(json).toContain('entry29');
		expect(json).not.toContain('entry24');
	});
	it('홈은 대표 그림 옆에 곡 수, 길이, 설명을 쓰고, 설명이 없으면 앞쪽 곡 이름을 써요', () => {
		const lists = [
			{ id: 'a', name: '출근길', description: '아침에 듣는 노래', _count: { tracks: 31 } },
			{ id: 'b', name: '즐겨찾기', description: '즐겨찾기한 음악 목록이에요.', _count: { tracks: 2 } },
			{ id: 'c', name: '빈 목록', description: null, _count: { tracks: 0 } }
		] as Lists;
		const json = playlistLibraryView('s', { kind: 'list', page: 0 }, lists, null, {
			covers: new Map([['a', 'attachment://a.png']]),
			summaries: new Map([
				['a', { durationMs: 7_380_000, firstTitles: ['밤편지'] }],
				['b', { durationMs: 400_000, firstTitles: ['밤편지', 'Ditto'] }]
			])
		}).toJSON();
		const section = json.components.find((item) => item.type === 9);
		expect(JSON.stringify(section)).toContain('attachment://a.png');
		expect(JSON.stringify(section)).toContain('31곡, 2시간 3분\\n-# 아침에 듣는 노래');
		const text = JSON.stringify(json);
		expect(text).toContain('밤편지, Ditto');
		expect(text).not.toContain('즐겨찾기한 음악 목록');
		expect(text).toContain('아직 곡이 없어요');
	});

	it('곡은 영상 제목 대신 곡 이름과 가수, 길이로 보여줘요', () => {
		const track = { title: '음율 - 피차일반 (彼此一般) [가사/Lyrics]', artist: '웅키', source: 'youtube', duration: 200_000 };
		const detail = { playlist: playlists[0], tracks: [{ id: 'e', track }] } as unknown as Detail;
		const json = JSON.stringify(playlistLibraryView('s', { kind: 'tracks', playlistId: 'p0', page: 0 }, playlists as Lists, detail).toJSON());
		expect(json).toContain('**피차일반');
		expect(json).toContain('-# 음율, 03:20');
		expect(json).not.toContain('Lyrics');
	});

	it('한 쪽이 가득 차도 디스코드의 부품 40개 제한을 넘지 않아요', () => {
		const count = (item: unknown): number =>
			item && typeof item === 'object'
				? ('type' in item ? 1 : 0) + Object.values(item).reduce((sum: number, value) => sum + count(value), 0)
				: 0;
		const covers = new Map(playlists.map(({ id }) => [id, 'attachment://x.png']));
		const detail = { playlist: playlists[1], tracks: entries } as unknown as Detail;
		for (const state of [
			{ kind: 'list', page: 1 },
			{ kind: 'tracks', playlistId: 'p1', page: 1 }
		] as const)
			expect(
				count(playlistLibraryView('s', state, playlists as Lists, detail, { feedback: '저장했어요.', covers }).toJSON())
			).toBeLessThanOrEqual(40);
	});

	it('확인 화면은 선택한 제목과 삭제 범위를 보여줘요', () => {
		const detail = { playlist: playlists[0], tracks: entries } as unknown as Detail;
		const json = JSON.stringify(
			playlistLibraryView('test-session', { kind: 'remove', playlistId: 'p0', page: 0, entryId: 'entry2' }, playlists as Lists, detail).toJSON()
		);
		expect(json).toContain('곡 2');
		expect(json).toContain('지금 재생과 대기열은 바뀌지 않아요');
		expect(json).toContain('취소');
	});

	it('한 쪽이면 쪽 버튼을 숨기고, 즐겨찾기에는 지우기 버튼이 없어요', () => {
		const detail = { playlist: { ...playlists[0], name: '즐겨찾기' }, tracks: entries.slice(0, 3) } as unknown as Detail;
		const json = JSON.stringify(
			playlistLibraryView('test-session', { kind: 'tracks', playlistId: 'p0', page: 0 }, playlists as Lists, detail).toJSON()
		);
		expect(json).toContain('전체 재생');
		expect(json).not.toContain('목록 지우기');
		expect(json).not.toContain('library:v1:next');
	});
});

describe('링크로 가져오기 화면', () => {
	const rows = (json: unknown) =>
		(
			json as { components: { type: number; components?: { custom_id?: string; groups?: { components: { custom_id: string }[] }[] }[] }[] }
		).components
			.filter((row) => row.type === 1)
			.map((row) =>
				row.components!.map((item) =>
					item.groups
						? item.groups.flatMap((group) => group.components.map((entry) => libraryId.decode(entry.custom_id)?.action))
						: libraryId.decode(item.custom_id!)?.action
				)
			);

	it('보관함과 목록 화면의 기존 버튼 줄에 들어가고 한 줄 5개를 넘지 않아요', () => {
		const list = playlistLibraryView('s', { kind: 'list', page: 0 }, playlists.slice(0, 2) as Lists, null).toJSON();
		expect(rows(list)).toEqual([['create', ['import']], ['open']]);
		const detail = { playlist: playlists[0], tracks: entries.slice(0, 2) } as unknown as Detail;
		const tracks = playlistLibraryView('s', { kind: 'tracks', playlistId: 'p0', page: 0 }, playlists as Lists, detail).toJSON();
		expect(rows(tracks)).toEqual([['play', ['add', 'import', 'removePick', 'delete']], ['playTrack'], ['home']]);
	});

	it('곡 빼기를 누른 화면에서만 고른 곡을 빼요', () => {
		const detail = { playlist: playlists[0], tracks: entries.slice(0, 2) } as unknown as Detail;
		const view = playlistLibraryView('s', { kind: 'removePick', playlistId: 'p0', page: 0 }, playlists as Lists, detail).toJSON();
		expect(rows(view)).toEqual([['cancel'], ['remove']]);
	});

	it('주소를 꼭 받는 입력 하나만 물어봐요', () => {
		const formId = libraryId.encode('form', { formId: 'f1' });
		const modal = playlistImportModal(formId, true).toJSON();
		expect(libraryId.decode(modal.custom_id)).toEqual({ action: 'form', formId: 'f1' });
		expect(modal.title).toContain('이 플레이리스트로');
		expect(modal.components).toHaveLength(1);
		expect(JSON.stringify(modal)).toContain(`"custom_id":"${libraryId.encode('formValue')}"`);
	});

	it('결과에 담은 곡과 빠진 이유를 써요', () => {
		const base = { playlistId: 'p', playlistName: '출근*길', created: true, added: 1200, duplicates: 0, missing: 2, overLimit: 0 };
		expect(playlistImportFeedback(base)).toContain('출근\\*길** 플레이리스트를 만들고 1,200곡을 담았어요.\n불러오지 못한 곡: 2곡');
		expect(playlistImportFeedback({ ...base, created: false, added: 0, duplicates: 3, missing: 0 })).toContain(
			'새로 담은 곡이 없어요.\n이미 있어서 건너뛴 곡: 3곡'
		);
	});

	it('남이 지은 목록과 곡 이름으로 링크나 멘션을 만들 수 없어요', () => {
		const name = '[무료 니트로](https://evil.example) <@123>';
		const result = { playlistId: 'p0', playlistName: name, created: true, added: 1, duplicates: 0, missing: 0, overLimit: 0 };
		const detail = { playlist: { ...playlists[0], name }, tracks: [{ id: 'e', track: { title: name, artist: name } }] } as unknown as Detail;
		const screens = [
			playlistLibraryView('s', { kind: 'list', page: 0 }, [{ ...playlists[0], name }] as Lists, null),
			playlistLibraryView('s', { kind: 'tracks', playlistId: 'p0', page: 0 }, playlists as Lists, detail)
		].map((view) =>
			view
				.toJSON()
				.components.flatMap((item) => ('content' in item ? [item.content] : []))
				.join('\n')
		);
		for (const text of [...screens, playlistImportFeedback(result)]) {
			expect(text).toContain('무료 니트로');
			expect(text).not.toMatch(/(?<!\\)\[무료 니트로/);
			expect(text).not.toMatch(/(?<!\\)<@123>/);
		}
	});
});

import { settingsId } from '../customIds.ts';
import { SETTINGS_LINKED_PAGES, type SettingsLinkedPage } from './types.ts';

export const SETTINGS_BACK_ID = settingsId.encode('back');

/** 설정 메뉴에서 다른 기능의 화면을 골랐으면 그 이름을 돌려줘요. 그 기능의 핸들러가 이어서 처리해요. */
export function settingsPageOf(customId: string, values: readonly string[]): SettingsLinkedPage | null {
	if (settingsId.decode(customId)?.action !== 'navigate') return null;
	return SETTINGS_LINKED_PAGES.find((page) => page === values[0]) ?? null;
}

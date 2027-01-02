import { z } from 'zod';
export { type ImageMimeType, sniffImageMime } from './imageMime.js';

export const ASSET_BUCKET = 'guild-assets';
export const ASSET_MAX_BYTES = 8 * 1024 * 1024;
export const ASSET_ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const ASSET_NAME_MAX_LENGTH = 60;

const MIME_TO_EXT: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp',
	'image/gif': 'gif'
};

const SAFE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const TICKET_TRANSCRIPT_BUCKET = 'ticket-transcripts';

export function assetKeyFor(guildId: string, assetId: string, mime: string): string {
	const ext = MIME_TO_EXT[mime];
	if (!ext) throw new Error(`지원하지 않는 이미지 형식이에요: ${mime}`);
	if (!SAFE_ID_PATTERN.test(guildId) || !SAFE_ID_PATTERN.test(assetId)) {
		throw new Error('에셋 ID 형식이 올바르지 않아요.');
	}
	if (guildId.includes('..') || assetId.includes('..')) throw new Error('에셋 ID 형식이 올바르지 않아요.');
	return `${guildId}/${assetId}.${ext}`;
}

export const assetNameSchema = z
	.string()
	.trim()
	.min(1, '이름을 입력해 주세요.')
	.max(ASSET_NAME_MAX_LENGTH, `${ASSET_NAME_MAX_LENGTH}자 이내로 입력해 주세요.`);

import { createMusicExtrasTools, type MusicExtrasToolDeps } from './musicExtrasTools.ts';
import { createMusicPlaybackTools, type MusicPlaybackToolDeps } from './musicPlaybackTools.ts';
import type { AiTool } from './types.ts';

export function createMusicTools(deps: MusicPlaybackToolDeps & MusicExtrasToolDeps): AiTool[] {
	return [...createMusicPlaybackTools(deps), ...createMusicExtrasTools(deps)];
}

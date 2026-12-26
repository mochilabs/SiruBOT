export interface PanelChannelDeps {
	getPanelChannel(guildId: string): Promise<string | null>;
	setPanelChannel(guildId: string, channelId: string): Promise<unknown>;
	syncPanel(guildId: string, previousChannelId: string | null): Promise<void>;
}

export async function setMusicPanelChannel(deps: PanelChannelDeps, guildId: string, channelId: string): Promise<void> {
	const previous = await deps.getPanelChannel(guildId);
	await deps.setPanelChannel(guildId, channelId);
	await deps.syncPanel(guildId, previous);
}

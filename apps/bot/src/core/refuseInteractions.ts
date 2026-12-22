import { Events, MessageFlags, type Client, type Interaction } from 'discord.js';

const RESTARTING_MESSAGE = '봇을 다시 시작하는 중이에요. 잠시 뒤에 다시 시도해 주세요.';

const refuse = async (interaction: Interaction): Promise<void> => {
	if (interaction.isAutocomplete()) await interaction.respond([]);
	else if (interaction.isRepliable()) await interaction.reply({ content: RESTARTING_MESSAGE, flags: MessageFlags.Ephemeral });
};

// 게이트웨이는 마지막에 닫혀요. 그동안 들어온 요청이 정리 중인 서비스에 닿지 않게 처리기를 모두 떼요 (컬렉터 포함).
export const refuseInteractions = (client: Pick<Client, 'on' | 'removeAllListeners'>): void => {
	client.removeAllListeners(Events.InteractionCreate);
	client.removeAllListeners(Events.MessageCreate);
	client.on(Events.InteractionCreate, (interaction) => void refuse(interaction).catch(() => undefined));
};

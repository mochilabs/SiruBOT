import { container } from '@sapphire/framework';
import { createContainer, emoji } from '@sirubot/utils';
import { SectionBuilder, TextDisplayBuilder, type ContainerBuilder } from 'discord.js';
import { stripLeadingEmoji } from './appError.ts';
import { getConfig } from './config.ts';
import { errorStampLine, type ErrorStamp } from './errorReport.ts';
import { supportButton } from './errorView.ts';

export const UNEXPECTED_ERROR_DETAIL = '잠시 후 다시 시도해 주세요.';

const TITLE = '명령어를 실행하지 못했어요';

/** 봇 잘못으로 실패했을 때의 화면이에요. `detail`은 제목 아래 한 줄이고, 앞에 붙은 이모지는 제목과 겹쳐서 빼요. */
export async function unexpectedErrorView(detail: string = UNEXPECTED_ERROR_DETAIL, stamp?: ErrorStamp): Promise<ContainerBuilder> {
	const message = `### ${emoji('error')} ${TITLE}\n${stripLeadingEmoji(detail)}`;
	const withNotice = await container.incidentNotice.appendTo(message).catch(() => message);
	const text = new TextDisplayBuilder().setContent(stamp ? `${withNotice}\n${errorStampLine(stamp)}` : withNotice);
	const { supportServerUrl } = getConfig().links;
	return supportServerUrl
		? createContainer().addSectionComponents(
				new SectionBuilder().addTextDisplayComponents(text).setButtonAccessory(supportButton(supportServerUrl, '문의'))
			)
		: createContainer().addTextDisplayComponents(text);
}

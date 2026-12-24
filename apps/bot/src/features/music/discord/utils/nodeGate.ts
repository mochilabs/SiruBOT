import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { AppError } from '../../../../lib/appError.ts';

export const hasConnectedNode = (): boolean => container.audio.nodeManager.nodes.filter((node) => node.connected).size > 0;

export const nodeUnavailableMessage = (): string => `${emoji('bulb')} 현재 사용 가능한 노드가 없어요. 잠시 후 다시 시도해 주세요.`;

/** 명령을 거치지 않는 버튼도 NodeAvailable과 같은 조건을 지나게 해요. */
export function assertNodeAvailable(): void {
	if (!hasConnectedNode()) throw new AppError('unavailable', nodeUnavailableMessage(), { ephemeral: true });
}

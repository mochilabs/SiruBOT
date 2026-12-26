import { AllFlowsPrecondition } from '@sapphire/framework';
import { hasConnectedNode, nodeUnavailableMessage } from '../utils/nodeGate.ts';

export class NodeAvailable extends AllFlowsPrecondition {
	#ephemeral = true;

	public override chatInputRun() {
		return this.check();
	}

	public override contextMenuRun() {
		return this.check();
	}

	public override messageRun() {
		return this.check();
	}

	public check() {
		return hasConnectedNode() ? this.ok() : this.createError();
	}

	private createError() {
		return this.error({ message: nodeUnavailableMessage(), context: { ephemeral: this.#ephemeral } });
	}
}

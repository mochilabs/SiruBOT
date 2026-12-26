import { useState } from "react";
import type {
	CustomCommandAccess,
	CustomCommandMethod,
	CustomCommandSpecV2,
} from "@sirubot/utils/customCommand";

import { useToast } from "@/components/ui/toast";
import { toApiError, toError } from "@/lib/api-error";
import type {
	CustomCommandsState,
	CustomCommandSummary,
} from "@/lib/custom-commands";
import { withPending } from "@/lib/with-pending";

import {
	buildSpec,
	type EditorDraft,
	validateEditorDraft,
} from "./custom-command-editor.utils";
import type { EditorStep } from "./custom-command-steps-editor";
export interface CustomCommandEditorState {
	name: string;
	description: string;
	method: CustomCommandMethod;
	steps: EditorStep[];
	access: CustomCommandAccess | null;
	setName: (next: string) => void;
	setDescription: (next: string) => void;
	setMethod: (next: CustomCommandMethod) => void;
	setSteps: (next: EditorStep[]) => void;
	setAccess: (next: CustomCommandAccess | null) => void;
	draft: EditorDraft;
	applySpec: (spec: CustomCommandSpecV2) => void;
	applyDraftMetadata: (meta: { name: string; description: string; method: CustomCommandMethod }) => void;
	saving: boolean;
	handleSave: () => Promise<void>;
}

export function useCustomCommandEditor({
	guildId,
	command,
	onSaved,
}: {
	guildId: string;
	command: CustomCommandSummary | null;
	onSaved: (state: CustomCommandsState) => void;
}): CustomCommandEditorState {
	const toast = useToast();

	const [name, setName] = useState(command?.name ?? "");
	const [description, setDescription] = useState(command?.description ?? "");
	const [method, setMethod] = useState<CustomCommandMethod>(command?.method ?? "prefix");
	const [steps, setSteps] = useState<EditorStep[]>(
		command && command.spec.version === 2
			? command.spec.steps.map((step) => ({ ...step }))
			: command
				? command.spec.steps.map((step) => ({ ...step }))
				: [{ type: "send_message", text: "" }],
	);
	const [access, setAccess] = useState<CustomCommandAccess | null>(
		command && command.spec.version === 2 ? (command.spec.access ?? null) : null,
	);
	const [saving, setSaving] = useState(false);

	const draft: EditorDraft = { name, description, method, steps, access };

	const applySpec = (spec: CustomCommandSpecV2) => {
		setSteps(spec.steps.map((step) => ({ ...step })) as EditorStep[]);
		setAccess(spec.access ?? null);
	};

	const applyDraftMetadata = (meta: { name: string; description: string; method: CustomCommandMethod }) => {
		setName(meta.name);
		setDescription(meta.description);
		if (!command) setMethod(meta.method);
	};

	const handleSave = async () => {
		const error = validateEditorDraft(draft);
		if (error) {
			toast.error(error);
			return;
		}
		const built = buildSpec(draft);
		if (!built.ok) {
			toast.error(built.error);
			return;
		}

		await withPending(setSaving, async () => {
			try {
				const res = await fetch(
					command
						? `/api/servers/${guildId}/custom-commands/${command.id}`
						: `/api/servers/${guildId}/custom-commands`,
					{
						method: command ? "PATCH" : "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(
							command
								? { name, description, spec: built.spec }
								: { name, description, method, spec: built.spec },
						),
					},
				);
				if (!res.ok) throw await toApiError(res, "저장하지 못했어요.");
				onSaved((await res.json()) as CustomCommandsState);
				toast.success(
					command ? "커스텀 명령어를 수정했어요." : "커스텀 명령어를 만들었어요.",
				);
			} catch (error) {
				const apiError = toError(error, "저장하지 못했어요.");
				toast.error(
					apiError.message,
					apiError.retryable ? "잠시 후 다시 시도해 주세요." : undefined,
				);
			}
		});
	};

	return {
		name,
		description,
		method,
		steps,
		access,
		setName,
		setDescription,
		setMethod,
		setSteps,
		setAccess,
		draft,
		applySpec,
		applyDraftMetadata,
		saving,
		handleSave,
	};
}

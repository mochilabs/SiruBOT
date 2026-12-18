"use client";

import { useState } from "react";
import {
	DEFAULT_GREETINGS,
	type GreetingConfig,
	type GreetingKind,
} from "@sirubot/utils/memberGreeting";
import { RotateCcw } from "lucide-react";

import { GreetingImageEditor } from "@/components/servers/member-greeting/greeting-image-editor";
import { Button } from "@/components/ui/button";
import { STUB_GUILD_ID } from "@/lib/stub/guild-stub";

function initialConfigs(): Record<GreetingKind, GreetingConfig> {
	return {
		welcome: structuredClone({ ...DEFAULT_GREETINGS.welcome, useImage: true }),
		goodbye: structuredClone({ ...DEFAULT_GREETINGS.goodbye, useImage: true }),
	};
}

export function WelcomePreview() {
	const [kind, setKind] = useState<GreetingKind>("welcome");
	const [configs, setConfigs] = useState<Record<GreetingKind, GreetingConfig>>(initialConfigs);

	const current = configs[kind];

	return (
		<div className="space-y-4 pb-12">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex items-center gap-1.5">
					<Button
						variant="state-toggle"
						size="sm"
						active={kind === "welcome"}
						onClick={() => setKind("welcome")}
					>
						환영 카드
					</Button>
					<Button
						variant="state-toggle"
						size="sm"
						active={kind === "goodbye"}
						onClick={() => setKind("goodbye")}
					>
						작별 카드
					</Button>
				</div>
				<Button
					variant="ghost"
					size="sm"
					icon={<RotateCcw size={14} />}
					onClick={() =>
						setConfigs((prev) => ({
							...prev,
							[kind]: structuredClone({ ...DEFAULT_GREETINGS[kind], useImage: true }),
						}))
					}
				>
					기본값으로 초기화
				</Button>
			</div>

			{current.image && (
				<GreetingImageEditor
					key={kind}
					guildId={STUB_GUILD_ID}
					guildName="시루 데모 서버"
					config={current}
					image={current.image}
					saving={false}
					active
					onPatch={(next) => setConfigs((prev) => ({ ...prev, [kind]: next }))}
				/>
			)}
		</div>
	);
}

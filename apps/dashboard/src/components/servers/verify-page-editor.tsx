"use client";

import { useState } from "react";
import { VERIFY_PAGE_FIELD_KEYS, VERIFY_PAGE_FIELDS, type VerifyPage, type VerifyPageField, verifyPageText } from "@sirubot/utils/security";
import { Images, X } from "lucide-react";

import { accentStyle, VERIFY_DEFAULT_ACCENT, VerifyCard, VerifyTexts } from "@/app/verify/[token]/verify-card";
import { Field } from "@/components/primitives/field";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { AssetPicker } from "./asset-picker";

const LONG_FIELDS: readonly VerifyPageField[] = ["description", "doneDescription"];

export function VerifyPageEditor({
	guildId,
	guildName,
	value,
	disabled,
	onChange,
}: {
	guildId: string;
	guildName: string;
	value: VerifyPage;
	disabled: boolean;
	onChange: (page: VerifyPage) => void;
}) {
	const [picking, setPicking] = useState(false);
	const [shown, setShown] = useState<"before" | "after">("before");
	const update = (next: Partial<VerifyPage>) => onChange({ ...value, ...next });
	const text = (field: VerifyPageField) => verifyPageText(value, field, guildName);

	return (
		<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-8">
			<div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
				{VERIFY_PAGE_FIELD_KEYS.map((field) => {
					const { label, max, text: fallback } = VERIFY_PAGE_FIELDS[field];
					const shared = { value: value[field] ?? "", placeholder: fallback, maxLength: max, disabled };
					return (
						<Field key={field} label={label} className="sm:max-w-none">
							{({ id }) =>
								LONG_FIELDS.includes(field) ? (
									<Textarea id={id} rows={3} {...shared} onChange={(event) => update({ [field]: event.target.value || null })} />
								) : (
									<Input id={id} {...shared} onChange={(event) => update({ [field]: event.target.value || null })} />
								)
							}
						</Field>
					);
				})}
				<p className="text-xs text-muted-foreground sm:text-sm">비워 둔 칸은 흐린 글씨의 기본 글을 써요. {"{서버}"}를 넣으면 서버 이름으로 바뀌어요.</p>
				<div className="flex flex-col gap-2">
					<div className="flex items-center justify-between gap-3">
						<span className="text-sm font-medium text-foreground">페이지 색</span>
						<Button variant="state-toggle" size="xs" active={value.accentColor === null} disabled={disabled} onClick={() => update({ accentColor: null })}>
							봇 기본색
						</Button>
					</div>
					<ColorPicker value={value.accentColor ?? VERIFY_DEFAULT_ACCENT} label="페이지 색" disabled={disabled} onChange={(accentColor) => update({ accentColor })} />
				</div>
				<div className="flex flex-col gap-2">
					<span className="text-sm font-medium text-foreground">맨 위 그림</span>
					<div className="flex flex-wrap gap-2">
						<Button variant="secondary" size="sm" className="pointer-coarse:min-h-11" icon={<Images size={14} aria-hidden />} disabled={disabled} onClick={() => setPicking(true)}>
							에셋 보관함에서 고르기
						</Button>
						{value.imageUrl && (
							<Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" icon={<X size={14} aria-hidden />} disabled={disabled} onClick={() => update({ imageUrl: null })}>
								그림 빼기
							</Button>
						)}
					</div>
				</div>
			</div>
			<div className="flex min-w-0 flex-col gap-3 max-lg:order-1">
				<SegmentedControl
					label="미리 볼 화면"
					value={shown}
					options={[
						{ value: "before", label: "확인 전" },
						{ value: "after", label: "끝난 뒤" },
					]}
					onChange={setShown}
				/>
				<div className="rounded-card bg-surface-2 p-4">
					<VerifyCard page={value} guild={{ id: guildId, name: guildName, icon: null }}>
						{shown === "after" ? (
							<VerifyTexts heading="p" title={text("doneTitle")} description={text("doneDescription")} />
						) : (
							<>
								<VerifyTexts heading="p" title={text("title")} description={text("description")} />
								<div className="grid h-16 w-full place-items-center rounded-control bg-surface-2 text-xs text-muted-foreground">Turnstile 확인 창</div>
								<span className="w-full rounded-control px-4 py-2.5 text-sm font-semibold" style={accentStyle(value)}>
									{text("button")}
								</span>
							</>
						)}
					</VerifyCard>
				</div>
			</div>
			<AssetPicker
				guildId={guildId}
				open={picking}
				onClose={() => setPicking(false)}
				onSelect={([imageUrl]) => {
					if (imageUrl) update({ imageUrl });
					setPicking(false);
				}}
			/>
		</div>
	);
}

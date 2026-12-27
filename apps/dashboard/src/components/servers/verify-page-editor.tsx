"use client";

import { useState } from "react";
import { type SecurityStatus, VERIFY_PAGE_FIELD_KEYS, VERIFY_PAGE_FIELDS, VERIFY_SERVER_PICTURE, type VerifyPage, type VerifyPageField, verifyPageText } from "@sirubot/utils/security";
import { Images } from "lucide-react";

import { accentStyle, BACK_TO_SERVER_LABEL, backgroundStyle, NOT_ME_LABEL, VERIFY_DEFAULT_ACCENT, VerifyCard, VerifyMemberRow, verifyPictures, VerifyTexts } from "@/app/verify/[token]/verify-card";
import { Field } from "@/components/primitives/field";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { AssetPicker } from "./asset-picker";

const LONG_FIELDS: readonly VerifyPageField[] = ["description", "doneDescription"];

type PictureKind = "none" | "server" | "asset";

function PictureField({
	label,
	serverLabel,
	missing,
	value,
	serverHas,
	disabled,
	onChange,
	onPick,
}: {
	label: string;
	serverLabel: string;
	missing: string;
	value: string | null;
	serverHas: boolean;
	disabled: boolean;
	onChange: (value: string | null) => void;
	onPick: () => void;
}) {
	const kind: PictureKind = value === null ? "none" : value === VERIFY_SERVER_PICTURE ? "server" : "asset";
	const options: { value: PictureKind; label: string }[] = [
		{ value: "none", label: "없음" },
		...(serverHas || kind === "server" ? [{ value: "server" as const, label: serverLabel }] : []),
		{ value: "asset", label: "직접 고르기" },
	];
	return (
		<Field label={label} description={serverHas ? undefined : missing} className="sm:max-w-none">
			<div className="flex flex-wrap items-center gap-2">
				<SegmentedControl<PictureKind>
					label={label}
					value={kind}
					options={options}
					onChange={(next) => (next === "asset" ? onPick() : onChange(next === "server" ? VERIFY_SERVER_PICTURE : null))}
					disabled={disabled}
				/>
				{kind === "asset" && (
					<Button variant="secondary" size="sm" className="pointer-coarse:min-h-11" icon={<Images size={14} aria-hidden />} disabled={disabled} onClick={onPick}>
						다른 그림
					</Button>
				)}
			</div>
		</Field>
	);
}

export function VerifyPageEditor({
	guildId,
	guildName,
	value,
	images,
	disabled,
	onChange,
}: {
	guildId: string;
	guildName: string;
	value: VerifyPage;
	/** What the server has set in Discord; missing while the bot has not answered. */
	images: SecurityStatus["guildImages"];
	disabled: boolean;
	onChange: (page: VerifyPage) => void;
}) {
	const [picking, setPicking] = useState<"imageUrl" | "backgroundUrl" | null>(null);
	const [shown, setShown] = useState<"before" | "after">("before");
	const update = (next: Partial<VerifyPage>) => onChange({ ...value, ...next });
	const guild = { id: guildId, name: guildName, icon: null, banner: images?.banner ?? null, splash: images?.splash ?? null };
	const { background } = verifyPictures(value, guild);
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
				<PictureField
					label="맨 위 배너"
					serverLabel="서버 배너"
					missing="서버에 배너를 올리면 여기서 고를 수 있어요."
					value={value.imageUrl}
					serverHas={Boolean(images?.banner)}
					disabled={disabled}
					onChange={(imageUrl) => update({ imageUrl })}
					onPick={() => setPicking("imageUrl")}
				/>
				<PictureField
					label="페이지 배경"
					serverLabel="서버 초대 배경"
					missing="서버에 초대 배경을 올리면 여기서 고를 수 있어요."
					value={value.backgroundUrl}
					serverHas={Boolean(images?.splash)}
					disabled={disabled}
					onChange={(backgroundUrl) => update({ backgroundUrl })}
					onPick={() => setPicking("backgroundUrl")}
				/>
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
				<div className="rounded-card bg-surface-2 bg-cover bg-center p-4" style={background ? backgroundStyle(background) : undefined}>
					<VerifyCard page={value} guild={guild}>
						{shown === "after" ? (
							<>
								<VerifyTexts heading="p" title={text("doneTitle")} description={text("doneDescription")} />
								<span className="w-full rounded-control px-4 py-2.5 text-sm font-semibold" style={accentStyle(value)}>
									{BACK_TO_SERVER_LABEL}
								</span>
							</>
						) : (
							<>
								<VerifyTexts heading="p" title={text("title")} description={text("description")} />
								<VerifyMemberRow account={{ name: "새 멤버", handle: "newmember", avatar: null }} action={<span className="px-2 text-xs text-muted-foreground">{NOT_ME_LABEL}</span>} />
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
				open={picking !== null}
				onClose={() => setPicking(null)}
				onSelect={([url]) => {
					if (url && picking) update({ [picking]: url });
					setPicking(null);
				}}
			/>
		</div>
	);
}

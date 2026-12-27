"use client";

import { useRef, useState } from "react";
import {
	renderSecurityText,
	SECURITY_MESSAGE_KEYS,
	SECURITY_MESSAGE_MAX_LENGTH,
	SECURITY_MESSAGES,
	SECURITY_VARIABLES,
	type SecurityMessage,
	type SecurityMessageKey,
} from "@sirubot/utils/security";
import { RotateCcw } from "lucide-react";

import { DiscordText } from "@/components/discord/discord-text";
import { MessageBuilder } from "@/components/discord/message-builder";
import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const WARN_ACCENT = "#f56565";
const BOT_ACCENT = "#ff85c0";
const WARN_KEYS: readonly SecurityMessageKey[] = ["spamAlert", "trapWarning", "trapAlert"];
const DM_KEYS: readonly SecurityMessageKey[] = ["spamDm", "trapDm"];

export type SecurityMessageForm = Record<SecurityMessageKey, SecurityMessage | null>;

export function SecurityMessageEditor({
	value,
	disabled,
	onChange,
}: {
	value: SecurityMessageForm;
	disabled: boolean;
	onChange: (key: SecurityMessageKey, message: SecurityMessage | null) => void;
}) {
	const [key, setKey] = useState<SecurityMessageKey>("trapWarning");
	const textRef = useRef<HTMLTextAreaElement>(null);
	const def = SECURITY_MESSAGES[key];
	const message = value[key] ?? { text: def.text, accentColor: null };
	const update = (next: Partial<SecurityMessage>) => onChange(key, { ...message, ...next });

	const insert = (token: string) => {
		const element = textRef.current;
		const start = element?.selectionStart ?? message.text.length;
		const text = (message.text.slice(0, start) + token + message.text.slice(element?.selectionEnd ?? start)).slice(0, SECURITY_MESSAGE_MAX_LENGTH);
		update({ text });
		requestAnimationFrame(() => {
			element?.focus();
			element?.setSelectionRange(start + token.length, start + token.length);
		});
	};

	return (
		<div className="flex flex-col gap-5">
			<Field htmlFor="security-message" label="꾸밀 메시지" description={def.description}>
				<Select value={key} onValueChange={(next) => next && setKey(next as SecurityMessageKey)}>
					<SelectTrigger id="security-message" className="w-full pointer-coarse:min-h-11">
						<SelectValue>{(item: SecurityMessageKey) => SECURITY_MESSAGES[item].label}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{SECURITY_MESSAGE_KEYS.map((item) => (
							<SelectItem key={item} value={item}>
								{SECURITY_MESSAGES[item].label}
								{value[item] !== null && <span className="text-xs text-muted-foreground">직접 씀</span>}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
			<MessageBuilder
				key={key}
				style={{ layout: "container", accentColor: message.accentColor }}
				onStyleChange={({ accentColor }) => update({ accentColor })}
				defaultAccent={WARN_KEYS.includes(key) ? WARN_ACCENT : BOT_ACCENT}
				allowLayout={false}
				disabled={disabled}
				fields={
					<Field
						label="글"
						description={`${message.text.length}/${SECURITY_MESSAGE_MAX_LENGTH}자`}
						error={message.text.trim() ? undefined : "메시지를 입력해 주세요."}
						className="sm:max-w-none"
					>
						{({ id, describedBy, invalid }) => (
							<>
								<Textarea
									ref={textRef}
									id={id}
									aria-describedby={describedBy}
									aria-invalid={invalid}
									rows={5}
									value={message.text}
									maxLength={SECURITY_MESSAGE_MAX_LENGTH}
									disabled={disabled}
									onChange={(event) => update({ text: event.target.value })}
								/>
								<div role="group" aria-label="바뀌는 말 넣기" className="flex flex-wrap items-center gap-1.5">
									{def.variables.map((variable) => (
										<Button key={variable} variant="secondary" size="sm" className="pointer-coarse:min-h-11" disabled={disabled} title={SECURITY_VARIABLES[variable]} onClick={() => insert(variable)}>
											{variable}
										</Button>
									))}
									<Button
										variant="ghost"
										size="sm"
										className="pointer-coarse:min-h-11"
										icon={<RotateCcw size={14} aria-hidden />}
										disabled={disabled || value[key] === null}
										onClick={() => onChange(key, null)}
									>
										기본으로 되돌리기
									</Button>
								</div>
							</>
						)}
					</Field>
				}
				preview={
					<>
						<DiscordText>{renderSecurityText(message.text, def.sample)}</DiscordText>
						{DM_KEYS.includes(key) && value[key] !== null && (
							<DiscordText>-# 새벽 게임 길드 서버 운영진이 쓴 안내예요. 시루봇은 비밀번호나 QR 코드를 묻지 않아요</DiscordText>
						)}
					</>
				}
			/>
		</div>
	);
}

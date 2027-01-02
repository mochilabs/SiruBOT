"use client";

import { useEffect, useRef, useState } from "react";
import {
	parsePlaylistLink,
	PLAYLIST_IMPORT_LINK_MAX_LENGTH,
	PLAYLIST_LINK_MESSAGES,
	playlistImportNotes,
	type PlaylistImportResult,
} from "@sirubot/utils/playlistImport";

import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toApiError, toError } from "@/lib/api-error";
import type { Playlist } from "@/types/playlist";

const NEW_PLAYLIST = "new";
const FORM_ID = "playlist-import-form";
const FAILED_MESSAGE = "플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.";

interface ImportPlaylistModalProps {
	open: boolean;
	playlists: Playlist[];
	onClose: () => void;
	/** Runs after every attempt that reached the server; `result` is null when it failed, since a slow import can still finish later. */
	onSettled: (result: PlaylistImportResult | null) => void;
}

async function importPlaylist(link: string, playlistId: string | undefined): Promise<PlaylistImportResult> {
	const res = await fetch("/api/playlists/import", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ link, ...(playlistId ? { playlistId } : {}) }),
	});
	if (!res.ok) throw await toApiError(res, FAILED_MESSAGE);
	return ((await res.json()) as { result: PlaylistImportResult }).result;
}

function ImportResult({ result }: { result: PlaylistImportResult }) {
	const notes = playlistImportNotes(result);
	return (
		<div role="status" className="space-y-2 py-2">
			<p className="text-sm font-medium break-keep text-foreground">
				{result.added > 0 ? (
					<>
						<strong>{result.playlistName}</strong> 플레이리스트에 {result.added.toLocaleString()}곡을 담았어요.
					</>
				) : (
					"새로 담은 곡이 없어요."
				)}
			</p>
			{notes.length > 0 && (
				<ul className="space-y-1 text-sm text-muted-foreground">
					{notes.map((note) => (
						<li key={note}>{note}</li>
					))}
				</ul>
			)}
		</div>
	);
}

export function ImportPlaylistModal({ open, playlists, onClose, onSettled }: ImportPlaylistModalProps) {
	const [link, setLink] = useState("");
	const [target, setTarget] = useState(NEW_PLAYLIST);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [result, setResult] = useState<PlaylistImportResult | null>(null);
	const submittingRef = useRef(false);

	useEffect(() => {
		if (!open) return;
		setLink("");
		setTarget(NEW_PLAYLIST);
		setError(null);
		setResult(null);
	}, [open]);

	const targetName = (id: string) => (id === NEW_PLAYLIST ? "새 플레이리스트" : (playlists.find((p) => p.id === id)?.name ?? "새 플레이리스트"));

	const submit = async () => {
		if (submittingRef.current) return;
		const parsed = parsePlaylistLink(link);
		if (!parsed.ok) {
			setError(PLAYLIST_LINK_MESSAGES[parsed.reason]);
			return;
		}
		submittingRef.current = true;
		setError(null);
		setLoading(true);
		try {
			const imported = await importPlaylist(link.trim(), target === NEW_PLAYLIST ? undefined : target);
			setResult(imported);
			onSettled(imported);
		} catch (err) {
			setError(toError(err, FAILED_MESSAGE).message);
			onSettled(null);
		} finally {
			submittingRef.current = false;
			setLoading(false);
		}
	};

	return (
		<ResponsiveModal
			open={open}
			onOpenChange={(isOpen) => { if (!isOpen && !loading) onClose(); }}
			title="링크로 가져오기"
			dialogClassName="sm:max-w-md"
			footer={
				result ? (
					<Button variant="primary" size="sm" onClick={onClose}>
						확인
					</Button>
				) : (
					<>
						<Button variant="secondary" size="sm" disabled={loading} onClick={onClose}>
							취소
						</Button>
						<Button type="submit" form={FORM_ID} variant="primary" size="sm" loading={loading} disabled={!link.trim()}>
							가져오기
						</Button>
					</>
				)
			}
		>
			{result ? (
				<ImportResult result={result} />
			) : (
				<form
					id={FORM_ID}
					onSubmit={(e) => {
						e.preventDefault();
						void submit();
					}}
				>
					<div className="space-y-4 py-2">
						<Field
							label="플레이리스트 주소"
							description="YouTube, YouTube Music, Spotify의 공개 플레이리스트와 Spotify 앨범을 가져올 수 있어요."
							error={error}
						>
							{({ id, describedBy, invalid }) => (
								<Input
									id={id}
									type="text"
									inputMode="url"
									autoComplete="off"
									placeholder="공유 링크를 붙여 넣어 주세요"
									aria-describedby={describedBy}
									aria-invalid={invalid}
									value={link}
									maxLength={PLAYLIST_IMPORT_LINK_MAX_LENGTH}
									disabled={loading}
									onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
										setLink(e.target.value);
										setError(null);
									}}
								/>
							)}
						</Field>
						<Field label="담을 곳">
							{({ id }) => (
								<Select value={target} disabled={loading} onValueChange={(value: string | null) => setTarget(value ?? NEW_PLAYLIST)}>
									<SelectTrigger id={id} aria-label="담을 곳" className="w-full">
										<SelectValue>{(value: string) => targetName(value)}</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NEW_PLAYLIST}>새 플레이리스트</SelectItem>
										{playlists.map((playlist) => (
											<SelectItem key={playlist.id} value={playlist.id}>
												{playlist.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
						</Field>
						{loading && (
							<p role="status" className="text-sm text-muted-foreground">
								곡을 불러오고 있어요. 곡이 많으면 1분쯤 걸릴 수 있어요.
							</p>
						)}
					</div>
				</form>
			)}
		</ResponsiveModal>
	);
}

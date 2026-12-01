"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import { Search } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { SkeletonLine } from "@/components/ui/skeleton";
import { isYoutubeUrl } from "@/lib/youtube-url";
import type { SearchedTrack } from "@/types/playlist";

const RESULT_PAGE_SIZE = 8;

interface AddTrackModalProps {
	open: boolean;
	onClose: () => void;
	trackInput: string;
	onTrackInputChange: (v: string) => void;
	loading: boolean;
	searchLoading: boolean;
	searchError?: Error;
	searchedTracks: SearchedTrack[];
	onAddTrack: (trackId?: string, youtubeUrl?: string) => void;
}

export function AddTrackModal({
	open,
	onClose,
	trackInput,
	onTrackInputChange,
	loading,
	searchLoading,
	searchError,
	searchedTracks,
	onAddTrack,
}: AddTrackModalProps) {
	const isUrl = isYoutubeUrl(trackInput);
	const [addingId, setAddingId] = useState<string | null>(null);
	useEffect(() => {
		if (!loading) setAddingId(null);
	}, [loading]);

	const [visibleCount, setVisibleCount] = useState(RESULT_PAGE_SIZE);
	const { ref: moreRef, inView: moreInView } = useInView({ rootMargin: "0px 0px 120px 0px" });
	useEffect(() => {
		setVisibleCount(RESULT_PAGE_SIZE);
	}, [searchedTracks]);
	useEffect(() => {
		if (moreInView && visibleCount < searchedTracks.length) setVisibleCount((count) => count + RESULT_PAGE_SIZE);
	}, [moreInView, searchedTracks.length, visibleCount]);

	return (
		<ResponsiveModal
			open={open}
			onOpenChange={(isOpen: boolean) => { if (!isOpen) onClose(); }}
			title="플레이리스트에 곡 추가"
			dialogClassName="overflow-hidden sm:max-w-md"
			footer={
				<>
					<Button variant="secondary" size="sm" className="w-full sm:w-auto" onClick={onClose}>
						취소
					</Button>
					{isUrl && (
						<Button variant="primary" size="sm" loading={loading} onClick={() => onAddTrack()}>
							추가하기
						</Button>
					)}
				</>
			}
		>
				<div className="flex h-[min(360px,50dvh)] min-h-0 min-w-0 flex-col gap-3 py-1">
					<div className="min-w-0 px-0.5 pt-0.5">
						<InputGroup>
							<InputGroupAddon>
								<Search size={16} aria-hidden />
							</InputGroupAddon>
							<InputGroupInput
								type="text"
								placeholder="유튜브 링크 또는 곡 제목·아티스트 검색..."
								aria-label="곡 검색 또는 유튜브 링크"
								value={trackInput}
								onChange={(e: React.ChangeEvent<HTMLInputElement>) => onTrackInputChange(e.target.value)}
							/>
						</InputGroup>
					</div>

					<div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-0.5">
						{isUrl ? (
							<div className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center">
								<p className="text-sm font-medium text-foreground">링크를 확인했어요.</p>
								<p className="text-xs text-muted-foreground leading-relaxed">
									추가하기를 누르면 영상 정보를 불러와 바로 추가해요.
								</p>
							</div>
						) : !trackInput.trim() ? (
							<div className="flex h-full items-center justify-center px-4 text-center">
								<p className="text-xs font-medium text-muted-foreground leading-relaxed">
								유튜브 링크를 붙여넣거나 곡 제목·아티스트를 검색해 보세요.
								</p>
							</div>
						) : searchLoading ? (
							<div role="status" aria-label="곡 검색 중" className="space-y-1.5">
								{[0, 1, 2, 3].map((i) => (
									<div key={i} className="flex items-center justify-between gap-2.5 rounded-card bg-surface-2 p-2">
										<div className="flex min-w-0 flex-1 items-center gap-2.5">
											<SkeletonLine width="2rem" height="h-8" className="shrink-0 rounded-control" />
											<div className="min-w-0 flex-1 space-y-1.5">
												<SkeletonLine width="70%" height="h-3.5" />
												<SkeletonLine width="40%" height="h-3" />
											</div>
										</div>
										<SkeletonLine width="3rem" height="h-8" className="shrink-0 rounded-control" />
									</div>
								))}
							</div>
						) : searchError ? (
							<div className="flex h-full items-center justify-center px-4 text-center">
								<p className="text-sm text-destructive">YouTube 검색을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>
							</div>
						) : searchedTracks.length === 0 ? (
							<div className="flex h-full items-center justify-center">
								<p className="text-sm font-medium text-muted-foreground text-center">
									검색 결과가 없어요.
								</p>
							</div>
						) : (
							<div className="space-y-1.5">
								{searchedTracks.slice(0, visibleCount).map((track) => (
									<div
										key={track.id}
										className="flex min-w-0 items-center justify-between gap-2.5 rounded-card bg-surface-2 p-2 transition-colors duration-fast hover:bg-surface-3"
									>
										<div className="flex min-w-0 flex-1 items-center gap-2.5">
											<Avatar
												src={track.thumbnail || ""}
												fallback="M"
												size="xs"
												className="shrink-0 rounded-control"
											/>
											<div className="min-w-0 flex-1">
												{track.youtubeUrl ? (
													<a
														href={track.youtubeUrl}
														target="_blank"
														rel="noopener noreferrer"
														className="block truncate text-xs font-semibold text-foreground transition-colors duration-fast hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
													>
														{track.title}
													</a>
												) : (
													<p className="truncate text-xs font-semibold text-foreground">{track.title}</p>
												)}
												<p className="truncate text-2xs text-muted-foreground">{track.artist}</p>
											</div>
										</div>
										<Button
											variant="secondary"
											size="sm"
											loading={loading && addingId === track.id}
											disabled={loading}
											className="shrink-0 px-3 font-bold"
											onClick={() => {
												setAddingId(track.id);
												onAddTrack(track.youtubeUrl ? undefined : track.id, track.youtubeUrl);
											}}
										>
											추가
										</Button>
									</div>
								))}
								{visibleCount < searchedTracks.length && <div ref={moreRef} aria-hidden className="h-6" />}
							</div>
						)}
					</div>
				</div>
		</ResponsiveModal>
	);
}

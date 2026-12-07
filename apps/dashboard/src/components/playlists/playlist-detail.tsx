"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@sirubot/utils/time";
import { type Virtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, Clock, Edit, ExternalLink, GripVertical, Heart, MoreHorizontal, Music, Plus, Settings, Trash2 } from "lucide-react";

import { ErrorPanel } from "@/components/error-panel";
import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SkeletonLine } from "@/components/ui/skeleton";
import { FAVORITES_PLAYLIST_NAME } from "@/lib/playlist-constants";
import type { Playlist, Track } from "@/types/playlist";

const dragEventShim = {
	preventDefault() {},
	dataTransfer: { effectAllowed: "move" },
} as unknown as React.DragEvent;

interface PlaylistDetailProps {
	activePlaylist: Playlist | null;
	tracks: Track[];
	detailLoading: boolean;
	detailError?: unknown;
	onRetryDetail?: () => void;
	stats: { count: number; duration: number };
	formatTotalDuration: (ms: number) => string;
	onOpenEdit: (playlist: Playlist) => void;
	onOpenDelete: (id: string, name: string) => void;
	onOpenAddTrack: () => void;
	onRemoveTrack: (position: number, title: string) => void;
	onRemoveTracks: (playlistTrackIds: string[]) => void;
	draggedIdx: number | null;
	reordering?: boolean;
	onDragStart: (e: React.DragEvent, idx: number) => void;
	onDragOver: (e: React.DragEvent) => void;
	onDrop: (e: React.DragEvent, idx: number) => void;
	onDragEnd: () => void;
	parentRef: React.RefObject<HTMLDivElement | null>;
	rowVirtualizer: Virtualizer<HTMLDivElement, Element>;
}

export function PlaylistDetail({
	activePlaylist,
	tracks,
	detailLoading,
	detailError,
	onRetryDetail,
	stats,
	formatTotalDuration,
	onOpenEdit,
	onOpenDelete,
	onOpenAddTrack,
	onRemoveTrack,
	onRemoveTracks,
	draggedIdx,
	reordering = false,
	onDragStart,
	onDragOver,
	onDrop,
	onDragEnd,
	parentRef,
	rowVirtualizer,
}: PlaylistDetailProps) {
	const [pendingMove, setPendingMove] = useState<{ from: number; to: number } | null>(null);
	const [touchDragIdx, setTouchDragIdx] = useState<number | null>(null);
	const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
	const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const touchStartRef = useRef<{ clientY: number; clientX: number } | null>(null);
	const touchActiveRef = useRef(false);
	const headerRef = useRef<HTMLDivElement>(null);
	// 플레이리스트를 바꾸면 선택 모드가 저절로 풀리도록 대상 id를 함께 들고 있어요
	const [selection, setSelection] = useState<{ playlistId: string; ids: Set<string>; anchor: number | null } | null>(null);
	const selecting = selection !== null && selection.playlistId === activePlaylist?.id;
	const selectedIds = selecting ? tracks.filter((t) => selection.ids.has(t.playlistTrackId)).map((t) => t.playlistTrackId) : [];
	const allSelected = selecting && tracks.length > 0 && selectedIds.length === tracks.length;

	const startSelecting = () => activePlaylist && setSelection({ playlistId: activePlaylist.id, ids: new Set(), anchor: null });

	const toggleTrack = (idx: number, range: boolean) => {
		if (!selecting) return;
		const ids = new Set(selection.ids);
		const id = tracks[idx]!.playlistTrackId;
		const select = !ids.has(id);
		const from = range && selection.anchor !== null ? selection.anchor : idx;
		for (const track of tracks.slice(Math.min(from, idx), Math.max(from, idx) + 1)) {
			if (select) ids.add(track.playlistTrackId);
			else ids.delete(track.playlistTrackId);
		}
		setSelection({ ...selection, ids, anchor: idx });
	};

	const toggleAll = () => {
		if (!selecting) return;
		setSelection({ ...selection, ids: new Set(allSelected ? [] : tracks.map((t) => t.playlistTrackId)), anchor: null });
	};

	const clearTouchTimer = () => {
		if (touchTimerRef.current) {
			clearTimeout(touchTimerRef.current);
			touchTimerRef.current = null;
		}
	};

	const clearTouchDrag = () => {
		clearTouchTimer();
		touchActiveRef.current = false;
		touchStartRef.current = null;
		setTouchDragIdx(null);
		setDragOverIdx(null);
	};

	useEffect(() => {
		if (!pendingMove || draggedIdx !== pendingMove.from) return;
		onDrop(dragEventShim, pendingMove.to);
		onDragEnd();
		setPendingMove(null);
	}, [pendingMove, draggedIdx, onDrop, onDragEnd]);

	useEffect(() => {
		return () => clearTouchTimer();
	}, []);

	// React의 touchmove는 passive라 preventDefault가 무시돼요 — 드래그 중에만 non-passive 네이티브 리스너로 스크롤을 막아요.
	const hasTracks = tracks.length > 0;
	useEffect(() => {
		const el = parentRef.current;
		if (!el) return;
		const block = (e: TouchEvent) => {
			if (touchActiveRef.current && e.cancelable) e.preventDefault();
		};
		el.addEventListener("touchmove", block, { passive: false });
		return () => el.removeEventListener("touchmove", block);
	}, [parentRef, hasTracks]);

	const moveTrack = (from: number, to: number) => {
		if (reordering) return;
		if (to < 0 || to >= tracks.length || from === to) return;
		onDragStart(dragEventShim, from);
		setPendingMove({ from, to });
	};

	const beginTouchDrag = (idx: number) => {
		touchActiveRef.current = true;
		setTouchDragIdx(idx);
		setDragOverIdx(idx);
		onDragStart(dragEventShim, idx);
	};

	const handleTouchStart = (idx: number) => (e: React.TouchEvent) => {
		if (e.touches.length !== 1) return;
		const touch = e.touches[0]!;
		touchStartRef.current = { clientY: touch.clientY, clientX: touch.clientX };
		clearTouchTimer();
		touchTimerRef.current = setTimeout(() => {
			if (!touchStartRef.current) return;
			beginTouchDrag(idx);
		}, 220);
	};

	const handleTouchMove = (e: React.TouchEvent) => {
		const touch = e.touches[0];
		if (!touch) return;
		if (!touchActiveRef.current) {
			if (touchStartRef.current) {
				const dy = Math.abs(touch.clientY - touchStartRef.current.clientY);
				const dx = Math.abs(touch.clientX - touchStartRef.current.clientX);
				if (dy > 8 || dx > 8) clearTouchTimer();
			}
			return;
		}
		const parent = parentRef.current;
		if (!parent || touchDragIdx === null) return;
		const rect = parent.getBoundingClientRect();
		const headerHeight = headerRef.current?.offsetHeight ?? 0;
		const offset = touch.clientY - rect.top + parent.scrollTop - headerHeight;
		const item = rowVirtualizer.getVirtualItemForOffset(offset);
		const clamped = item
			? Math.max(0, Math.min(tracks.length - 1, item.index))
			: Math.max(0, Math.min(tracks.length - 1, Math.floor(offset / 56)));
		setDragOverIdx(clamped);
	};

	const handleTouchEnd = () => {
		if (!touchActiveRef.current) return;
		if (touchDragIdx !== null && dragOverIdx !== null && touchDragIdx !== dragOverIdx) {
			moveTrack(touchDragIdx, dragOverIdx);
		} else {
			onDragEnd();
		}
		clearTouchDrag();
	};

	const handleTouchCancel = () => {
		if (!touchActiveRef.current) {
			clearTouchTimer();
			return;
		}
		onDragEnd();
		clearTouchDrag();
	};

	const handleKeyDown = (idx: number) => (e: React.KeyboardEvent) => {
		if (!e.altKey) return;
		if (e.key === "ArrowUp") {
			e.preventDefault();
			moveTrack(idx, idx - 1);
		} else if (e.key === "ArrowDown") {
			e.preventDefault();
			moveTrack(idx, idx + 1);
		}
	};

	if (detailLoading) {
		return (
			<div role="status" aria-label="플레이리스트 정보를 불러오는 중" className="flex h-full flex-col gap-6">
				<Card padding="md" className="space-y-3">
					<SkeletonLine width="14rem" height="h-7" />
					<SkeletonLine width="10rem" height="h-4" />
				</Card>
				<Card padding="none" className="flex-1 divide-y divide-border-subtle p-4">
					{[0, 1, 2, 3, 4].map((i) => (
						<div key={i} className="flex items-center gap-3 py-3">
							<SkeletonLine width="2.5rem" height="h-10" className="shrink-0" />
							<div className="min-w-0 flex-1 space-y-1.5">
								<SkeletonLine width="55%" height="h-4" />
								<SkeletonLine width="30%" height="h-3" />
							</div>
							<SkeletonLine width="3rem" height="h-4" className="shrink-0" />
						</div>
					))}
				</Card>
			</div>
		);
	}

	if (detailError && !activePlaylist) {
		return (
			<ErrorPanel
				message="플레이리스트 정보를 불러오지 못했어요."
				onRetry={onRetryDetail}
			/>
		);
	}

	if (!activePlaylist) {
		return <EmptyState icon={Music} title="선택된 플레이리스트가 없어요." description="목록에서 플레이리스트를 선택하거나 새로 만들 수 있어요." className="lg:min-h-[400px]" />;
	}

	return (
		<div className="flex flex-col gap-6 h-full">
			<Card padding="md" className="max-md:p-4">
				<div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:flex md:flex-row md:justify-between md:gap-3">
					<div className="min-w-0 flex-1 max-md:contents">
						<div className="flex items-center gap-3 max-md:col-start-1 max-md:row-start-1">
							<h2 className="min-w-0 break-words text-xl lg:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
								{activePlaylist.name === FAVORITES_PLAYLIST_NAME ? (
									<Heart size={24} className="text-primary-text shrink-0" />
								) : (
									<Music size={24} className="text-primary-text shrink-0" />
								)}
								{activePlaylist.name}
							</h2>
						</div>
						<div className="mt-1.5 space-y-1 max-md:col-span-2 max-md:mt-0">
							<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-muted-foreground">
								<div className="flex items-center gap-1.5 font-bold">
									<Music size={14} className="text-primary-text" />
									<span>{stats.count}곡</span>
								</div>
								<div className="w-1 h-1 rounded-full bg-border" aria-hidden />
								<div className="flex items-center gap-1.5 font-bold">
									<Clock size={14} className="text-primary-text" />
									<span>{formatTotalDuration(stats.duration)}</span>
								</div>
								<div className="w-1 h-1 rounded-full bg-border max-md:hidden" aria-hidden />
								<span className="flex items-center gap-1 max-md:hidden">
									<GripVertical size={13} className="text-muted-foreground" aria-hidden />
									드래그하거나 길게 눌러 순서 변경 (키보드는 Alt+↑/↓)
								</span>
							</div>
							{activePlaylist.description && (
								<p className="text-xs font-medium text-muted-foreground break-keep">{activePlaylist.description}</p>
							)}
						</div>
					</div>
					<div className="shrink-0 flex items-center justify-end gap-2 max-md:col-start-2 max-md:row-start-1">
						{activePlaylist.name !== FAVORITES_PLAYLIST_NAME && (
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button variant="secondary" size="sm" className="px-3.5 font-bold">
											<Settings size={16} className="mr-2 opacity-70" />
											설정
										</Button>
									}
								/>
								<DropdownMenuContent align="end">
									<DropdownMenuGroup>
										<DropdownMenuItem onClick={() => onOpenEdit(activePlaylist)}>
											<Edit size={14} />
											정보 수정
										</DropdownMenuItem>
										<DropdownMenuItem variant="destructive" onClick={() => onOpenDelete(activePlaylist.id, activePlaylist.name)}>
											<Trash2 size={14} />
											플레이리스트 삭제
										</DropdownMenuItem>
									</DropdownMenuGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						{tracks.length > 0 && (
							<Button variant="secondary" size="sm" aria-pressed={selecting} onClick={selecting ? () => setSelection(null) : startSelecting} className="px-3.5 font-bold">
								{selecting ? "선택 취소" : "선택"}
							</Button>
						)}
						<Button variant="primary" size="sm" onClick={onOpenAddTrack} className="px-4 font-bold">
							<Plus size={16} className="mr-1.5" />
							곡 추가
						</Button>
					</div>
				</div>
			</Card>

			<Card padding="none" className={`flex-1 overflow-hidden ${tracks.length === 0 ? "min-h-[320px]" : ""}`} style={tracks.length > 0 ? { maxHeight: "calc(100svh - 17rem)" } : undefined}>
				{tracks.length === 0 ? (
					<EmptyState
						className="flex-1 border-none bg-transparent"
						icon={Music}
						title="플레이리스트가 비어있어요"
						description="플레이리스트를 채워보세요!"
						action={
							<Button variant="primary" icon={<Plus size={16} />} onClick={onOpenAddTrack}>
								곡 추가하기
							</Button>
						}
					/>
				) : (
					<div ref={parentRef} className="overflow-auto flex-1 w-full" onKeyDown={(e) => { if (e.key === "Escape" && selecting) setSelection(null); }}>
						{selecting && (
							<div className="flex items-center gap-3 px-4 py-2 border-b border-border-subtle bg-card sticky top-0 z-10">
								<label className="flex min-h-9 flex-1 cursor-pointer items-center gap-3 text-xs font-bold text-foreground pointer-coarse:min-h-11">
									<input type="checkbox" className="peer sr-only" checked={allSelected} onChange={toggleAll} />
									<CheckBoxIcon checked={allSelected} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
									<span aria-live="polite">{selectedIds.length}곡 선택</span>
								</label>
								<Button variant="destructive" size="sm" disabled={selectedIds.length === 0} onClick={() => onRemoveTracks(selectedIds)}>
									<Trash2 size={14} />
									삭제
								</Button>
							</div>
						)}
						<div ref={headerRef} className={`${selecting ? "hidden" : "hidden md:flex"} items-center px-4 py-3 border-b border-border-subtle bg-card text-xs font-bold text-muted-foreground sticky top-0 z-10`}>
							<div className="w-10 text-center shrink-0">#</div>
							<div className="flex-1 min-w-0">곡 정보</div>
							<div className="w-32 shrink-0 px-2">아티스트</div>
							<div className="w-24 text-right shrink-0">시간</div>
							<div className="w-12 text-center shrink-0 ml-4">동작</div>
						</div>

						<div
							role="list"
							aria-label="플레이리스트 곡 목록"
							className="w-full relative"
							style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
						>
							{rowVirtualizer.getVirtualItems().map((virtualRow) => {
								const idx = virtualRow.index;
								const track = tracks[idx];
								const isDragging = draggedIdx === idx || touchDragIdx === idx;
								const isDragOver = dragOverIdx === idx && (draggedIdx !== null || touchDragIdx !== null) && draggedIdx !== idx && touchDragIdx !== idx;
								return (
									<div
										key={track.playlistTrackId}
										className={`absolute top-0 left-0 w-full flex items-center gap-2 md:gap-0 px-3 md:px-4 py-1.5 border-b border-border-subtle transition-colors hover:bg-surface-2/50 ${selecting ? 'cursor-pointer select-none' : ''} ${selecting && selection.ids.has(track.playlistTrackId) ? 'bg-primary/10' : ''} ${isDragging ? 'opacity-50 bg-primary/5' : ''} ${isDragOver ? 'ring-1 ring-inset ring-primary-control bg-primary/10' : ''}`}
										style={{
											height: `${virtualRow.size}px`,
											transform: `translateY(${virtualRow.start}px)`,
										}}
										draggable={!selecting}
										onClick={(e) => {
											// 행 안의 링크·버튼·체크박스는 각자 동작해요
											if (selecting && !(e.target as Element).closest("a, button, input, label")) toggleTrack(idx, e.shiftKey);
										}}
										aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
										onDragStart={(e) => onDragStart(e, idx)}
										onDragOver={(e) => {
											setDragOverIdx(idx);
											onDragOver(e);
										}}
										onDragEnter={(e) => e.preventDefault()}
										onDrop={(e) => {
											onDrop(e, idx);
											setDragOverIdx(null);
										}}
										onDragEnd={() => {
											onDragEnd();
											setDragOverIdx(null);
										}}
										onKeyDown={selecting ? undefined : handleKeyDown(idx)}
										onTouchStart={selecting ? undefined : handleTouchStart(idx)}
										onTouchMove={handleTouchMove}
										onTouchEnd={handleTouchEnd}
										onTouchCancel={handleTouchCancel}
										tabIndex={0}
										role="listitem"
									>
										<div className="flex w-5 md:w-10 shrink-0 select-none items-center justify-center">
											{selecting ? (
												<label className="flex min-h-9 cursor-pointer items-center justify-center pointer-coarse:min-h-11">
													<input
														type="checkbox"
														className="peer sr-only"
														aria-label={`${track.title} 선택`}
														checked={selection.ids.has(track.playlistTrackId)}
														onChange={() => {}}
														onClick={(e) => toggleTrack(idx, e.shiftKey)}
													/>
													<CheckBoxIcon checked={selection.ids.has(track.playlistTrackId)} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
												</label>
											) : (
												<GripVertical
													size={16}
													className="text-muted-foreground cursor-grab active:cursor-grabbing touch-none"
													aria-hidden
												/>
											)}
										</div>
										<span className="w-4 md:hidden shrink-0 text-center text-2xs font-bold tabular-nums text-muted-foreground">
											{idx + 1}
										</span>

										<div className="flex-1 min-w-0 flex items-center gap-2.5 md:gap-3">
											<div className="relative w-9 h-9 md:w-10 md:h-10 shrink-0 rounded-control-inner overflow-hidden bg-muted/30 border border-border/40">
												{track.thumbnail ? (
													// eslint-disable-next-line @next/next/no-img-element
													<img src={track.thumbnail} alt="" className="w-full h-full object-cover" />
												) : (
													<div className="w-full h-full flex items-center justify-center">
														<Music size={16} className="text-muted-foreground" />
													</div>
												)}
											</div>
											<div className="min-w-0 flex-1">
												{/^https?:\/\//i.test(track.url ?? "") ? (
													<a
														href={track.url!}
														target="_blank"
														rel="noopener noreferrer"
														className="block truncate font-medium text-foreground text-sm leading-tight mb-0.5 hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast"
													>
														{track.title}
													</a>
												) : (
													<p className="font-medium text-foreground text-sm truncate leading-tight mb-0.5">{track.title}</p>
												)}

												<p className="md:hidden text-xs text-muted-foreground font-medium flex items-center gap-1.5 min-w-0">
													<span className="truncate">{track.artist}</span>
													<span className="w-0.5 h-0.5 shrink-0 rounded-full bg-border" />
													<span className="shrink-0 tabular-nums">{formatDuration(track.duration)}</span>
												</p>
											</div>
										</div>

										<div className="hidden md:block w-32 shrink-0 text-muted-foreground font-medium truncate text-sm px-2">
											{track.artist}
										</div>

										<div className="hidden md:block w-24 shrink-0 text-muted-foreground font-medium tabular-nums text-right text-sm">
											{formatDuration(track.duration)}
										</div>

										<div className="shrink-0 ml-1 md:ml-4 md:w-12 flex items-center justify-center">
											<DropdownMenu>
												<DropdownMenuTrigger
													render={
														<Button
															variant="ghost"
															size="icon-sm"
															aria-label={`${track.title} 트랙 메뉴`}
															className="text-muted-foreground hover:bg-surface-2 hover:text-foreground"
														>
															<MoreHorizontal size={16} />
														</Button>
													}
												/>
												<DropdownMenuContent align="end">
													<DropdownMenuGroup>
														{/^https?:\/\//i.test(track.url ?? "") && (
															<DropdownMenuItem onClick={() => window.open(track.url, "_blank", "noopener,noreferrer")}>
																<ExternalLink size={14} />
																{track.source === "youtube" ? "유튜브에서 열기" : "원본 링크 열기"}
															</DropdownMenuItem>
														)}
														<DropdownMenuItem disabled={reordering || idx === 0} onClick={() => moveTrack(idx, idx - 1)}>
															<ArrowUp size={14} />
															위로 이동
														</DropdownMenuItem>
														<DropdownMenuItem disabled={reordering || idx === tracks.length - 1} onClick={() => moveTrack(idx, idx + 1)}>
															<ArrowDown size={14} />
															아래로 이동
														</DropdownMenuItem>
														<DropdownMenuItem variant="destructive" onClick={() => onRemoveTrack(track.position, track.title)}>
															<Trash2 size={14} />
															트랙 삭제
														</DropdownMenuItem>
													</DropdownMenuGroup>
												</DropdownMenuContent>
											</DropdownMenu>
										</div>
									</div>
								);
							})}
						</div>

						{tracks.length > 0 && (
							<div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground select-none">
								<span>총 {tracks.length}곡이 담겨 있어요</span>
								<Button variant="ghost" size="xs" onClick={onOpenAddTrack} className="font-bold text-primary-text hover:bg-primary/10 hover:text-primary-text">
									<Plus size={13} />
									곡 더 추가하기
								</Button>
							</div>
						)}
					</div>
				)}
			</Card>
		</div>
	);
}

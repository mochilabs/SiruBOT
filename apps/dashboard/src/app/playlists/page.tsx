"use client";

import { Suspense, useRef } from "react";
import { ChevronLeft } from "lucide-react";

import Container from "@/components/container";
import { ErrorPanel } from "@/components/error-panel";
import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { PageHeader } from "@/components/layout/page-header";
import { AddTrackModal } from "@/components/playlists/add-track-modal";
import { ConfirmDeleteModal } from "@/components/playlists/confirm-delete-modal";
import { ImportPlaylistModal } from "@/components/playlists/import-playlist-modal";
import { PlaylistDetail } from "@/components/playlists/playlist-detail";
import { PlaylistFormModal } from "@/components/playlists/playlist-form-modal";
import { PlaylistSidebar } from "@/components/playlists/playlist-sidebar";
import { Button } from "@/components/ui/button";
import { usePlaylists } from "@/hooks/use-playlists";

import PlaylistsLoading from "./loading";

function PlaylistsContent() {
	const {
		status,
		playlists,
		activePlaylistId,
		selectedValid,
		setActivePlaylistId,
		mutateList,
		listError,
		listLoading,
		activePlaylist,
		tracks,
		detailError,
		mutateDetail,
		detailLoading,
		stats,
		formatTotalDuration,
		createModalOpen,
		editModalOpen,
		addTrackModalOpen,
		importModalOpen,
		deleteModalOpen,
		openCreateModal,
		openEditModal,
		openAddTrackModal,
		openDeleteModal,
		openImportModal,
		handleImportSettled,
		closeModals,
		nameInput,
		descInput,
		setNameInput,
		setDescInput,
		deletePlaylistTarget,
		loadingSubmit,
		trackInput,
		setTrackInput,
		loadingAddTrack,
		searchedTracks,
		searchLoading,
		searchError,
		draggedIdx,
		reordering,
		handleDragStart,
		handleDragOver,
		handleDrop,
		handleDragEnd,
		parentRef,
		rowVirtualizer,
		handleCreatePlaylist,
		handleEditPlaylist,
		confirmDeletePlaylist,
		handleAddTrack,
		handleRemoveTrack,
		removeTrackTarget,
		confirmRemoveTrack,
		removeTrackIds,
		handleRemoveTracks,
		confirmRemoveTracks,
	} = usePlaylists();

	// 닫히는 애니메이션 동안에도 곡 제목이 비지 않게 마지막 대상을 기억해요
	const lastRemoveTitle = useRef("");
	if (removeTrackTarget) lastRemoveTitle.current = removeTrackTarget.title;
	const lastRemoveCount = useRef(0);
	if (removeTrackIds) lastRemoveCount.current = removeTrackIds.length;

	if (status === "loading" || status === "unauthenticated" || listLoading) {
		return <PlaylistsLoading />;
	}

	if (listError) {
		return (
			<Container>
				<PageHeader title="플레이리스트" />
				<ErrorPanel
					title="플레이리스트를 불러오지 못했어요"
					onRetry={() => { void mutateList(); }}
				/>
			</Container>
		);
	}

	return (
		<Container>
			<PageHeader title="플레이리스트" />

			<ListDetailLayout
				listLabel="플레이리스트 목록"
				compactView={selectedValid ? "detail" : "list"}
				list={
					<PlaylistSidebar
						playlists={playlists}
						activePlaylistId={activePlaylistId}
						onSelect={setActivePlaylistId}
						onCreateNew={openCreateModal}
						onImport={openImportModal}
					/>
				}
				detail={
					<div className="flex flex-col gap-4">
						<Button
							variant="ghost"
							size="sm"
							aria-label="플레이리스트 목록으로"
							onClick={() => setActivePlaylistId(null)}
							className="self-start expanded:hidden"
						>
							<ChevronLeft size={16} aria-hidden />
							목록
						</Button>
						<PlaylistDetail
							playlist={{
								active: activePlaylist,
								tracks,
								loading: detailLoading,
								error: detailError,
								onRetry: () => { void mutateDetail(); },
								stats,
								formatTotalDuration,
							}}
							actions={{
								onOpenEdit: openEditModal,
								onOpenDelete: openDeleteModal,
								onOpenAddTrack: openAddTrackModal,
								onRemoveTrack: handleRemoveTrack,
								onRemoveTracks: handleRemoveTracks,
							}}
							drag={{
								draggedIdx,
								reordering,
								onStart: handleDragStart,
								onOver: handleDragOver,
								onDrop: handleDrop,
								onEnd: handleDragEnd,
							}}
							virtual={{
								parentRef,
								rowVirtualizer,
							}}
						/>
					</div>
				}
			/>

			<PlaylistFormModal
				mode="create"
				open={createModalOpen}
				onClose={closeModals}
				nameInput={nameInput}
				descInput={descInput}
				onNameChange={setNameInput}
				onDescChange={setDescInput}
				onSubmit={handleCreatePlaylist}
				loading={loadingSubmit}
			/>

			<PlaylistFormModal
				mode="edit"
				open={editModalOpen}
				onClose={closeModals}
				nameInput={nameInput}
				descInput={descInput}
				onNameChange={setNameInput}
				onDescChange={setDescInput}
				onSubmit={handleEditPlaylist}
				loading={loadingSubmit}
			/>

			<ImportPlaylistModal
				open={importModalOpen}
				playlists={playlists}
				onClose={closeModals}
				onSettled={handleImportSettled}
			/>

			<AddTrackModal
				open={addTrackModalOpen}
				onClose={closeModals}
				trackInput={trackInput}
				onTrackInputChange={setTrackInput}
				loading={loadingAddTrack}
				searchLoading={searchLoading}
				searchError={searchError}
				searchedTracks={searchedTracks}
				onAddTrack={handleAddTrack}
			/>

			<ConfirmDeleteModal
				open={deleteModalOpen}
				title="플레이리스트 삭제"
				onClose={closeModals}
				onConfirm={confirmDeletePlaylist}
				loading={loadingSubmit}
			>
				<strong>{deletePlaylistTarget?.name ?? ""}</strong> 플레이리스트와 포함된 곡을 모두 삭제해요. 되돌릴 수 없어요.
			</ConfirmDeleteModal>

			<ConfirmDeleteModal
				open={removeTrackTarget !== null}
				title="트랙 삭제"
				onClose={closeModals}
				onConfirm={confirmRemoveTrack}
				loading={loadingSubmit}
			>
				<strong>{removeTrackTarget?.title ?? lastRemoveTitle.current}</strong>을(를) 이 플레이리스트에서 제거해요.
			</ConfirmDeleteModal>

			<ConfirmDeleteModal
				open={removeTrackIds !== null}
				title="선택한 곡 삭제"
				onClose={closeModals}
				onConfirm={confirmRemoveTracks}
				loading={loadingSubmit}
			>
				선택한 <strong>{removeTrackIds?.length ?? lastRemoveCount.current}곡</strong>을 이 플레이리스트에서 제거해요.
			</ConfirmDeleteModal>
		</Container>
	);
}

export default function PlaylistsPage() {
	return (
		<Suspense fallback={<PlaylistsLoading />}>
			<PlaylistsContent />
		</Suspense>
	);
}

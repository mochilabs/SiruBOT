"use client";

import { Suspense, useRef } from "react";

import Container from "@/components/container";
import { ErrorPanel } from "@/components/error-panel";
import { PageHeader } from "@/components/layout/page-header";
import { AddTrackModal } from "@/components/playlists/add-track-modal";
import { ConfirmDeleteModal } from "@/components/playlists/confirm-delete-modal";
import { PlaylistDetail } from "@/components/playlists/playlist-detail";
import { PlaylistFormModal } from "@/components/playlists/playlist-form-modal";
import { PlaylistSelectMobile } from "@/components/playlists/playlist-select-mobile";
import { PlaylistSidebar } from "@/components/playlists/playlist-sidebar";
import { usePlaylists } from "@/hooks/use-playlists";

import PlaylistsLoading from "./loading";

function PlaylistsContent() {
	const {
		status,
		playlists,
		activePlaylistId,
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
		deleteModalOpen,
		openCreateModal,
		openEditModal,
		openAddTrackModal,
		openDeleteModal,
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
				<PageHeader
					title="플레이리스트"
					description="내 플레이리스트를 만들고 곡 순서를 편집할 수 있어요."
				/>
				<ErrorPanel
					message="플레이리스트 목록을 불러오지 못했어요."
					onRetry={() => { void mutateList(); }}
				/>
			</Container>
		);
	}

	return (
		<Container>
			<PageHeader
				title="플레이리스트"
				description="내 플레이리스트를 만들고 곡 순서를 편집할 수 있어요."
			/>

			<div className="flex flex-col lg:flex-row gap-6 items-start lg:gap-8">
				<PlaylistSidebar
					playlists={playlists}
					activePlaylistId={activePlaylistId}
					onSelect={setActivePlaylistId}
					onCreateNew={openCreateModal}
				/>

				<div className="flex-1 w-full flex flex-col gap-6 lg:min-h-[500px]">
					<PlaylistSelectMobile
						playlists={playlists}
						activePlaylistId={activePlaylistId}
						onSelect={setActivePlaylistId}
						onCreateNew={openCreateModal}
						/>
					<PlaylistDetail
						activePlaylist={activePlaylist}
						tracks={tracks}
						detailLoading={detailLoading}
						detailError={detailError}
						onRetryDetail={() => { void mutateDetail(); }}
						stats={stats}
						formatTotalDuration={formatTotalDuration}
						onOpenEdit={openEditModal}
						onOpenDelete={openDeleteModal}
						onOpenAddTrack={openAddTrackModal}
						onRemoveTrack={handleRemoveTrack}
						onRemoveTracks={handleRemoveTracks}
						draggedIdx={draggedIdx}
						reordering={reordering}
						onDragStart={handleDragStart}
						onDragOver={handleDragOver}
						onDrop={handleDrop}
						onDragEnd={handleDragEnd}
						parentRef={parentRef}
						rowVirtualizer={rowVirtualizer}
					/>
				</div>
			</div>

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
				정말 <strong>{deletePlaylistTarget?.name ?? ""}</strong> 플레이리스트를 삭제하시겠어요?<br />
				이 작업은 되돌릴 수 없으며 소속된 트랙 정보도 모두 함께 지워집니다.
			</ConfirmDeleteModal>

			<ConfirmDeleteModal
				open={removeTrackTarget !== null}
				title="트랙 삭제"
				onClose={closeModals}
				onConfirm={confirmRemoveTrack}
				loading={loadingSubmit}
			>
				정말 <strong>{removeTrackTarget?.title ?? lastRemoveTitle.current}</strong> 곡을 삭제할까요?<br />
				이 플레이리스트에서만 제거되며 곡 자체는 남아있어요.
			</ConfirmDeleteModal>

			<ConfirmDeleteModal
				open={removeTrackIds !== null}
				title="선택한 곡 삭제"
				onClose={closeModals}
				onConfirm={confirmRemoveTracks}
				loading={loadingSubmit}
			>
				선택한 <strong>{removeTrackIds?.length ?? lastRemoveCount.current}곡</strong>을 삭제할까요?<br />
				이 플레이리스트에서만 제거되며 곡 자체는 남아있어요.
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

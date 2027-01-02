export interface Playlist {
	id: string;
	name: string;
	description: string | null;
	isPublic: boolean;
	createdAt: string;
	/** 목록에서만 와요. 대표 그림에 쓸 앨범 그림 한 장이나 네 장이에요. */
	covers?: string[];
	_count?: {
		tracks: number;
	};
}

export interface Track {
	id: string;
	title: string;
	artist: string;
	duration: number;
	thumbnail: string | null;
	url: string;
	source: string;
	playlistTrackId: string;
	position: number;
	addedAt: string;
}

export interface PlaylistDetailResponse {
	playlist: Playlist;
	tracks: Track[];
}

export interface SearchedTrack {
	id: string;
	title: string;
	artist: string;
	duration: number;
	thumbnail: string | null;
	url: string;
	source: string;
	youtubeUrl?: string;
}

export interface SearchTracksResponse {
	tracks: SearchedTrack[];
}

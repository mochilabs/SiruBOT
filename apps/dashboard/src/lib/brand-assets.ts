export const SIRU_ASSETS = {
	avatar: "/images/siru-profile.png",
	peeking: "/images/siru-profile-hand.png",
	banner: "/images/banner_without_text.png",
} as const;

export const SIRU_ICONS = {
	headphone: "/images/icons/headphone.png",
	speech: "/images/icons/speech.png",
	scroll: "/images/icons/scroll.png",
	musicNote: "/images/icons/music_note.png",
	cd: "/images/icons/cd.png",
	radioWave: "/images/icons/radio_wave.png",
	volumeUp: "/images/icons/volume_up.png",
	clipboard: "/images/icons/clipboard.png",
	dice: "/images/icons/dice.png",
	tools: "/images/icons/tools.png",
	gamepad: "/images/icons/gamepad.png",
	spectrum: "/images/icons/spectrum.png",
	dashboard: "/images/icons/dashboard.png",
	calendar: "/images/icons/calendar.png",
	party: "/images/icons/party.png",
	box: "/images/icons/box.png",
} as const;

export type SiruIconName = keyof typeof SIRU_ICONS;

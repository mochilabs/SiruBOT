import type { Message } from 'discord.js';

/**
 * 디스코드는 1시간이 지난 메시지의 수정을 5초에 한 번꼴로만 받고(오류 30046), 넘친 수정은 줄을 세워요.
 * 그러면 가사가 밀리고 정지 화면도 그 뒤에서 기다려서, 그 전에 새 메시지로 바꿔요.
 */
const REPLACE_AFTER_MS = 55 * 60_000;
/** 곡이 바뀔 때는 화면이 어차피 바뀌니 일찍 갈아 끼워요. 곡 중간에 갈아 끼우는 일이 드물어져요. */
const REPLACE_ON_TRACK_AFTER_MS = 30 * 60_000;
/** 갈아 끼울 수 없는 오래된 메시지에서 가사와 진행 시간을 고치는 간격이에요. 버튼으로 고칠 몫을 남겨 둬요. */
export const OLD_MESSAGE_AUTO_EDIT_GAP_MS = 10_000;

const ageOf = (message: Pick<Message, 'createdTimestamp'>) => Date.now() - message.createdTimestamp;

export const isTooOldToEdit = (message: Pick<Message, 'createdTimestamp'>) => ageOf(message) >= REPLACE_AFTER_MS;
export const isWorthReplacing = (message: Pick<Message, 'createdTimestamp'>) => ageOf(message) >= REPLACE_ON_TRACK_AFTER_MS;

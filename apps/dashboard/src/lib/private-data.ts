import { Prisma } from "@sirubot/prisma";
import { type ChannelChatHistoryDb, type UserMemoryDb,UserMemoryStore } from "@sirubot/utils/privateData";

import { db } from "@/lib/db";

export const userMemoryStore = new UserMemoryStore({ dbNull: Prisma.DbNull });

/** AI 기억·채널 대화 기록 내용은 이 핸들을 privateData 저장소에 넘겨서만 읽고 써요. */
export const privateDataDb = db as unknown as UserMemoryDb & ChannelChatHistoryDb;

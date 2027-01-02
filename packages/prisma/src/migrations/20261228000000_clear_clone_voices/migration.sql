-- Voice cloning was removed. Router voice IDs look like `<backend>:clone:<id>`.
UPDATE "TtsUserSetting" SET "voice" = NULL WHERE "voice" LIKE '%:clone:%';

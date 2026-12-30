"use client";

import { useEffect, useState } from "react";
import { normalizeThemePreset, THEME_PRESET_HEX, type ThemePreset } from "@sirubot/utils/guildSettingsContract";

import {
  AvatarCropModal,
  shouldSkipCrop,
} from "@/components/servers/avatar-crop-modal";
import { useToast } from "@/components/ui/toast";
import { useBotProfile } from "@/hooks/use-bot-profile";
import { notifyApiError, notifySaved } from "@/lib/notify";
import type { GuildSettings } from "@/types/settings";

import { BotProfileCard } from "./bot-profile-card";
import { FeatureSection } from "./feature-layout";
import { FeaturePage } from "./feature-page";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import {
  RetryLink,
  WarningBox,
} from "./settings-shared";
import { ThemePresetPicker } from "./theme-preset-picker";

const MAX_NICKNAME_LENGTH = 32;
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/gif,image/webp";

function describeApplyError(error: string): string {
  if (error === "missing_permission") {
    return "시루에게 닉네임 변경 권한이 없어요. 서버에서 시루 역할에 권한을 추가해 주세요.";
  }
  return error;
}

interface ThemeForm {
  themePreset: ThemePreset;
}

const toThemeForm = (settings: GuildSettings): ThemeForm => ({
  themePreset: normalizeThemePreset(settings.themePreset),
});

function BotProfileSettingsPanel({ guildId }: { guildId: string }) {
  const toast = useToast();
  const { profile, refreshFailed, isLoading, error, saving, save, reload } =
    useBotProfile(guildId);
  const theme = useSettingsPanel(guildId, toThemeForm, "봇 테마를 저장했어요.");

  const [nickname, setNickname] = useState("");
  const [nicknameTouched, setNicknameTouched] = useState(false);
  const [appliedNickname, setAppliedNickname] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarReset, setAvatarReset] = useState(false);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerReset, setBannerReset] = useState(false);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<{
    file: File;
    shape: "avatar" | "banner";
  } | null>(null);

  useEffect(() => {
    if (!profile || nicknameTouched) return;
    if (appliedNickname !== null) {
      if ((profile.nickname ?? "") === appliedNickname) setAppliedNickname(null);
      return;
    }
    setNickname(profile.nickname ?? "");
  }, [profile, nicknameTouched, appliedNickname]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  useEffect(() => {
    if (!bannerFile) {
      setBannerPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(bannerFile);
    setBannerPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [bannerFile]);

  const handleAvatarPick = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("이미지가 너무 커요. 최대 3MB까지 올릴 수 있어요.");
      return;
    }
    if (!ACCEPTED_IMAGE_TYPES.split(",").includes(file.type)) {
      toast.error("PNG, JPEG, GIF, WebP 이미지만 지원해요.");
      return;
    }
    if (shouldSkipCrop(file)) {
      setAvatarFile(file);
      setAvatarReset(false);
      return;
    }
    setCropSource({ file, shape: "avatar" });
  };

  const handleBannerPick = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("이미지가 너무 커요. 최대 3MB까지 올릴 수 있어요.");
      return;
    }
    if (!ACCEPTED_IMAGE_TYPES.split(",").includes(file.type)) {
      toast.error("PNG, JPEG, GIF, WebP 이미지만 지원해요.");
      return;
    }
    if (shouldSkipCrop(file)) {
      setBannerFile(file);
      setBannerReset(false);
      return;
    }
    setCropSource({ file, shape: "banner" });
  };

  const handleCropApply = (file: File) => {
    if (cropSource?.shape === "banner") {
      setBannerFile(file);
      setBannerReset(false);
    } else {
      setAvatarFile(file);
      setAvatarReset(false);
    }
    setCropSource(null);
  };

  const saveProfile = async (): Promise<boolean> => {
    const form = new FormData();
    if (avatarFile) form.append("avatar", avatarFile);
    else if (avatarReset) form.append("avatarReset", "1");
    if (bannerFile) form.append("banner", bannerFile);
    else if (bannerReset) form.append("bannerReset", "1");
    if (nicknameTouched && nickname.trim() !== (appliedNickname ?? profile?.nickname ?? "")) {
      form.append("nickname", nickname.trim());
    }
    if ([...form.keys()].length === 0) return true;

    try {
      await save(form);
      if (form.has("nickname")) {
        const savedNickname = nickname.trim();
        setNickname(savedNickname);
        setAppliedNickname(savedNickname);
      }
      setNicknameTouched(false);
      setAvatarFile(null);
      setAvatarReset(false);
      setBannerFile(null);
      setBannerReset(false);
      toast.success("봇 프로필을 저장했어요.", "시루가 Discord에 곧 적용해요.");
      return true;
    } catch (err) {
      notifyApiError(err, "저장하지 못했어요.");
      return false;
    }
  };

  const themeSubmit = theme.submit;
  const themeDirty = theme.dirty;
  const handleSave = async (): Promise<boolean> => {
    if (!(await saveProfile())) return false;
    if (!themeDirty) return true;
    try {
      await themeSubmit();
      notifySaved("봇 테마를 저장했어요.");
      return true;
    } catch (err) {
      notifyApiError(err, "테마를 저장하지 못했어요.");
      return false;
    }
  };

  if (!profile) {
    return (
      <FeaturePage
        header={{ title: "봇 프로필" }}
        loading={!error && isLoading}
        error={error}
        onRetry={reload}
      >
        <WarningBox>
          {refreshFailed
            ? "시루에게서 최신 프로필 상태를 받지 못했어요. 시루가 서버에 접속해 있는지 확인하고 다시 시도해 주세요."
            : "시루가 이 서버의 프로필 상태를 아직 보내지 않았어요. 시루의 접속 상태를 확인하고 잠시 후 시도해 주세요."}{" "}
          <RetryLink onRetry={reload} />
        </WarningBox>
      </FeaturePage>
    );
  }

  const nicknameDisabled = !profile.canChangeNickname;
  const originalNickname = appliedNickname ?? profile.nickname ?? "";
  const nicknameDirty = nicknameTouched && nickname.trim() !== originalNickname;
  const dirty =
    nicknameDirty ||
    avatarFile !== null ||
    avatarReset ||
    bannerFile !== null ||
    bannerReset ||
    theme.dirty;
  const previewUrl =
    avatarPreviewUrl ??
    (avatarReset ? profile.globalAvatarUrl : null) ??
    profile.guildAvatarUrl ??
    profile.globalAvatarUrl;
  const bannerPreview =
    bannerPreviewUrl ?? (bannerReset ? null : profile.guildBannerUrl);
  const lastApplyError =
    profile.lastApply && !profile.lastApply.ok && profile.lastApply.error
      ? describeApplyError(profile.lastApply.error)
      : null;

  const handleNicknameChange = (value: string) => {
    setNicknameTouched(true);
    setNickname(value);
  };

  const handleNicknameReset = () => {
    handleNicknameChange("");
  };

  const resets = [
    ...(avatarFile || profile.guildAvatarUrl
      ? [{ label: "기본 사진으로", onClick: () => { setAvatarFile(null); setAvatarReset(Boolean(profile.guildAvatarUrl)); } }]
      : []),
    ...(bannerFile || profile.guildBannerUrl
      ? [{ label: "배너 지우기", onClick: () => { setBannerFile(null); setBannerReset(Boolean(profile.guildBannerUrl)); } }]
      : []),
    ...(!nicknameDisabled && nickname !== ""
      ? [{ label: "기본 이름으로", onClick: handleNicknameReset }]
      : []),
  ];

  const panel = { form: profile, isLoading: false, error: null, dirty, saving, handleSave, reload };

  return (
    <SettingsPanel
      panel={panel}
      title="봇 프로필"
      notice={
        <AvatarCropModal
          source={cropSource?.file ?? null}
          shape={cropSource?.shape ?? "avatar"}
          onClose={() => setCropSource(null)}
          onApply={handleCropApply}
        />
      }
    >
      {() => (
        <>
      {lastApplyError && (
        <WarningBox>
          시루가 마지막 프로필 적용에 실패했어요: {lastApplyError}
        </WarningBox>
      )}

      {refreshFailed && (
        <WarningBox>
          봇에서 최신 상태를 받지 못해 마지막으로 확인한 닉네임과 사진을 표시하고
          있어요.{" "}
          <RetryLink onRetry={reload} />
        </WarningBox>
      )}

          <FeatureSection title="프로필">
            <p className="text-xs text-muted-foreground sm:text-sm">
              배너, 사진, 이름을 눌러서 바꿔요. 이 서버에서만 바뀌어요.
            </p>
            <BotProfileCard
              bannerUrl={bannerPreview}
              avatarUrl={previewUrl}
              displayName={nickname.trim() || profile.username}
              username={profile.username}
              nickname={nickname}
              maxNicknameLength={MAX_NICKNAME_LENGTH}
              accent={THEME_PRESET_HEX[theme.form?.themePreset ?? "pink"]}
              nicknameLocked={nicknameDisabled}
              disabled={saving}
              acceptedTypes={ACCEPTED_IMAGE_TYPES}
              onPickBanner={handleBannerPick}
              onPickAvatar={handleAvatarPick}
              onNicknameChange={handleNicknameChange}
              resets={resets}
            />
            {nicknameDisabled && (
              <p className="text-xs text-muted-foreground">
                시루에게 닉네임 변경 권한(CHANGE_NICKNAME)이 없어 이름은 바꿀 수 없어요. 서버 역할 설정에서 권한을 추가하면 쓸 수 있어요.
              </p>
            )}
          </FeatureSection>

          {theme.form && (
            <FeatureSection title="봇 테마">
              <p className="text-xs text-muted-foreground sm:text-sm">
                봇 메시지의 강조선, 진행바, 아이콘 이모지, 프로필 카드 색이 함께 바뀌어요. 역할 패널처럼 색을 직접 정한 기능은 그 색을 그대로 써요.
              </p>
              <ThemePresetPicker
                value={theme.form.themePreset}
                disabled={saving || theme.saving}
                onChange={(preset) => theme.patch({ themePreset: preset })}
              />
            </FeatureSection>
          )}

        </>
      )}
    </SettingsPanel>
  );
}

export function BotProfileSettings({ guildId }: { guildId: string }) {
  return <BotProfileSettingsPanel guildId={guildId} />;
}

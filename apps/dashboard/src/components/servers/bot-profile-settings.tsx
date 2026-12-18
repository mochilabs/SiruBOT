"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeThemePreset, type ThemePreset } from "@sirubot/utils/guildSettingsContract";
import { ImagePlus, RotateCcw, UserRoundCog } from "lucide-react";

import { Field } from "@/components/primitives/field";
import {
  AvatarCropModal,
  shouldSkipCrop,
} from "@/components/servers/avatar-crop-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useBotProfile } from "@/hooks/use-bot-profile";
import { notifyApiError, notifySaved } from "@/lib/notify";
import type { GuildSettings } from "@/types/settings";

import { FeatureAdvanced, FeatureSection } from "./feature-layout";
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
    return "봇에 닉네임 변경 권한이 없어요. 서버 역할 설정에서 권한을 추가해 주세요.";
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
  const theme = useSettingsPanel(guildId, toThemeForm, "봇 테마 저장됨");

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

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
      toast.error("이미지 크기 초과 (최대 3MB)");
      return;
    }
    if (!ACCEPTED_IMAGE_TYPES.split(",").includes(file.type)) {
      toast.error("PNG, JPEG, GIF, WebP만 지원");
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
      toast.error("이미지 크기 초과 (최대 3MB)");
      return;
    }
    if (!ACCEPTED_IMAGE_TYPES.split(",").includes(file.type)) {
      toast.error("PNG, JPEG, GIF, WebP만 지원");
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
      toast.success("봇 프로필 저장됨", "Discord 반영까지 잠시 소요");
      return true;
    } catch (err) {
      notifyApiError(err, "저장 실패");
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
      notifySaved("봇 테마 저장됨");
      return true;
    } catch (err) {
      notifyApiError(err, "테마 저장 실패");
      return false;
    }
  };

  if (!profile) {
    return (
      <FeaturePage
        header={{ title: "봇 프로필", description: "서버 전용 봇 이름·프로필 사진 관리" }}
        loading={!error && isLoading}
        error={error}
        onRetry={reload}
      >
        <WarningBox>
          {refreshFailed
            ? "최신 프로필 상태 불러오기 실패"
            : "상태 동기화 대기 중"}{" "}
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
  const previewCaption = avatarPreviewUrl
    ? "새 아바타 미리보기 (미저장)"
    : avatarReset
      ? "기본 아바타로 초기화 중"
      : profile.guildAvatarUrl
        ? "서버 전용 아바타 사용 중"
        : "기본 아바타 사용 중";
  const bannerPreview =
    bannerPreviewUrl ?? (bannerReset ? null : profile.guildBannerUrl);
  const bannerCaption = bannerPreviewUrl
    ? "새 배너 미리보기 (미저장)"
    : bannerReset
      ? "배너 제거 중"
      : profile.guildBannerUrl
        ? "서버 전용 배너 사용 중"
        : undefined;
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

  const panel = { form: profile, isLoading: false, error: null, dirty, saving, handleSave, reload };

  return (
    <SettingsPanel
      panel={panel}
      title="봇 프로필"
      description="서버 전용 봇 이름, 프로필 사진, 배너, 테마 색 설정"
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
          프로필 적용 실패: {lastApplyError}
        </WarningBox>
      )}

      {refreshFailed && (
        <WarningBox>
          최신 프로필 상태 불러오기 실패 (마지막 확인 정보 표시){" "}
          <RetryLink onRetry={reload} />
        </WarningBox>
      )}

          <FeatureSection title="이름과 사진">

        <Field label="프로필 사진" description={previewCaption}>
          <div className="flex items-center gap-3">
            <span className="relative inline-flex h-16 w-16 shrink-0 overflow-hidden rounded-full bg-surface-2">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="봇 아바타 미리보기"
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserRoundCog
                  className="m-auto h-6 w-6 text-muted-foreground"
                  aria-hidden
                />
              )}
            </span>
            <div className="flex flex-col items-start gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_IMAGE_TYPES}
                className="sr-only"
                onChange={(event) => {
                  handleAvatarPick(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                icon={<ImagePlus size={14} />}
                onClick={() => fileInputRef.current?.click()}
                disabled={saving}
              >
                이미지 선택
              </Button>
              {(profile.guildAvatarUrl || avatarReset) && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw size={14} />}
                  onClick={() => {
                    setAvatarFile(null);
                    setAvatarReset(true);
                  }}
                  disabled={saving}
                >
                  기본 아바타 사용
                </Button>
              )}
            </div>
          </div>
        </Field>

        <Field
          label="서버 닉네임"
          description={
            nicknameDisabled
              ? "닉네임 변경 권한 없음 (서버 역할 설정 필요)"
              : "빈 칸 저장 시 봇 사용자명 표시"
          }
        >
          {({ id, describedBy }) => (
          <div className="space-y-2">
            <Input
              id={id}
              aria-describedby={describedBy}
              value={nickname}
              onChange={(event) => handleNicknameChange(event.target.value)}
              maxLength={MAX_NICKNAME_LENGTH}
              placeholder={profile.username}
              disabled={saving || nicknameDisabled}
              className="max-w-sm"
            />
            <p className="text-xs text-muted-foreground">
              {nickname.length}/{MAX_NICKNAME_LENGTH}
            </p>
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw size={14} />}
              onClick={handleNicknameReset}
              disabled={saving || nicknameDisabled}
            >
              기본 이름 사용
            </Button>
          </div>
          )}
        </Field>
          </FeatureSection>

          {theme.form && (
            <FeatureSection title="봇 테마">
              <p className="text-xs text-muted-foreground sm:text-sm">
                메시지 강조선·진행바·카드 테마 색 일괄 적용
              </p>
              <ThemePresetPicker
                value={theme.form.themePreset}
                disabled={saving || theme.saving}
                onChange={(preset) => theme.patch({ themePreset: preset })}
              />
            </FeatureSection>
          )}

          <FeatureAdvanced summary={bannerPreview ? "배너 설정됨" : "배너 없음"}>
      <Field label="배너 이미지" description={bannerCaption}>
        <div className="space-y-2">
          <div className="relative aspect-[16/5] w-full max-w-lg overflow-hidden rounded-card bg-surface-2">
            {bannerPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={bannerPreview}
                alt="봇 배너 미리보기"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
                <ImagePlus className="h-5 w-5" aria-hidden />
                <span className="text-xs">배너 없음</span>
              </div>
            )}
          </div>
          <div className="flex flex-col items-start gap-2">
            <input
              ref={bannerInputRef}
              type="file"
              accept={ACCEPTED_IMAGE_TYPES}
              className="sr-only"
              onChange={(event) => {
                handleBannerPick(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={<ImagePlus size={14} />}
                onClick={() => bannerInputRef.current?.click()}
                disabled={saving}
              >
                배너 선택
              </Button>
              {profile.guildBannerUrl && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw size={14} />}
                  onClick={() => {
                    setBannerFile(null);
                    setBannerReset(true);
                  }}
                  disabled={saving}
                >
                  배너 제거
                </Button>
              )}
            </div>
          </div>
        </div>
      </Field>
          </FeatureAdvanced>
        </>
      )}
    </SettingsPanel>
  );
}

export function BotProfileSettings({ guildId }: { guildId: string }) {
  return <BotProfileSettingsPanel guildId={guildId} />;
}

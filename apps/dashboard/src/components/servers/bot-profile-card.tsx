"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Pencil, RotateCcw, UserRoundCog } from "lucide-react";

import { cn } from "@/lib/utils";

const OVERLAY =
  "absolute inset-0 flex items-center justify-center gap-1.5 bg-black/45 text-xs font-semibold text-white opacity-0 transition-opacity duration-fast group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100 pointer-coarse:opacity-100";

interface BotProfileCardProps {
  bannerUrl: string | null;
  avatarUrl: string | null;
  /** What Discord shows: the nickname being typed, or the username when it is empty. */
  displayName: string;
  username: string;
  nickname: string;
  maxNicknameLength: number;
  accent: string;
  nicknameLocked: boolean;
  disabled: boolean;
  acceptedTypes: string;
  onPickBanner: (file: File) => void;
  onPickAvatar: (file: File) => void;
  onNicknameChange: (value: string) => void;
  resets: { label: string; onClick: () => void }[];
}

/** A Discord profile card where the banner, avatar and name are the controls themselves. */
export function BotProfileCard({
  bannerUrl,
  avatarUrl,
  displayName,
  username,
  nickname,
  maxNicknameLength,
  accent,
  nicknameLocked,
  disabled,
  acceptedTypes,
  onPickBanner,
  onPickAvatar,
  onNicknameChange,
  resets,
}: BotProfileCardProps) {
  const bannerInput = useRef<HTMLInputElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);
  const draftBefore = useRef(nickname);

  const fileInput = (ref: React.RefObject<HTMLInputElement | null>, onPick: (file: File) => void, label: string) => (
    <input
      ref={ref}
      type="file"
      accept={acceptedTypes}
      className="sr-only"
      tabIndex={-1}
      aria-label={label}
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) onPick(file);
        event.target.value = "";
      }}
    />
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="w-full max-w-md overflow-hidden rounded-card bg-surface-2 shadow-sm ring-1 ring-border-subtle">
        <button
          type="button"
          disabled={disabled}
          onClick={() => bannerInput.current?.click()}
          aria-label="배너 바꾸기"
          className="group/edit relative block aspect-[16/5] w-full cursor-pointer overflow-hidden transition-colors duration-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
          style={bannerUrl ? undefined : { backgroundColor: accent }}
        >
          {bannerUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bannerUrl} alt="" className="size-full object-cover" />
          )}
          <span className={OVERLAY}>
            <ImagePlus size={16} aria-hidden />
            배너 바꾸기
          </span>
        </button>
        {fileInput(bannerInput, onPickBanner, "배너 이미지 파일")}

        <div className="px-4 pb-4">
          <button
            type="button"
            disabled={disabled}
            onClick={() => avatarInput.current?.click()}
            aria-label="프로필 사진 바꾸기"
            className="group/edit relative -mt-10 block size-20 cursor-pointer overflow-hidden rounded-full bg-surface-3 ring-[6px] ring-surface-2 focus-visible:outline-none focus-visible:ring-ring disabled:cursor-default"
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="size-full object-cover" />
            ) : (
              <UserRoundCog className="m-auto size-7 text-muted-foreground" aria-hidden />
            )}
            <span className={cn(OVERLAY, "rounded-full")}>
              <Camera size={18} aria-hidden />
              <span className="sr-only">바꾸기</span>
            </span>
          </button>
          {fileInput(avatarInput, onPickAvatar, "프로필 사진 파일")}

          <div className="mt-3 rounded-control bg-surface-1 p-3">
            {editingName ? (
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  value={nickname}
                  maxLength={maxNicknameLength}
                  placeholder={username}
                  aria-label="서버 닉네임"
                  onChange={(event) => onNicknameChange(event.target.value)}
                  onBlur={() => setEditingName(false)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") setEditingName(false);
                    if (event.key === "Escape") {
                      onNicknameChange(draftBefore.current);
                      setEditingName(false);
                    }
                  }}
                  className="min-w-0 flex-1 rounded-control-inner bg-input px-2 py-1 text-lg font-bold text-foreground outline-none ring-2 ring-ring"
                />
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {nickname.length}/{maxNicknameLength}
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={disabled || nicknameLocked}
                onClick={() => {
                  draftBefore.current = nickname;
                  setEditingName(true);
                }}
                aria-label={`서버 닉네임 바꾸기, 지금 ${displayName}`}
                className="group/name -mx-2 flex max-w-full cursor-pointer items-center gap-2 rounded-control-inner px-2 py-1 text-left transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span className="truncate text-lg font-bold text-foreground">{displayName}</span>
                {!nicknameLocked && (
                  <Pencil
                    size={14}
                    aria-hidden
                    className="shrink-0 text-muted-foreground opacity-0 transition-opacity duration-fast group-hover/name:opacity-100 group-focus-visible/name:opacity-100 pointer-coarse:opacity-100"
                  />
                )}
              </button>
            )}
            <p className="mt-0.5 text-sm text-muted-foreground">{username}</p>
          </div>
        </div>
      </div>

      {resets.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {resets.map((reset) => (
            <button
              key={reset.label}
              type="button"
              disabled={disabled}
              onClick={reset.onClick}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors duration-fast hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              <RotateCcw size={12} aria-hidden />
              {reset.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

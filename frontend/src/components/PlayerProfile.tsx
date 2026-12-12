"use client";

import { useEffect, useState } from "react";
import { Avatar, Icon } from "@gravity-ui/uikit";
import { Check, ChevronDown } from "@gravity-ui/icons";
import { getImageProps } from "next/image";
import { AppDialog } from "./AppDialog";

const KEY = "next-game:identity:v1";
const OPTIONS = [
  { id: "initials", title: "Инициалы", image: null },
  { id: "cat", title: "Кот", image: "/assets/cat-adventure.png" },
  { id: "crystal", title: "Кристалл", image: "/assets/crystal-garden.png" },
] as const;
type Identity = { name: string; avatar: string };
const DEFAULT: Identity = { name: "Игрок", avatar: "initials" };

function PlayerAvatar({
  identity,
  large = false,
}: {
  identity: Identity;
  large?: boolean;
}) {
  const choice =
    OPTIONS.find((option) => option.id === identity.avatar) ?? OPTIONS[0];
  const common = {
    size: large ? ("xl" as const) : ("m" as const),
    shape: "circle" as const,
  };
  if (choice.image) {
    const { props } = getImageProps({
      src: choice.image,
      width: 128,
      height: 128,
      sizes: "64px",
      alt: "",
    });
    return (
      <Avatar
        {...common}
        imgUrl={props.src}
        srcSet={props.srcSet}
        sizes="64px"
      />
    );
  }
  return (
    <Avatar
      {...common}
      text={Array.from(identity.name.trim())[0]?.toLocaleUpperCase("ru") || "И"}
      backgroundColor="#66518c"
      color="#fff"
    />
  );
}

export function PlayerProfile({ reduced }: { reduced: boolean }) {
  const [identity, setIdentity] = useState<Identity>(DEFAULT);
  const [draft, setDraft] = useState<Identity>(DEFAULT);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (
        saved &&
        typeof saved.name === "string" &&
        saved.name.trim() &&
        saved.name.length <= 24 &&
        OPTIONS.some((option) => option.id === saved.avatar)
      )
        setIdentity({ name: saved.name.trim(), avatar: saved.avatar });
    } catch {
      /* A fresh local profile remains available. */
    }
  }, []);
  function show() {
    setDraft(identity);
    setError("");
    setOpen(true);
  }
  function save() {
    const next = { ...draft, name: draft.name.trim() };
    if (!next.name) {
      setError("Введи имя игрока");
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      setError("Браузер не разрешил сохранить профиль. Попробуй ещё раз.");
      return;
    }
    setIdentity(next);
    setOpen(false);
  }
  return (
    <>
      <button
        className="player-trigger"
        onClick={show}
        aria-label={`Открыть профиль: ${identity.name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <PlayerAvatar identity={identity} />
        <span className="player-trigger-name">{identity.name}</span>
        <Icon data={ChevronDown} size={14} />
      </button>
      <AppDialog
        open={open}
        onClose={() => setOpen(false)}
        label="Профиль игрока"
        reduced={reduced}
        className="player-dialog"
      >
        <h2>Твой профиль</h2>
      <p>Добавь имя и выбери аватар для своей игровой коллекции.</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <div className="profile-preview">
            <PlayerAvatar identity={draft} large />
            <div>
              <strong>{draft.name.trim() || "Игрок"}</strong>
              <span>Твоя игровая коллекция</span>
            </div>
          </div>
          <label className="profile-field" htmlFor="player-name">
            Имя игрока
            <input
              id="player-name"
              value={draft.name}
              onChange={(event) => {
                setDraft({ ...draft, name: event.target.value });
                setError("");
              }}
              maxLength={24}
              autoComplete="nickname"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "profile-error" : undefined}
            />
          </label>
          <fieldset className="avatar-picker">
            <legend>Аватар</legend>
            <div className="avatar-options">
              {OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`avatar-option ${draft.avatar === option.id ? "selected" : ""}`}
                  aria-pressed={draft.avatar === option.id}
                  aria-label={`Аватар: ${option.title}`}
                  onClick={() => setDraft({ ...draft, avatar: option.id })}
                >
                  <PlayerAvatar
                    identity={{ ...draft, avatar: option.id }}
                    large
                  />
                  <span>{option.title}</span>
                  {draft.avatar === option.id && (
                    <span className="avatar-check">
                      <Icon data={Check} size={12} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </fieldset>
          {error && (
            <p className="profile-error" id="profile-error" role="alert">
              {error}
            </p>
          )}
          <p className="profile-storage-note">
            Профиль хранится на этом устройстве.
          </p>
          <div className="dialog-footer">
            <button
              type="button"
              className="modal-secondary"
              onClick={() => setOpen(false)}
            >
              Отмена
            </button>
            <button type="submit" className="modal-primary">
              Сохранить профиль
            </button>
          </div>
        </form>
      </AppDialog>
    </>
  );
}

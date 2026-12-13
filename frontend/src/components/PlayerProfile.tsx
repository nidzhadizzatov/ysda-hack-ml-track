"use client";

import { useEffect, useState } from "react";
import { Avatar, Icon } from "@gravity-ui/uikit";
import { Check, ChevronDown } from "@gravity-ui/icons";
import { getImageProps } from "next/image";
import { AppDialog } from "./AppDialog";

const KEY = "next-game:identity:v1";
const OPTIONS = [
  { id: "initials", title: "Инициалы", image: null },
  {
    id: "astronaut",
    title: "Космонавт",
    image: "/assets/avatars/astronaut.svg",
  },
  { id: "rover", title: "Ровер", image: "/assets/avatars/rover.svg" },
  { id: "alien", title: "Пришелец", image: "/assets/avatars/alien.png" },
  { id: "robot", title: "Робот", image: "/assets/avatars/robot.png" },
] as const;
const BACKGROUNDS = [
  { color: "#dff3ef", title: "Мятный" },
  { color: "#e4e6f7", title: "Лавандовый" },
  { color: "#fff0ce", title: "Песочный" },
  { color: "#fbe3e7", title: "Розовый" },
  { color: "#e0f0fa", title: "Голубой" },
];
type Identity = { name: string; avatar: string; background: string };
const DEFAULT: Identity = {
  name: "Игрок",
  avatar: "astronaut",
  background: BACKGROUNDS[0].color,
};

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
      <span
        className={`player-avatar ${large ? "player-avatar-large" : ""}`}
        style={{ backgroundColor: identity.background }}
      >
        <img src={props.src} srcSet={props.srcSet} sizes="96px" alt="" />
      </span>
    );
  }
  return (
    <Avatar
      {...common}
      text={Array.from(identity.name.trim())[0]?.toLocaleUpperCase("ru") || "И"}
      backgroundColor={identity.background}
      color="#3d3549"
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
        typeof saved.avatar === "string"
      )
        setIdentity({
          name: saved.name.trim(),
          avatar: OPTIONS.some((option) => option.id === saved.avatar)
            ? saved.avatar
            : "astronaut",
          background: BACKGROUNDS.some(
            (option) => option.color === saved.background,
          )
            ? saved.background
            : DEFAULT.background,
        });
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
        <p>Имя и аватар видны только на этом устройстве.</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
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
          <div className="profile-validation">
            {error && (
              <p className="profile-error" id="profile-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <fieldset className="avatar-picker">
            <legend>Аватар</legend>
            <div className="avatar-preview">
              <PlayerAvatar identity={draft} large />
              <span>
                {OPTIONS.find((option) => option.id === draft.avatar)?.title}
              </span>
            </div>
            <div
              className="avatar-colors"
              role="group"
              aria-label="Цвет фона аватара"
            >
              {BACKGROUNDS.map((option) => (
                <button
                  key={option.color}
                  type="button"
                  style={{ backgroundColor: option.color }}
                  aria-label={`Фон: ${option.title}`}
                  aria-pressed={draft.background === option.color}
                  onClick={() =>
                    setDraft({ ...draft, background: option.color })
                  }
                >
                  {draft.background === option.color && (
                    <Icon data={Check} size={16} />
                  )}
                </button>
              ))}
            </div>
            <div className="avatar-options">
              {OPTIONS.filter((option) => option.image).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`avatar-option ${draft.avatar === option.id ? "selected" : ""}`}
                  aria-pressed={draft.avatar === option.id}
                  aria-label={`Аватар: ${option.title}`}
                  onClick={() => setDraft({ ...draft, avatar: option.id })}
                >
                  <img src={option.image!} width={56} height={56} alt="" />
                  {draft.avatar === option.id && (
                    <span className="avatar-check">
                      <Icon data={Check} size={12} />
                    </span>
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="avatar-initials"
              aria-pressed={draft.avatar === "initials"}
              onClick={() => setDraft({ ...draft, avatar: "initials" })}
            >
              Использовать инициалы
            </button>
          </fieldset>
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

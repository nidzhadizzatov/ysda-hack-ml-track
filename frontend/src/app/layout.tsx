import type { Metadata } from "next";
// The "opsz" build adds Inter's display cut, which is used for large headings.
import "@fontsource-variable/inter/opsz.css";
import "@gravity-ui/uikit/styles/styles.css";
import "./globals.css";
import "@/components/Arena.css";
import "@/components/Collection.css";
import "@/components/TasteMap.css";
import "@/components/AppDialog.css";

export const metadata: Metadata = {
  title: "Следующая игра — собери свою колоду",
  icons: {
    icon: { url: "/favicon.ico?v=yandex-games", type: "image/x-icon" },
    shortcut: "/favicon.ico?v=yandex-games",
  },
  description:
    "Находите игры по душе и сохраняйте их в свою колоду. Проект хакатона Яндекс Игр.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}

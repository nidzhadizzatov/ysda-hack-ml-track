import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@gravity-ui/uikit/styles/styles.css";
import "./globals.css";
import "@/components/Chrome.css";
import "@/components/AppDialog.css";
import "@/components/Polish.css";
import "@/components/Identity.css";
import "@/components/Integration.css";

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

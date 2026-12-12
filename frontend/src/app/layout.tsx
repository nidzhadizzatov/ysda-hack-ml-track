import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@gravity-ui/uikit/styles/styles.css";
import "./globals.css";
import "@/components/Chrome.css";
import "@/components/AppDialog.css";

export const metadata: Metadata = {
  title: "Следующая игра — собери свою колоду",
  icons: { icon: "/favicon.svg" },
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

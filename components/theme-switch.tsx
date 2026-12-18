"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Monitor, Moon, Sun } from "lucide-react";

export type Theme = "auto" | "light" | "dark";
const NEXT: Record<Theme, Theme> = { auto: "light", light: "dark", dark: "auto" };
const ICON = { auto: Monitor, light: Sun, dark: Moon };

/**
 * Light, dark, or as this device is set: one button in the top bar that steps
 * through the three. The choice is a cookie the root layout reads, so the next
 * page draws in it from the first paint; this page switches at once.
 */
export function ThemeSwitch({ initial }: { initial: Theme }) {
  const t = useTranslations("shell");
  const [theme, setTheme] = useState<Theme>(initial);
  const Icon = ICON[theme];
  const pick = () => {
    const next = NEXT[theme];
    setTheme(next);
    if (next === "auto") {
      delete document.documentElement.dataset.theme;
      document.cookie = "theme=; path=/; max-age=0; samesite=lax";
    } else {
      document.documentElement.dataset.theme = next;
      document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
    }
  };
  const label = t(`theme.${theme}`);
  return (
    <button type="button" className="themepick" onClick={pick} aria-label={`${t("theme.label")}: ${label}`} title={`${t("theme.label")}: ${label}`}>
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

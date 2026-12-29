import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type AccentPreset =
  | "blue"
  | "indigo"
  | "emerald"
  | "teal"
  | "vermilion"
  | "slate"
  | "violet"
  | "amber"
  | "custom";
export type SystemBgPreset = "default" | "slate" | "stone" | "custom" | "wallpaper";
export type SidebarStyle = "carbon" | "inknavy" | "obsidian" | "charcoal" | "ocean" | "custom";
export type RadiusStyle = "sharp" | "rounded" | "pill";
export type DensityStyle = "compact" | "comfortable" | "spacious";
export type FontStyle = "geist" | "inter" | "system" | "mono";

export interface UiPreferences {
  theme: ThemeMode;
  accent: AccentPreset;
  customAccentStart: string;
  customAccentEnd: string;
  systemBg: SystemBgPreset;
  customBgColor: string;
  customSurfaceColor: string;
  wallpaperOverlay: number;
  sidebarStyle: SidebarStyle;
  customSidebarColor: string;
  radius: RadiusStyle;
  density: DensityStyle;
  font: FontStyle;
  animations: boolean;
}

export const ACCENT_PRESETS: Record<
  Exclude<AccentPreset, "custom">,
  { label: string; primary: string; end: string; hover: string; soft: string; lightPrimary: string; lightHover: string }
> = {
  blue: {
    label: "Classic Blue (Default)",
    primary: "#3b82f6",
    end: "#3b82f6",
    hover: "#2563eb",
    soft: "rgba(59, 130, 246, 0.14)",
    lightPrimary: "#2563eb",
    lightHover: "#1d4ed8",
  },
  indigo: {
    label: "Indigo",
    primary: "#6366f1",
    end: "#6366f1",
    hover: "#4f46e5",
    soft: "rgba(99, 102, 241, 0.14)",
    lightPrimary: "#4f46e5",
    lightHover: "#4338ca",
  },
  emerald: {
    label: "Emerald",
    primary: "#10b981",
    end: "#10b981",
    hover: "#059669",
    soft: "rgba(16, 185, 129, 0.14)",
    lightPrimary: "#059669",
    lightHover: "#047857",
  },
  teal: {
    label: "Teal",
    primary: "#14b8a6",
    end: "#14b8a6",
    hover: "#0d9488",
    soft: "rgba(20, 184, 166, 0.14)",
    lightPrimary: "#0d9488",
    lightHover: "#0f766e",
  },
  vermilion: {
    label: "Vermilion",
    primary: "#f05537",
    end: "#f05537",
    hover: "#e0462a",
    soft: "rgba(240, 85, 55, 0.14)",
    lightPrimary: "#d94126",
    lightHover: "#bd361e",
  },
  slate: {
    label: "Slate",
    primary: "#94a3b8",
    end: "#94a3b8",
    hover: "#cbd5e1",
    soft: "rgba(148, 163, 184, 0.16)",
    lightPrimary: "#334155",
    lightHover: "#1e293b",
  },
  violet: {
    label: "Violet",
    primary: "#8b5cf6",
    end: "#8b5cf6",
    hover: "#7c3aed",
    soft: "rgba(139, 92, 246, 0.14)",
    lightPrimary: "#7c3aed",
    lightHover: "#6d28d9",
  },
  amber: {
    label: "Amber",
    primary: "#f59e0b",
    end: "#f59e0b",
    hover: "#d97706",
    soft: "rgba(245, 158, 11, 0.14)",
    lightPrimary: "#d97706",
    lightHover: "#b45309",
  },
};

export const SYSTEM_BG_PRESETS: Record<
  Exclude<SystemBgPreset, "custom" | "wallpaper">,
  { label: string; lightColor: string; darkColor: string }
> = {
  default: {
    label: "Clean Neutral",
    lightColor: "#f6f7f9",
    darkColor: "#0c0d10",
  },
  slate: {
    label: "Cool Slate",
    lightColor: "#eef2f6",
    darkColor: "#0b1016",
  },
  stone: {
    label: "Warm Stone",
    lightColor: "#f3f1ed",
    darkColor: "#11100e",
  },
};

export const SIDEBAR_PRESETS: Record<
  Exclude<SidebarStyle, "custom">,
  { label: string; bg: string; hover: string }
> = {
  carbon: { label: "Carbon (Default)", bg: "#0e1014", hover: "#191c23" },
  inknavy: { label: "Ink Navy", bg: "#0b121b", hover: "#152130" },
  obsidian: { label: "Obsidian", bg: "#0a0a0c", hover: "#17171b" },
  charcoal: { label: "Charcoal", bg: "#17181c", hover: "#24262c" },
  ocean: { label: "Deep Teal", bg: "#0a2024", hover: "#123238" },
};

const DEFAULT_PREFS: UiPreferences = {
  theme: "dark",
  accent: "blue",
  customAccentStart: "#2563eb",
  customAccentEnd: "#2563eb",
  systemBg: "default",
  customBgColor: "#0c0d10",
  customSurfaceColor: "#13151a",
  wallpaperOverlay: 0.78,
  sidebarStyle: "carbon",
  customSidebarColor: "#0e1014",
  radius: "rounded",
  density: "comfortable",
  font: "geist",
  animations: true,
};

const STORAGE_KEY = "nexora_ui_preferences_v5";
const WALLPAPER_KEY = "nexora_wallpaper_data_url";

interface ThemeContextValue {
  theme: ThemeMode;
  prefs: UiPreferences;
  accentColors: { start: string; end: string };
  wallpaperUrl: string;
  setWallpaperUrl: (dataUrl: string) => void;
  toggleTheme: () => void;
  updatePrefs: (patch: Partial<UiPreferences>) => void;
  resetPrefs: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getContrastForeground(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.45 ? "#111318" : "#ffffff";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UiPreferences>;
        return { ...DEFAULT_PREFS, ...parsed };
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_PREFS;
  });

  const [wallpaperUrl, setWallpaperUrlState] = useState<string>(() => {
    try {
      return localStorage.getItem(WALLPAPER_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const setWallpaperUrl = (dataUrl: string) => {
    setWallpaperUrlState(dataUrl);
    try {
      if (dataUrl) {
        localStorage.setItem(WALLPAPER_KEY, dataUrl);
      } else {
        localStorage.removeItem(WALLPAPER_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    const isDark = prefs.theme === "dark";
    root.classList.toggle("dark", isDark);
    root.classList.toggle("no-animations", !prefs.animations);

    if (prefs.accent === "custom") {
      root.style.setProperty("--accent-primary", prefs.customAccentStart);
      root.style.setProperty("--accent-primary-hover", prefs.customAccentEnd);
      root.style.setProperty("--accent-fg", getContrastForeground(prefs.customAccentStart));
      root.style.setProperty("--accent-soft", `${prefs.customAccentStart}22`);
      const sameColor = prefs.customAccentStart.toLowerCase() === prefs.customAccentEnd.toLowerCase();
      root.style.setProperty(
        "--accent-gradient",
        sameColor ? "none" : `linear-gradient(135deg, ${prefs.customAccentStart}, ${prefs.customAccentEnd})`
      );
    } else {
      const accent = ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS.blue;
      const primary = isDark ? accent.primary : accent.lightPrimary;
      const hover = isDark ? accent.hover : accent.lightHover;
      root.style.setProperty("--accent-primary", primary);
      root.style.setProperty("--accent-primary-hover", hover);
      root.style.setProperty("--accent-fg", getContrastForeground(primary));
      root.style.setProperty("--accent-soft", accent.soft);
      root.style.setProperty("--accent-gradient", "none");
    }

    if (prefs.systemBg === "custom") {
      root.style.setProperty("--bg-app", prefs.customBgColor);
      root.style.setProperty("--bg-app-image", "none");
      root.style.setProperty("--bg-surface", prefs.customSurfaceColor);
    } else if (prefs.systemBg === "wallpaper" && wallpaperUrl) {
      root.style.removeProperty("--bg-app");
      root.style.removeProperty("--bg-surface");
      const scrim = isDark
        ? `rgba(12, 13, 16, ${prefs.wallpaperOverlay})`
        : `rgba(246, 247, 249, ${prefs.wallpaperOverlay})`;
      root.style.setProperty(
        "--bg-app-image",
        `linear-gradient(${scrim}, ${scrim}), url("${wallpaperUrl}")`
      );
    } else {
      root.style.removeProperty("--bg-surface");
      const presetKey = prefs.systemBg === "wallpaper" ? "default" : prefs.systemBg;
      const bgPreset = SYSTEM_BG_PRESETS[presetKey] ?? SYSTEM_BG_PRESETS.default;
      root.style.setProperty("--bg-app", isDark ? bgPreset.darkColor : bgPreset.lightColor);
      root.style.setProperty("--bg-app-image", "none");
    }

    if (prefs.sidebarStyle === "custom") {
      root.style.setProperty("--bg-sidebar", prefs.customSidebarColor);
      root.style.setProperty("--bg-sidebar-hover", "rgba(255,255,255,0.08)");
    } else {
      const sb = SIDEBAR_PRESETS[prefs.sidebarStyle] ?? SIDEBAR_PRESETS.carbon;
      root.style.setProperty("--bg-sidebar", sb.bg);
      root.style.setProperty("--bg-sidebar-hover", sb.hover);
    }

    const radiusMap: Record<RadiusStyle, string> = {
      sharp: "0.25rem",
      rounded: "0.5rem",
      pill: "0.875rem",
    };
    root.style.setProperty("--ui-radius", radiusMap[prefs.radius] ?? "0.5rem");

    const fontMap: Record<FontStyle, string> = {
      geist: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      inter: '"Geist", Inter, -apple-system, BlinkMacSystemFont, sans-serif',
      system: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    };
    root.style.setProperty("--ui-font", fontMap[prefs.font] ?? fontMap.geist);

    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  }, [prefs, wallpaperUrl]);

  const toggleTheme = () =>
    setPrefs((prev) => ({ ...prev, theme: prev.theme === "light" ? "dark" : "light" }));

  const updatePrefs = (patch: Partial<UiPreferences>) =>
    setPrefs((prev) => ({ ...prev, ...patch }));

  const resetPrefs = () => {
    setPrefs(DEFAULT_PREFS);
    setWallpaperUrl("");
  };

  const isDark = prefs.theme === "dark";
  const accentColors =
    prefs.accent === "custom"
      ? { start: prefs.customAccentStart, end: prefs.customAccentEnd }
      : {
          start: isDark
            ? (ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS.blue).primary
            : (ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS.blue).lightPrimary,
          end: isDark
            ? (ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS.blue).end
            : (ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS.blue).lightPrimary,
        };

  return (
    <ThemeContext.Provider
      value={{
        theme: prefs.theme,
        prefs,
        accentColors,
        wallpaperUrl,
        setWallpaperUrl,
        toggleTheme,
        updatePrefs,
        resetPrefs,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}

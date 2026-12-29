import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { isNativeMobileApp } from "../utils/platform";

export type ThemeMode = "light" | "dark";
export type AccentPreset =
  | "bonsai"
  | "black"
  | "blue"
  | "indigo"
  | "teal"
  | "vermilion"
  | "violet"
  | "amber"
  | "custom";
export type SystemBgPreset = "default" | "stone" | "slate" | "custom" | "wallpaper";
export type SidebarStyle = "black" | "carbon" | "inknavy" | "charcoal" | "forest" | "custom";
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
  bonsai: {
    label: "Bonsai Green (Default)",
    primary: "#22ad01",
    end: "#22ad01",
    hover: "#2bc906",
    soft: "rgba(34, 173, 1, 0.14)",
    lightPrimary: "#1a8501",
    lightHover: "#156e01",
  },
  black: {
    label: "Monochrome Ink",
    primary: "#ffffff",
    end: "#ffffff",
    hover: "#e5e5e5",
    soft: "rgba(255, 255, 255, 0.12)",
    lightPrimary: "#000000",
    lightHover: "#222222",
  },
  blue: {
    label: "Classic Blue",
    primary: "#3b82f6",
    end: "#3b82f6",
    hover: "#2563eb",
    soft: "rgba(59, 130, 246, 0.14)",
    lightPrimary: "#0c3cae",
    lightHover: "#092f8a",
  },
  indigo: {
    label: "Indigo",
    primary: "#6366f1",
    end: "#6366f1",
    hover: "#4f46e5",
    soft: "rgba(99, 102, 241, 0.14)",
    lightPrimary: "#392bd5",
    lightHover: "#2f22b3",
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
    label: "Bonsai Coral",
    primary: "#ff5043",
    end: "#ff5043",
    hover: "#e63f32",
    soft: "rgba(255, 80, 67, 0.14)",
    lightPrimary: "#d93629",
    lightHover: "#b82c21",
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
    label: "Bonsai Amber",
    primary: "#ff8308",
    end: "#ff8308",
    hover: "#e07100",
    soft: "rgba(255, 131, 8, 0.14)",
    lightPrimary: "#c26100",
    lightHover: "#a35100",
  },
};

export const SYSTEM_BG_PRESETS: Record<
  Exclude<SystemBgPreset, "custom" | "wallpaper">,
  { label: string; lightColor: string; darkColor: string }
> = {
  default: {
    label: "Alabaster (Default)",
    lightColor: "#f6f4f1",
    darkColor: "#0a0a0a",
  },
  stone: {
    label: "Warm Stone",
    lightColor: "#e8e6e3",
    darkColor: "#141412",
  },
  slate: {
    label: "Crisp White / Ink",
    lightColor: "#ffffff",
    darkColor: "#000000",
  },
};

export const SIDEBAR_PRESETS: Record<
  Exclude<SidebarStyle, "custom">,
  { label: string; bg: string; hover: string }
> = {
  black: { label: "Pure Black (Default)", bg: "#000000", hover: "#171717" },
  carbon: { label: "Carbon", bg: "#0e1014", hover: "#191c23" },
  inknavy: { label: "Zoom Navy", bg: "#030e39", hover: "#0a1c5c" },
  charcoal: { label: "Warm Charcoal", bg: "#1a1917", hover: "#292723" },
  forest: { label: "Deep Bonsai", bg: "#091706", hover: "#12290c" },
};

const DEFAULT_PREFS: UiPreferences = {
  theme: "light",
  accent: "bonsai",
  customAccentStart: "#22ad01",
  customAccentEnd: "#22ad01",
  systemBg: "default",
  customBgColor: "#f6f4f1",
  customSurfaceColor: "#ffffff",
  wallpaperOverlay: 0.78,
  sidebarStyle: "black",
  customSidebarColor: "#000000",
  radius: "rounded",
  density: "comfortable",
  font: "geist",
  animations: true,
};

const STORAGE_KEY = "nexora_ui_preferences_v6";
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
  applyRemoteAppearance: (remotePrefs: Partial<UiPreferences> | null, remoteWallpaper: string | null) => void;
  setCanPersistRemote: (canPersist: boolean) => void;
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
  return lum > 0.29 ? "#000000" : "#ffffff";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const isMobileApp = isNativeMobileApp();
  const [prefs, setPrefs] = useState<UiPreferences>(() => {
    if (isMobileApp) {
      let savedTheme: ThemeMode = DEFAULT_PREFS.theme;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<UiPreferences>;
          if (parsed.theme === "dark" || parsed.theme === "light") savedTheme = parsed.theme;
        }
      } catch {
        // ignore invalid storage
      }
      return { ...DEFAULT_PREFS, theme: savedTheme };
    }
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

  const canPersistRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const suppressSaveRef = useRef(false);

  const scheduleRemoteSave = useCallback((nextPrefs: UiPreferences, nextWallpaper: string) => {
    if (isMobileApp || !canPersistRef.current || suppressSaveRef.current) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void api
        .saveAppearance({
          preferences: nextPrefs as unknown as Record<string, unknown>,
          wallpaper_url: nextWallpaper || null,
        })
        .catch(() => undefined);
    }, 350);
  }, [isMobileApp]);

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
    scheduleRemoteSave(prefs, dataUrl);
  };

  const applyRemoteAppearance = useCallback(
    (remotePrefs: Partial<UiPreferences> | null, remoteWallpaper: string | null) => {
      // Mobile app stays locked on the default HelloBonsai palette (sync is Website <-> Desktop only)
      if (isMobileApp) return;
      suppressSaveRef.current = true;
      if (remotePrefs && typeof remotePrefs === "object") {
        setPrefs((prev) => {
          const merged = { ...prev, ...remotePrefs };
          return JSON.stringify(merged) === JSON.stringify(prev) ? prev : merged;
        });
      }
      if (remoteWallpaper !== null && remoteWallpaper !== undefined) {
        setWallpaperUrlState((prev) => {
          if (prev === remoteWallpaper) return prev;
          try {
            if (remoteWallpaper) {
              localStorage.setItem(WALLPAPER_KEY, remoteWallpaper);
            } else {
              localStorage.removeItem(WALLPAPER_KEY);
            }
          } catch {
            // ignore storage quota errors
          }
          return remoteWallpaper;
        });
      }
      window.setTimeout(() => {
        suppressSaveRef.current = false;
      }, 80);
    },
    [isMobileApp]
  );

  const setCanPersistRemote = useCallback((canPersist: boolean) => {
    canPersistRef.current = canPersist;
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const isDark = prefs.theme === "dark";
    root.classList.toggle("dark", isDark);
    root.classList.toggle("no-animations", !prefs.animations);

    const activeAccent: AccentPreset = isMobileApp ? "bonsai" : prefs.accent;
    const activeBg: SystemBgPreset = isMobileApp ? "default" : prefs.systemBg;
    const activeSidebar: SidebarStyle = isMobileApp ? "black" : prefs.sidebarStyle;
    const activeRadius: RadiusStyle = isMobileApp ? "rounded" : prefs.radius;
    const activeFont: FontStyle = isMobileApp ? "geist" : prefs.font;

    if (activeAccent === "custom") {
      root.style.setProperty("--accent-primary", prefs.customAccentStart);
      root.style.setProperty("--accent-brand", prefs.customAccentStart);
      root.style.setProperty("--accent-primary-hover", prefs.customAccentEnd);
      root.style.setProperty("--accent-fg", getContrastForeground(prefs.customAccentStart));
      root.style.setProperty("--accent-soft", `${prefs.customAccentStart}20`);
      const sameColor = prefs.customAccentStart.toLowerCase() === prefs.customAccentEnd.toLowerCase();
      root.style.setProperty(
        "--accent-gradient",
        sameColor ? "none" : `linear-gradient(135deg, ${prefs.customAccentStart}, ${prefs.customAccentEnd})`
      );
    } else {
      const accent = ACCENT_PRESETS[activeAccent] ?? ACCENT_PRESETS.bonsai;
      const primary = isDark ? accent.primary : accent.lightPrimary;
      const hover = isDark ? accent.hover : accent.lightHover;
      root.style.setProperty("--accent-primary", primary);
      root.style.setProperty("--accent-brand", accent.primary);
      root.style.setProperty("--accent-primary-hover", hover);
      root.style.setProperty("--accent-fg", getContrastForeground(primary));
      root.style.setProperty("--accent-soft", accent.soft);
      root.style.setProperty("--accent-gradient", "none");
    }

    if (activeBg === "custom") {
      root.style.setProperty("--bg-app", prefs.customBgColor);
      root.style.setProperty("--bg-app-image", "none");
      root.style.setProperty("--bg-surface", prefs.customSurfaceColor);
    } else if (activeBg === "wallpaper" && wallpaperUrl) {
      root.style.removeProperty("--bg-app");
      root.style.removeProperty("--bg-surface");
      const scrim = isDark
        ? `rgba(10, 10, 10, ${prefs.wallpaperOverlay})`
        : `rgba(246, 244, 241, ${prefs.wallpaperOverlay})`;
      root.style.setProperty(
        "--bg-app-image",
        `linear-gradient(${scrim}, ${scrim}), url("${wallpaperUrl}")`
      );
    } else {
      root.style.removeProperty("--bg-surface");
      const presetKey = activeBg === "wallpaper" ? "default" : activeBg;
      const bgPreset = SYSTEM_BG_PRESETS[presetKey] ?? SYSTEM_BG_PRESETS.default;
      root.style.setProperty("--bg-app", isDark ? bgPreset.darkColor : bgPreset.lightColor);
      root.style.setProperty("--bg-app-image", "none");
    }

    if (activeSidebar === "custom") {
      root.style.setProperty("--bg-sidebar", prefs.customSidebarColor);
      root.style.setProperty("--bg-sidebar-hover", "rgba(255,255,255,0.08)");
    } else {
      const sb = SIDEBAR_PRESETS[activeSidebar] ?? SIDEBAR_PRESETS.black;
      root.style.setProperty("--bg-sidebar", sb.bg);
      root.style.setProperty("--bg-sidebar-hover", sb.hover);
    }

    const radiusMap: Record<RadiusStyle, string> = {
      sharp: "0.25rem",
      rounded: "0.5rem",
      pill: "0.875rem",
    };
    root.style.setProperty("--ui-radius", radiusMap[activeRadius] ?? "0.5rem");

    const fontMap: Record<FontStyle, string> = {
      geist: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      inter: '"Geist", Inter, -apple-system, BlinkMacSystemFont, sans-serif',
      system: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    };
    root.style.setProperty("--ui-font", fontMap[activeFont] ?? fontMap.geist);

    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  }, [prefs, wallpaperUrl, isMobileApp]);

  const toggleTheme = () =>
    setPrefs((prev) => {
      const next = { ...prev, theme: (prev.theme === "light" ? "dark" : "light") as ThemeMode };
      scheduleRemoteSave(next, wallpaperUrl);
      return next;
    });

  const updatePrefs = (patch: Partial<UiPreferences>) =>
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      scheduleRemoteSave(next, wallpaperUrl);
      return next;
    });

  const resetPrefs = () => {
    setPrefs(DEFAULT_PREFS);
    setWallpaperUrlState("");
    try {
      localStorage.removeItem(WALLPAPER_KEY);
    } catch {
      // ignore
    }
    scheduleRemoteSave(DEFAULT_PREFS, "");
  };

  const isDark = prefs.theme === "dark";
  const effectiveAccent: AccentPreset = isMobileApp ? "bonsai" : prefs.accent;
  const accentColors =
    effectiveAccent === "custom"
      ? { start: prefs.customAccentStart, end: prefs.customAccentEnd }
      : {
          start: isDark
            ? (ACCENT_PRESETS[effectiveAccent] ?? ACCENT_PRESETS.bonsai).primary
            : (ACCENT_PRESETS[effectiveAccent] ?? ACCENT_PRESETS.bonsai).lightPrimary,
          end: isDark
            ? (ACCENT_PRESETS[effectiveAccent] ?? ACCENT_PRESETS.bonsai).end
            : (ACCENT_PRESETS[effectiveAccent] ?? ACCENT_PRESETS.bonsai).lightPrimary,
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
        applyRemoteAppearance,
        setCanPersistRemote,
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

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type AccentPreset =
  | "vermilion"
  | "teal"
  | "sage"
  | "blue"
  | "indigo"
  | "emerald"
  | "violet"
  | "amber"
  | "custom";
export type SystemBgPreset = "default" | "slate" | "stone" | "horizon" | "custom" | "wallpaper";
export type SidebarStyle = "carbon" | "inknavy" | "obsidian" | "charcoal" | "ocean" | "custom";
export type RadiusStyle = "sharp" | "rounded" | "pill";
export type DensityStyle = "compact" | "comfortable" | "spacious";
export type FontStyle = "geist" | "jakarta" | "inter" | "system" | "mono";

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
  { label: string; primary: string; end: string; hover: string; soft: string; gradient: string }
> = {
  vermilion: {
    label: "Signal Vermilion",
    primary: "#f05537",
    end: "#e59a24",
    hover: "#ff6b4d",
    soft: "rgba(240, 85, 55, 0.13)",
    gradient: "linear-gradient(135deg, #f05537 0%, #e59a24 100%)",
  },
  teal: {
    label: "Marine Teal → Azure",
    primary: "#2dd4bf",
    end: "#38bdf8",
    hover: "#5eead4",
    soft: "rgba(45, 212, 191, 0.13)",
    gradient: "linear-gradient(135deg, #2dd4bf 0%, #38bdf8 60%, #60a5fa 100%)",
  },
  sage: {
    label: "Industrial Sage",
    primary: "#95aba7",
    end: "#6f8a85",
    hover: "#b4c6c3",
    soft: "rgba(149, 171, 167, 0.14)",
    gradient: "linear-gradient(135deg, #95aba7, #6f8a85)",
  },
  blue: {
    label: "Steel Blue",
    primary: "#2563eb",
    end: "#4f46e5",
    hover: "#1d4ed8",
    soft: "rgba(37, 99, 235, 0.12)",
    gradient: "linear-gradient(135deg, #2563eb, #4f46e5)",
  },
  indigo: {
    label: "Indigo → Violet",
    primary: "#4f46e5",
    end: "#7c3aed",
    hover: "#4338ca",
    soft: "rgba(79, 70, 229, 0.12)",
    gradient: "linear-gradient(135deg, #4f46e5, #7c3aed)",
  },
  emerald: {
    label: "Emerald → Cyan",
    primary: "#059669",
    end: "#0891b2",
    hover: "#047857",
    soft: "rgba(5, 150, 105, 0.12)",
    gradient: "linear-gradient(135deg, #059669, #0891b2)",
  },
  violet: {
    label: "Violet → Fuchsia",
    primary: "#7c3aed",
    end: "#d946ef",
    hover: "#6d28d9",
    soft: "rgba(124, 58, 237, 0.12)",
    gradient: "linear-gradient(135deg, #7c3aed, #d946ef)",
  },
  amber: {
    label: "Amber → Gold",
    primary: "#d97706",
    end: "#eab308",
    hover: "#b45309",
    soft: "rgba(217, 119, 6, 0.12)",
    gradient: "linear-gradient(135deg, #d97706, #eab308)",
  },
};

export const SYSTEM_BG_PRESETS: Record<
  Exclude<SystemBgPreset, "custom" | "wallpaper">,
  { label: string; lightBg: string; darkBg: string }
> = {
  default: {
    label: "Precision Matte",
    lightBg: "radial-gradient(ellipse 65% 40% at 80% 0%, rgba(224, 70, 42, 0.05), transparent 60%)",
    darkBg:
      "radial-gradient(ellipse 65% 45% at 85% 0%, rgba(240, 85, 55, 0.06), transparent 60%), radial-gradient(ellipse 50% 40% at 10% 100%, rgba(54, 81, 105, 0.14), transparent 60%)",
  },
  horizon: {
    label: "Aerospace Horizon",
    lightBg: "linear-gradient(135deg, #f3f4f6 0%, #eae9e5 55%, #f5ece6 100%)",
    darkBg: "linear-gradient(135deg, #0b0c0e 0%, #101923 55%, #1d120e 100%)",
  },
  slate: {
    label: "Cool Slate",
    lightBg: "linear-gradient(135deg, #eef2f5 0%, #e6ecf0 55%, #edf1f4 100%)",
    darkBg: "linear-gradient(135deg, #0b1117 0%, #111922 55%, #0c1015 100%)",
  },
  stone: {
    label: "Warm Stone",
    lightBg: "linear-gradient(135deg, #f3f1ed 0%, #e8e6e1 55%, #efede8 100%)",
    darkBg: "linear-gradient(135deg, #131210 0%, #1a1917 55%, #111110 100%)",
  },
};

export const SIDEBAR_PRESETS: Record<
  Exclude<SidebarStyle, "custom">,
  { label: string; bg: string; hover: string }
> = {
  carbon: { label: "Matte Carbon (Default)", bg: "#0e0f11", hover: "#1b1c20" },
  inknavy: { label: "Ink Navy", bg: "#090f14", hover: "#14202b" },
  obsidian: { label: "Obsidian Black", bg: "#0a0a0a", hover: "#161618" },
  charcoal: { label: "Forest Charcoal", bg: "#171916", hover: "#232621" },
  ocean: { label: "Deep Marine Teal", bg: "#072124", hover: "#0f3237" },
};

const DEFAULT_PREFS: UiPreferences = {
  theme: "dark",
  accent: "vermilion",
  customAccentStart: "#f05537",
  customAccentEnd: "#e59a24",
  systemBg: "default",
  customBgColor: "#0c0d0f",
  customSurfaceColor: "#141518",
  wallpaperOverlay: 0.78,
  sidebarStyle: "carbon",
  customSidebarColor: "#0e0f11",
  radius: "rounded",
  density: "comfortable",
  font: "geist",
  animations: true,
};

const STORAGE_KEY = "nexora_ui_preferences_v4";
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
  return lum > 0.42 ? "#111214" : "#ffffff";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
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
      root.style.setProperty(
        "--accent-gradient",
        `linear-gradient(135deg, ${prefs.customAccentStart}, ${prefs.customAccentEnd})`
      );
    } else if (prefs.accent === "vermilion" && !isDark) {
      root.style.setProperty("--accent-primary", "#e0462a");
      root.style.setProperty("--accent-primary-hover", "#c93b20");
      root.style.setProperty("--accent-fg", "#ffffff");
      root.style.setProperty("--accent-soft", "rgba(224, 70, 42, 0.1)");
      root.style.setProperty("--accent-gradient", "linear-gradient(135deg, #e0462a 0%, #d97724 100%)");
    } else {
      const accent = ACCENT_PRESETS[prefs.accent];
      root.style.setProperty("--accent-primary", accent.primary);
      root.style.setProperty("--accent-primary-hover", accent.hover);
      root.style.setProperty("--accent-fg", getContrastForeground(accent.primary));
      root.style.setProperty("--accent-soft", accent.soft);
      root.style.setProperty("--accent-gradient", accent.gradient);
    }

    if (prefs.systemBg === "custom") {
      root.style.setProperty("--bg-app", prefs.customBgColor);
      root.style.setProperty("--bg-app-image", "none");
      root.style.setProperty("--bg-surface", prefs.customSurfaceColor);
    } else if (prefs.systemBg === "wallpaper" && wallpaperUrl) {
      root.style.removeProperty("--bg-app");
      root.style.removeProperty("--bg-surface");
      const scrim = isDark
        ? `rgba(12, 13, 15, ${prefs.wallpaperOverlay})`
        : `rgba(236, 235, 232, ${prefs.wallpaperOverlay})`;
      root.style.setProperty(
        "--bg-app-image",
        `linear-gradient(${scrim}, ${scrim}), url("${wallpaperUrl}")`
      );
    } else {
      root.style.removeProperty("--bg-app");
      root.style.removeProperty("--bg-surface");
      const presetKey = prefs.systemBg === "wallpaper" ? "default" : prefs.systemBg;
      const bgPreset = SYSTEM_BG_PRESETS[presetKey];
      root.style.setProperty("--bg-app-image", isDark ? bgPreset.darkBg : bgPreset.lightBg);
    }

    if (prefs.sidebarStyle === "custom") {
      root.style.setProperty("--bg-sidebar", prefs.customSidebarColor);
      root.style.setProperty("--bg-sidebar-hover", "rgba(255,255,255,0.08)");
    } else {
      const sb = SIDEBAR_PRESETS[prefs.sidebarStyle];
      root.style.setProperty("--bg-sidebar", sb.bg);
      root.style.setProperty("--bg-sidebar-hover", sb.hover);
    }

    const radiusMap: Record<RadiusStyle, string> = {
      sharp: "0.25rem",
      rounded: "0.625rem",
      pill: "1.125rem",
    };
    root.style.setProperty("--ui-radius", radiusMap[prefs.radius]);

    const fontMap: Record<FontStyle, string> = {
      geist: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      jakarta: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      inter: '"Geist", Inter, -apple-system, BlinkMacSystemFont, sans-serif',
      system: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    };
    root.style.setProperty("--ui-font", fontMap[prefs.font]);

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

  const isLightVermilion = prefs.accent === "vermilion" && prefs.theme === "light";
  const accentColors =
    prefs.accent === "custom"
      ? { start: prefs.customAccentStart, end: prefs.customAccentEnd }
      : isLightVermilion
        ? { start: "#e0462a", end: "#d97724" }
        : { start: ACCENT_PRESETS[prefs.accent].primary, end: ACCENT_PRESETS[prefs.accent].end };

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

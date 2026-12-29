import { useState } from "react";
import { Check, Image as ImageIcon, Moon, Palette, RotateCcw, Sliders, Sparkles, Sun, Trash2 } from "lucide-react";
import {
  ACCENT_PRESETS,
  type AccentPreset,
  type DensityStyle,
  type FontStyle,
  type RadiusStyle,
  SIDEBAR_PRESETS,
  type SidebarStyle,
  SYSTEM_BG_PRESETS,
  type SystemBgPreset,
  useTheme,
} from "../context/ThemeContext";
import { Badge, Button, Card } from "../components/ui/Primitives";
import { extractWallpaperPalette } from "../utils/colorExtract";

type AppearanceTab = "colors" | "wallpaper" | "layout";

export function AppearancePage() {
  const { prefs, accentColors, wallpaperUrl, setWallpaperUrl, updatePrefs, resetPrefs } = useTheme();
  const [tab, setTab] = useState<AppearanceTab>("colors");
  const [autoAdapt, setAutoAdapt] = useState(true);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);

  const applyWallpaperColors = async (dataUrl: string) => {
    const palette = await extractWallpaperPalette(dataUrl);
    updatePrefs({
      systemBg: "wallpaper",
      theme: palette.isDark ? "dark" : "light",
      accent: "custom",
      customAccentStart: palette.primaryHex,
      customAccentEnd: palette.secondaryHex,
      sidebarStyle: "custom",
      customSidebarColor: palette.sidebarHex,
    });
  };

  const handleWallpaperPick = (file: File) => {
    setWallpaperError(null);
    if (file.size > 1.5 * 1024 * 1024) {
      setWallpaperError("Please choose a wallpaper smaller than 1.5 MB so it syncs cleanly across devices.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === "string") {
        setWallpaperUrl(reader.result);
        if (autoAdapt) {
          await applyWallpaperColors(reader.result);
        } else {
          updatePrefs({ systemBg: "wallpaper" });
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Workspace Interface
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Appearance
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Customize primary color, optional custom gradients, wallpaper, and typography.
          </p>
        </div>
        <Button variant="secondary" onClick={resetPrefs}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Defaults
        </Button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-0">
        {([
          ["colors", "Theme & Colors", Palette],
          ["wallpaper", "Background & Wallpaper", ImageIcon],
          ["layout", "Typography & Layout", Sliders],
        ] as [AppearanceTab, string, React.ComponentType<{ className?: string }>][]).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`interactive-press -mb-px inline-flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
                active
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Balanced 2-Column Studio Layout */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left: Active Settings Panel */}
        <div className="space-y-5 lg:col-span-7">
          {tab === "colors" && (
            <>
              <Card className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">Base Mode</h3>
                    <p className="text-xs text-[var(--text-muted)]">Daylight or dark analytical surfaces</p>
                  </div>
                  <div className="inline-flex rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1">
                    <button
                      type="button"
                      onClick={() => updatePrefs({ theme: "light" })}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-all ${
                        prefs.theme === "light"
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" /> Light
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePrefs({ theme: "dark" })}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-all ${
                        prefs.theme === "dark"
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" /> Dark
                    </button>
                  </div>
                </div>
              </Card>

              <Card className="p-5">
                <h3 className="text-sm font-semibold">Primary Color</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Single consistent accent across buttons, links, active tabs, and charts. Use Custom to blend a gradient.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {(Object.keys(ACCENT_PRESETS) as Exclude<AccentPreset, "custom">[]).map((key) => {
                    const preset = ACCENT_PRESETS[key];
                    const active = prefs.accent === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updatePrefs({ accent: key })}
                        className={`interactive-press flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                            : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full"
                          style={{ backgroundColor: prefs.theme === "dark" ? preset.primary : preset.lightPrimary }}
                        />
                        <span className="truncate">{preset.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => updatePrefs({ accent: "custom" })}
                    className={`interactive-press flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                      prefs.accent === "custom"
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${prefs.customAccentStart}, ${prefs.customAccentEnd})`,
                      }}
                    />
                    <span>Custom / Gradient</span>
                  </button>
                </div>
                {prefs.accent === "custom" && (
                  <div className="mt-4 flex flex-wrap gap-5 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <label className="flex items-center gap-2">
                      <span className="text-[var(--text-secondary)]">Start:</span>
                      <input
                        type="color"
                        value={prefs.customAccentStart}
                        onChange={(e) => updatePrefs({ customAccentStart: e.target.value })}
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="text-[var(--text-secondary)]">End:</span>
                      <input
                        type="color"
                        value={prefs.customAccentEnd}
                        onChange={(e) => updatePrefs({ customAccentEnd: e.target.value })}
                      />
                    </label>
                  </div>
                )}
              </Card>

              <Card className="p-5">
                <h3 className="text-sm font-semibold">Sidebar Surface</h3>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(Object.keys(SIDEBAR_PRESETS) as Exclude<SidebarStyle, "custom">[]).map((key) => {
                    const sb = SIDEBAR_PRESETS[key];
                    const active = prefs.sidebarStyle === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updatePrefs({ sidebarStyle: key })}
                        className={`flex items-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium transition-all ${
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded border border-white/20"
                          style={{ backgroundColor: sb.bg }}
                        />
                        <span className="truncate">{sb.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => updatePrefs({ sidebarStyle: "custom" })}
                    className={`flex items-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium transition-all ${
                      prefs.sidebarStyle === "custom"
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded border border-white/20"
                      style={{ backgroundColor: prefs.customSidebarColor }}
                    />
                    <span>Custom</span>
                  </button>
                </div>
                {prefs.sidebarStyle === "custom" && (
                  <label className="mt-3 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <span className="text-[var(--text-secondary)]">Sidebar Color:</span>
                    <input
                      type="color"
                      value={prefs.customSidebarColor}
                      onChange={(e) => updatePrefs({ customSidebarColor: e.target.value })}
                    />
                  </label>
                )}
              </Card>
            </>
          )}

          {tab === "wallpaper" && (
            <Card className="p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold">Workspace Canvas &amp; Wallpaper</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Choose a multi-color gradient, solid custom color, or upload your own wallpaper picture.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {(Object.keys(SYSTEM_BG_PRESETS) as Exclude<SystemBgPreset, "custom" | "wallpaper">[]).map((key) => {
                  const bg = SYSTEM_BG_PRESETS[key];
                  const active = prefs.systemBg === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => updatePrefs({ systemBg: key })}
                      className={`flex items-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium transition-all ${
                        active
                          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-[var(--border-strong)]"
                        style={{ backgroundColor: prefs.theme === "dark" ? bg.darkColor : bg.lightColor }}
                      />
                      <span className="truncate">{bg.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => updatePrefs({ systemBg: "custom" })}
                  className={`flex items-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium transition-all ${
                    prefs.systemBg === "custom"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-full border border-[var(--border-strong)]"
                    style={{ backgroundColor: prefs.customBgColor }}
                  />
                  <span>Custom Colors</span>
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ systemBg: "wallpaper" })}
                  className={`flex items-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium transition-all ${
                    prefs.systemBg === "wallpaper"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  <ImageIcon className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <span>Wallpaper Pic</span>
                </button>
              </div>

              {prefs.systemBg === "custom" && (
                <div className="flex flex-wrap gap-5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 text-xs">
                  <label className="flex items-center gap-2">
                    <span>App Background:</span>
                    <input
                      type="color"
                      value={prefs.customBgColor}
                      onChange={(e) => updatePrefs({ customBgColor: e.target.value })}
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <span>Card Surface:</span>
                    <input
                      type="color"
                      value={prefs.customSurfaceColor}
                      onChange={(e) => updatePrefs({ customSurfaceColor: e.target.value })}
                    />
                  </label>
                </div>
              )}

              {prefs.systemBg === "wallpaper" && (
                <div className="space-y-4 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--bg-surface)] px-3.5 py-2 font-medium shadow-xs hover:bg-[var(--accent-soft)]">
                      <ImageIcon className="h-4 w-4 text-[var(--accent-primary)]" />
                      <span>{wallpaperUrl ? "Change Wallpaper Image" : "Upload Wallpaper Image"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleWallpaperPick(f);
                        }}
                      />
                    </label>
                    {wallpaperUrl && (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void applyWallpaperColors(wallpaperUrl)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-medium text-[var(--accent-primary)]"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Sync Colors
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWallpaperUrl("");
                            updatePrefs({ systemBg: "default" });
                          }}
                          className="inline-flex items-center gap-1 text-red-500 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2 font-medium text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={autoAdapt}
                      onChange={(e) => setAutoAdapt(e.target.checked)}
                    />
                    Automatically adapt theme, gradients, sidebar &amp; charts to wallpaper
                  </label>

                  {wallpaperError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300"
                    >
                      {wallpaperError}
                    </div>
                  )}

                  {wallpaperUrl && (
                    <div className="flex items-center gap-4 pt-1">
                      <img
                        src={wallpaperUrl}
                        alt="Wallpaper thumbnail"
                        className="aspect-video w-24 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                      />
                      <label className="flex-1 space-y-1.5">
                        <span className="block text-[var(--text-secondary)]">
                          Readability Dimming ({Math.round(prefs.wallpaperOverlay * 100)}%)
                        </span>
                        <input
                          type="range"
                          min="0.15"
                          max="0.92"
                          step="0.05"
                          value={prefs.wallpaperOverlay}
                          onChange={(e) => updatePrefs({ wallpaperOverlay: Number(e.target.value) })}
                          className="w-full"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          {tab === "layout" && (
            <Card className="p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold">Typography, Shape &amp; Motion</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Fine-tune font family, corner roundness, spacing density, and animations.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="font-mono-tech mb-1.5 block text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                    Font Family
                  </label>
                  <select
                    value={prefs.font}
                    onChange={(e) => updatePrefs({ font: e.target.value as FontStyle })}
                    className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="geist">Geist (Default)</option>
                    <option value="inter">Inter</option>
                    <option value="system">System UI</option>
                    <option value="mono">Geist Mono</option>
                  </select>
                </div>
                <div>
                  <label className="font-mono-tech mb-1.5 block text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                    Corner Radius
                  </label>
                  <select
                    value={prefs.radius}
                    onChange={(e) => updatePrefs({ radius: e.target.value as RadiusStyle })}
                    className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="sharp">Sharp</option>
                    <option value="rounded">Modern Rounded (Default)</option>
                    <option value="pill">Soft Pill</option>
                  </select>
                </div>
                <div>
                  <label className="font-mono-tech mb-1.5 block text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                    Density
                  </label>
                  <select
                    value={prefs.density}
                    onChange={(e) => updatePrefs({ density: e.target.value as DensityStyle })}
                    className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={prefs.animations}
                  onChange={(e) => updatePrefs({ animations: e.target.checked })}
                />
                Enable page transitions &amp; KPI count-up animations
              </label>
            </Card>
          )}
        </div>

        {/* Right: Sticky Live System Preview */}
        <Card className="sticky top-20 p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <span className="text-sm font-semibold">Live System Preview</span>
            <Badge tone="info">
              <Check className="mr-1 h-3 w-3" />
              {prefs.theme === "dark" ? "Dark" : "Light"}
            </Badge>
          </div>

          <div className="mt-4 space-y-4">
            <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4">
              <div className="text-xs text-[var(--text-muted)]">Sample KPI Card</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">$10,070</div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                <div
                  className="h-full w-3/4 rounded-full bg-[var(--accent-primary)]"
                  style={{
                    backgroundImage:
                      prefs.accent === "custom" && prefs.customAccentStart !== prefs.customAccentEnd
                        ? `linear-gradient(90deg, ${accentColors.start}, ${accentColors.end})`
                        : "none",
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs">
              <span className="text-[var(--text-secondary)]">Active Gradient Tokens</span>
              <div className="flex items-center gap-1.5">
                <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: accentColors.start }} />
                <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: accentColors.end }} />
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export interface ExtractedWallpaperPalette {
  isDark: boolean;
  primaryHex: string;
  secondaryHex: string;
  sidebarHex: string;
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

export function extractWallpaperPalette(dataUrl: string): Promise<ExtractedWallpaperPalette> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 24;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({
          isDark: true,
          primaryHex: "#2563eb",
          secondaryHex: "#4f46e5",
          sidebarHex: "#0f172a",
        });
        return;
      }

      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      let lumSum = 0;
      let rAvg = 0;
      let gAvg = 0;
      let bAvg = 0;
      const count = data.length / 4;

      let bestPrimary = { score: -1, r: 37, g: 99, b: 235, h: 0.6 };
      let bestSecondary = { score: -1, r: 79, g: 70, b: 229, h: 0.7 };

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        lumSum += lum;
        rAvg += r;
        gAvg += g;
        bAvg += b;

        const [h, s, l] = rgbToHsl(r, g, b);
        // Favor saturated, mid-brightness colors for readable UI accents
        const midBoost = 1 - Math.abs(l - 0.52) * 1.4;
        const score = s * Math.max(0.1, midBoost);
        if (score > bestPrimary.score) {
          bestPrimary = { score, r, g, b, h };
        }
      }

      // Second distinct color separated in hue from primary
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const [h, s, l] = rgbToHsl(r, g, b);
        const hueDist = Math.min(Math.abs(h - bestPrimary.h), 1 - Math.abs(h - bestPrimary.h));
        const midBoost = 1 - Math.abs(l - 0.52) * 1.4;
        const score = s * Math.max(0.1, midBoost) * (0.4 + hueDist * 1.5);
        if (hueDist > 0.08 && score > bestSecondary.score) {
          bestSecondary = { score, r, g, b, h };
        }
      }

      const avgLum = lumSum / count;
      const isDark = avgLum < 135;

      // Deep, rich sidebar tint derived from average image color
      const sbR = Math.max(10, Math.min(48, (rAvg / count) * 0.22));
      const sbG = Math.max(14, Math.min(48, (gAvg / count) * 0.22));
      const sbB = Math.max(20, Math.min(58, (bAvg / count) * 0.24));

      resolve({
        isDark,
        primaryHex: toHex(bestPrimary.r, bestPrimary.g, bestPrimary.b),
        secondaryHex: toHex(bestSecondary.r, bestSecondary.g, bestSecondary.b),
        sidebarHex: toHex(sbR, sbG, sbB),
      });
    };
    img.onerror = () =>
      resolve({
        isDark: true,
        primaryHex: "#2563eb",
        secondaryHex: "#4f46e5",
        sidebarHex: "#0f172a",
      });
    img.src = dataUrl;
  });
}

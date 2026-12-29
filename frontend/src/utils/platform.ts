interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

export function isNativeMobileApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { Capacitor?: CapacitorGlobal };
  if (w.Capacitor?.isNativePlatform?.()) return true;
  if (w.Capacitor?.getPlatform?.() === "android" || w.Capacitor?.getPlatform?.() === "ios") {
    return true;
  }
  const ua = navigator.userAgent || "";
  if (ua.includes("NexoraMobileApp")) return true;
  return false;
}

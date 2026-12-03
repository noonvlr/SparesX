import type { DeviceKind } from "./registry";

export type ParsedDevice = {
  device: DeviceKind;
  browser: string;
  os: string;
};

export function parseDevice(userAgent: string | null | undefined): ParsedDevice {
  const ua = (userAgent || "").slice(0, 400);
  if (!ua) return { device: "unknown", browser: "unknown", os: "unknown" };

  let device: DeviceKind = "unknown";
  if (/ipad|tablet|playbook|silk|kindle/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    device = "tablet";
  } else if (/mobi|iphone|ipod|android|windows phone|blackberry|opera mini/i.test(ua)) {
    device = "mobile";
  } else if (/windows|macintosh|x11|linux|cros/i.test(ua)) {
    device = "desktop";
  }

  let browser = "other";
  if (/edg(e|a|ios)?\//i.test(ua)) browser = "edge";
  else if (/opr\/|opera/i.test(ua)) browser = "opera";
  else if (/samsungbrowser/i.test(ua)) browser = "samsung";
  else if (/firefox|fxios/i.test(ua)) browser = "firefox";
  else if (/chrome|crios|chromium/i.test(ua)) browser = "chrome";
  else if (/safari/i.test(ua)) browser = "safari";
  else if (/msie|trident/i.test(ua)) browser = "ie";

  let os = "other";
  if (/android/i.test(ua)) os = "android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "ios";
  else if (/windows/i.test(ua)) os = "windows";
  else if (/macintosh|mac os x/i.test(ua)) os = "macos";
  else if (/cros/i.test(ua)) os = "chromeos";
  else if (/linux|x11/i.test(ua)) os = "linux";

  return { device, browser, os };
}

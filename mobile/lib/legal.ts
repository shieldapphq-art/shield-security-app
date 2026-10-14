import { Linking } from "react-native";
import { getApiBaseUrl } from "./api";

/**
 * Public marketing / legal site. Prefer an explicit EXPO_PUBLIC_WEB_URL so the
 * App Store privacy/terms links stay correct even if the API host differs.
 */
export function getWebBaseUrl(): string {
  const configured = (process.env.EXPO_PUBLIC_WEB_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;

  const api = getApiBaseUrl();
  if (/^https:\/\//i.test(api) && !/localhost|127\.0\.0\.1/i.test(api)) {
    return api.replace(/\/+$/, "");
  }

  // Matches the domain used in privacy@shieldsecurity.app / legal pages.
  return "https://shieldsecurity.app";
}

export function privacyPolicyUrl(): string {
  return `${getWebBaseUrl()}/privacy`;
}

export function termsOfServiceUrl(): string {
  return `${getWebBaseUrl()}/terms`;
}

export async function openPrivacyPolicy(): Promise<void> {
  await Linking.openURL(privacyPolicyUrl());
}

export async function openTermsOfService(): Promise<void> {
  await Linking.openURL(termsOfServiceUrl());
}

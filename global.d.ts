import type fr from "./messages/fr.json";

// Type-checks every t("…") key against the French messages.
declare module "next-intl" {
  interface AppConfig {
    Messages: typeof fr;
  }
}

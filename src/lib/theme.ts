export const themeCookie = "elio_theme";
export type Theme = "light" | "dark";

export function readTheme(value: string | undefined): Theme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}

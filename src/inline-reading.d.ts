declare module "*?inline-reading" {
  const script: string

  export default script
}

declare module "virtual:yinyang-morph-icons" {
  export const copyIcons: Record<"idle" | "pending" | "success" | "error", string>

  export const appearanceIcons: Record<"light" | "dark" | "system", string>

  export const scrollIcons: Record<"down" | "up", string>
}

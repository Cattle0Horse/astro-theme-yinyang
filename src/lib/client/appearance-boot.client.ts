import { startAppearance, type FontSize } from "./appearance"

const palettes = document.currentScript?.dataset.palettes?.split(",").filter(Boolean) ?? []
const root = document.documentElement

startAppearance(palettes, {
  mode: "system",
  palette: root.dataset.palette ?? palettes[0] ?? "indigo",
  size: (Number(root.dataset.fontSize) || 15) as FontSize
})

import { loadDefaultSimplifiedChineseParser, loadDefaultTraditionalChineseParser } from "budoux"

let simplifiedParser: ReturnType<typeof loadDefaultSimplifiedChineseParser> | undefined
let traditionalParser: ReturnType<typeof loadDefaultTraditionalChineseParser> | undefined

export function parseChineseTitle(title: string, traditional: boolean) {
  const parser = traditional ? (traditionalParser ??= loadDefaultTraditionalChineseParser()) : (simplifiedParser ??= loadDefaultSimplifiedChineseParser())
  return parser.parse(title)
}

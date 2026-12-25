import { loadDefaultSimplifiedChineseParser, loadDefaultTraditionalChineseParser } from "budoux"

let simplifiedParser: ReturnType<typeof loadDefaultSimplifiedChineseParser> | undefined
let traditionalParser: ReturnType<typeof loadDefaultTraditionalChineseParser> | undefined

export function parseChineseTitle(title: string, traditional: boolean) {
  const parser = traditional ? (traditionalParser ??= loadDefaultTraditionalChineseParser()) : (simplifiedParser ??= loadDefaultSimplifiedChineseParser())
  return parser.parse(title)
}

export function segmentChinesePhrases(text: string, language: string) {
  const normalized = language.toLowerCase()
  if (!/^zh(?:-|$)/u.test(normalized) || !/\p{Script=Han}/u.test(text)) return [text]
  const traditional = /(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/u.test(normalized)
  return parseChineseTitle(text, traditional)
}

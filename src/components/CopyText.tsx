import { CopyFeedback } from "./ui/CopyFeedback"
import { IconButton } from "./ui/IconButton"

export default function CopyText({ source }: { source: string }) {
  const label = "复制正文 Markdown"
  return (
    <span className="inline-flex items-center" data-enhancement="" data-reading-actions="">
      <IconButton label={label} data-reading-action="copy" data-source={source}>
        <CopyFeedback />
      </IconButton>
      <span role="status" className="sr-only"></span>
    </span>
  )
}

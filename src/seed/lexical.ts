/** Tiny helpers to build Lexical rich-text JSON for seed content. */

const text = (value: string) => ({
  type: 'text',
  text: value,
  format: 0,
  style: '',
  mode: 'normal',
  detail: 0,
  version: 1,
})

const block = { format: '' as const, indent: 0, version: 1, direction: 'ltr' as const }

export const paragraph = (value: string) => ({ ...block, type: 'paragraph', textFormat: 0, textStyle: '', children: [text(value)] })

export const heading = (value: string, tag: 'h2' | 'h3' = 'h2') => ({ ...block, type: 'heading', tag, children: [text(value)] })

/** Lines starting with "## " become h2 headings; everything else is a paragraph. */
export function richText(lines: string[]) {
  return {
    root: {
      ...block,
      type: 'root',
      children: lines.map((line) => (line.startsWith('## ') ? heading(line.slice(3)) : paragraph(line))),
    },
  }
}

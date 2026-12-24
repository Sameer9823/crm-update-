const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'i',
  'li',
  'ol',
  'p',
  'strong',
  'span',
  'strike',
  'sub',
  'sup',
  'u',
  'ul',
])

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'width', 'height'],
}

const DANGEROUS_PROTOCOL = /^\s*(?:javascript|vbscript|data)\s*:/i

function sanitizeAttributes(tag: string, attributes: string): string {
  const allowed = ALLOWED_ATTRIBUTES[tag] ?? []
  let result = ''

  const attributePattern = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g
  let match: RegExpExecArray | null

  while ((match = attributePattern.exec(attributes)) !== null) {
    const name = match[1].toLowerCase()
    const value = match[3] ?? match[4] ?? match[5] ?? ''
    if (!allowed.includes(name)) continue
    if ((name === 'href' || name === 'src') && DANGEROUS_PROTOCOL.test(value)) continue
    result += ` ${name}="${value.replace(/"/g, '&quot;')}"`
  }

  return result
}

export function sanitizeHtml(input: string): string {
  if (!input) return ''

  let html = input.replace(/<!--[\s\S]*?-->/g, '')
  html = html.replace(
    /<(script|style|iframe|object|embed|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ''
  )
  html = html.replace(/<(script|style|iframe|object|embed|template|noscript)\b[^>]*\/?>/gi, '')

  html = html.replace(/<\/?([a-zA-Z][^\s/>]*)([^>]*)>/g, (match, tag: string, attributes: string) => {
    const normalizedTag = tag.toLowerCase()
    if (!ALLOWED_TAGS.has(normalizedTag)) return ''

    if (match.startsWith('</')) return `</${normalizedTag}>`

    const safeAttributes = sanitizeAttributes(normalizedTag, attributes)
    const selfClosing = /\/\s*$/.test(attributes) ? ' /' : ''
    return `<${normalizedTag}${safeAttributes}${selfClosing}>`
  })

  return html
}
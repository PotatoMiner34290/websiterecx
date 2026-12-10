export function isWebUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

/** Turns whatever was typed in the address bar into a URL, falling back to a search. */
export function toUrl(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  if (isWebUrl(value)) return value
  if (/^(localhost|127\.0\.0\.1)(:\d+)?([/?#]\S*)?$/i.test(value)) return `http://${value}`
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(value)) return `https://${value}`
  return `https://duckduckgo.com/?q=${encodeURIComponent(value)}`
}

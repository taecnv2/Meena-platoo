/** The built entry file of an index.html. Its name changes whenever anything in the web app does. */
export function findEntryScript(html: string): string | null {
  return /<script[^>]*\ssrc="(\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null
}

/** False when offline, on an error answer, or when the page has no built entry script (dev). */
export async function hasNewVersion(loadedScripts: string[], load: () => Promise<string>): Promise<boolean> {
  try {
    const entry = findEntryScript(await load())
    return entry !== null && !loadedScripts.includes(entry)
  } catch {
    return false
  }
}

type References = Record<string, string>

export function isPlain(svg: string): boolean
export function refForHost(hostname: string, refs: References): string | null
export function refInTitle(title: string, refs: References): string | null

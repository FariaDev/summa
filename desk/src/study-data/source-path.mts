import path from 'node:path';

/** Identify the syntax of a fully qualified path persisted by another machine.
 * @example sourcePathFlavor('C:\\Study') === path.win32
 */
export function sourcePathFlavor(value: unknown): typeof path.win32 | typeof path.posix | null {
  if (typeof value !== 'string') return null;
  if (/^(?:[a-z]:[\\/]|(?:\\\\|\/\/)[^\\/]+[\\/][^\\/]+)/i.test(value)) return path.win32;
  return path.posix.isAbsolute(value) ? path.posix : null;
}

/** Map a source root or descendant onto a local root; null means no match.
 * @example remapSourcePath('C:\\Old\\a.pdf', 'C:\\Old', '/new') // '/new/a.pdf' on POSIX
 */
export function remapSourcePath(value: string, from: string, to: string): string | null {
  const source = sourcePathFlavor(from);
  if (!source || sourcePathFlavor(value) !== source || !to) return null;
  const relative = source.relative(from, value);
  if (relative === '..' || relative.startsWith(`..${source.sep}`) || source.isAbsolute(relative)) return null;
  const parts = relative.split(source.sep);
  if (parts.some((part) => part.includes(path.sep))) return null;
  return path.join(to, ...parts);
}

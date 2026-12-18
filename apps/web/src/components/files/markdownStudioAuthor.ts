/** `user.name` of a git config file, or null. The last one wins, as in git. */
export function gitConfigUserName(config: string): string | null {
  let inUser = false;
  let name: string | null = null;
  for (const line of config.split(/\r?\n/)) {
    const section = /^\s*\[([^\]]*)\]/.exec(line);
    if (section) inUser = section[1]!.trim().toLowerCase() === "user";
    else if (inUser) {
      const value = /^\s*name\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^#;]*))/i.exec(line);
      if (value) name = (value[1]?.replace(/\\(.)/g, "$1") ?? value[2]!).trim() || name;
    }
  }
  return name;
}

/**
 * The name git signs commits with in a project, from the files git reads: the repository's own
 * config wins over the user's. `readFile` answers null for a file that is missing or unreadable.
 */
export async function readGitUserName(
  readFile: (path: string) => Promise<string | null>,
): Promise<string | null> {
  const configs = await Promise.all(
    [".git/config", "~/.gitconfig", "~/.config/git/config"].map(readFile),
  );
  for (const config of configs) {
    const name = config === null ? null : gitConfigUserName(config);
    if (name !== null) return name;
  }
  return null;
}

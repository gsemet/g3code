import { describe, expect, it } from "vite-plus/test";

import { gitConfigUserName, readGitUserName } from "./markdownStudioAuthor";

describe("markdownStudioAuthor", () => {
  it("reads user.name and nothing that looks like it", () => {
    expect(gitConfigUserName("[User]\r\n\temail = a@b.c\r\n\tname = Ada Lovelace ; me\r\n")).toBe(
      "Ada Lovelace",
    );
    expect(gitConfigUserName('[user]\n  name = "Ada \\"A\\" #1"\n')).toBe('Ada "A" #1');
    expect(gitConfigUserName('[user "x"]\nname = No\n[remote]\nname = No\n[user]\nname =\n')).toBe(
      null,
    );
  });

  it("prefers the repository's name over the user's", async () => {
    const files: Record<string, string> = {
      ".git/config": "[user]\nname = Work",
      "~/.gitconfig": "[user]\nname = Home",
    };
    const read = async (path: string) => files[path] ?? null;
    expect(await readGitUserName(read)).toBe("Work");
    delete files[".git/config"];
    expect(await readGitUserName(read)).toBe("Home");
  });
});

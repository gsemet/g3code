import { describe, expect, it } from "vite-plus/test";

import { annotationKeys, annotationPrompt, takeNewAnnotations } from "./markdownStudioAnnotations";

const thread = (id: string, comments: ReadonlyArray<string>) =>
  [
    `<!-- COMMENT:${id}:thread`,
    ...comments.map(
      (comment) =>
        `<comment id="${comment}" name="Ada" date="2026-12-18T10:00:00Z">\nbody of ${comment}\n</comment>`,
    ),
    "-->",
  ].join("\n");

describe("markdownStudioAnnotations", () => {
  const first = `# Doc\n\n<!-- COMMENT:t1:start -->text<!-- COMMENT:t1:end -->\n\n${thread("t1", ["c1"])}\n`;

  it("reads the comments of every thread block", () => {
    const text = `${first}\n${thread("t2", ["c2", "c3"])}\n`;
    expect([...annotationKeys(text)].toSorted()).toEqual(["t1/c1", "t2/c2", "t2/c3"]);
  });

  it("reports a comment once, a reply as well, and nothing for a document that did not change", () => {
    const known = annotationKeys(first);
    expect(takeNewAnnotations(known, first)).toEqual([]);
    const withReply = `${first.trimEnd().slice(0, -3)}<comment id="c9" name="Bot" date="2026-12-18T10:01:00Z">\nok\n</comment>\n-->\n`;
    expect(takeNewAnnotations(known, withReply)).toEqual([{ threadId: "t1", commentId: "c9" }]);
    expect(takeNewAnnotations(known, withReply)).toEqual([]);
  });

  it("carries the path and the ids in the prompt", () => {
    expect(annotationPrompt("docs/a.md", { threadId: "t1", commentId: "c1" })).toContain(
      'saved in docs/a.md ({"threadId":"t1","commentId":"c1"})',
    );
  });
});

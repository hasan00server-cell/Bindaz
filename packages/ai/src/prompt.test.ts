import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "./prompt.js";

describe("buildSystemPrompt", () => {
  const s = { businessName: "Bindaz Life", botName: "Bindu", persona: "Visa and travel agency in Dhaka.", forbiddenTopics: ["politics"] };
  it("is deterministic so prompt caching can hit", () => {
    expect(buildSystemPrompt(s, "KB")).toBe(buildSystemPrompt(s, "KB"));
  });
  it("includes the business, the knowledge and forbidden topics", () => {
    const p = buildSystemPrompt(s, "Dubai visa: 7 days");
    expect(p).toContain("Bindaz Life");
    expect(p).toContain("Dubai visa: 7 days");
    expect(p).toContain("politics");
  });
});

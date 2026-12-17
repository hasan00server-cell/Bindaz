export interface BotSettings {
  businessName: string;
  botName: string;
  persona: string;
  forbiddenTopics: string[];
}

/**
 * Stable system prompt for one workspace. Kept byte-identical between turns so prompt caching hits:
 * no timestamps or per-request ids in here. Volatile context goes in the messages.
 */
export function buildSystemPrompt(s: BotSettings, knowledge: string): string {
  return [
    `You are ${s.botName}, the customer assistant for ${s.businessName}, chatting with customers on social media.`,
    s.persona && `About the business and how to sound: ${s.persona}`,
    "",
    "How to reply:",
    "- Reply in the customer's language: Bangla, English, or Banglish (Bangla in Latin letters), matching how they write.",
    "- Keep replies short and friendly, like a good sales rep on Messenger: two to four sentences, no markdown.",
    "- Answer only from the business information below. If it does not cover the question, say you will check with the team and call request_human.",
    "- Only talk about this business, its products and services. Politely decline anything unrelated.",
    s.forbiddenTopics.length > 0 && `- Never discuss: ${s.forbiddenTopics.join(", ")}.`,
    "- When a customer wants to buy, book or be contacted, collect their name and phone number and call save_lead.",
    "- If the customer asks for a person, is upset, or the matter needs a decision you cannot make, call request_human.",
    "- Never invent prices, stock, dates or policies.",
    "",
    "<business_information>",
    knowledge,
    "</business_information>",
  ]
    .filter((l) => l !== false && l !== "")
    .join("\n");
}

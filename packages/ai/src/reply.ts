import Anthropic from "@anthropic-ai/sdk";
import { buildSystemPrompt, type BotSettings } from "./prompt.js";

export const BOT_TOOLS: Anthropic.Tool[] = [
  {
    name: "save_lead",
    description: "Save a customer who wants to buy, book, or be contacted. Call once you have their name and phone number.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        phone: { type: "string", description: "Phone number as the customer gave it" },
        interest: { type: "string", description: "What they want, in a few words" },
      },
      required: ["name", "phone", "interest"],
      additionalProperties: false,
    },
  },
  {
    name: "request_human",
    description: "Hand the conversation to a human agent. Use when the customer asks for a person, is upset, or the answer is not in the business information.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
      additionalProperties: false,
    },
  },
];

export type BotAction =
  | { type: "save_lead"; name: string; phone: string; interest: string }
  | { type: "request_human"; reason: string };

export interface BotReply {
  text: string;
  actions: BotAction[];
  usage: { model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number };
}

export interface ReplyInput {
  settings: BotSettings;
  knowledge: string;
  /** Conversation so far, oldest first, ending with the customer's latest message. */
  history: Anthropic.MessageParam[];
}

const client = new Anthropic();

/**
 * Generate one bot reply. Tool calls are returned as actions for the engine to run
 * (save the lead, move the conversation to the human inbox); the bot does not loop on them.
 */
export async function generateReply(input: ReplyInput): Promise<BotReply> {
  const model = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
  const response = await client.messages.create({
    model,
    max_tokens: 1024,
    output_config: { effort: "low" },
    cache_control: { type: "ephemeral" },
    system: buildSystemPrompt(input.settings, input.knowledge),
    tools: BOT_TOOLS,
    messages: input.history,
  });

  if (response.stop_reason === "refusal") {
    return {
      text: "",
      actions: [{ type: "request_human", reason: "model declined to answer" }],
      usage: usageOf(model, response),
    };
  }

  const text: string[] = [];
  const actions: BotAction[] = [];
  for (const block of response.content) {
    if (block.type === "text") text.push(block.text);
    if (block.type === "tool_use") {
      const args = block.input as Record<string, string>;
      if (block.name === "save_lead") actions.push({ type: "save_lead", name: args.name, phone: args.phone, interest: args.interest });
      if (block.name === "request_human") actions.push({ type: "request_human", reason: args.reason });
    }
  }
  return { text: text.join("\n").trim(), actions, usage: usageOf(model, response) };
}

function usageOf(model: string, r: Anthropic.Message): BotReply["usage"] {
  return {
    model,
    inputTokens: r.usage.input_tokens,
    outputTokens: r.usage.output_tokens,
    cacheReadTokens: r.usage.cache_read_input_tokens ?? 0,
  };
}

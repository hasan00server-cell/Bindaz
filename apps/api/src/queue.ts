import { Queue, Worker } from "bullmq";
import type { InboundMessage } from "@bindaz/channels";

/**
 * Webhooks must be acknowledged fast, so inbound messages go through a queue.
 * Without REDIS_URL (local dev), they are processed in the background in-process.
 */
export function createInboundQueue(process: (msg: InboundMessage) => Promise<unknown>, onError: (e: unknown) => void) {
  const url = globalThis.process.env.REDIS_URL;
  if (!url) {
    return { add: (msg: InboundMessage) => void process(msg).catch(onError), close: async () => {} };
  }
  const connection = { url };
  const queue = new Queue<InboundMessage>("inbound", { connection });
  const worker = new Worker<InboundMessage>(
    "inbound",
    async (job) => {
      // Dates arrive as strings after JSON serialization.
      await process({ ...job.data, timestamp: new Date(job.data.timestamp) });
    },
    { connection, concurrency: 10 },
  );
  worker.on("failed", (_job, err) => onError(err));
  return {
    add: (msg: InboundMessage) =>
      void queue.add("msg", msg, { jobId: `${msg.channelType}-${msg.externalMessageId}`.replace(/:/g, "_"), attempts: 3, backoff: { type: "exponential", delay: 2000 } }).catch(onError),
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}

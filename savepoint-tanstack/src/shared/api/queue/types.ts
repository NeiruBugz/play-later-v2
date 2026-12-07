export type SyncQueueName = "gather" | "enrich" | "achievements";

export interface SyncQueue {
  send(queue: SyncQueueName, body: unknown): Promise<void>;
  sendBatch(queue: SyncQueueName, bodies: unknown[]): Promise<void>;
}

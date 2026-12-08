export type SyncQueueName =
  | "gather"
  | "enrich"
  | "achievements"
  | "yearReviewClose";

export interface SyncQueue {
  send(queue: SyncQueueName, body: unknown): Promise<void>;
  sendBatch(queue: SyncQueueName, bodies: unknown[]): Promise<void>;
}

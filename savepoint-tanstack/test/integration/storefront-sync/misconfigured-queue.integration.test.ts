/**
 * A malformed sync setting disables sync only: the env still loads, the start
 * fails as START_FAILED, and the reason is logged.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { startSteamSyncWorker } from "@/features/storefront-sync/api/start-sync.worker";
import { UpstreamError } from "@/shared/lib/errors";

import { createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { STEAM_ID_64 } from "./stubs.ts";

const syncLog = vi.hoisted(() => {
  process.env.STOREFRONT_SYNC_QUEUE = "sqs";
  process.env.STEAM_SYNC_GATHER_QUEUE_URL = "savepoint-prod-storefront-gather";
  process.env.AWS_SYNC_ROLE_ARN = "arn:aws:iam::123456789012:role/sync";
  return { error: vi.fn() };
});

vi.mock("@/shared/lib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib")>();
  return {
    ...actual,
    createLogger: (bindings: Record<string, unknown>) => {
      const real = actual.createLogger(bindings);
      return bindings.service === "storefront-sync-start"
        ? Object.assign(Object.create(real), { error: syncLog.error })
        : real;
    },
  };
});

let db: IsolatedDatabase;
let aliceId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("storefront-sync-misconfigured-queue");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const elements = {
  findAliceJob: () =>
    db.prisma.importJob.findFirstOrThrow({ where: { userId: aliceId } }),
};

describe("a sync started with a malformed gather queue URL", () => {
  let startError: unknown;

  beforeEach(async () => {
    syncLog.error.mockClear();
    await db.prisma.importJob.deleteMany();
    await db.prisma.user.deleteMany();
    aliceId = (await createUser(db.prisma, { steamId64: STEAM_ID_64 })).id;
    startError = await startSteamSyncWorker(aliceId, {
      addAllToLibrary: false,
    }).then(
      () => null,
      (error: unknown) => error
    );
  });

  it("throws an UpstreamError", () => {
    expect(startError).toBeInstanceOf(UpstreamError);
  });

  it("fails the job with START_FAILED", async () => {
    const job = await elements.findAliceJob();

    expect(job.failureCode).toBe("START_FAILED");
  });

  it("logs that background sync is not configured", () => {
    expect(syncLog.error).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          message: "Background sync is not configured",
        }),
      }),
      "Could not queue the gather message"
    );
  });
});

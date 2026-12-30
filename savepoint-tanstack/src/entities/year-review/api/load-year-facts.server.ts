import {
  loadYearFacts as loadCoreYearFacts,
  type LoadYearFactsInput,
  type YearFacts,
  type YearFactsDb,
} from "@continue/core/analytics";

import { prisma } from "@/shared/lib/db.server";

export async function loadYearFacts(
  input: LoadYearFactsInput,
  db: YearFactsDb = prisma
): Promise<YearFacts> {
  return loadCoreYearFacts(db, input);
}

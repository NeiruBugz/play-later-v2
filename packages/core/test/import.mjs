import assert from "node:assert/strict";
import { PrismaClient } from "@continue/core/db";
import { LibraryItemStatus } from "@continue/core/enums";

assert.equal(typeof PrismaClient, "function");
assert.equal(LibraryItemStatus.PLAYING, "PLAYING");

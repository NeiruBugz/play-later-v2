import assert from "node:assert/strict";
import { PrismaClient } from "@continue/core/db";
import { LibraryItemStatus } from "@continue/core/enums";

assert.equal(typeof PrismaClient, "function");
assert.equal(LibraryItemStatus.PLAYING, "PLAYING");

const library = await import("@continue/core/library");
const igdb = await import("@continue/core/igdb");
const journal = await import("@continue/core/journal");
const analytics = await import("@continue/core/analytics");
const suggestions = await import("@continue/core/suggestions");

assert.equal(typeof library.getLibrary, "function");
assert.equal(typeof igdb.escapeIgdbString, "function");
assert.equal(typeof journal.createJournalEntry, "function");
assert.equal(typeof analytics.loadYearFacts, "function");
assert.equal(typeof suggestions.resolveHomeSuggestions, "function");

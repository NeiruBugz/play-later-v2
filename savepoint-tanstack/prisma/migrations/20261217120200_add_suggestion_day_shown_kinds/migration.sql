-- AlterTable
ALTER TABLE "SuggestionDay" ADD COLUMN     "shownKinds" "SuggestionKind"[] NOT NULL DEFAULT ARRAY[]::"SuggestionKind"[];

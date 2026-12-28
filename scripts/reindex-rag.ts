import "dotenv/config";
import { reindexAllPublishedContent } from "../src/lib/rag/reindex";

async function main() {
  const summary = await reindexAllPublishedContent(null);
  console.log(
    JSON.stringify(
      {
        articlesIndexed: summary.articlesIndexed,
        documentsIndexed: summary.documentsIndexed,
        articlesSkipped: summary.articlesSkipped,
        documentsSkipped: summary.documentsSkipped,
        errors: summary.errors,
        note: "Statické Page a FormDefinition nejsou součástí DocumentChunk a v této fázi se neindexují.",
      },
      null,
      2,
    ),
  );
  if (summary.errors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Reindexace selhala.");
  process.exit(1);
});

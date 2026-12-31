import "dotenv/config";
import { reindexAllPublishedContent } from "../src/lib/rag/reindex";

async function main() {
  const summary = await reindexAllPublishedContent(null);
  console.log(
    JSON.stringify(
      {
        articlesIndexed: summary.articlesIndexed,
        documentsIndexed: summary.documentsIndexed,
        pagesIndexed: summary.pagesIndexed,
        articlesSkipped: summary.articlesSkipped,
        documentsSkipped: summary.documentsSkipped,
        pagesSkipped: summary.pagesSkipped,
        errors: summary.errors,
        note: "Indexovány publikované aktuality, dokumenty a statické stránky; formuláře (FormDefinition) do RAG indexu nepatří.",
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

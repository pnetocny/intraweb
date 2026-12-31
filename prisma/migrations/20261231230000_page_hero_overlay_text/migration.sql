-- Doplnění volitelného nadpisu a podnadpisu přes hero banner statické stránky / rozcestníku (parita s Domů)
ALTER TABLE "Page" ADD COLUMN "heroTitle" TEXT;
ALTER TABLE "Page" ADD COLUMN "heroSubtitle" TEXT;

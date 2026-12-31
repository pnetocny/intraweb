-- Úvodní hero bannery pro sekce hlavního menu (Aktuality, Stránky, Dokumenty, Formuláře, Lidé, Organizace, Docházka, Kalendář, Merch, AI Chatbot, Nápověda)
ALTER TABLE "SiteSettings" ADD COLUMN "sectionHeroes" JSONB NOT NULL DEFAULT '{}'::jsonb;

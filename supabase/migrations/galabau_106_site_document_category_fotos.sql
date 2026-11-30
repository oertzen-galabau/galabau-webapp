-- App expects category "fotos" for Baustellenakte photos (UI + /app/dokumente?tab=fotos).
ALTER TYPE public.site_document_category ADD VALUE IF NOT EXISTS 'fotos';

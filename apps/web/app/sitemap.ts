import type { MetadataRoute } from 'next';
import { DOCS_PAGES, LOCALES, PUBLIC_PAGES, SITE_ORIGIN, publicPath } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  const marketing: MetadataRoute.Sitemap = Object.keys(PUBLIC_PAGES).flatMap((slug) => LOCALES.map((locale) => ({
    url: SITE_ORIGIN + publicPath(locale, slug),
    alternates: { languages: {
      ar: SITE_ORIGIN + publicPath('ar', slug),
      en: SITE_ORIGIN + publicPath('en', slug),
      'x-default': SITE_ORIGIN + publicPath('ar', slug),
    } },
  })));
  // The help centre is Arabic only.
  const docs: MetadataRoute.Sitemap = Object.keys(DOCS_PAGES).map((slug) => ({
    url: SITE_ORIGIN + publicPath('ar', slug),
    alternates: { languages: {
      ar: SITE_ORIGIN + publicPath('ar', slug),
      'x-default': SITE_ORIGIN + publicPath('ar', slug),
    } },
  }));
  return [...marketing, ...docs];
}

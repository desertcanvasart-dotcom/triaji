import { notFound } from 'next/navigation';
import { SITE_ORIGIN, docsMetadata } from '@/lib/seo';
import { ROLES, getRole } from '@/content/docs';
import RolePage from '@/components/docs/RolePage';

export const dynamicParams = false;

export function generateStaticParams() {
  return ROLES.map((r) => ({ role: r.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  return getRole(role) ? docsMetadata(`docs/${role}`) : {};
}

/** Strip the help-centre inline syntax for plain-text structured data. */
const plain = (s: string) => s.replace(/\*\*|\[\[|\]\]/g, '').replace(/\{\{[^|]+\|([^}]+)\}\}/g, '$1');

export default async function ArabicRoleDocsPage({ params }: { params: Promise<{ role: string }> }) {
  const { role: slug } = await params;
  const role = getRole(slug);
  if (!role) notFound();

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'مركز المساعدة', item: `${SITE_ORIGIN}/ar/docs` },
        { '@type': 'ListItem', position: 2, name: `دليل ${role.name}`, item: `${SITE_ORIGIN}/ar/docs/${role.slug}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: role.faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: plain(f.a) },
      })),
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <RolePage role={role} />
    </>
  );
}

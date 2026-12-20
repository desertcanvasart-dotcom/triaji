import { redirect } from 'next/navigation';

// The help centre is Arabic-only for now; English role URLs land on the English notice page.
export default function EnglishRoleDocsPage() { redirect('/en/docs'); }

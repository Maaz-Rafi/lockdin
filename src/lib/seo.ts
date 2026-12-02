export const SITE_URL = 'https://tapmi-lockd.in';

export const HOMEPAGE_TITLE = 'LOCKD.IN – TAPMI Bengaluru BBA Study Platform';
export const HOMEPAGE_DESCRIPTION =
  'LOCKD.IN is an independent study workspace for TAPMI Bengaluru BBA students. Explore organised study materials, revision resources, quizzes, collaborative study spaces and exam preparation tools.';

export const SITE_KEYWORDS = [
  'LOCKD.IN',
  'TAPMI LOCKD',
  'TAPMI BBA study platform',
  'TAPMI Bengaluru study resources',
  'TAPMI BBA exam preparation',
  'TAPMI BBA notes',
  'BBA study materials',
  'TAPMI student study resources',
];

export const SITE_STRUCTURED_DATA = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'LOCKD.IN',
    url: SITE_URL,
    description: HOMEPAGE_DESCRIPTION,
    inLanguage: 'en-IN',
  },
  {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'LOCKD.IN',
    url: SITE_URL,
    logo: `${SITE_URL}/lockdin-logo.webp`,
    description: HOMEPAGE_DESCRIPTION,
  },
  {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'LOCKD.IN',
    url: SITE_URL,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Web',
    browserRequirements: 'Requires JavaScript',
    description: HOMEPAGE_DESCRIPTION,
  },
];

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

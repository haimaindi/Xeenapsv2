import {
  PublicationItem,
  PublicationStatus,
  PublicationVaultItem,
} from '@logic/types';

export const DEMO_PUBLICATION_IDS = ['demo-pub-1', 'demo-pub-2', 'demo-pub-3'];

export const isDemoPublicationId = (id?: string | null): boolean =>
  Boolean(id && DEMO_PUBLICATION_IDS.includes(id));

const createSvgThumbDataUrl = (title: string, badge: string, accent: string): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200" viewBox="0 0 160 200">
    <rect width="160" height="200" rx="12" fill="#F8FAFC"/>
    <rect x="12" y="12" width="136" height="176" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
    <rect x="24" y="26" width="52" height="20" rx="6" fill="${accent}"/>
    <text x="50" y="40" font-family="system-ui, sans-serif" font-size="10" font-weight="700" fill="#FFFFFF" text-anchor="middle">${badge}</text>
    <rect x="24" y="60" width="112" height="8" rx="4" fill="#004A74" opacity="0.85"/>
    <rect x="24" y="74" width="94" height="6" rx="3" fill="#94A3B8" opacity="0.65"/>
    <rect x="24" y="88" width="108" height="6" rx="3" fill="#CBD5E1"/>
    <rect x="24" y="100" width="98" height="6" rx="3" fill="#CBD5E1"/>
    <rect x="24" y="112" width="104" height="6" rx="3" fill="#CBD5E1"/>
    <rect x="24" y="124" width="76" height="6" rx="3" fill="#CBD5E1"/>
    <rect x="24" y="152" width="112" height="22" rx="6" fill="#F1F5F9"/>
    <text x="80" y="167" font-family="system-ui, sans-serif" font-size="9" font-weight="600" fill="#475569" text-anchor="middle">${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const DEMO_PUBLICATION_VAULT_ITEMS: PublicationVaultItem[] = [
  {
    id: 'demo-pub-vault-1',
    type: 'LINK',
    label: 'OJS Submission Portal & Editorial Decision Thread',
    url: 'https://journal.example.org/ojs/submissions/2026-841',
    createdAt: '2026-03-10T09:00:00.000Z',
  },
  {
    id: 'demo-pub-vault-2',
    type: 'FILE',
    label: 'Camera_Ready_Manuscript_v4.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1_842_000,
    createdAt: '2026-04-12T10:15:00.000Z',
    _previewUrl: createSvgThumbDataUrl('Camera Ready PDF', 'PDF', '#004A74'),
  },
  {
    id: 'demo-pub-vault-3',
    type: 'FILE',
    label: 'Letter_of_Acceptance_LoA.png',
    mimeType: 'image/png',
    sizeBytes: 615_400,
    createdAt: '2026-04-14T11:20:00.000Z',
    _previewUrl: createSvgThumbDataUrl('Official LoA', 'IMG', '#059669'),
  },
];

export const DEMO_PUBLICATION_PRIMARY: PublicationItem = {
  id: 'demo-pub-1',
  title:
    'Adaptive Knowledge Synthesizers for Mitigating Cognitive Load in Postgraduate Literature Reviews',
  authors: ['Dr. Nadia Pratama', 'Prof. Hendra Wijaya', 'Rizal Fathurrahman'],
  authorList: [
    { name: 'Dr. Nadia Pratama', order: 1, role: 'First Author' },
    { name: 'Prof. Hendra Wijaya', order: 2, role: 'Corresponding Author' },
    { name: 'Rizal Fathurrahman', order: 3, role: 'Co-Author' },
  ],
  type: 'Journal',
  status: PublicationStatus.PUBLISHED,
  publisherName: 'Journal of Academic Informatics & Computing',
  researchDomain: 'Computer Science & AI',
  affiliation: 'Faculty of Computer Science, Universitas Indonesia',
  indexing: 'Scopus',
  quartile: 'Q1',
  doi: '10.1016/j.jaic.2026.104829',
  issn_isbn: '2215-0986',
  volume: '48',
  issue: '2',
  pages: '114-132',
  year: '2026',
  submissionDate: '2025-10-12',
  acceptanceDate: '2026-02-18',
  publicationDate: '2026-04-05',
  brainstormingId: 'demo-bs-1',
  libraryId: 'demo-lib-1',
  manuscriptLink: 'https://doi.org/10.1016/j.jaic.2026.104829',
  abstract:
    'Postgraduate researchers routinely manage hundreds of heterogeneously formatted papers across multidisciplinary corpora. This study evaluates a dual-stage literature synthesis workflow pairing PICO/SPIDER structured query formulation with page-anchored verbatim evidence verification across N = 148 doctoral candidates, demonstrating a 37% reduction in cross-referencing error rates.',
  keywords: [
    'systematic literature review',
    'cognitive load',
    'verbatim verification',
    'academic workflow',
  ],
  remarks:
    'Minor revision addressed two methodological robustness queries from Reviewer #2; copyright transfer and open-access APC waiver finalized.',
  isFavorite: true,
  vaultJsonId: '',
  vault_items: DEMO_PUBLICATION_VAULT_ITEMS,
  storageNodeUrl: '',
  createdAt: '2026-01-15T08:00:00.000Z',
  updatedAt: '2026-04-15T09:30:00.000Z',
};

export const DEMO_PUBLICATION_LIST: PublicationItem[] = [
  DEMO_PUBLICATION_PRIMARY,
  {
    ...DEMO_PUBLICATION_PRIMARY,
    id: 'demo-pub-2',
    title:
      'Explainable Rubric Calibration for Automated Formative Clinical Assessment',
    authors: ['Dr. Nadia Pratama', 'dr. Sinta Kusuma'],
    authorList: [
      { name: 'Dr. Nadia Pratama', order: 1, role: 'First Author' },
      { name: 'dr. Sinta Kusuma', order: 2, role: 'Co-Author' },
    ],
    type: 'Conference Proceeding',
    status: PublicationStatus.UNDER_REVIEW,
    publisherName: 'IEEE International Conference on Educational Technology',
    researchDomain: 'Health & Medicine',
    indexing: 'Web of Science',
    quartile: 'International',
    doi: '',
    issn_isbn: '979-8-3503-4112-0',
    volume: '',
    issue: '',
    pages: '',
    year: '2026',
    submissionDate: '2026-03-01',
    acceptanceDate: '',
    publicationDate: '',
    manuscriptLink: 'https://edas.info/demo-submission-2026',
    isFavorite: false,
    vault_items: [],
    createdAt: '2026-03-02T10:00:00.000Z',
    updatedAt: '2026-03-20T14:00:00.000Z',
  },
  {
    ...DEMO_PUBLICATION_PRIMARY,
    id: 'demo-pub-3',
    title:
      'Sistem Verifikasi Sitasi Verbatim Berbasis Indeks Halaman untuk Karya Ilmiah Pascasarjana',
    authors: ['Dr. Nadia Pratama'],
    authorList: [{ name: 'Dr. Nadia Pratama', order: 1, role: 'First Author' }],
    type: 'Intellectual Property / HKI',
    status: PublicationStatus.ACCEPTED,
    publisherName: 'Direktorat Jenderal Kekayaan Intelektual (DJKI)',
    researchDomain: 'Education',
    indexing: 'SINTA',
    quartile: 'National',
    doi: '',
    issn_isbn: 'EC00202609114',
    year: '2026',
    submissionDate: '2026-01-20',
    acceptanceDate: '2026-02-04',
    publicationDate: '',
    manuscriptLink: '',
    isFavorite: false,
    vault_items: [],
    createdAt: '2026-02-05T11:00:00.000Z',
    updatedAt: '2026-02-10T16:00:00.000Z',
  },
];

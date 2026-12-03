import {
  ActivityItem,
  ActivityLevel,
  ActivityRole,
  ActivityType,
  ActivityVaultItem,
} from '@logic/types';

export const DEMO_ACTIVITY_IDS = ['demo-act-1', 'demo-act-2', 'demo-act-3'];

export const isDemoActivityId = (id?: string | null): boolean =>
  Boolean(id && DEMO_ACTIVITY_IDS.includes(id));

// Natural landscape A4-proportioned SVG certificate preview so the aspect-ratio thumbnail displays cleanly
const DEMO_CERT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="297" viewBox="0 0 420 297">
  <rect width="420" height="297" rx="14" fill="#F8FAFC"/>
  <rect x="14" y="14" width="392" height="269" rx="10" fill="#FFFFFF" stroke="#004A74" stroke-width="3"/>
  <rect x="24" y="24" width="372" height="249" rx="6" fill="none" stroke="#CBD5E1" stroke-width="1.5" stroke-dasharray="4 3"/>
  <rect x="135" y="42" width="150" height="22" rx="11" fill="#004A74"/>
  <text x="210" y="57" font-family="system-ui, sans-serif" font-size="10" font-weight="700" fill="#FED400" text-anchor="middle" letter-spacing="1.2">CERTIFICATE OF PRESENTATION</text>
  <text x="210" y="102" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#64748B" text-anchor="middle">Awarded for Keynote Session Delivery</text>
  <text x="210" y="138" font-family="system-ui, sans-serif" font-size="20" font-weight="800" fill="#004A74" text-anchor="middle">Dr. Nadia Pratama, M.Kom.</text>
  <line x1="90" y1="152" x2="330" y2="152" stroke="#FED400" stroke-width="3" stroke-linecap="round"/>
  <text x="210" y="176" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#334155" text-anchor="middle">Asia-Pacific Symposium on Educational AI (APSEI 2026)</text>
  <text x="210" y="196" font-family="system-ui, sans-serif" font-size="10" fill="#64748B" text-anchor="middle">Singapore · 18–20 March 2026 · Credit: 6.0 SKP</text>
  <circle cx="342" cy="228" r="24" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
  <text x="342" y="232" font-family="system-ui, sans-serif" font-size="9" font-weight="800" fill="#92400E" text-anchor="middle">VERIFIED</text>
  <text x="72" y="232" font-family="monospace" font-size="9" font-weight="700" fill="#475569">No. CERT-APSEI-2026-0418</text>
</svg>`;

export const DEMO_ACTIVITY_CERT_PREVIEW_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  DEMO_CERT_SVG
)}`;

const createVaultThumbDataUrl = (title: string, badge: string, accent: string): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200" viewBox="0 0 160 200">
    <rect width="160" height="200" rx="12" fill="#F8FAFC"/>
    <rect x="12" y="12" width="136" height="176" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
    <rect x="24" y="26" width="52" height="20" rx="6" fill="${accent}"/>
    <text x="50" y="40" font-family="system-ui, sans-serif" font-size="10" font-weight="700" fill="#FFFFFF" text-anchor="middle">${badge}</text>
    <rect x="24" y="60" width="112" height="8" rx="4" fill="#004A74" opacity="0.85"/>
    <rect x="24" y="76" width="94" height="6" rx="3" fill="#94A3B8" opacity="0.65"/>
    <rect x="24" y="92" width="106" height="6" rx="3" fill="#CBD5E1"/>
    <rect x="24" y="106" width="88" height="6" rx="3" fill="#CBD5E1"/>
    <rect x="24" y="150" width="112" height="22" rx="6" fill="#F1F5F9"/>
    <text x="80" y="165" font-family="system-ui, sans-serif" font-size="9" font-weight="600" fill="#475569" text-anchor="middle">${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const DEMO_ACTIVITY_VAULT_ITEMS: ActivityVaultItem[] = [
  {
    id: 'demo-act-vault-1',
    type: 'LINK',
    label: 'Official Symposium Keynote Recording & Program Page',
    url: 'https://apsei-symposium.example.org/program/keynote-2026',
    createdAt: '2026-03-21T08:00:00.000Z',
  },
  {
    id: 'demo-act-vault-2',
    type: 'FILE',
    label: 'Official_Assignment_Letter_SK.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 942_000,
    createdAt: '2026-03-21T08:15:00.000Z',
    _previewUrl: createVaultThumbDataUrl('Assignment Letter', 'PDF', '#004A74'),
  },
  {
    id: 'demo-act-vault-3',
    type: 'FILE',
    label: 'Keynote_Slide_Deck.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 3_410_000,
    createdAt: '2026-03-21T08:25:00.000Z',
    _previewUrl: createVaultThumbDataUrl('Presentation Deck', 'PDF', '#0284C7'),
  },
];

export const DEMO_ACTIVITY_PRIMARY: ActivityItem = {
  id: 'demo-act-1',
  type: ActivityType.CONFERENCE,
  eventName: 'Asia-Pacific Symposium on Educational AI (APSEI 2026)',
  organizer: 'Singapore Institute of Applied Learning & ASEAN EdTech Consortium',
  location: 'Marina Bay Sands Expo Hall, Singapore',
  level: ActivityLevel.INTERNATIONAL,
  startDate: '2026-03-18',
  endDate: '2026-03-20',
  role: ActivityRole.SPEAKER,
  description:
    '<p>Delivered an invited keynote presentation on <strong>evidence-anchored literature workflows</strong> for doctoral researchers and clinical educators, followed by an interactive 90-minute workshop on verbatim quote validation.</p><ul><li>Chaired Parallel Track B: Academic Integrity &amp; AI Transparency</li><li>Collaborated with 4 regional university research teams</li></ul>',
  notes: '',
  certificateNumber: 'CERT-APSEI-2026-0418',
  credit: '6.0 SKP',
  link: 'https://apsei-symposium.example.org',
  isFavorite: true,
  vaultJsonId: '',
  vault_items: DEMO_ACTIVITY_VAULT_ITEMS,
  vaultCount: DEMO_ACTIVITY_VAULT_ITEMS.length,
  storageNodeUrl: '',
  certificateFileId: '',
  certificateNodeUrl: '',
  certificateFileName: 'APSEI_2026_Speaker_Certificate.png',
  certificateMimeType: 'image/svg+xml',
  createdAt: '2026-03-21T08:00:00.000Z',
  updatedAt: '2026-03-22T09:10:00.000Z',
};

export const DEMO_ACTIVITY_LIST: ActivityItem[] = [
  DEMO_ACTIVITY_PRIMARY,
  {
    ...DEMO_ACTIVITY_PRIMARY,
    id: 'demo-act-2',
    type: ActivityType.WORKSHOP,
    eventName: 'National Systematic Review & PRISMA 2020 Calibration Clinic',
    organizer: 'Konsorsium Metodologi Riset Nasional',
    location: 'Jakarta / Hybrid',
    level: ActivityLevel.NATIONAL,
    startDate: '2026-02-10',
    endDate: '2026-02-11',
    role: ActivityRole.MODERATOR,
    description:
      '<p>Moderated two full-day hands-on calibration sessions guiding faculty cohorts through PICO/SPIDER Boolean query validation.</p>',
    certificateNumber: 'WS-PRISMA-2026-109',
    credit: '12 JPL',
    link: 'https://riset-nasional.example.id/prisma-clinic',
    isFavorite: false,
    vault_items: [],
    vaultCount: 1,
    certificateFileId: 'demo-cert-2',
    certificateFileName: 'PRISMA_Moderator_Certificate.pdf',
    createdAt: '2026-02-12T10:00:00.000Z',
    updatedAt: '2026-02-12T10:00:00.000Z',
  },
  {
    ...DEMO_ACTIVITY_PRIMARY,
    id: 'demo-act-3',
    type: ActivityType.AWARDEE_SCHOLARSHIP,
    eventName: 'Competitive Doctoral Dissemination Grant Recipient',
    organizer: 'Kementerian Pendidikan Tinggi, Sains, dan Teknologi',
    location: 'National Grant Registry',
    level: ActivityLevel.NATIONAL,
    startDate: '2026-01-05',
    endDate: '2026-01-05',
    role: ActivityRole.AWARDEE,
    description:
      '<p>Awarded travel and open-access dissemination funding supporting Q1 manuscript publication and international symposium presentation.</p>',
    certificateNumber: 'SK-HIBAH-2026-088',
    credit: '1 Grant Cycle',
    link: '',
    isFavorite: false,
    vault_items: [],
    vaultCount: 2,
    certificateFileId: '',
    certificateFileName: '',
    createdAt: '2026-01-06T09:00:00.000Z',
    updatedAt: '2026-01-06T09:00:00.000Z',
  },
];

import {
  ActivityItem,
  CVColorThemeId,
  CVDocument,
  CVFontStyle,
  CVTemplateType,
  CareerEntry,
  EducationEntry,
  PublicationItem,
  UserProfile,
} from '@logic/types';
import { getCurrentDeviceISO } from '@logic/utils';
import {
  deleteCVFromSupabase,
  fetchCVByIdFromSupabase,
  fetchCVListFromSupabase,
  normalizeCVTemplate,
  upsertCVToSupabase,
} from './CVSupabaseService';
import {
  normalizeCVColorTheme,
  normalizeCVFontStyle,
} from './cvStyleConfig';
import {
  fetchCareerFromSupabase,
  fetchEducationFromSupabase,
  fetchProfileFromSupabase,
} from './ProfileSupabaseService';
import { resolveProfilePhotoUrl } from './ProfileService';
import { fetchPublicationsPaginatedFromSupabase } from './PublicationSupabaseService';
import { fetchActivitiesPaginatedFromSupabase } from './ActivitySupabaseService';

export interface CVSourceData {
  profile: UserProfile | null;
  resolvedPhotoUrl: string;
  education: EducationEntry[];
  career: CareerEntry[];
  publications: PublicationItem[];
  activities: ActivityItem[];
}

export interface SmartCvAcademicId {
  label: string;
  value: string;
}

export interface SmartCvIdentity {
  fullName: string;
  jobTitle: string;
  affiliation: string;
  email: string;
  phone: string;
  address: string;
  socialMedia: string;
  photoUrl: string;
  academicIds: SmartCvAcademicId[];
  isProfileIncomplete: boolean;
}

export interface SaveCVDocumentInput {
  id?: string;
  title: string;
  template: CVTemplateType;
  fontStyle?: CVFontStyle;
  colorTheme?: CVColorThemeId;
  selectedEducationIds: string[];
  selectedCareerIds: string[];
  selectedPublicationIds: string[];
  selectedActivityIds: string[];
  includePhoto: boolean;
  aiSummary: string;
  createdAt?: string;
}

export const extractYearNumber = (raw?: string | null): number | null => {
  const str = String(raw || '').trim();
  if (!str) return null;
  const match = str.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
};

export const matchesYearRange = (
  rawDateOrYear: string | undefined,
  fromYear: string,
  toYear: string
): boolean => {
  const cleanFrom = fromYear.trim();
  const cleanTo = toYear.trim();
  if (!cleanFrom && !cleanTo) return true;

  const itemYear = extractYearNumber(rawDateOrYear);
  if (itemYear === null) return false;

  const fromNum = cleanFrom ? Number(cleanFrom) : null;
  const toNum = cleanTo ? Number(cleanTo) : null;

  if (fromNum !== null && Number.isFinite(fromNum) && itemYear < fromNum) {
    return false;
  }
  if (toNum !== null && Number.isFinite(toNum) && itemYear > toNum) {
    return false;
  }
  return true;
};

/**
 * Smart Profile Integration:
 * Extracts only non-empty, CV-relevant professional and academic identity fields.
 * Intentionally excludes private or internal fields (birthDate, age, uniqueAppId).
 */
export const extractSmartCvIdentity = (
  profile: UserProfile | null,
  resolvedPhotoUrl?: string
): SmartCvIdentity => {
  const fullName = String(profile?.fullName || '').trim();
  const jobTitle = String(profile?.jobTitle || '').trim();
  const affiliation = String(profile?.affiliation || '').trim();
  const email = String(profile?.email || '').trim();
  const phone = String(profile?.phone || '').trim();
  const address = String(profile?.address || '').trim();
  const socialMedia = String(profile?.socialMedia || '').trim();
  const photoUrl = String(resolvedPhotoUrl || profile?.photoUrl || '').trim();

  const academicIds: SmartCvAcademicId[] = [];
  if (String(profile?.sintaId || '').trim()) {
    academicIds.push({ label: 'SINTA ID', value: String(profile?.sintaId).trim() });
  }
  if (String(profile?.scopusId || '').trim()) {
    academicIds.push({ label: 'Scopus ID', value: String(profile?.scopusId).trim() });
  }
  if (String(profile?.wosId || '').trim()) {
    academicIds.push({ label: 'WoS ID', value: String(profile?.wosId).trim() });
  }
  if (String(profile?.googleScholarId || '').trim()) {
    academicIds.push({ label: 'Google Scholar', value: String(profile?.googleScholarId).trim() });
  }

  return {
    fullName,
    jobTitle,
    affiliation,
    email,
    phone,
    address,
    socialMedia,
    photoUrl,
    academicIds,
    isProfileIncomplete: !fullName && !jobTitle && !affiliation && !email,
  };
};

export const fetchCVList = async (): Promise<CVDocument[]> => {
  return await fetchCVListFromSupabase();
};

export const fetchCVById = async (id: string): Promise<CVDocument | null> => {
  return await fetchCVByIdFromSupabase(id);
};

export const saveCVDocument = async (input: SaveCVDocumentInput): Promise<CVDocument | null> => {
  const nowIso = getCurrentDeviceISO();
  const template = normalizeCVTemplate(input.template);
  const cvDoc: CVDocument = {
    id: input.id?.trim() || crypto.randomUUID(),
    title: input.title.trim(),
    template,
    fontStyle: normalizeCVFontStyle(input.fontStyle, template),
    colorTheme: normalizeCVColorTheme(input.colorTheme, template),
    fileId: '',
    storageNodeUrl: '',
    selectedEducationIds: Array.from(new Set(input.selectedEducationIds)),
    selectedCareerIds: Array.from(new Set(input.selectedCareerIds)),
    selectedPublicationIds: Array.from(new Set(input.selectedPublicationIds)),
    selectedActivityIds: Array.from(new Set(input.selectedActivityIds)),
    includePhoto: Boolean(input.includePhoto),
    aiSummary: input.aiSummary.trim(),
    createdAt: input.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const ok = await upsertCVToSupabase(cvDoc);
  return ok ? cvDoc : null;
};

export const deleteCVDocument = async (id: string): Promise<boolean> => {
  return await deleteCVFromSupabase(id);
};

export const fetchSourceDataForCV = async (): Promise<CVSourceData> => {
  try {
    const [profile, education, career, pubsResult, actsResult] = await Promise.all([
      fetchProfileFromSupabase(),
      fetchEducationFromSupabase(),
      fetchCareerFromSupabase(),
      fetchPublicationsPaginatedFromSupabase(1, 1000, '', 'year', 'desc'),
      fetchActivitiesPaginatedFromSupabase(1, 1000, '', '', '', 'All', 'startDate', 'desc', {
        includeDescription: true,
      }),
    ]);

    const resolvedPhotoUrl = await resolveProfilePhotoUrl(profile).catch(
      () => profile?.photoUrl || ''
    );

    const sortedEducation = [...(education || [])].sort((a, b) => {
      const yB = extractYearNumber(b.endYear || b.startYear) || 0;
      const yA = extractYearNumber(a.endYear || a.startYear) || 0;
      return yB - yA;
    });

    const sortedCareer = [...(career || [])].sort((a, b) => {
      const yB = extractYearNumber(b.startDate || b.endDate) || 0;
      const yA = extractYearNumber(a.startDate || a.endDate) || 0;
      return yB - yA;
    });

    const sortedPublications = [...(pubsResult.items || [])].sort((a, b) => {
      const yB = extractYearNumber(b.year || b.publicationDate) || 0;
      const yA = extractYearNumber(a.year || a.publicationDate) || 0;
      return yB - yA;
    });

    const sortedActivities = [...(actsResult.items || [])].sort((a, b) => {
      const yB = extractYearNumber(b.startDate || b.endDate) || 0;
      const yA = extractYearNumber(a.startDate || a.endDate) || 0;
      return yB - yA;
    });

    return {
      profile,
      resolvedPhotoUrl,
      education: sortedEducation,
      career: sortedCareer,
      publications: sortedPublications,
      activities: sortedActivities,
    };
  } catch (e) {
    console.error('Failed to fetch CV source data', e);
    return {
      profile: null,
      resolvedPhotoUrl: '',
      education: [],
      career: [],
      publications: [],
      activities: [],
    };
  }
};

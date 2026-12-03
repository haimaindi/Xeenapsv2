import {
  ActivityItem,
  CareerEntry,
  EducationEntry,
  PublicationItem,
  UserProfile,
} from '@logic/types';
import { callUniversalAi } from './universalAiService';
import { extractSmartCvIdentity } from './CVService';

export interface DraftStatementParams {
  documentTitle: string;
  cvTheme: string;
  profile: UserProfile | null;
  selectedEducation: EducationEntry[];
  selectedCareer: CareerEntry[];
  selectedPublications: PublicationItem[];
  selectedActivities: ActivityItem[];
  signal?: AbortSignal;
}

const stripHtmlCompact = (raw?: string): string => {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const draftProfessionalStatementWithAi = async (
  params: DraftStatementParams
): Promise<string> => {
  const identity = extractSmartCvIdentity(params.profile);

  const profileLines = [
    identity.fullName ? `Name: ${identity.fullName}` : '',
    identity.jobTitle ? `Current Title: ${identity.jobTitle}` : '',
    identity.affiliation ? `Affiliation: ${identity.affiliation}` : '',
    identity.academicIds.length > 0
      ? `Academic Profiles: ${identity.academicIds.map((id) => `${id.label} (${id.value})`).join(', ')}`
      : '',
  ].filter(Boolean);

  const eduLines = params.selectedEducation.slice(0, 6).map((e) =>
    `${e.degree || e.level} in ${e.major || 'General'} — ${e.institution} (${e.startYear || '?'}–${e.endYear || 'Present'})`
  );

  const careerLines = params.selectedCareer.slice(0, 8).map((c) => {
    const desc = stripHtmlCompact(c.description).slice(0, 140);
    return `${c.position} at ${c.company} (${c.startDate || '?'}–${c.endDate || 'Present'})${desc ? `: ${desc}` : ''}`;
  });

  const pubLines = params.selectedPublications.slice(0, 10).map((p) => {
    const meta = [p.type, p.publisherName, p.year, p.indexing].filter(Boolean).join(', ');
    return `"${p.title}"${meta ? ` (${meta})` : ''}`;
  });

  const actLines = params.selectedActivities.slice(0, 8).map((a) =>
    `${a.role} — ${a.eventName}${a.organizer ? ` (${a.organizer})` : ''}`
  );

  if (
    profileLines.length === 0 &&
    eduLines.length === 0 &&
    careerLines.length === 0 &&
    pubLines.length === 0 &&
    actLines.length === 0
  ) {
    throw new Error(
      'Select at least one Education, Career, Publication, Activity entry, or complete your Profile before drafting.'
    );
  }

  const prompt = `Write a concise, authoritative Professional Statement (3 to 4 sentences, 60–95 words) for a Curriculum Vitae.

Target CV Version: ${params.documentTitle || 'Curriculum Vitae'}
Target Visual Theme: ${params.cvTheme || 'Modern'}

GROUNDED USER RECORD (DO NOT INVENT ANY DEGREE, JOB, METRIC, INSTITUTION, OR PUBLICATION OUTSIDE THIS RECORD):
PROFILE:
${profileLines.length > 0 ? profileLines.join('\n') : '(Not specified)'}

SELECTED EDUCATION (${params.selectedEducation.length} total):
${eduLines.length > 0 ? eduLines.map((l) => `- ${l}`).join('\n') : '(None selected)'}

SELECTED CAREER / EXPERIENCE (${params.selectedCareer.length} total):
${careerLines.length > 0 ? careerLines.map((l) => `- ${l}`).join('\n') : '(None selected)'}

SELECTED PUBLICATIONS (${params.selectedPublications.length} total):
${pubLines.length > 0 ? pubLines.map((l) => `- ${l}`).join('\n') : '(None selected)'}

SELECTED ACTIVITIES (${params.selectedActivities.length} total):
${actLines.length > 0 ? actLines.map((l) => `- ${l}`).join('\n') : '(None selected)'}

WRITING RULES:
1. Write in crisp third-person or implied first-person academic CV register (no "I am writing to...", no bullet points, plain paragraph prose).
2. Reflect only facts explicitly present in the provided record.
3. Highlight core discipline/role, institutional/professional experience, and scholarly output/engagement coherently.
4. Output ONLY the final paragraph text with no headings, quotes, or markdown formatting.`;

  const draft = await callUniversalAi({
    provider: 'groq',
    allowedProviders: ['groq', 'openrouter'],
    strictOrder: true,
    prompt,
    systemInstruction:
      'You are an executive academic CV editor. Return only a single clean plain-text paragraph grounded strictly in the provided data.',
    temperature: 0.35,
    maxTokens: 500,
    signal: params.signal,
  });

  return draft.replace(/^["']|["']$/g, '').trim();
};

import { ModuleTourDefinition } from '@logic/types';

export const PROFILE_MODULE_TOUR: ModuleTourDefinition = {
  tourId: 'profile',
  title: 'User Profile Guide',
  subtitle:
    'Watch a live interactive walkthrough of every field, photo upload, smart save guard, and education/career entry—using safe demo data without modifying your real profile.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'profile-welcome',
      title: 'Welcome to Your Academic Profile',
      description:
        'This page is your central academic identity in Xeenaps. During this guided tour, we will run a live animated demo across every field—your real saved data will remain completely untouched.',
      placement: 'center',
    },
    {
      id: 'profile-photo',
      targetSelector: '[data-tour="profile-photo"]',
      title: 'Profile Photo & Instant Preview',
      description:
        'Click Upload Photo (or Change Photo) to select a JPG, PNG, or WebP image up to 5 MB. Watch how Xeenaps stages the preview immediately and reveals the Remove option—it syncs to your top header once saved.',
      placement: 'right',
    },
    {
      id: 'profile-name',
      targetSelector: '[data-tour="profile-name"]',
      title: 'Full Name & Academic Degrees',
      description:
        'Type your full name with front and back titles (for example, Prof. Dr. Elena Vance, M.Sc., Ph.D.) for formal CVs. Notice that editing any field immediately activates Discard and Save in the top bar.',
      placement: 'bottom',
    },
    {
      id: 'profile-identity',
      targetSelector: '[data-tour="profile-identity-grid"]',
      title: 'Identity, Auto-Age & Work Credentials',
      description:
        'Select your Date of Birth and Xeenaps computes your Current Age automatically. Complete your job title, primary institution, official email, phone, social media link, and residence address.',
      placement: 'bottom',
    },
    {
      id: 'profile-academic-ids',
      targetSelector: '[data-tour="profile-academic-ids"]',
      title: 'Academic Indexing Identifiers',
      description:
        'Store your SINTA ID, Scopus Author ID, Web of Science (WoS) ID, and Google Scholar ID in one place so they are always ready for CV exports and researcher records.',
      placement: 'top',
    },
    {
      id: 'profile-header',
      targetSelector: '[data-tour="profile-header"]',
      title: 'Discard & Save Action Bar',
      description:
        'Once your personal details are ready, click Save here to commit your profile and photo changes (or Discard to revert). Xeenaps also prevents accidental page navigation while edits are unsaved.',
      placement: 'bottom',
    },
    {
      id: 'profile-education',
      targetSelector: '[data-tour="profile-education-section"]',
      title: 'Education History (Saved Per Entry)',
      description:
        'Click Add Education to open the inline form, choose your degree level, institution, major, years, and status, then click Save Education. Each entry saves independently into your CV-ready list.',
      placement: 'top',
    },
    {
      id: 'profile-career',
      targetSelector: '[data-tour="profile-career-section"]',
      title: 'Career Journey (Saved Per Entry)',
      description:
        'Click Add Career to record your position, institution, appointment type, location, dates, and summary, then click Save Career. Saved roles become immediately selectable in the CV Generator.',
      placement: 'top',
    },
  ],
};

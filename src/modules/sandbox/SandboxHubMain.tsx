import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  FileText,
  Image as ImageIcon,
  Languages,
  Layers,
  Search,
  Wand2,
  Youtube,
  ArrowRight,
} from 'lucide-react';
import { FormPageContainer, FormSectionCard } from '@ui/components/common/FormComponents';
import { UI_TOKENS } from '@ui/styles/tokens';

const SANDBOX_ITEMS = [
  {
    title: 'Connection Test',
    description: 'Diagnose Supabase, Tigris S3, and API endpoint connectivity.',
    path: '/connection-test',
    icon: Activity,
  },
  {
    title: 'Extraction Test',
    description: 'Test ScrapingAnt and public document web extraction pipelines.',
    path: '/sandbox/extraction',
    icon: FileText,
  },
  {
    title: 'PDF Viewer',
    description: 'Inspect interactive PDF and Office viewer source resolution.',
    path: '/sandbox/pdf-viewer',
    icon: BookOpen,
  },
  {
    title: 'Academic Search',
    description: 'Test OpenAlex, Crossref, and academic literature search queries.',
    path: '/sandbox/academic-search',
    icon: Search,
  },
  {
    title: 'YouTube Search',
    description: 'Test YouTube metadata and transcript retrieval endpoints.',
    path: '/sandbox/youtube-search',
    icon: Youtube,
  },
  {
    title: 'Image Search',
    description: 'Test visual search and dual coding candidate image pinning.',
    path: '/sandbox/image-search',
    icon: ImageIcon,
  },
  {
    title: 'Image Generation',
    description: 'Test Gemini Imagen, AI Horde, and Pollinations FLUX.1 engines.',
    path: '/sandbox/image-gen',
    icon: Wand2,
  },
  {
    title: 'Translation Test',
    description: 'Evaluate multi-provider translation latency and output quality.',
    path: '/sandbox/translation',
    icon: Languages,
  },
  {
    title: 'Loader & Skeleton',
    description: 'Preview system DNA loaders and page skeleton states.',
    path: '/sandbox/loaders',
    icon: Layers,
  },
];

export const SandboxHubMain: React.FC = () => {
  return (
    <FormPageContainer className="pb-24 lg:pb-16">
      <div className="space-y-1">
        <h1 className={UI_TOKENS.typography.h2}>Developer Sandbox Hub</h1>
        <p className={UI_TOKENS.typography.body}>
          Diagnostics and experimental sandboxes protected by developer verification.
        </p>
      </div>

      <FormSectionCard title="Available Developer Sandboxes">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SANDBOX_ITEMS.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`${UI_TOKENS.card.interactive} flex flex-col justify-between gap-3 group border-slate-200`}
            >
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white transition-colors">
                  <item.icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className={UI_TOKENS.typography.h4}>{item.title}</h3>
                  <p className={UI_TOKENS.typography.body}>{item.description}</p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-primary pt-1">
                <span>Open Sandbox</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          ))}
        </div>
      </FormSectionCard>
    </FormPageContainer>
  );
};

export default SandboxHubMain;

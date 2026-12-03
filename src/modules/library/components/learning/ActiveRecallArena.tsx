import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  FileQuestion,
  Layers,
  MessageSquare,
  Play,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import {
  ActiveRecallMode,
  BloomsLevel,
  LibraryLearningSession,
  RecallScope,
} from '@logic/types';
import { LearningReadinessSummary } from '@logic/utils';
import { FormDropdown } from '@ui/components/common/FormDropdown';

interface ActiveRecallArenaProps {
  sessions: LibraryLearningSession[];
  readiness: LearningReadinessSummary;
  isHydratingExplanation?: boolean;
  hasContent: boolean;
  sessionPurpose?: 'mastery' | 'drill';
  onSelectSessionPurpose?: (purpose: 'mastery' | 'drill') => void;
  selectedMode: Exclude<ActiveRecallMode, 'pretest'>;
  onSelectMode: (mode: Exclude<ActiveRecallMode, 'pretest'>) => void;
  selectedLanguage: string;
  onSelectLanguage: (lang: string) => void;
  quizDifficulty: BloomsLevel;
  onSelectQuizDifficulty: (lvl: BloomsLevel) => void;
  conceptualDepth: 'core' | 'deep';
  onSelectConceptualDepth: (depth: 'core' | 'deep') => void;
  selectedScope: RecallScope;
  onSelectScope: (scope: RecallScope) => void;
  customFocus: string;
  onChangeCustomFocus: (value: string) => void;
  onLaunch: () => void;
}

const RECALL_MODES: {
  id: Exclude<ActiveRecallMode, 'pretest'>;
  label: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'quiz',
    label: 'Quiz',
    description: 'Complexity-calibrated MCQ with answer keys',
    icon: <FileQuestion className="w-4 h-4" />,
  },
  {
    id: 'flashcard',
    label: 'Flashcard',
    description: 'Flip cards with 4-step confidence rating',
    icon: <Layers className="w-4 h-4" />,
  },
  {
    id: 'brain_dump',
    label: 'Brain Dump',
    description: 'Write everything remembered, check gaps',
    icon: <Brain className="w-4 h-4" />,
  },
  {
    id: 'feynman',
    label: 'Feynman Teach-Back',
    description: 'Explain clearly without jargon',
    icon: <MessageSquare className="w-4 h-4" />,
  },
];

const SESSION_MODE_LABELS: Record<Exclude<ActiveRecallMode, 'pretest'>, string> = {
  quiz: 'Quiz',
  flashcard: 'Flashcard',
  brain_dump: 'Brain Dump',
  feynman: 'Feynman Teach-Back',
};

export const ActiveRecallArena: React.FC<ActiveRecallArenaProps> = ({
  sessions,
  readiness,
  isHydratingExplanation = false,
  hasContent,
  sessionPurpose = 'mastery',
  onSelectSessionPurpose,
  selectedMode,
  onSelectMode,
  selectedLanguage,
  onSelectLanguage,
  quizDifficulty,
  onSelectQuizDifficulty,
  conceptualDepth,
  onSelectConceptualDepth,
  selectedScope,
  onSelectScope,
  customFocus,
  onChangeCustomFocus,
  onLaunch,
}) => {
  const [isFocusExpanded, setIsFocusExpanded] = useState<boolean>(() =>
    Boolean(customFocus.trim())
  );
  const languageOptions = useMemo(
    () => SUPPORTED_LANGUAGES.map((l) => ({ label: l.name, value: l.code })),
    []
  );
  const difficultyOptions = useMemo(
    () => Object.values(BloomsLevel).map((lvl) => ({ label: lvl, value: lvl })),
    []
  );

  const modeStats = useMemo(() => {
    const stats: Record<string, { tries: number; best: number | null }> = {};
    for (const m of RECALL_MODES) {
      const matching = sessions.filter((s) => s.sessionType === m.id);
      const best =
        matching.length > 0
          ? Math.max(...matching.map((s) => Math.round(s.score)))
          : null;
      stats[m.id] = { tries: matching.length, best };
    }
    return stats;
  }, [sessions]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5 space-y-4">
      {/* Session Purpose Selector: Mastery Assessment vs Targeted Practice (Drill) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-1">
          <button
            type="button"
            onClick={() => onSelectSessionPurpose?.('mastery')}
            className={`flex-1 min-h-11 px-3 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              sessionPurpose === 'mastery'
                ? 'bg-primary text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-200/60'
            }`}
          >
            Mastery Assessment
          </button>
          <button
            type="button"
            onClick={() => onSelectSessionPurpose?.('drill')}
            className={`flex-1 min-h-11 px-3 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              sessionPurpose === 'drill'
                ? 'bg-primary text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-200/60'
            }`}
          >
            Targeted Practice (Drill)
          </button>
        </div>

        <div className="hidden sm:block px-2 text-xs font-semibold text-slate-500">
          {sessionPurpose === 'mastery' ? 'Default: Full doc & streak updating' : 'Flexible drill & custom focus'}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-primary">
          {sessionPurpose === 'mastery' ? 'Mastery Assessment Mode' : 'Targeted Practice & Drill Mode'}
        </h2>

        <div className="flex items-center gap-2 w-full sm:w-60">
          <span className="text-xs font-semibold text-slate-600 shrink-0">
            Language:
          </span>
          <div className="flex-1 min-w-0">
            <FormDropdown
              options={languageOptions}
              value={selectedLanguage}
              onChange={(val) => onSelectLanguage(val)}
              placeholder="Language"
            />
          </div>
        </div>
      </div>

      {/* Always-visible Material Scope & Reading Coverage Bar */}
      <div
        className={`rounded-xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
          sessionPurpose === 'mastery'
            ? 'border-sky-200 bg-sky-50/50'
            : readiness.hasOutline && readiness.isLowCoverage
            ? 'border-amber-200 bg-amber-50/50'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex items-start gap-2">
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              sessionPurpose === 'mastery'
                ? 'text-primary'
                : readiness.hasOutline && readiness.isLowCoverage
                ? 'text-amber-600'
                : 'text-primary'
            }`}
          />
          <div className="space-y-0.5 text-xs">
            {sessionPurpose === 'mastery' ? (
              <>
                <p className="font-semibold text-slate-900">
                  Mastery Assessment: Full Document Evaluation
                </p>
                <p className="text-slate-600">
                  Evaluates comprehensive understanding across the entire document with randomized difficulty and standard question count. Updates Document Mastery % and Streak.
                </p>
              </>
            ) : isHydratingExplanation && !readiness.hasOutline ? (
              <>
                <p className="font-semibold text-slate-800">
                  Checking reading coverage...
                </p>
                <p className="text-slate-600">
                  Loading explored subtopics from storage.
                </p>
              </>
            ) : readiness.hasOutline ? (
              <>
                <p className="font-semibold text-slate-800 tabular-nums">
                  Reading coverage: {readiness.exploredTopics} of{' '}
                  {readiness.totalTopics} subtopics explored ({readiness.exploredPercent}
                  %) · {readiness.masteredTopics} mastered
                </p>
                <p className="text-slate-600">
                  {readiness.exploredTopics === 0
                    ? 'Explore at least 1 topic in the Explanation tab to enable Studied Topics Only, or test the full document.'
                    : readiness.isLowCoverage
                    ? 'You can test the full document or limit drill prompts to studied sections.'
                    : 'Most explanation sections have been explored.'}
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-slate-800">
                  Material Scope: Full Document or Studied Topics
                </p>
                <p className="text-slate-600">
                  Generate an outline and explore topics in Explanation to focus drill recall on studied sections.
                </p>
              </>
            )}
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shrink-0">
          <button
            type="button"
            onClick={() => onSelectScope('full')}
            className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              sessionPurpose === 'mastery' || selectedScope === 'full' || readiness.exploredTopics === 0
                ? 'bg-primary text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Full Document
          </button>
          <button
            type="button"
            onClick={() => {
              if (sessionPurpose !== 'mastery') onSelectScope('explored_only');
            }}
            disabled={sessionPurpose === 'mastery' || readiness.exploredTopics === 0}
            title={
              sessionPurpose === 'mastery'
                ? 'Mastery Assessment requires Full Document scope'
                : readiness.exploredTopics === 0
                ? 'Explore at least 1 topic in the Explanation tab first'
                : 'Focus recall on studied subtopics only'
            }
            className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
              sessionPurpose === 'mastery' || readiness.exploredTopics === 0
                ? 'text-slate-400 cursor-not-allowed opacity-50'
                : selectedScope === 'explored_only'
                ? 'bg-primary text-white cursor-pointer'
                : 'text-slate-600 hover:bg-slate-50 cursor-pointer'
            }`}
          >
            Studied Topics Only
          </button>
        </div>
      </div>

      {/* 4 Active Recall Challenge Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {RECALL_MODES.map((m) => {
          const active = selectedMode === m.id;
          const st = modeStats[m.id];
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMode(m.id)}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                active
                  ? 'border-primary bg-sky-50/70 text-slate-900 ring-2 ring-primary/15'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className={active ? 'text-primary' : 'text-slate-400'}>
                    {m.icon}
                  </span>
                  <span className="text-xs font-bold">{m.label}</span>
                </div>
                <p className="text-xs text-slate-500 leading-snug">{m.description}</p>
              </div>

              <div className="pt-2 border-t border-slate-100 text-xs tabular-nums flex items-center justify-between">
                {st.tries > 0 ? (
                  <>
                    <span className="font-semibold text-primary">Best {st.best}%</span>
                    <span className="text-slate-400">{st.tries} tries</span>
                  </>
                ) : (
                  <span className="font-medium text-amber-700">Unexplored mode</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Focus / Request: Available in Drill mode, disabled with informative note in Mastery mode */}
      {sessionPurpose === 'mastery' ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>Mastery Assessment evaluates comprehensive understanding across the full document without custom request.</span>
          <button
            type="button"
            onClick={() => onSelectSessionPurpose?.('drill')}
            className="text-primary font-bold hover:underline cursor-pointer text-left sm:text-right shrink-0"
          >
            Switch to Targeted Drill
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
          <button
            type="button"
            onClick={() => setIsFocusExpanded((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="text-xs font-semibold text-primary">
              Focus / Custom Request{' '}
              <span className="text-slate-400 font-normal">(Optional)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0">
              {!isFocusExpanded && customFocus.trim().length > 0 && (
                <span className="text-primary font-semibold">Active</span>
              )}
              {isFocusExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {isFocusExpanded && (
            <div className="space-y-1.5 pt-1">
              <textarea
                rows={2}
                maxLength={500}
                value={customFocus}
                onChange={(e) => onChangeCustomFocus(e.target.value)}
                placeholder="Optional: Focus prompts or questions on a specific topic, formula, methodology, case study, or document section..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-y"
              />
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="tabular-nums">{customFocus.length}/500</span>
                {customFocus.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeCustomFocus('')}
                    className="min-h-10 px-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-rose-600 font-semibold transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {(customFocus.trim().length > 0 ||
            (selectedScope === 'explored_only' && readiness.exploredTopics > 0)) && (
            <p className="text-xs text-slate-600 leading-snug">
              Targeted Practice (Drill): scores and feedback are saved to history without altering your main Document Mastery % or Streak.
            </p>
          )}
        </div>
      )}

      {/* Controls & Start Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
        {sessionPurpose === 'mastery' ? (
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Difficulty:</span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
              Standard Assessment Mix (Randomized)
            </span>
          </div>
        ) : selectedMode === 'quiz' ? (
          <div className="flex items-center gap-2 w-full sm:w-72">
            <span className="text-xs font-semibold text-slate-600 shrink-0">
              Difficulty:
            </span>
            <div className="flex-1 min-w-0">
              <FormDropdown
                options={difficultyOptions}
                value={quizDifficulty}
                onChange={(val) => onSelectQuizDifficulty(val as BloomsLevel)}
                placeholder="Cognitive level"
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Depth:</span>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => onSelectConceptualDepth('core')}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${
                  conceptualDepth === 'core'
                    ? 'bg-primary text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                Core Foundations
              </button>
              <button
                type="button"
                onClick={() => onSelectConceptualDepth('deep')}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${
                  conceptualDepth === 'deep'
                    ? 'bg-primary text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                Deep Synthesis
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onLaunch}
          disabled={!hasContent}
          className="min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          <span>
            {hasContent
              ? `Start ${SESSION_MODE_LABELS[selectedMode]}`
              : 'Extract Content First'}
          </span>
        </button>
      </div>
    </section>
  );
};

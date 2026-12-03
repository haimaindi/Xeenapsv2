import React, { useEffect, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { QuestionItem, TeachingItem } from '@logic/types';
import { fetchTeachingById, saveTeachingItem } from '@logic/services/TeachingService';
import { fetchQuestionsByIds } from '@logic/services/QuestionService';
import { showXeenapsToast } from '@logic/utils';
import {
  FormContentArea,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import CbtFocusMode from '@modules/question-bank/CbtFocusMode';
import { ResourcePicker, SelectedQuestionAttachment } from './ResourcePicker';

export const AttachedQuestion: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeItem = (location.state as { item?: TeachingItem } | null)?.item;

  const [session, setSession] = useState<TeachingItem | null>(routeItem || null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [isCbtOpen, setIsCbtOpen] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const loadWorkspace = async () => {
      setIsLoading(true);
      let activeSession = routeItem && routeItem.id === sessionId ? routeItem : null;
      if (!activeSession && sessionId) {
        activeSession = await fetchTeachingById(sessionId);
      }
      if (cancelled) return;

      setSession(activeSession);
      const ids = (activeSession?.questionBankId || []).map((q) => q.id).filter(Boolean);
      if (ids.length > 0) {
        const fetchedQuestions = await fetchQuestionsByIds(ids);
        if (!cancelled) {
          setQuestions(fetchedQuestions);
        }
      } else {
        setQuestions([]);
      }
      if (!cancelled) setIsLoading(false);
    };

    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, [sessionId, routeItem]);

  const handleBack = () => {
    if (sessionId) {
      navigate(`/teaching/${sessionId}`, {
        state: {
          activeTab: 'substance',
          ...(session ? { item: session } : {}),
        },
      });
    } else {
      navigate('/teaching');
    }
  };

  const handleConfirmQuestions = async (picked: SelectedQuestionAttachment[]) => {
    if (!session || picked.length === 0) return;
    const existingIds = new Set(session.questionBankId.map((q) => q.id));
    const additions = picked.filter((p) => !existingIds.has(p.id));
    if (additions.length === 0) return;

    const updated: TeachingItem = {
      ...session,
      questionBankId: [...session.questionBankId, ...additions],
      updatedAt: new Date().toISOString(),
    };
    setSession(updated);
    const ok = await saveTeachingItem(updated);
    if (ok) {
      const fetched = await fetchQuestionsByIds(
        updated.questionBankId.map((q) => q.id)
      );
      setQuestions(fetched);
      showXeenapsToast('success', `${additions.length} question(s) attached.`);
    } else {
      showXeenapsToast('error', 'Failed to update attached questions.');
    }
  };

  const handleRemoveQuestion = async (id: string) => {
    if (!session) return;
    const updated: TeachingItem = {
      ...session,
      questionBankId: session.questionBankId.filter((q) => q.id !== id),
      updatedAt: new Date().toISOString(),
    };
    setSession(updated);
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    const ok = await saveTeachingItem(updated);
    if (ok) {
      showXeenapsToast('info', 'Question detached from session.');
    }
  };

  const handleOpenQuestion = (q: QuestionItem) => {
    navigate(`/questions/${q.id}`, {
      state: {
        question: q,
        returnPath: `/teaching/${sessionId}/questions`,
        returnState: session ? { item: session } : undefined,
      },
    });
  };

  if (isLoading) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Attached Questions" onBack={handleBack} />
        <FormContentArea>
          <div className="py-12 flex items-center justify-center gap-2 text-primary">
            <ArrowPathIcon className="w-5 h-5 animate-spin" />
            <span className="text-xs font-semibold">Loading attached questions...</span>
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  if (!session) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Session Not Found" onBack={() => navigate('/teaching')} />
        <FormContentArea>
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-bold text-primary">
              The requested teaching session could not be found.
            </p>
            <button
              type="button"
              onClick={() => navigate('/teaching')}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold cursor-pointer"
            >
              Return to Teaching
            </button>
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  return (
    <FormPageContainer>
      <FormStickyHeader
        title="Attached Questions"
        subtitle={session.courseTitle || session.label}
        onBack={handleBack}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => setIsCbtOpen(true)}
                className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
              >
                Start Practice Simulation
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Attach Questions
            </button>
          </div>
        }
      />

      <FormContentArea>
        {session.questionBankId.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-bold text-primary">No Questions Attached</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Attach assessment or quiz items from Question Bank to use during this session.
            </p>
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors cursor-pointer"
            >
              Attach Questions
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {session.questionBankId.map((qRef, idx) => {
              const fullQuestion = questions.find((q) => q.id === qRef.id);
              return (
                <div
                  key={qRef.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-normal tabular-nums text-primary">
                        #{idx + 1}
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {fullQuestion?.customLabel || fullQuestion?.bloomLevel || qRef.label}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 line-clamp-2">
                      {fullQuestion?.questionText || qRef.questionText || 'Question text unavailable'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 w-full md:w-auto">
                    {fullQuestion && (
                      <button
                        type="button"
                        onClick={() => handleOpenQuestion(fullQuestion)}
                        className="flex-1 md:flex-none min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                      >
                        Open Detail
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRemoveQuestion(qRef.id)}
                      className="flex-1 md:flex-none min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </FormContentArea>

      <ResourcePicker
        isOpen={isPickerOpen}
        mode="questions"
        alreadyAttachedIds={session.questionBankId.map((q) => q.id)}
        onConfirmQuestions={(items) => void handleConfirmQuestions(items)}
        onClose={() => setIsPickerOpen(false)}
      />

      {isCbtOpen && questions.length > 0 && (
        <CbtFocusMode
          questions={questions}
          mode="practice_exam"
          title={session.courseTitle || session.label || 'Session Practice'}
          onExit={() => setIsCbtOpen(false)}
        />
      )}
    </FormPageContainer>
  );
};

export default AttachedQuestion;

import React, { useEffect, useMemo, useState } from 'react';
import { TracerTodo } from '@logic/types';
import {
  createSafeResearchId,
  deleteProjectTodo,
  saveProjectTodo,
} from '@logic/services/TracerService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { FormField } from '@ui/components/common/FormComponents';
import {
  buildHeatmapDays,
  formatShortDisplayDate,
  getLocalDateIso,
  getTodoStateLabel,
  getTodoVisualState,
  isSafeHttpUrl,
  normalizeResearchUrl,
  TodoVisualState,
} from '../utils/researchHelpers';

interface ResearchTodoTabProps {
  projectId: string;
  todos: TracerTodo[];
  isLoading: boolean;
  isDemoMode?: boolean;
  onTodosChange: (nextTodos: TracerTodo[]) => void;
}

type StatusFilter = 'all' | 'active' | 'done';

const addDaysToIso = (iso: string, deltaDays: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return getLocalDateIso(dt);
};

const createInitialWindowStart = (): string => {
  // Start 6 days before today so Today sits comfortably near the center of the 14-day window
  return addDaysToIso(getLocalDateIso(new Date()), -6);
};

const getSpanColorClasses = (
  state: TodoVisualState,
  isEndBoundary: boolean
): string => {
  switch (state) {
    case 'done':
      return isEndBoundary ? 'bg-emerald-600' : 'bg-emerald-300';
    case 'overdue':
      return isEndBoundary ? 'bg-rose-600' : 'bg-rose-300';
    case 'critical':
      return isEndBoundary ? 'bg-amber-500' : 'bg-amber-200';
    case 'active':
    default:
      return isEndBoundary ? 'bg-primary' : 'bg-sky-200';
  }
};

const getStateBadgeClasses = (state: TodoVisualState): string => {
  switch (state) {
    case 'done':
      return 'text-emerald-700';
    case 'overdue':
      return 'text-rose-600 font-semibold';
    case 'critical':
      return 'text-amber-700 font-semibold';
    case 'active':
    default:
      return 'text-slate-500';
  }
};

export const ResearchTodoTab: React.FC<ResearchTodoTabProps> = ({
  projectId,
  todos,
  isLoading,
  isDemoMode = false,
  onTodosChange,
}) => {
  const [windowStartIso, setWindowStartIso] = useState<string>(() =>
    createInitialWindowStart()
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [editingTodo, setEditingTodo] = useState<TracerTodo | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftDeadline, setDraftDeadline] = useState('');
  const [draftLinkLabel, setDraftLinkLabel] = useState('');
  const [draftLinkUrl, setDraftLinkUrl] = useState('');
  const [draftIsDone, setDraftIsDone] = useState(false);
  const [draftCompletedDate, setDraftCompletedDate] = useState('');
  const [draftCompletionRemarks, setDraftCompletionRemarks] = useState('');

  const heatmapDays = useMemo(
    () => buildHeatmapDays(windowStartIso, 14),
    [windowStartIso]
  );

  const rangeLabel = useMemo(() => {
    if (heatmapDays.length === 0) return '';
    const first = heatmapDays[0];
    const last = heatmapDays[heatmapDays.length - 1];
    return `${formatShortDisplayDate(first.iso)} – ${formatShortDisplayDate(last.iso)}`;
  }, [heatmapDays]);

  const filteredTodos = useMemo(() => {
    return todos
      .filter((t) => {
        if (statusFilter === 'active') return !t.isDone;
        if (statusFilter === 'done') return t.isDone;
        return true;
      })
      .sort((a, b) => {
        if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
        const dateA = a.deadline || a.startDate || '9999-12-31';
        const dateB = b.deadline || b.startDate || '9999-12-31';
        return dateA.localeCompare(dateB);
      });
  }, [todos, statusFilter]);

  const dailyWorkloadCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const day of heatmapDays) {
      counts[day.iso] = 0;
    }

    for (const todo of todos) {
      if (todo.isDone) continue;
      const start = (todo.startDate || todo.deadline || '').slice(0, 10);
      const end = (todo.deadline || todo.startDate || '').slice(0, 10);
      if (!start || !end) continue;
      const spanStart = start <= end ? start : end;
      const spanEnd = start <= end ? end : start;

      for (const day of heatmapDays) {
        if (day.iso >= spanStart && day.iso <= spanEnd) {
          counts[day.iso] = (counts[day.iso] || 0) + 1;
        }
      }
    }
    return counts;
  }, [todos, heatmapDays]);

  const countsSummary = useMemo(() => {
    const active = todos.filter((t) => !t.isDone).length;
    const done = todos.filter((t) => t.isDone).length;
    return { total: todos.length, active, done };
  }, [todos]);

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen]);

  const openCreateModal = (prefilledDate?: string) => {
    const today = prefilledDate || getLocalDateIso(new Date());
    setEditingTodo(null);
    setDraftTitle('');
    setDraftDescription('');
    setDraftStartDate(today);
    setDraftDeadline(addDaysToIso(today, 2));
    setDraftLinkLabel('');
    setDraftLinkUrl('');
    setDraftIsDone(false);
    setDraftCompletedDate('');
    setDraftCompletionRemarks('');
    setIsModalOpen(true);
  };

  const openEditModal = (todo: TracerTodo) => {
    setEditingTodo(todo);
    setDraftTitle(todo.title || '');
    setDraftDescription(todo.description || '');
    setDraftStartDate((todo.startDate || '').slice(0, 10));
    setDraftDeadline((todo.deadline || '').slice(0, 10));
    setDraftLinkLabel(todo.linkLabel || '');
    setDraftLinkUrl(todo.linkUrl || '');
    setDraftIsDone(Boolean(todo.isDone));
    setDraftCompletedDate((todo.completedDate || '').slice(0, 10));
    setDraftCompletionRemarks(todo.completionRemarks || '');
    setIsModalOpen(true);
  };

  const handleToggleTodoStatus = async (todo: TracerTodo) => {
    const nextDone = !todo.isDone;
    const updated: TracerTodo = {
      ...todo,
      isDone: nextDone,
      completedDate: nextDone ? getLocalDateIso(new Date()) : '',
      updatedAt: new Date().toISOString(),
    };
    const prev = todos;
    onTodosChange(todos.map((t) => (t.id === todo.id ? updated : t)));
    if (isDemoMode) {
      showXeenapsToast(
        'success',
        nextDone ? 'Demo task marked as done.' : 'Demo task reopened.'
      );
      return;
    }
    const ok = await saveProjectTodo(updated);
    if (!ok) {
      onTodosChange(prev);
      showXeenapsToast('error', 'Failed to update task status.');
    } else {
      showXeenapsToast('success', nextDone ? 'Task marked as done.' : 'Task reopened.');
    }
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || isSaving) return;

    const normalizedUrl = draftLinkUrl.trim() ? normalizeResearchUrl(draftLinkUrl) : '';
    if (normalizedUrl && !isSafeHttpUrl(normalizedUrl)) {
      showXeenapsToast('warning', 'Reference URL must start with https:// or http://');
      return;
    }

    const startVal = draftStartDate || draftDeadline || '';
    const deadlineVal = draftDeadline || draftStartDate || '';
    const nowIso = new Date().toISOString();

    const nextTodo: TracerTodo = {
      id: editingTodo?.id || createSafeResearchId(),
      projectId,
      title: draftTitle.trim(),
      description: draftDescription.trim(),
      startDate: startVal <= deadlineVal ? startVal : deadlineVal,
      deadline: startVal <= deadlineVal ? deadlineVal : startVal,
      linkLabel: draftLinkLabel.trim(),
      linkUrl: normalizedUrl,
      isDone: draftIsDone,
      completedDate: draftIsDone
        ? draftCompletedDate || getLocalDateIso(new Date())
        : '',
      completionRemarks: draftCompletionRemarks.trim(),
      createdAt: editingTodo?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    if (isDemoMode) {
      if (editingTodo) {
        onTodosChange(todos.map((t) => (t.id === nextTodo.id ? nextTodo : t)));
        showXeenapsToast('success', 'Demo task updated.');
      } else {
        onTodosChange([nextTodo, ...todos]);
        showXeenapsToast('success', 'Demo task added to agenda.');
      }
      setIsModalOpen(false);
      return;
    }

    setIsSaving(true);
    try {
      const ok = await saveProjectTodo(nextTodo);
      if (ok) {
        if (editingTodo) {
          onTodosChange(todos.map((t) => (t.id === nextTodo.id ? nextTodo : t)));
          showXeenapsToast('success', 'Task updated.');
        } else {
          onTodosChange([nextTodo, ...todos]);
          showXeenapsToast('success', 'Task added to agenda.');
        }
        setIsModalOpen(false);
      } else {
        showXeenapsToast('error', 'Failed to save task.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTask = async (todo: TracerTodo) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (isDemoMode) {
      onTodosChange(todos.filter((t) => t.id !== todo.id));
      setIsModalOpen(false);
      showXeenapsToast('success', 'Demo task deleted.');
      return;
    }

    const ok = await deleteProjectTodo(todo.id);
    if (ok) {
      onTodosChange(todos.filter((t) => t.id !== todo.id));
      setIsModalOpen(false);
      showXeenapsToast('success', 'Task deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete task.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div
        data-tour="research-todo-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
      >
        <div className="space-y-0.5">
          <h3 className="text-lg font-bold text-primary tracking-tight">
            14-Day Research Agenda
          </h3>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {rangeLabel} · {countsSummary.active} Active · {countsSummary.done} Done
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active' },
                { id: 'done', label: 'Done' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === opt.id
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setWindowStartIso((prev) => addDaysToIso(prev, -7))}
              className="min-h-10 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-primary text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setWindowStartIso(createInitialWindowStart())}
              className="min-h-10 px-2.5 py-1.5 rounded-lg hover:bg-white text-slate-700 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setWindowStartIso((prev) => addDaysToIso(prev, 7))}
              className="min-h-10 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-primary text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Next
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
          >
            Add Task
          </button>
        </div>
      </div>

      {/* 14-Day Heatmap Grid */}
      <div
        data-tour="research-todo-heatmap"
        className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden"
      >
        {isLoading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-xs font-bold text-primary border-r border-slate-200 w-56 md:w-64">
                    Task List
                  </th>
                  {heatmapDays.map((day) => (
                    <th
                      key={day.iso}
                      onClick={() => openCreateModal(day.iso)}
                      title={`Click to add task starting ${formatShortDisplayDate(day.iso)}`}
                      className={`px-1.5 py-2.5 text-center border-r last:border-r-0 border-slate-100 cursor-pointer transition-colors w-12 ${
                        day.isToday
                          ? 'bg-amber-50/90'
                          : day.isWeekend
                          ? 'bg-slate-100/60 hover:bg-slate-100'
                          : 'hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-xs font-medium text-slate-500">
                          {day.weekdayShort}
                        </span>
                        <span
                          className={`inline-flex items-center justify-center w-7 h-7 rounded-lg font-mono tabular-nums text-xs font-bold ${
                            day.isToday
                              ? 'bg-secondary text-primary'
                              : 'text-primary'
                          }`}
                        >
                          {day.dayNumber}
                        </span>
                        <span className="text-xs text-slate-400 whitespace-nowrap">
                          {day.monthYearLabel.split(' ')[0]}
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>

                {/* Daily Workload Intensity Strip */}
                <tr className="border-b border-slate-200 bg-white">
                  <td className="sticky left-0 z-10 bg-white px-4 py-2 text-xs font-semibold text-slate-600 border-r border-slate-200">
                    Daily Active Load
                  </td>
                  {heatmapDays.map((day) => {
                    const count = dailyWorkloadCounts[day.iso] || 0;
                    const loadClass =
                      count === 0
                        ? 'bg-slate-50 text-slate-400'
                        : count === 1
                        ? 'bg-sky-100 text-primary'
                        : count === 2
                        ? 'bg-sky-200 text-primary'
                        : 'bg-primary text-white';

                    return (
                      <td
                        key={`load-${day.iso}`}
                        className="p-1 text-center border-r last:border-r-0 border-slate-100"
                      >
                        <div
                          className={`rounded-md py-1 font-mono tabular-nums text-xs font-semibold ${loadClass}`}
                        >
                          {count}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredTodos.length === 0 ? (
                  <tr>
                    <td colSpan={15} className="py-12 px-4 text-center space-y-2.5">
                      <p className="text-sm font-bold text-primary">
                        {todos.length === 0
                          ? 'No research tasks scheduled yet'
                          : 'No tasks match the selected filter'}
                      </p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {todos.length === 0
                          ? 'Plan daily or weekly milestones across the 14-day agenda. Tasks stay independent of your manual milestone progress.'
                          : 'Switch to All to see every task in this project.'}
                      </p>
                      {todos.length === 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => openCreateModal()}
                            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold cursor-pointer"
                          >
                            Add First Task
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredTodos.map((todo) => {
                    const visualState = getTodoVisualState(todo);
                    const stateLabel = getTodoStateLabel(todo);
                    const startIso = (todo.startDate || todo.deadline || '').slice(0, 10);
                    const endIso = (todo.deadline || todo.startDate || '').slice(0, 10);
                    const spanStart = startIso <= endIso ? startIso : endIso;
                    const spanEnd = startIso <= endIso ? endIso : startIso;

                    const windowFirst = heatmapDays[0]?.iso || '';
                    const windowLast = heatmapDays[heatmapDays.length - 1]?.iso || '';
                    const isOutsideWindow =
                      Boolean(spanEnd && windowFirst && spanEnd < windowFirst) ||
                      Boolean(spanStart && windowLast && spanStart > windowLast);

                    return (
                      <tr
                        key={todo.id}
                        className="hover:bg-slate-50/70 transition-colors group"
                      >
                        <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 px-4 py-3 border-r border-slate-200 align-top">
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={todo.isDone}
                              onChange={() => void handleToggleTodoStatus(todo)}
                              aria-label={`Mark ${todo.title} as ${
                                todo.isDone ? 'active' : 'done'
                              }`}
                              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary accent-primary cursor-pointer shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(todo)}
                                className={`text-left text-xs font-semibold leading-snug hover:underline cursor-pointer break-words ${
                                  todo.isDone
                                    ? 'line-through text-slate-400'
                                    : 'text-primary'
                                }`}
                              >
                                {todo.title}
                              </button>

                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className={getStateBadgeClasses(visualState)}>
                                  {stateLabel}
                                </span>
                                {spanEnd && (
                                  <>
                                    <span aria-hidden="true" className="text-slate-300">
                                      ·
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-500">
                                      {formatShortDisplayDate(spanEnd)}
                                    </span>
                                  </>
                                )}
                                {isOutsideWindow && spanStart && (
                                  <>
                                    <span aria-hidden="true" className="text-slate-300">
                                      ·
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWindowStartIso(addDaysToIso(spanStart, -2))
                                      }
                                      className="text-primary hover:underline font-medium cursor-pointer"
                                    >
                                      Jump
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {heatmapDays.map((day) => {
                          const inSpan =
                            Boolean(spanStart && spanEnd) &&
                            day.iso >= spanStart &&
                            day.iso <= spanEnd;
                          const isEndBoundary = inSpan && day.iso === spanEnd;
                          const isStartBoundary = inSpan && day.iso === spanStart;

                          return (
                            <td
                              key={`${todo.id}-${day.iso}`}
                              onClick={() => openEditModal(todo)}
                              title={
                                inSpan
                                  ? `${todo.title} (${stateLabel})`
                                  : `Open ${todo.title}`
                              }
                              className={`p-1 border-r last:border-r-0 border-slate-100 cursor-pointer align-middle ${
                                day.isToday ? 'bg-amber-50/40' : ''
                              }`}
                            >
                              {inSpan ? (
                                <div
                                  className={`h-6 w-full transition-colors ${getSpanColorClasses(
                                    visualState,
                                    isEndBoundary
                                  )} ${isStartBoundary ? 'rounded-l-md' : ''} ${
                                    isEndBoundary ? 'rounded-r-md' : ''
                                  }`}
                                />
                              ) : (
                                <div className="h-6 w-full" />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Legend Bar */}
      <div
        data-tour="research-todo-legend"
        className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600"
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-primary inline-block" />
            <span>Active (Scheduled)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-amber-500 inline-block" />
            <span>Due Soon (3 Days or Less)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-rose-600 inline-block" />
            <span>Overdue</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" />
            <span>Done</span>
          </div>
        </div>
        <span className="text-xs text-slate-500">
          Click any date header to schedule a new task, or click any bar to edit.
        </span>
      </div>

      {/* Add / Edit Task Modal */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl xeenaps-modal-fit overflow-hidden flex flex-col"
          >
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-primary tracking-tight">
                {editingTodo ? 'Edit Research Task' : 'Add Research Task'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={handleSaveTask}
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
                <FormField label="Task Title" required>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="e.g. Submit IRB ethics amendment, Follow up supervisor"
                    disabled={isSaving}
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-medium text-slate-800 focus:outline-none focus:bg-white focus:border-primary"
                  />
                </FormField>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <FormField label="Start Date">
                    <input
                      type="date"
                      value={draftStartDate}
                      onChange={(e) => setDraftStartDate(e.target.value)}
                      disabled={isSaving}
                      className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono text-slate-800 focus:outline-none focus:bg-white focus:border-primary"
                    />
                  </FormField>

                  <FormField label="Deadline">
                    <input
                      type="date"
                      value={draftDeadline}
                      onChange={(e) => setDraftDeadline(e.target.value)}
                      disabled={isSaving}
                      className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono text-slate-800 focus:outline-none focus:bg-white focus:border-primary"
                    />
                  </FormField>
                </div>

                <FormField label="Description">
                  <textarea
                    rows={3}
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Outline sub-steps, deliverables, or context..."
                    disabled={isSaving}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-base text-slate-800 focus:outline-none focus:bg-white focus:border-primary resize-y"
                  />
                </FormField>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <FormField label="Reference Link Label (Optional)">
                    <input
                      type="text"
                      value={draftLinkLabel}
                      onChange={(e) => setDraftLinkLabel(e.target.value)}
                      placeholder="e.g. Draft Google Doc"
                      disabled={isSaving}
                      className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-base text-slate-800 focus:outline-none focus:bg-white focus:border-primary"
                    />
                  </FormField>

                  <FormField label="Reference URL (Optional)">
                    <input
                      type="text"
                      value={draftLinkUrl}
                      onChange={(e) => setDraftLinkUrl(e.target.value)}
                      placeholder="https://..."
                      disabled={isSaving}
                      className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono text-slate-800 focus:outline-none focus:bg-white focus:border-primary"
                    />
                  </FormField>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftIsDone}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDraftIsDone(checked);
                        if (checked && !draftCompletedDate) {
                          setDraftCompletedDate(getLocalDateIso(new Date()));
                        }
                      }}
                      disabled={isSaving}
                      className="w-4 h-4 rounded border-slate-300 text-primary accent-primary"
                    />
                    <span className="text-xs font-semibold text-primary">
                      Mark this task as completed
                    </span>
                  </label>

                  {draftIsDone && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50/70 border border-slate-200 rounded-xl p-3.5">
                      <FormField label="Completed Date">
                        <input
                          type="date"
                          value={draftCompletedDate}
                          onChange={(e) => setDraftCompletedDate(e.target.value)}
                          disabled={isSaving}
                          className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono text-slate-800 focus:outline-none focus:border-primary"
                        />
                      </FormField>

                      <FormField
                        label="Completion Remarks"
                        className="sm:col-span-2"
                      >
                        <textarea
                          rows={3}
                          value={draftCompletionRemarks}
                          onChange={(e) => setDraftCompletionRemarks(e.target.value)}
                          placeholder="Document key outcomes, verification notes, or follow-up decisions..."
                          disabled={isSaving}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary resize-y"
                        />
                      </FormField>
                    </div>
                  )}
                </div>
              </div>

              <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                {editingTodo ? (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleDeleteTask(editingTodo)}
                    className="min-h-11 px-4 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Delete Task
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setIsModalOpen(false)}
                    className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || !draftTitle.trim()}
                    className="min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? 'Saving...' : editingTodo ? 'Save Changes' : 'Save Task'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResearchTodoTab;

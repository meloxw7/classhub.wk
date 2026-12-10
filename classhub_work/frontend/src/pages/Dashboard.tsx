import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileWarning,
  GraduationCap,
  Inbox,
  Loader2,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Link } from 'react-router-dom';
import { useToast } from '../components/Toast';
import { EmptyState, Skeleton, SkeletonCard } from '../components/Feedback';
import { initials, subjectColor } from '../lib/colors';

function useCountUp(target: number, duration = 700) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const progress = Math.min((t - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return display;
}

function StatValue({ value }: { value: number }) {
  const display = useCountUp(value);
  return <>{display}</>;
}

function urgency(dueDate: string) {
  const diffH = (new Date(dueDate).getTime() - Date.now()) / 3600000;

  if (diffH < 24)
    return {
      label: 'MENOS DE 24H',
      chip: 'bg-red-600 text-white',
      bar: 'bg-red-600',
    };

  if (diffH < 48)
    return {
      label: 'MENOS DE 48H',
      chip: 'bg-orange-500 text-white',
      bar: 'bg-orange-500',
    };

  if (diffH <= 7 * 24)
    return {
      label: 'ESTA SEMANA',
      chip: 'bg-yellow-400 text-yellow-950',
      bar: 'bg-yellow-400',
    };

  return {
    label: 'COM CALMA',
    chip: 'bg-emerald-500 text-white',
    bar: 'bg-emerald-500',
  };
}

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const isStudent = user?.role === 'ALUNO';

  const [loading, setLoading] = useState(true);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);

  const [study, setStudy] = useState<Array<{id: string; name: string; total: number; completed: number}>>([]);

  useEffect(() => {
    if (!isStudent) return;
    let active = true;
    api.get('/progress').then(({ data }) => { if (active) setStudy(data); }).catch(() => {});
    return () => { active = false; };
  }, [isStudent]);

  useEffect(() => {
    let mounted = true;

    Promise.all([api.get('/assignments'), isStudent ? Promise.resolve({ data: [] }) : api.get('/events'), api.get('/subjects')])
      .then(([a, b, c]) => {
        if (!mounted) return;
        setAssignments(a.data);
        setEvents(b.data);
        setSubjects(c.data);
      })
      .catch(() => {
        toast.error('Não foi possível carregar o dashboard.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isStudent, toast]);

  const now = new Date();

  const pending = isStudent
    ? assignments.filter((a) => !a.submission_id && new Date(a.due_date) >= now)
    : assignments.filter((a) => new Date(a.due_date) >= now);

  const overdue = isStudent
    ? assignments.filter((a) => !a.submission_id && new Date(a.due_date) < now)
    : [];

  const completed = isStudent ? assignments.filter((a) => a.submission_id) : [];

  const receivedCount = assignments.reduce((sum, a) => sum + (a.submission_count ?? 0), 0);

  const pendingGradingCount = assignments.reduce((sum, a) => sum + (a.pending_grading ?? 0), 0);

  const provas = events.filter((e) => e.type === 'PROVA' && new Date(e.event_date) >= now);

  const upcoming = [...pending]
    .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
    .slice(0, 5);

  const nextUp = upcoming[0];

  function greeting() {
    const hour = now.getHours();
    if (hour < 12) return 'Bom dia';
    if (hour < 18) return 'Boa tarde';
    return 'Boa noite';
  }

  function countdown(dueDate: string) {
    const diffMs = new Date(dueDate).getTime() - now.getTime();
    const diffDays = Math.ceil(diffMs / 86400000);
    if (diffDays <= 0)
      return `hoje às ${new Date(dueDate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    if (diffDays === 1) return 'amanhã';
    return `em ${diffDays} dias`;
  }

  const fullDate = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const bySubject = subjects
    .map((s) => ({
      ...s,
      count: assignments.filter((a) => a.subject_id === s.id).length,
    }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);

  const statCards = isStudent
    ? [
        {
          label: 'Total de tarefas',
          value: assignments.length,
          icon: ClipboardCheck,
          bg: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
        },
        {
          label: 'Provas',
          value: provas.length,
          icon: GraduationCap,
          bg: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
        },
        {
          label: 'Atrasadas',
          value: overdue.length,
          icon: FileWarning,
          bg: overdue.length ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400' : 'bg-slate-50 text-slate-400 dark:bg-slate-800/60 dark:text-slate-500',
        },
        {
          label: 'Concluídas',
          value: completed.length,
          icon: CheckCircle2,
          bg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
        },
      ]
    : [
        {
          label: 'Total de tarefas',
          value: assignments.length,
          icon: ClipboardCheck,
          bg: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
        },
        {
          label: 'Provas',
          value: provas.length,
          icon: GraduationCap,
          bg: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
        },
        {
          label: 'Entregas recebidas',
          value: receivedCount,
          icon: Inbox,
          bg: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
        },
        {
          label: 'Pendentes de correção',
          value: pendingGradingCount,
          icon: FileWarning,
          bg: pendingGradingCount ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' : 'bg-slate-50 text-slate-400 dark:bg-slate-800/60 dark:text-slate-500',
        },
      ];

  if (isStudent) {
    const nextStudy = study.find((subject) => subject.completed > 0 && subject.completed < subject.total)
      ?? study.find((subject) => subject.completed < subject.total);
    const progress = nextStudy ? Math.round(nextStudy.completed / nextStudy.total * 100) : 0;
    const dueDate = nextUp ? new Date(nextUp.due_date) : null;
    const nextSubject = subjects.find((subject) => subject.id === nextUp?.subject_id);
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <section className="relative isolate overflow-hidden rounded-3xl bg-violet-950 px-6 py-7 text-white shadow-lg shadow-violet-950/10 sm:px-8 sm:py-9">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,_#6d28d9,_transparent_65%)]" />
          <div className="grid items-center gap-7 lg:grid-cols-[1fr_22rem]">
            <header>
              <p className="mb-3 flex items-center gap-2 text-sm capitalize text-violet-200">
                <CalendarDays size={16} aria-hidden="true" /> {fullDate}
              </p>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                {greeting()}, {user?.name?.split(' ')[0]}
              </h2>
              {!loading && <p className="mt-3 text-sm text-violet-100">
                {pending.length === 1 ? '1 tarefa com entrega pela frente' : `${pending.length} tarefas com entrega pela frente`}
                {overdue.length > 0 && <Link to="/trabalhos?situacao=Atrasado" className="ml-2 font-semibold underline underline-offset-4">
                  · {overdue.length} {overdue.length === 1 ? 'atrasada' : 'atrasadas'}
                </Link>}
              </p>}
            </header>
            <div className="rounded-2xl border border-white/20 bg-white/10 p-4 sm:p-5">
              <h3 className="text-sm font-semibold text-violet-100">Próxima entrega</h3>
              {loading ? <Skeleton className="mt-3 h-12" /> : nextUp && dueDate ? (
                <div className="mt-3 flex items-center gap-3">
                  <div aria-hidden="true" className="grid h-14 w-14 shrink-0 place-content-center rounded-xl bg-white text-center text-violet-950">
                    <span className="text-xl font-bold leading-none">{dueDate.getDate()}</span>
                    <span className="mt-1 text-[11px] font-semibold uppercase">{dueDate.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span>
                  </div>
                  <div className="min-w-0 grow">
                    <p className="break-words text-base font-semibold">{nextUp.title}</p>
                    <p className="mt-1 text-xs text-violet-200">{nextSubject?.name && `${nextSubject.name} · `}{dueDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                  <Link className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" to={'/trabalhos#trabalho-' + nextUp.id} aria-label="Abrir próxima entrega">
                    <ArrowRight size={18} />
                  </Link>
                </div>
              ) : <p className="mt-2 text-sm text-violet-100">Nenhuma entrega agendada.</p>}
            </div>
          </div>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
          <section className="card p-5 sm:p-6">
            <h3 className="flex items-center gap-3 text-lg font-bold">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"><BookOpen size={20} aria-hidden="true" /></span>
              Continuar estudando
            </h3>
            {loading ? <Skeleton className="mt-5 h-20" /> : nextStudy ? (
              <div className="mt-5 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/65">
                <p className="font-semibold">{nextStudy.name}</p>
                <div className="mb-2 mt-3 flex justify-between gap-3 text-sm">
                  <span className="muted">{nextStudy.completed} de {nextStudy.total} materiais concluídos</span>
                  <span className="font-semibold text-violet-700 dark:text-violet-300">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-violet-100 dark:bg-slate-700" role="progressbar" aria-label="Progresso dos materiais" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-violet-600" style={{ width: `${progress}%` }} />
                </div>
              </div>
            ) : <p className="muted mt-4 text-sm">Nenhum material pendente no momento.</p>}
            <Link className="btn-primary mt-5" to={nextStudy ? `/disciplinas/${nextStudy.id}` : '/materiais'}>
              {nextStudy ? 'Retomar disciplina' : 'Abrir materiais'} <ArrowRight size={16} />
            </Link>
          </section>

          <section className="card p-5 sm:p-6">
            <h3 className="text-lg font-bold">Minhas disciplinas</h3>
            {loading ? <Skeleton className="mt-4 h-12" /> : subjects.length ? (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {subjects.slice(0, 4).map((subject) => (
                  <li key={subject.id}>
                    <Link to={`/disciplinas/${subject.id}`} className="group flex items-center gap-3 rounded-lg px-1 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/65">
                      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet-100 text-xs font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">{initials(subject.name)}</span>
                      <span className="min-w-0 grow break-words text-sm font-semibold">{subject.name}</span>
                      <ChevronRight size={16} className="shrink-0 text-slate-400 group-hover:text-violet-500" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="muted mt-3 text-sm">Nenhuma disciplina disponível.</p>}
            <Link className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-violet-700 hover:underline dark:text-violet-300" to="/disciplinas">
              Ver todas <ArrowRight size={14} />
            </Link>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* HERO */}
      <div className="card relative overflow-hidden p-6 mb-6 bg-gradient-to-r from-violet-50 via-white to-white dark:from-violet-950/40 dark:via-[#14141a] dark:to-[#14141a]">
        <div className="absolute -top-16 -right-10 w-56 h-56 bg-violet-200/40 dark:bg-violet-800/20 rounded-full blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="eyebrow">{user?.role === 'PROFESSOR' ? 'Visão geral do professor' : 'Visão geral'}</p>
            <h2 className="section-title mt-1">
              {greeting()}, {user?.name?.split(' ')[0]}
            </h2>
            <p className="muted mt-1 capitalize">{fullDate}</p>
          </div>
          <div className="text-right">
            {nextUp ? (
              <>
                <p className="eyebrow mb-1">
                  {isStudent ? 'Próxima entrega' : 'Próximo prazo'}
                </p>
                <div className="inline-flex items-center gap-2 bg-white dark:bg-[#1b1b24] border border-slate-200 dark:border-slate-700 rounded-full pl-3 pr-4 py-2 shadow-sm">
                  <Clock size={15} className="text-violet-600 dark:text-violet-400" />
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    {nextUp.title}
                  </span>
                  <span className="text-xs font-bold text-violet-600 dark:text-violet-400 uppercase">
                    {countdown(nextUp.due_date)}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{nextUp.subject_name}</p>
              </>
            ) : (
              <div className="inline-flex items-center gap-2 bg-white dark:bg-[#1b1b24] border border-slate-200 dark:border-slate-700 rounded-full px-4 py-2 shadow-sm">
                <CheckCircle2 size={15} className="text-emerald-500" />
                <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  Nenhum prazo à frente
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4 CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
          : statCards.map((card) => (
              <div className="card p-5" key={card.label}>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {card.label}
                    </p>

                    <p
                      className={`text-3xl font-black mt-2 tabular-nums ${
                        card.label === 'Atrasadas' && overdue.length ? 'text-red-600' : ''
                      }`}
                    >
                      <StatValue value={card.value} />
                    </p>
                  </div>

                  <div className={`p-3 rounded-xl ${card.bg}`}>
                    <card.icon size={22} />
                  </div>
                </div>
              </div>
            ))}
      </div>

      {/* ALERTA ATRASADAS */}
      {!loading && isStudent && (
        <div className={`card p-5 mb-6 ${overdue.length ? 'border-red-300 bg-red-50' : ''}`}>
          {overdue.length ? (
            <>
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle size={20} className="text-red-600 shrink-0" />

                <p className="font-bold text-red-700">
                  {overdue.length} {overdue.length === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}
                </p>
              </div>

              <div className="space-y-2">
                {overdue.map((a) => (
                  <div
                    key={a.id}
                    className="flex justify-between items-center bg-white dark:bg-[#1b1b24] rounded-xl px-4 py-2.5 border border-red-100 dark:border-red-900/60"
                  >
                    <p className="font-semibold text-sm text-slate-800">
                      {a.title}
                      <span className="muted font-normal ml-2">{a.subject_name}</span>
                    </p>

                    <span className="text-xs font-bold text-red-600 shrink-0">
                      {new Date(a.due_date).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>

              <Link
                to="/trabalhos"
                className="inline-flex items-center gap-1 mt-3 text-sm font-semibold text-red-600 hover:text-red-700"
              >
                Resolver agora <ArrowRight size={14} />
              </Link>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <CheckCircle2 size={20} className="text-emerald-500 shrink-0" />

              <p className="font-semibold text-emerald-700">Você não possui tarefas atrasadas.</p>
            </div>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-5 gap-6">
        {/* PRÓXIMAS ENTREGAS */}
        <div className="lg:col-span-3 card p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-xl font-bold">Próximas entregas</h3>

              <p className="muted mt-1">As 5 mais próximas, com urgência.</p>
            </div>

            <Link className="btn-secondary" to="/trabalhos">
              Ver todas <ArrowRight size={16} />
            </Link>
          </div>

          <div className="space-y-3">
            {loading &&
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}

            {!loading &&
              upcoming.map((a) => {
                const u = urgency(a.due_date);

                return (
                  <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <div className="flex justify-between items-start gap-3">
                      <div className="min-w-0">
                        <p className="font-bold truncate">{a.title}</p>

                        <p className="muted mt-0.5 truncate">{a.subject_name}</p>

                        <p className="text-xs text-slate-400 mt-1">
                          Entrega: {new Date(a.due_date).toLocaleString('pt-BR')}
                        </p>
                      </div>

                      <span
                        className={`text-[10px] font-black px-2.5 py-1.5 rounded-full tracking-wide shrink-0 ${u.chip}`}
                      >
                        {u.label}
                      </span>
                    </div>
                  </div>
                );
              })}

            {!loading && !upcoming.length && (
              <EmptyState
                icon={Clock}
                title="Nenhuma entrega próxima"
                text="Você está em dia. Aproveite!"
              />
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* TAREFAS POR DISCIPLINA */}
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-4">
              <CalendarDays className="text-violet-600" size={19} />

              <h3 className="font-bold">Tarefas por disciplina</h3>
            </div>

            <div className="space-y-2">
              {loading &&
                Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}

              {!loading &&
                bySubject.map((s) => (
                  <div key={s.id} className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${subjectColor(s.name)}`}
                        >
                          {initials(s.name)}
                        </span>

                        <p className="font-semibold text-sm truncate">{s.name}</p>
                      </div>

                      <span className="text-sm font-black text-violet-600 shrink-0">
                        {s.count} {s.count === 1 ? 'tarefa' : 'tarefas'}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-violet-500 transition-all duration-500"
                        style={{ width: `${(s.count / Math.max(...bySubject.map((x) => x.count))) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}

              {!loading && !bySubject.length && (
                <p className="muted text-center py-4">Nenhuma tarefa ainda.</p>
              )}
            </div>
          </div>

          {/* PROVAS PRÓXIMAS */}
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-4">
              <GraduationCap className="text-violet-600" size={19} />

              <h3 className="font-bold">Próximas provas</h3>
            </div>

            <div className="space-y-2">
              {loading &&
                Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}

              {!loading &&
                provas.slice(0, 4).map((e) => (
                  <div
                    key={e.id}
                    className="flex justify-between items-center rounded-xl bg-violet-50 border border-violet-100 dark:bg-violet-950/40 dark:border-violet-900 px-4 py-3"
                  >
                    <div>
                      <p className="font-semibold text-sm">{e.title}</p>

                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {e.subject_name || 'Geral'}
                      </p>
                    </div>

                    <span className="text-xs font-bold text-violet-700 dark:text-violet-300 shrink-0">
                      {new Date(e.event_date).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                ))}

              {!loading && !provas.length && (
                <p className="muted text-center py-4">Nenhuma prova marcada.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-white dark:bg-[#14141a] dark:text-slate-200 shadow-lg rounded-full px-4 py-2 flex items-center gap-2 text-sm text-slate-600 z-50">
          <Loader2 size={15} className="animate-spin" />
          Carregando...
        </div>
      )}
    </div>
  );
}

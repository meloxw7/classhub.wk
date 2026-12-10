import { useAuth } from '../lib/auth';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Clock,
  Target,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';
import { EmptyState, SkeletonCard } from '../components/Feedback';

interface Quiz {
  id: string;
  title: string;
  description: string | null;
  subject_name: string;
  time_limit_minutes: number | null;
  max_attempts: number;
  passing_score: number;
  available_from: string | null;
  available_until: string | null;
  question_count: number;
  my_attempts: number;
  last_score: number | string | null;
  last_pending: boolean;
}

export default function QuizList() {
  const toast = useToast();
  const { user } = useAuth();
  const isProfessor = user?.role === 'PROFESSOR';
  let hasDraft = false;
  try { hasDraft = Boolean(isProfessor && user && localStorage.getItem('classhub_quiz_draft_' + user.id)); } catch {}
  const [loading, setLoading] = useState(true);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);

  useEffect(() => {
    let mounted = true;
    api.get('/quizzes')
      .then(({ data }) => {
        if (mounted) setQuizzes(data);
      })
      .catch(() => {
        if (mounted) toast.error('Não foi possível carregar os quizzes.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [toast]);

  const now = new Date();

  const availableQuizzes = quizzes.filter(q => {
    if (q.available_from && new Date(q.available_from) > now) return false;
    if (q.available_until && new Date(q.available_until) < now) return false;
    return true;
  });

  const upcomingQuizzes = quizzes.filter(q => q.available_from && new Date(q.available_from) > now);
  const expiredQuizzes = quizzes.filter(q => q.available_until && new Date(q.available_until) < now);

  function statusBadge(q: Quiz) {
    if (q.available_from && new Date(q.available_from) > now) {
      return { label: 'Agendado', class: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300' };
    }
    if (q.available_until && new Date(q.available_until) < now) {
      return { label: 'Encerrado', class: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' };
    }
    if (!isProfessor && Number(q.my_attempts) >= Number(q.max_attempts)) {
      return { label: 'Concluído', class: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' };
    }
    return { label: isProfessor ? 'Publicado' : 'Disponível', class: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300' };
  }

  function timeRemaining(q: Quiz) {
    if (!q.available_until) return null;
    const diffMs = new Date(q.available_until).getTime() - now.getTime();
    if (diffMs <= 0) return null;
    const days = Math.floor(diffMs / 86400000);
    const hours = Math.floor((diffMs % 86400000) / 3600000);
    if (days > 0) return `${days}d ${hours}h`;
    return `${hours}h`;
  }

  function renderSection(title: string, items: Quiz[]) {
    if (!items.length) return null;
    return (
      <section className="mb-8">
        <h3 className="mb-4 text-lg font-bold">{title}</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((quiz) => {
            const status = statusBadge(quiz);
            const remaining = Math.max(0, Number(quiz.max_attempts) - Number(quiz.my_attempts));
            return (
              <Link to={isProfessor ? `/quiz/${quiz.id}/results` : `/quiz/${quiz.id}`} key={quiz.id} className="card group flex flex-col gap-3 p-5 transition-colors hover:border-violet-400 dark:hover:border-violet-700">
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.class}`}>{status.label}</span>
                  {quiz.time_limit_minutes && <span className="muted flex items-center gap-1 text-xs"><Clock size={13} aria-hidden="true" /> {quiz.time_limit_minutes} min</span>}
                </div>
                <div>
                  <p className="muted text-xs">{quiz.subject_name}</p>
                  <h4 className="mt-1 break-words font-bold">{quiz.title}</h4>
                </div>
                <div className="muted flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span className="flex items-center gap-1"><BookOpen size={14} aria-hidden="true" /> {quiz.question_count} {Number(quiz.question_count) === 1 ? 'questão' : 'questões'}</span>
                  <span className="flex items-center gap-1"><Target size={14} aria-hidden="true" /> Nota mínima {Number(quiz.passing_score)}%</span>
                </div>
                {quiz.available_until && (
                  <p className="muted text-xs">
                    Prazo · <time dateTime={quiz.available_until}>
                      {new Date(quiz.available_until).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                    </time>
                  </p>
                )}
                {!isProfessor && (quiz.last_pending || quiz.last_score !== null) && (
                  <p className="text-xs font-semibold">
                    Último resultado · {quiz.last_pending ? 'Aguardando correção' : Number(quiz.last_score).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'}
                  </p>
                )}
                <div className="mt-auto flex min-h-9 items-end justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="muted text-xs">{isProfessor ? 'Ver resultados' : remaining === 1 ? '1 tentativa restante' : `${remaining} tentativas restantes`}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
                    {timeRemaining(quiz)} <ChevronRight size={16} aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Quizzes</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      </div>
    );
  }

  if (!quizzes.length && !hasDraft) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Quizzes</h2>
          {isProfessor && <Link to="/quiz/new/build" className="btn-primary"><Plus size={16} aria-hidden="true" /> Criar quiz</Link>}
        </div>
        <EmptyState
          icon={BookOpen}
          title="Nenhum quiz disponível"
          text={isProfessor ? "Crie um quiz para compartilhar com os alunos." : "Seus professores ainda não criaram quizzes para suas disciplinas."}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="section-title">Quizzes</h2>
        {isProfessor && <Link to="/quiz/new/build" className="btn-primary"><Plus size={16} aria-hidden="true" /> Criar quiz</Link>}
      </div>

      {hasDraft && (
        <section className="mb-8">
          <h3 className="mb-3 text-lg font-bold">Rascunhos</h3>
          <Link className="btn-secondary" to="/quiz/new/build">Continuar rascunho deste navegador</Link>
        </section>
      )}
      {renderSection(isProfessor ? 'Publicados' : 'Disponíveis agora', availableQuizzes)}
      {renderSection(isProfessor ? 'Agendados' : 'Próximos quizzes', upcomingQuizzes)}
      {renderSection('Encerrados', expiredQuizzes)}
    </div>
  );
}
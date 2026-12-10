import { useAuth } from '../lib/auth';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Clock,
  Target,
  ChevronRight,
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
}

export default function QuizList() {
  const toast = useToast();
  const isProfessor = useAuth().user?.role === 'PROFESSOR';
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
      return { label: 'Agendado', class: 'bg-yellow-500 text-white' };
    }
    if (q.available_until && new Date(q.available_until) < now) {
      return { label: 'Encerrado', class: 'bg-slate-400 text-white' };
    }
    if (q.my_attempts >= q.max_attempts) {
      return { label: 'Concluído', class: 'bg-emerald-500 text-white' };
    }
    return { label: 'Disponível', class: 'bg-violet-500 text-white' };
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
      <section className="mb-8" key={title}>
        <h3 className="text-lg font-bold mb-4">{title}</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map(q => (
            <Link to={isProfessor ? `/quiz/${q.id}/results` : `/quiz/${q.id}`} key={q.id} className="card p-5 group hover:border-violet-300 dark:hover:border-violet-700 transition">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className={`badge ${statusBadge(q).class}`}>{statusBadge(q).label}</span>
                {q.time_limit_minutes && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0">
                    <Clock size={12} /> {q.time_limit_minutes}min
                  </span>
                )}
              </div>
              <h4 className="font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-violet-600 dark:group-hover:text-violet-400 transition">{q.title}</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">{q.subject_name}</p>
              <p className="text-xs text-slate-400 mt-2">{q.question_count} questões</p>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {q.my_attempts}/{q.max_attempts} tentativas
                </span>
                {timeRemaining(q) && (
                  <span className="text-xs font-semibold text-violet-600 dark:text-violet-400">{timeRemaining(q)}</span>
                )}
              </div>
              <ChevronRight size={16} className="absolute bottom-4 right-4 text-slate-300 group-hover:text-violet-500 transition-opacity opacity-0 group-hover:opacity-100" />
            </Link>
          ))}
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

  if (!quizzes.length) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Quizzes</h2>
          {isProfessor && <Link to="/quiz/new/build" className="btn-primary">Criar quiz</Link>}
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
        {isProfessor ? <Link to="/quiz/new/build" className="btn-primary">Criar quiz</Link> : <div className="flex items-center gap-2 text-sm text-slate-500">
          <Target size={14} className="text-violet-600" />
          <span>Nota mínima: {quizzes[0]?.passing_score ?? 60}%</span>
        </div>}
      </div>

      {renderSection('Disponíveis agora', availableQuizzes)}
      {renderSection('Próximos quizzes', upcomingQuizzes)}
      {renderSection('Encerrados', expiredQuizzes)}
    </div>
  );
}
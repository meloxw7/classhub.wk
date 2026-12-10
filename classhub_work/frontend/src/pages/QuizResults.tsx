import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit2,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';
import { EmptyState, SkeletonCard } from '../components/Feedback';

interface QuizResult {
  id: string;
  quiz: {
    id: string;
    title: string;
    subject_name: string;
    time_limit_minutes: number | null;
    show_correct_after: boolean;
    passing_score: number;
    max_attempts?: number;
  };
  attempt: {
    id: string;
    score: number;
    passed: boolean;
    time_spent_seconds: number;
    started_at: string;
    finished_at: string;
  };
  stats: {
    totalAttempts: number;
    avgScore: number;
    passRate: number;
    avgTime: number;
  };
  attempts: Array<{
    id: string;
    score: number;
    passed: boolean;
    time_spent_seconds: number;
    started_at: string;
    student_name: string;
    finished_at?: string | null;
  }>;
  questions: Array<{
    id: string;
    question_text: string;
    question_type: string;
    points: number;
    explanation: string | null;
    correct_count: number;
    incorrect_count: number;
    pending_count: number;
    avg_points: number;
  }>;
}

export default function QuizResults() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<QuizResult | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'attempts' | 'questions'>('overview');

  useEffect(() => {
    let mounted = true;
    api.get(`/quizzes/${id}/results`).then(({ data }) => {
      if (mounted) setData(data);
    }).catch(() => {
      toast.error('Não foi possível carregar os resultados.');
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, [id, toast]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Resultados do Quiz</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      </div>
    );
  }

  if (!data) return (
    <EmptyState icon={Users} title="Resultados indisponíveis" text="Não foi possível carregar os resultados deste quiz." />
  );

  const { quiz, attempt, stats, attempts, questions } = data;
  const isProfessor = user?.role === 'PROFESSOR';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <button onClick={() => navigate('/quizzes')} className="btn-secondary mb-4">
            <ArrowLeft size={16} /> Voltar
          </button>
          <h1 className="section-title">{quiz.title}</h1>
          <p className="muted mt-1">{quiz.subject_name} • Nota mínima: {quiz.passing_score}%</p>
        </div>
        {isProfessor && (
          <div className="flex gap-3">
            <Link to={`/quiz/${id}/build`} className="btn-primary"><Edit2 size={16} /> Editar configurações</Link>
          </div>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Tentativas</p>
              <p className="text-3xl font-bold text-violet-600">{stats.totalAttempts}</p>
            </div>
            <Users size={28} className="text-violet-200 dark:text-violet-800" />
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Média de notas</p>
              <p className="text-3xl font-bold text-violet-600">{stats.avgScore.toFixed(1)}%</p>
            </div>
            <TrendingUp size={28} className="text-violet-200 dark:text-violet-800" />
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Taxa de aprovação</p>
              <p className="text-3xl font-bold text-emerald-600">{stats.passRate.toFixed(1)}%</p>
            </div>
            <CheckCircle2 size={28} className="text-emerald-200 dark:text-emerald-800" />
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Tempo médio</p>
              <p className="text-3xl font-bold text-violet-600">{Math.floor(stats.avgTime / 60)}min {Math.round(stats.avgTime % 60)}s</p>
            </div>
            <Clock size={28} className="text-violet-200 dark:text-violet-800" />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="card">
        <div className="border-b border-slate-200 dark:border-slate-800">
          <nav className="flex gap-1 px-6" aria-label="Tabs">
            <button onClick={() => setActiveTab('overview')} className={`px-4 py-3 text-sm font-medium border-b-2 transition ${activeTab === 'overview' ? 'border-violet-500 text-violet-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              Visão Geral
            </button>
            <button onClick={() => setActiveTab('attempts')} className={`px-4 py-3 text-sm font-medium border-b-2 transition ${activeTab === 'attempts' ? 'border-violet-500 text-violet-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              Tentativas ({attempts.length})
            </button>
            <button onClick={() => setActiveTab('questions')} className={`px-4 py-3 text-sm font-medium border-b-2 transition ${activeTab === 'questions' ? 'border-violet-500 text-violet-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              Análise por Questão ({questions.length})
            </button>
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {isProfessor && attempt && (
                <div className="card p-5">
                  <h3 className="font-bold mb-4 flex items-center gap-2"><Target size={20} /> Seu Desempenho</h3>
                  <div className="grid gap-4 sm:grid-cols-4">
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-center">
                      <p className="text-3xl font-bold text-emerald-600">{Number(attempt.score ?? 0).toFixed(1)}%</p>
                      <p className="text-xs text-slate-500">Sua nota</p>
                    </div>
                    <div className="p-4 rounded-xl bg-violet-50 dark:bg-violet-950/30 text-center">
                      <p className="text-3xl font-bold text-violet-600">{formatTime(attempt.time_spent_seconds || 0)}</p>
                      <p className="text-xs text-slate-500">Tempo gasto</p>
                    </div>
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-center">
                      <p className="text-3xl font-bold text-emerald-600">{attempt.passed ? 'Aprovado' : 'Reprovado'}</p>
                      <p className="text-xs text-slate-500">Status</p>
                    </div>
                    <div className="p-4 rounded-xl bg-violet-50 dark:bg-violet-950/30 text-center">
                      <p className="text-3xl font-bold text-violet-600">{formatDate(attempt.finished_at || '')}</p>
                      <p className="text-xs text-slate-500">Finalizado em</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="card p-5">
                <h3 className="font-bold mb-4 flex items-center gap-2"><Target size={20} /> Configurações do Quiz</h3>
                <div className="grid gap-4 sm:grid-cols-4 text-center">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <p className="text-2xl font-bold text-violet-600">{quiz.time_limit_minutes || 'Sem'}</p>
                    <p className="text-xs text-slate-500">Tempo limite</p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <p className="text-2xl font-bold text-violet-600">{quiz.max_attempts}</p>
                    <p className="text-xs text-slate-500">Tentativas máximas</p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <p className="text-2xl font-bold text-violet-600">{quiz.passing_score}%</p>
                    <p className="text-xs text-slate-500">Nota de corte</p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <p className="text-2xl font-bold text-violet-600">{quiz.show_correct_after ? 'Sim' : 'Não'}</p>
                    <p className="text-xs text-slate-500">Gabarito liberado</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'attempts' && isProfessor && (
            <div className="space-y-4">
              <h3 className="font-bold">Todas as Tentativas</h3>
              {attempts.length === 0 ? (
                <EmptyState icon={Users} title="Nenhuma tentativa" text="Nenhum aluno iniciou este quiz ainda." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left text-sm text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="pb-3 px-4">Aluno</th>
                        <th className="pb-3 px-4">Nota</th>
                        <th className="pb-3 px-4">Status</th>
                        <th className="pb-3 px-4">Tempo</th>
                        <th className="pb-3 px-4">Iniciado em</th>
                        <th className="pb-3 px-4">Finalizado em</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {attempts.map(a => (
                        <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 font-medium">{a.student_name}</td>
                          <td className="py-3 px-4 font-semibold text-violet-600">{Number(a.score ?? 0).toFixed(1)}%</td>
                          <td className="py-3 px-4">
                            <span className={`badge ${a.passed ? 'bg-emerald-500' : 'bg-red-500'}`}>
                              {a.passed ? 'Aprovado' : 'Reprovado'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                            {a.time_spent_seconds ? `${Math.floor(a.time_spent_seconds / 60)}min ${a.time_spent_seconds % 60}s` : '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{formatDate(a.started_at)}</td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{a.finished_at ? formatDate(a.finished_at) : 'Em andamento'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'questions' && (
            <div className="space-y-4">
              <h3 className="font-bold">Análise por Questão</h3>
              {questions.map((q, idx) => {
                const total = stats.totalAttempts;
                const blank = Math.max(0, total - q.correct_count - q.incorrect_count - q.pending_count);
                const correctPercent = total ? (q.correct_count / total) * 100 : 0;
                return (
                  <div key={q.id} className="card p-5">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <span className="badge bg-violet-500 mr-2">{idx + 1}</span>
                        <span className="font-medium">{q.question_text}</span>
                        <span className="ml-2 text-sm text-slate-500">({q.question_type} • {q.points} pts)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`badge ${correctPercent >= 70 ? 'bg-emerald-500' : correctPercent >= 40 ? 'bg-yellow-500' : 'bg-red-500'}`}>
                          {total ? correctPercent.toFixed(0) + '% de acerto' : 'Sem tentativas'}
                        </span>
                      </div>
                    </div>
                    <p className="muted mb-3 text-xs">Base do cálculo · {total} tentativas finalizadas</p>
                    <div className="grid gap-4 sm:grid-cols-5 mb-4">
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-center">
                        <p className="text-2xl font-bold text-emerald-600">{q.correct_count}</p>
                        <p className="text-xs text-slate-500">Corretas</p>
                      </div>
                      <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 text-center">
                        <p className="text-2xl font-bold text-red-600">{q.incorrect_count}</p>
                        <p className="text-xs text-slate-500">Incorretas</p>
                      </div>
                      <div className="p-3 rounded-xl bg-yellow-50 dark:bg-yellow-950/30 text-center">
                        <p className="text-2xl font-bold text-yellow-600">{q.pending_count}</p>
                        <p className="text-xs text-slate-500">Pendentes</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 text-center dark:bg-slate-800">
                        <p className="text-2xl font-bold">{blank}</p>
                        <p className="text-xs text-slate-500">Em branco</p>
                      </div>
                      <div className="p-3 rounded-xl bg-violet-50 dark:bg-violet-950/30 text-center">
                        <p className="text-2xl font-bold text-violet-600">{Number(q.avg_points ?? 0).toFixed(1)}</p>
                        <p className="text-xs text-slate-500">Pontos médios</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
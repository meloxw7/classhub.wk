import { useCallback, useEffect, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flag,
  Loader2,
  XCircle,
  HelpCircle,
  Zap,
  Shield,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';

interface Question {
  id: string;
  question_text: string;
  question_type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY';
  points: number;
  explanation: string | null;
  options?: Array<{ id: string; text: string; order_index: number }>;
}

interface QuizData {
  attempt?: { id: string; startedAt: string; deadlineAt: string | null };
  quiz: {
    id: string;
    title: string;
    timeLimitMinutes: number | null;
    description?: string;
    maxAttempts?: number;
    passingScore: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showCorrectAfter: boolean;
  };
  questions: Question[];
}

type Answer = { questionId: string; selectedOptionId?: string; textAnswer?: string };

export default function QuizPlayer() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [attemptCount, setAttemptCount] = useState(0);
  const [canResume, setCanResume] = useState(false);
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [saveStates, setSaveStates] = useState<Record<string, { answer: Answer; status: 'saving' | 'saved' | 'failed' }>>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [result, setResult] = useState<any>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const submitLock = useRef(false);
  const savedAnswers = useRef<Record<string, Answer>>({});
  const savingAnswers = useRef<Record<string, Promise<void>>>({});

  const currentQuestion = quiz?.questions[currentIndex];

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!quiz?.attempt || timeLeft === null || timeLeft <= 0) return;
    timerRef.current = setInterval(() => {
      const deadline = quiz.attempt?.deadlineAt;
      if (deadline) setTimeLeft(Math.max(0, Math.ceil((Date.parse(deadline) - Date.now()) / 1000)));
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [quiz, timeLeft]);

  useEffect(() => {
    async function loadQuiz() {
      if (!id) return;
      try {
        const { data } = await api.get(`/quizzes/${id}`);
        setAttemptCount(Array.isArray(data.myAttempts) ? data.myAttempts.length : 0);
        setCanResume(Array.isArray(data.myAttempts) && data.myAttempts.some((attempt: { finished_at: string | null }) => !attempt.finished_at));
        setQuiz({ quiz: {
          id: data.id, title: data.title, description: data.description,
          timeLimitMinutes: data.time_limit_minutes, maxAttempts: data.max_attempts,
          passingScore: Number(data.passing_score),
          shuffleQuestions: data.shuffle_questions, shuffleOptions: data.shuffle_options,
          showCorrectAfter: data.show_correct_after,
        }, questions: data.questions });
      } catch {
        toast.error('Não foi possível carregar o quiz.');
        navigate('/quizzes');
      } finally {
        setLoading(false);
      }
    }
    void loadQuiz();
  }, [id, navigate, toast]);

  async function startQuiz() {
    if (!id) return;
    setStarting(true);
    try {
      const { data } = await api.post(`/quizzes/${id}/start`, {});
      if (!data.resumed) setAttemptCount((count) => count + 1);
      setCanResume(true);
      const restored: Record<string, Answer> = Object.fromEntries(
        (data.answers ?? []).map((answer: Answer) => [answer.questionId, answer])
      );
      savedAnswers.current = restored;
      savingAnswers.current = {};
      setAnswers(restored);
      setSaveStates({});
      setQuiz(prev => prev ? { ...prev, attempt: data.attempt, questions: data.questions, quiz: { ...prev.quiz, ...data.quiz } } : null);
      setTimeLeft(data.attempt.deadlineAt
        ? Math.max(0, Math.ceil((Date.parse(data.attempt.deadlineAt) - Date.now()) / 1000))
        : null);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Não foi possível iniciar ou retomar o quiz.');
    } finally {
      setStarting(false);
    }
  }

  const saveAnswer = useCallback((attemptId: string, answer: Answer) => {
    const questionId = answer.questionId;
    const previous = savingAnswers.current[questionId] ?? Promise.resolve();
    setSaveStates((current) => ({ ...current, [questionId]: { answer, status: 'saving' } }));
    function mark(status: 'saved' | 'failed') {
      setSaveStates((current) => current[questionId]?.answer === answer
        ? { ...current, [questionId]: { answer, status } }
        : current);
    }
    const task = previous.catch(() => {}).then(async () => {
      if (savedAnswers.current[questionId] !== answer) {
        try {
          await api.post('/quizzes/attempts/' + attemptId + '/answer', answer);
          savedAnswers.current[questionId] = answer;
        } catch (error) {
          mark('failed');
          throw error;
        }
      }
      mark('saved');
    });
    savingAnswers.current[answer.questionId] = task;
    return task;
  }, []);

  function handleAnswer(questionId: string, answer: Answer) {
    setAnswers(prev => ({ ...prev, [questionId]: answer }));
    if (quiz?.attempt && answer.selectedOptionId) {
      void saveAnswer(quiz.attempt.id, answer).catch(() => {});
    }
  }

  function saveTextAnswer(questionId: string) {
    const answer = answers[questionId];
    if (quiz?.attempt && answer?.textAnswer?.trim()) {
      void saveAnswer(quiz.attempt.id, answer).catch(() => {});
    }
  }

  function toggleFlag(questionId: string) {
    setFlagged(prev => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }

  function goToQuestion(index: number) {
    if (index >= 0 && index < (quiz?.questions.length || 0)) {
      setCurrentIndex(index);
    }
  }

  const handleFinish = useCallback(async (auto = false) => {
    const attemptId = quiz?.attempt?.id;
    if (!attemptId || submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    if (timerRef.current) clearInterval(timerRef.current);

    try {
      if (auto) {
        await Promise.allSettled(Object.values(savingAnswers.current));
      } else {
        for (const answer of Object.values(answers)) {
          if (answer.selectedOptionId || answer.textAnswer?.trim()) await saveAnswer(attemptId, answer);
        }
      }
      const { data } = await api.post(`/quizzes/attempts/${attemptId}/finish`, {});
      setResult(data);
      setShowResult(true);
      setCanResume(false);
      if (data.pendingGradingCount > 0) {
        toast.info('Quiz entregue. Aguardando correção do professor.');
      } else if (data.passed) {
        toast.success(`Parabéns! Você passou com ${data.score.toFixed(1)}%`);
      } else {
        toast.error(`Você não atingiu a nota mínima. Sua nota: ${data.score.toFixed(1)}%`);
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao finalizar quiz.');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }, [answers, quiz?.attempt?.id, saveAnswer, toast]);

  useEffect(() => {
    if (timeLeft === 0 && quiz?.attempt && !showResult) void handleFinish(true);
  }, [handleFinish, timeLeft, quiz?.attempt, showResult]);

  function formatTime(seconds: number) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  function isAnswered(q: Question) {
    const ans = answers[q.id];
    if (!ans) return false;
    if (q.question_type === 'MULTIPLE_CHOICE' || q.question_type === 'TRUE_FALSE') {
      return !!ans.selectedOptionId;
    }
    return !!ans.textAnswer?.trim();
  }

  async function confirmFinish() {
    const blank = quiz?.questions.filter((question) => !isAnswered(question)).length ?? 0;
    if (blank > 0 && !(await confirm({
      title: 'Finalizar com questões em branco?',
      text: blank === 1 ? 'Você deixou 1 questão em branco.' : 'Você deixou ' + blank + ' questões em branco.',
      confirmLabel: 'Finalizar quiz',
    }))) return;
    await handleFinish();
  }

  function progressPercent() {
    if (!quiz) return 0;
    const answered = quiz.questions.filter(q => isAnswered(q)).length;
    return (answered / quiz.questions.length) * 100;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 size={32} className="animate-spin text-violet-600" />
      </div>
    );
  }

  if (!quiz) return null;
  const canRetry = attemptCount < (quiz.quiz.maxAttempts ?? 1);
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const currentSave = currentAnswer && saveStates[currentAnswer.questionId];
  const answerStatus = currentSave && currentSave.answer === currentAnswer
    ? currentSave.status
    : currentAnswer && savedAnswers.current[currentAnswer.questionId] === currentAnswer ? 'saved' : null;

  if (!showResult && !quiz.attempt) {
    return (
      <div className="card p-8 max-w-2xl mx-auto text-center">
        <h2 className="section-title mb-2">{quiz.quiz.title}</h2>
        <p className="muted mb-6">{quiz.quiz.description}</p>
        <div className="grid sm:grid-cols-3 gap-4 mb-6 text-center">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
            <p className="text-2xl font-bold text-violet-600">{quiz.questions.length}</p>
            <p className="text-xs text-slate-500">Questões</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
            <p className="text-2xl font-bold text-violet-600">{quiz.quiz.timeLimitMinutes || 'Sem'}</p>
            <p className="text-xs text-slate-500">Minutos</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
            <p className="text-2xl font-bold text-violet-600">{quiz.quiz.maxAttempts}</p>
            <p className="text-xs text-slate-500">Tentativas</p>
          </div>
        </div>
        <div className="space-y-3 text-sm text-slate-600 dark:text-slate-400">
          <p className="flex items-center justify-center gap-2"><Shield size={16} /> Respostas de múltipla escolha são corrigidas automaticamente.</p>
          <p className="flex items-center justify-center gap-2"><HelpCircle size={16} /> Questões dissertativas serão corrigidas pelo professor.</p>
          <p className="flex items-center justify-center gap-2"><Zap size={16} /> Nota mínima para aprovação: <strong>{quiz.quiz.passingScore}%</strong></p>
        </div>
        <button onClick={startQuiz} disabled={starting || (!canRetry && !canResume)} className="btn-primary w-full mt-6 py-3">
          {starting ? 'Iniciando...' : canResume ? 'Retomar quiz' : canRetry ? 'Iniciar quiz' : 'Tentativas esgotadas'}
        </button>
      </div>
    );
  }

  if (showResult) {
    const pending = result.pendingGradingCount > 0;
    return (
      <div className="card p-8 max-w-2xl mx-auto">
        <div className="text-center mb-8">
          <div className={`inline-flex items-center justify-center w-20 h-20 rounded-full mb-4 ${pending ? 'bg-amber-100 text-amber-700' : result.passed ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'}`}>
            {pending ? <HelpCircle size={32} /> : result.passed ? <CheckCircle2 size={32} /> : <XCircle size={32} />}
          </div>
          <h2 className="section-title">{pending ? 'Aguardando correção' : result.passed ? 'Aprovado!' : 'Reprovado'}</h2>
          <p className="text-3xl font-bold text-violet-600 mt-2">{pending ? 'Nota parcial · ' : ''}{result.score.toFixed(1)}%</p>
          <p className="muted mt-2">Nota mínima: {quiz.quiz.passingScore}%</p>
          <p className="muted">{quiz.quiz.showCorrectAfter ? 'Gabarito disponível abaixo' : 'Gabarito não disponível'}</p>
        </div>

        <div className="grid gap-4 mb-8">
          <div className="card p-4"><p className="text-sm text-slate-500">Tempo gasto</p><p className="text-2xl font-bold">{formatTime(result.timeSpent)}</p></div>
          <div className="card p-4"><p className="text-sm text-slate-500">Questões corretas</p><p className="text-2xl font-bold">{result.correctCount ?? '—'}</p></div>
          <div className="card p-4"><p className="text-sm text-slate-500">Pendentes de correção</p><p className="text-2xl font-bold">{result.pendingGradingCount}</p></div>
        </div>

        {result.questions && result.questions.length > 0 && (
          <div className="space-y-4">
            <h3 className="font-bold">Revisão das questões</h3>
            {result.questions.map((q: any, idx: number) => {
              const ans = q;
              const isCorrect = ans.is_correct === true;
              const isWrong = ans.is_correct === false;
              const isPending = ans.is_correct === null;
              return (
                <div key={q.id} className="card p-4">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <span className={`badge ${isCorrect ? 'bg-emerald-500' : isWrong ? 'bg-red-500' : isPending ? 'bg-yellow-500' : 'bg-slate-400'} text-white`}>
                      {isCorrect ? 'Correta' : isWrong ? 'Incorreta' : isPending ? 'Pendente' : 'Sem resposta'}
                    </span>
                    <span className="text-sm text-slate-500">{idx + 1}. {q.question_text}</span>
                  </div>
                  {q.options && (
                    <div className="space-y-2 ml-4">
                      {q.options.map((opt: any) => (
                        <div key={opt.id} className={`flex items-center gap-2 p-2 rounded-lg ${opt.is_correct ? 'bg-emerald-50 border-emerald-200' : opt.id === ans.selected_option_id ? 'bg-red-50 border-red-200' : 'bg-slate-50'} border`}>
                          <span className="w-5 h-5 rounded-full border flex items-center justify-center text-xs font-bold">
                            {opt.is_correct ? '✓' : opt.id === ans.selected_option_id ? '✗' : String.fromCharCode(97 + q.options.indexOf(opt))}
                          </span>
                          <span>{opt.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {q.explanation && <p className="mt-2 text-sm text-slate-600 dark:text-slate-400"><strong>Explicação:</strong> {q.explanation}</p>}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex gap-3 justify-center">
          <button onClick={() => navigate('/quizzes')} className="btn-secondary">Voltar aos Quizzes</button>
           {canRetry && (
            <button onClick={() => {
              setTimeLeft(null);
              setShowResult(false);
              setResult(null);
              setCurrentIndex(0);
              setAnswers({});
              setFlagged(new Set());
              savedAnswers.current = {};
              savingAnswers.current = {};
              setQuiz({ ...quiz, attempt: undefined });
            }} className="btn-primary">Tentar novamente</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header com timer e progresso */}
      <div className="card p-4 mb-4 sticky top-4 z-10 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h2 className="font-bold text-lg truncate max-w-[300px]">{quiz.quiz.title}</h2>
            <span className="badge bg-violet-500">{currentIndex + 1}/{quiz.questions.length}</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="w-48 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div className="h-full bg-violet-500 transition-all duration-300" style={{ width: `${progressPercent()}%` }} />
            </div>
            <span className="text-sm font-mono text-slate-600 dark:text-slate-400 w-24 text-right">
              {timeLeft !== null ? formatTime(timeLeft) : 'Sem limite'}
            </span>
            {timeLeft !== null && timeLeft <= 300 && timeLeft > 60 && (
              <AlertTriangle size={16} className="text-yellow-500 animate-pulse" />
            )}
            {timeLeft !== null && timeLeft <= 60 && (
              <AlertTriangle size={16} className="text-red-500 animate-pulse" />
            )}
          </div>
        </div>
      </div>

      {/* Questão atual */}
      <div className="card p-6 mb-4">
        {currentQuestion && (
          <>
            <div className="flex items-center justify-between mb-4">
              <span className="badge bg-slate-500 text-white">
                {currentQuestion.question_type === 'MULTIPLE_CHOICE' ? 'Múltipla Escolha' :
                 currentQuestion.question_type === 'TRUE_FALSE' ? 'Verdadeiro/Falso' :
                 currentQuestion.question_type === 'SHORT_ANSWER' ? 'Resposta Curta' : 'Dissertativa'}
              </span>
              <span className="text-sm text-slate-500">{currentQuestion.points} ponto{currentQuestion.points > 1 ? 's' : ''}</span>
            </div>
            <p className="text-lg font-medium mb-6">{currentIndex + 1}. {currentQuestion.question_text}</p>

            {currentQuestion.question_type === 'MULTIPLE_CHOICE' || currentQuestion.question_type === 'TRUE_FALSE' ? (
              <div className="space-y-3">
                {currentQuestion.options?.map((opt, optIdx) => (
                  <button
                    key={opt.id}
                    onClick={() => handleAnswer(currentQuestion!.id, { questionId: currentQuestion!.id, selectedOptionId: opt.id })}
                    className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                      answers[currentQuestion.id]?.selectedOptionId === opt.id
                        ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/50'
                        : 'border-slate-200 dark:border-slate-700 hover:border-violet-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-8 h-8 rounded-full border-2 flex items-center justify-center font-medium ${
                        answers[currentQuestion.id]?.selectedOptionId === opt.id
                          ? 'border-violet-500 bg-violet-100 text-violet-600'
                          : 'border-slate-300 dark:border-slate-600 text-slate-500'
                      }`}>
                        {String.fromCharCode(65 + optIdx)}
                      </span>
                      <span className="flex-1">{opt.text}</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : currentQuestion.question_type === 'SHORT_ANSWER' ? (
              <textarea
                value={answers[currentQuestion.id]?.textAnswer || ''}
                onChange={e => handleAnswer(currentQuestion.id, { questionId: currentQuestion.id, textAnswer: e.target.value })}
                onBlur={() => saveTextAnswer(currentQuestion.id)}
                className="w-full p-4 rounded-xl border-slate-200 dark:border-slate-700 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 min-h-[80px] resize-none"
                placeholder="Digite sua resposta aqui..."
                rows={3}
              />
            ) : (
              <textarea
                value={answers[currentQuestion.id]?.textAnswer || ''}
                onChange={e => handleAnswer(currentQuestion.id, { questionId: currentQuestion.id, textAnswer: e.target.value })}
                onBlur={() => saveTextAnswer(currentQuestion.id)}
                className="w-full p-4 rounded-xl border-slate-200 dark:border-slate-700 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 min-h-[150px] resize-none"
                placeholder="Desenvolva sua resposta aqui..."
                rows={6}
              />
            )}

            {currentAnswer && (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                <p role="status" className="muted">
                  {answerStatus === 'saved' ? 'Resposta salva'
                    : answerStatus === 'saving' ? 'Salvando resposta…'
                    : answerStatus === 'failed' ? 'Falha ao salvar a resposta'
                    : currentAnswer.textAnswer?.trim() ? 'A resposta será salva ao sair do campo' : ''}
                </p>
                {answerStatus === 'failed' && quiz.attempt && (
                  <button type="button" className="btn-secondary"
                    onClick={() => quiz.attempt && void saveAnswer(quiz.attempt.id, currentAnswer).catch(() => {})}>
                    Tentar salvar novamente
                  </button>
                )}
              </div>
            )}
            {currentQuestion.explanation && !showResult && (
              <div className="mt-4 p-3 rounded-lg bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800">
                <p className="text-sm text-violet-700 dark:text-violet-300"><strong>Dica:</strong> {currentQuestion.explanation}</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Navegação */}
      <div className="card p-4 sticky bottom-0 z-10">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => goToQuestion(currentIndex - 1)}
              disabled={currentIndex === 0}
              className="btn-secondary"
            >
              <ArrowLeft size={16} /> Anterior
            </button>
            <button
              onClick={() => goToQuestion(currentIndex + 1)}
              disabled={currentIndex >= (quiz?.questions.length || 1) - 1}
              className="btn-secondary"
            >
              Próxima <ArrowRight size={16} />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => toggleFlag(currentQuestion?.id || '')}
              className={`btn-secondary ${flagged.has(currentQuestion?.id || '') ? 'bg-yellow-100 text-yellow-700 border-yellow-300' : ''}`}
            >
              <Flag size={16} className="mr-1" /> {flagged.has(currentQuestion?.id || '') ? 'Desmarcar' : 'Marcar'}
            </button>
            {currentIndex >= (quiz?.questions.length || 1) - 1 && !showResult && !submitting && (
              <button onClick={confirmFinish} disabled={submitting} className="btn-primary">
                {submitting ? 'Finalizando...' : 'Finalizar Quiz'}
              </button>
            )}
          </div>
        </div>

        {/* Mini navegação de questões */}
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-500 mb-2">Navegação rápida</p>
          <div className="flex flex-wrap gap-1">
            {quiz?.questions.map((q, idx) => (
              <button
                key={q.id}
                onClick={() => goToQuestion(idx)}
                className={`w-8 h-8 rounded-lg text-xs font-medium transition-all ${
                  idx === currentIndex
                    ? 'bg-violet-500 text-white'
                    : isAnswered(q)
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                    : flagged.has(q.id)
                    ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
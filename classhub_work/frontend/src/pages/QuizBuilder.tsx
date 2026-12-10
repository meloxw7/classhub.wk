import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Loader2,
  Plus,
  Save,
  Shield,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';
import { QuizQuestionBuilder } from '../components/QuizQuestionBuilder';

export interface Question {
  id?: string;
  question_text: string;
  question_type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY';
  points: number;
  explanation: string;
  options: Array<{ id?: string; text: string; isCorrect: boolean }>;
  order_index: number;
}

interface QuizForm {
  subjectId: string;
  title: string;
  description: string;
  timeLimitMinutes: number | null;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showCorrectAfter: boolean;
  passingScore: number;
  availableFrom: string;
  availableUntil: string;
  questions: Question[];
}

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function QuizBuilder() {
  const { id } = useParams<{ id: string }>();
  const isEditing = !!id && id !== 'new';
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const draftKey = user?.id ? 'classhub_quiz_draft_' + user.id : null;
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);

  const [form, setForm] = useState<QuizForm>({
    subjectId: '',
    title: '',
    description: '',
    timeLimitMinutes: null,
    maxAttempts: 1,
    shuffleQuestions: true,
    shuffleOptions: true,
    showCorrectAfter: true,
    passingScore: 60,
    availableFrom: '',
    availableUntil: '',
    questions: [],
  });

  useEffect(() => {
    api.get('/subjects').then(({ data }) => setSubjects(data.filter((s: any) => s.professor_id === user?.id)));
    if (isEditing) {
      api.get(`/quizzes/${id}`).then(({ data }) => {
        const formattedQuestions = data.questions.map((q: any, idx: number) => ({
          id: q.id,
          question_text: q.question_text,
          question_type: q.question_type,
          points: Number(q.points),
          explanation: q.explanation || '',
          options: q.options?.map((o: any) => ({ id: o.id, text: o.text, isCorrect: o.is_correct })) || [],
          order_index: idx,
        }));
        setForm(prev => ({ ...prev, ...data,
          subjectId: data.subject_id, timeLimitMinutes: data.time_limit_minutes, maxAttempts: data.max_attempts,
          shuffleQuestions: data.shuffle_questions, shuffleOptions: data.shuffle_options,
          showCorrectAfter: data.show_correct_after, passingScore: Number(data.passing_score), questions: formattedQuestions, availableFrom: data.available_from ? localDateTime(data.available_from) : '', availableUntil: data.available_until ? localDateTime(data.available_until) : '' }));
        setLoading(false);
      }).catch(() => {
        toast.error('Não foi possível carregar o quiz.');
        navigate('/quizzes', { replace: true });
      });
    } else {
      if (draftKey) {
        try {
          const saved = localStorage.getItem(draftKey);
          if (saved) setForm(JSON.parse(saved));
        } catch {
          toast.error('Não foi possível abrir o rascunho.');
        }
      }
      setLoading(false);
    }
  }, [id, user?.id, isEditing, draftKey, navigate, toast]);

  function updateForm(field: string, value: any) {
    setForm(prev => ({ ...prev, [field]: value }));
  }

  function addQuestion() {
    const newQuestion: Question = {
      question_text: '',
      question_type: 'MULTIPLE_CHOICE',
      points: 1,
      explanation: '',
      options: [
        { text: '', isCorrect: true },
        { text: '', isCorrect: false },
      ],
      order_index: form.questions.length,
    };
    setForm(prev => ({ ...prev, questions: [...prev.questions, newQuestion] }));
  }

  function removeQuestion(index: number) {
    if (form.questions.length <= 1) {
      toast.error('O quiz deve ter pelo menos uma questão.');
      return;
    }
    setForm(prev => ({
      ...prev,
      questions: prev.questions.filter((_, i) => i !== index).map((q, i) => ({ ...q, order_index: i })),
    }));
  }

  function updateQuestion(index: number, field: string, value: any) {
    setForm(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => i === index ? { ...q, [field]: value } : q),
    }));
  }

  function updateOption(qIndex: number, oIndex: number, field: string, value: any) {
    setForm(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIndex) return q;
        return {
          ...q,
          options: q.options.map((opt, oi) => oi === oIndex ? { ...opt, [field]: value } : opt),
        };
      }),
    }));
  }

  function addOption(qIndex: number) {
    setForm(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIndex) return q;
        return { ...q, options: [...q.options, { text: '', isCorrect: false }] };
      }),
    }));
  }

  function removeOption(qIndex: number, oIndex: number) {
    setForm(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIndex) return q;
        if (q.options.length <= 2) return q;
        return { ...q, options: q.options.filter((_, oi) => oi !== oIndex) };
      }),
    }));
  }

  function validateForm(): string[] {
    const errors: string[] = [];
    if (!form.subjectId) errors.push('Selecione uma disciplina.');
    if (!form.title.trim()) errors.push('Título é obrigatório.');
    if (form.questions.length === 0) errors.push('Adicione pelo menos uma questão.');
    form.questions.forEach((q, i) => {
      if (!q.question_text.trim()) errors.push(`Questão ${i + 1}: texto obrigatório.`);
      if (q.question_type === 'MULTIPLE_CHOICE' || q.question_type === 'TRUE_FALSE') {
        if (q.options.length < 2) errors.push(`Questão ${i + 1}: pelo menos 2 opções.`);
        if (!q.options.some(o => o.isCorrect)) errors.push(`Questão ${i + 1}: marque a opção correta.`);
        if (q.options.filter(o => o.isCorrect).length > 1 && q.question_type !== 'MULTIPLE_CHOICE') {
          errors.push(`Questão ${i + 1}: apenas uma opção correta para Verdadeiro/Falso.`);
        }
        q.options.forEach((o, oi) => {
          if (!o.text.trim()) errors.push(`Questão ${i + 1}, opção ${oi + 1}: texto obrigatório.`);
        });
      }
    });
    return errors;
  }

  function saveDraft() {
    if (!draftKey) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(form));
      toast.success('Rascunho salvo neste navegador.');
    } catch {
      toast.error('Não foi possível salvar o rascunho.');
    }
  }

  async function handleSave() {
    const errors = validateForm();
    if (errors.length > 0) {
      toast.error(errors.join('; '));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        availableFrom: form.availableFrom ? new Date(form.availableFrom).toISOString() : null,
        availableUntil: form.availableUntil ? new Date(form.availableUntil).toISOString() : null,
        questions: form.questions.map(({ question_text, question_type, points, explanation, options }) => ({
          text: question_text.trim(), type: question_type, points, explanation, options,
        })),
      };
      if (isEditing) {
        await api.patch(`/quizzes/${id}`, payload);
        toast.success('Quiz atualizado com sucesso!');
      } else {
        const { data } = await api.post('/quizzes', payload);
        if (draftKey) {
          try { localStorage.removeItem(draftKey); } catch {}
        }
        toast.success('Quiz criado com sucesso!');
        navigate(`/quiz/${data.id}/results`);
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao salvar quiz.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 size={32} className="animate-spin text-violet-600" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <button onClick={() => navigate('/quizzes')} className="btn-secondary mb-4">
            <ArrowLeft size={16} /> Voltar
          </button>
          <h1 className="section-title">{isEditing ? 'Editar Quiz' : 'Novo Quiz'}</h1>
          <p className="muted mt-1">Configure todas as questões e opções do seu quiz.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {!isEditing && (
            <button type="button" className="btn-secondary" disabled={saving} onClick={saveDraft}>Salvar rascunho</button>
          )}
          <button onClick={() => isEditing ? void handleSave() : setPreview(true)} disabled={saving} className="btn-primary">
            <Save size={16} className="mr-1" /> {saving ? 'Salvando...' : isEditing ? 'Salvar ajustes' : 'Revisar publicação'}
          </button>
        </div>
      </div>

      {preview && (
        <section className="card mb-6 space-y-4 p-6" aria-labelledby="quiz-preview-title">
          <h2 id="quiz-preview-title" className="text-lg font-bold">Prévia do aluno</h2>
          <h3 className="text-xl font-bold">{form.title || 'Quiz sem título'}</h3>
          <p className="text-sm">Nota mínima de {form.passingScore}% · {form.maxAttempts} tentativa(s)</p>
          {form.timeLimitMinutes && <p className="text-sm">Tempo limite de {form.timeLimitMinutes} minutos</p>}
          {validateForm().length > 0 && (
            <ul className="list-disc space-y-1 rounded-xl bg-red-50 py-3 pl-7 pr-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
              {validateForm().map((error, index) => <li key={index}>{error}</li>)}
            </ul>
          )}
          {form.questions.map((question, index) => (
            <div key={index} className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h4 className="font-semibold">{index + 1}. {question.question_text || 'Questão sem enunciado'}</h4>
              {question.question_type === 'MULTIPLE_CHOICE' || question.question_type === 'TRUE_FALSE' ? (
                <ul className="list-disc pl-5">
                  {question.options.map((option, position) => <li key={position}>{option.text || 'Opção sem texto'}</li>)}
                </ul>
              ) : <p className="muted">{question.question_type === 'ESSAY' ? 'Resposta discursiva' : 'Resposta curta'}</p>}
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-secondary" disabled={saving} onClick={() => setPreview(false)}>Voltar à edição</button>
            <button type="button" className="btn-primary" disabled={saving || validateForm().length > 0} onClick={handleSave}>
              {saving ? 'Publicando…' : 'Publicar quiz'}
            </button>
          </div>
        </section>
      )}
      {/* Configurações Gerais */}
      <div className="card p-6 mb-6">
        <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><Shield size={20} /> Configurações Gerais</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">Disciplina *</label>
            <select disabled={isEditing} value={form.subjectId} onChange={e => updateForm('subjectId', e.target.value)} className="input mt-1">
              <option value="">Selecione...</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">Título *</label>
            <input value={form.title} onChange={e => updateForm('title', e.target.value)} placeholder="Ex: Quiz de Revisão - Módulo 1" className="input mt-1" maxLength={200} />
          </div>
          <div>
            <label className="label">Nota mínima para aprovação (%) *</label>
            <input type="number" value={form.passingScore} onChange={e => updateForm('passingScore', Number(e.target.value))} min={0} max={100} className="input mt-1" />
          </div>
          <div>
            <label className="label">Tempo limite (minutos)</label>
            <input type="number" value={form.timeLimitMinutes || ''} onChange={e => updateForm('timeLimitMinutes', e.target.value ? Number(e.target.value) : null)} min={1} max={300} className="input mt-1" placeholder="Opcional" />
          </div>
          <div>
            <label className="label">Máximo de tentativas</label>
            <input type="number" value={form.maxAttempts} onChange={e => updateForm('maxAttempts', Number(e.target.value))} min={1} max={10} className="input mt-1" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Disponível a partir de</label>
            <input type="datetime-local" value={form.availableFrom} onChange={e => updateForm('availableFrom', e.target.value)} className="input mt-1" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Disponível até</label>
            <input type="datetime-local" value={form.availableUntil} onChange={e => updateForm('availableUntil', e.target.value)} className="input mt-1" />
          </div>
          <div className="sm:col-span-4 space-y-3">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.shuffleQuestions} onChange={e => updateForm('shuffleQuestions', e.target.checked)} className="checkbox" /> Embaralhar ordem das questões</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.shuffleOptions} onChange={e => updateForm('shuffleOptions', e.target.checked)} className="checkbox" /> Embaralhar ordem das opções</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.showCorrectAfter} onChange={e => updateForm('showCorrectAfter', e.target.checked)} className="checkbox" /> Mostrar gabarito após finalizar</label>
          </div>
        </div>
      </div>

      {!isEditing && (
      <div className="card p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-lg flex items-center gap-2"><BookOpen size={20} /> Questões ({form.questions.length})</h3>
          <button onClick={addQuestion} className="btn-primary"><Plus size={16} /> Adicionar Questão</button>
        </div>

        {form.questions.length === 0 ? (
          <div className="text-center py-12">
            <BookOpen size={48} className="mx-auto text-slate-300" />
            <p className="muted mt-2">Nenhuma questão adicionada ainda.</p>
            <button onClick={addQuestion} className="btn-primary mt-4"><Plus size={16} /> Adicionar primeira questão</button>
          </div>
        ) : (
          <div className="space-y-4">
            {form.questions.map((q, qIdx) => (
              <QuizQuestionBuilder
                key={q.id || qIdx}
                question={q}
                qIdx={qIdx}
                form={form}
                updateQuestion={updateQuestion}
                updateOption={updateOption}
                addOption={addOption}
                removeOption={removeOption}
                removeQuestion={removeQuestion}
              />
            ))}
          </div>
        )}

        {/* Preview / Validação */}
        <div className="card p-6 mt-6">
          <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><Zap size={20} /> Resumo e Validação</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
              <p className="text-3xl font-bold text-violet-600">{form.questions.length}</p>
              <p className="text-xs text-slate-500">Total de questões</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
              <p className="text-3xl font-bold text-violet-600">{form.questions.reduce((sum, q) => sum + q.points, 0).toFixed(1)}</p>
              <p className="text-xs text-slate-500">Total de pontos</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
              <p className="text-3xl font-bold text-violet-600">{form.timeLimitMinutes || 'Sem'}</p>
              <p className="text-xs text-slate-500">Tempo limite (min)</p>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
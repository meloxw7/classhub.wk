import { Trash2, X, Plus } from 'lucide-react';
import type { Question } from '../pages/QuizBuilder';

interface Props {
  question: Question;
  qIdx: number;
  form: { shuffleQuestions: boolean; shuffleOptions: boolean };
  updateQuestion: (index: number, field: string, value: any) => void;
  updateOption: (qIndex: number, oIndex: number, field: string, value: any) => void;
  addOption: (qIndex: number) => void;
  removeOption: (qIndex: number, oIndex: number) => void;
  removeQuestion: (index: number) => void;
}

export function QuizQuestionBuilder({
  question,
  qIdx,
  form,
  updateQuestion,
  updateOption,
  addOption,
  removeOption,
  removeQuestion,
}: Props) {
  const isMultipleChoice = question.question_type === 'MULTIPLE_CHOICE' || question.question_type === 'TRUE_FALSE';

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 relative group">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="badge bg-violet-500">{qIdx + 1}</span>
            <select
              value={question.question_type}
              onChange={e => updateQuestion(qIdx, 'question_type', e.target.value)}
              className="input py-1 px-2 text-sm w-auto"
            >
              <option value="MULTIPLE_CHOICE">Múltipla Escolha</option>
              <option value="TRUE_FALSE">Verdadeiro/Falso</option>
              <option value="SHORT_ANSWER">Resposta Curta</option>
              <option value="ESSAY">Dissertativa</option>
            </select>
            <input
              type="number"
              value={question.points}
              onChange={e => updateQuestion(qIdx, 'points', Number(e.target.value))}
              min={0.1}
              step={0.1}
              className="input w-20 text-center text-sm"
            />
            <span className="text-xs text-slate-500">pts</span>
          </div>
          <button
            onClick={() => removeQuestion(qIdx)}
            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 opacity-0 group-hover:opacity-100 transition"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="mb-3">
        <label className="label">Texto da Questão *</label>
        <textarea
          value={question.question_text}
          onChange={e => updateQuestion(qIdx, 'question_text', e.target.value)}
          placeholder="Digite o enunciado da questão..."
          className="input min-h-[80px] resize-none"
          rows={2}
        />
      </div>

      <div className="mb-3">
        <label className="label">Explicação (mostrada após a resposta)</label>
        <textarea
          value={question.explanation}
          onChange={e => updateQuestion(qIdx, 'explanation', e.target.value)}
          placeholder="Explique por que esta é a resposta correta..."
          className="input min-h-[60px] resize-none"
          rows={1}
        />
      </div>

      {isMultipleChoice && (
        <div className="space-y-2 mb-3">
          <label className="label">Opções de Resposta</label>
          <div className="space-y-2">
            {question.options.map((opt, oIdx) => (
              <div key={opt.id || oIdx} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`correct-${qIdx}`}
                  checked={opt.isCorrect}
                  onChange={() => updateOption(qIdx, oIdx, 'isCorrect', true)}
                  className="radio"
                />
                <input
                  type="text"
                  value={opt.text}
                  onChange={e => updateOption(qIdx, oIdx, 'text', e.target.value)}
                  placeholder={`Opção ${String.fromCharCode(65 + oIdx)}`}
                  className="input flex-1"
                />
                {question.options.length > 2 && (
                  <button
                    onClick={() => removeOption(qIdx, oIdx)}
                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
            {question.options.length < 6 && (
              <button onClick={() => addOption(qIdx)} className="btn-secondary text-sm">
                <Plus size={14} /> Adicionar Opção
              </button>
            )}
          </div>
        </div>
      )}

      {!isMultipleChoice && (
        <div className="p-4 rounded-lg bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800">
          <p className="text-sm text-violet-700 dark:text-violet-300">
            <strong>Tipo de resposta aberta:</strong> Esta questão será corrigida manualmente pelo professor.
            O aluno verá um campo de texto para digitar a resposta.
          </p>
        </div>
      )}

      <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <input type="checkbox" checked={form.shuffleQuestions} onChange={e => updateQuestion(qIdx, 'shuffleQuestions', e.target.checked)} className="checkbox" />
          Embaralhar esta questão
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 ml-4">
          <input type="checkbox" checked={form.shuffleOptions} onChange={e => updateQuestion(qIdx, 'shuffleOptions', e.target.checked)} className="checkbox" />
          Embaralhar opções
        </label>
      </div>
    </div>
  );
}
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import QuizPlayer from './QuizPlayer';

const { get, post, toast } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('../lib/api', () => ({ api: { get, post } }));
vi.mock('../components/Toast', () => ({ useToast: () => toast }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('abre um quiz publicado, envia a resposta e mostra a nota ao finalizar', async () => {
  const question = {
    id: 'question-id', question_text: 'O que é React?', question_type: 'MULTIPLE_CHOICE',
    points: 1, options: [{ id: 'option-1', text: 'Uma biblioteca JavaScript', order_index: 0 }],
  };
  get.mockResolvedValue({ data: {
    id: 'quiz-id', title: 'Quiz de React', max_attempts: 1, passing_score: 60, questions: [question],
  } });
  post.mockImplementation(async (url: string) => {
    if (url.endsWith('/start')) return { data: {
      attempt: { id: 'attempt-id', startedAt: new Date().toISOString() },
      quiz: { id: 'quiz-id', title: 'Quiz de React' }, questions: [question],
    } };
    if (url.endsWith('/finish')) return { data: { score: 100, passed: true, timeSpent: 12 } };
    return { data: undefined };
  });

  render(
    <MemoryRouter initialEntries={['/quiz/quiz-id']}>
      <Routes><Route path="/quiz/:id" element={<QuizPlayer />} /></Routes>
    </MemoryRouter>
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Iniciar Quiz' }));
  fireEvent.click(await screen.findByRole('button', { name: /Uma biblioteca JavaScript/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Finalizar Quiz' }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('100.0%')));
  expect(post.mock.calls).toEqual([
    ['/quizzes/quiz-id/start', {}],
    ['/quizzes/attempts/attempt-id/answer', { questionId: 'question-id', selectedOptionId: 'option-1' }],
    ['/quizzes/attempts/attempt-id/finish', {}],
  ]);
});


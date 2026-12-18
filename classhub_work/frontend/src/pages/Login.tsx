import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, GraduationCap, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { getCsrfToken, prepareLogin } from '../lib/api';
import { Navigate, Link, useLocation } from 'react-router-dom';
import PasswordInput from '../components/PasswordInput';

export default function Login() {
  const { user, login } = useAuth();
  const { state, search } = useLocation();
  const params = new URLSearchParams(search);
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [remember, setRemember] = useState(true),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    if (!user) void getCsrfToken(60000).catch(() => {});
  }, [user]);

  const from = state?.from ?? params.get('from');
  const destination = typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : '/';
  if (user) return <Navigate to={destination} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setConnecting(true);
    try {
      await prepareLogin();
      setConnecting(false);
      const normalizedCode = code.trim();
      const challenge = !needsCode ? undefined : /^\d{6}$/.test(normalizedCode)
        ? { twoFactorToken: normalizedCode }
        : { twoFactorBackupCode: normalizedCode };
      if (!(await login(email.trim(), password, remember, challenge))) setNeedsCode(true);
    } catch (e: any) {
      if (e.response?.status >= 500) {
        setError('O login está temporariamente indisponível. Tente novamente em instantes.');
        return;
      }
      setError(e.response?.data?.message || 'Não foi possível conectar ao ClassHub. Tente novamente em instantes.');
    } finally {
      setConnecting(false);
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[#f7f7fc] text-slate-900 dark:bg-[#0b0d17] dark:text-slate-100 lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
      <aside className="relative isolate hidden min-h-dvh flex-col overflow-hidden bg-[#17102f] p-12 text-white lg:flex xl:p-16">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_85%_10%,#5931a8,transparent_58%),radial-gradient(ellipse_at_20%_105%,#33216f,transparent_60%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -right-44 -z-10 size-[38rem] rounded-full border border-violet-200/15 ring-[64px] ring-violet-200/5" />
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-violet-500 text-white"><GraduationCap size={23} aria-hidden="true" /></span>
          <span className="text-2xl font-black tracking-tight">Class<span className="text-violet-300">Hub</span></span>
        </div>
        <div className="my-auto max-w-lg py-10">
          <p className="text-sm font-semibold text-violet-200">Portal acadêmico</p>
          <p className="mt-4 text-5xl font-bold leading-[1.08] tracking-tight xl:text-6xl">Acompanhe suas disciplinas.</p>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-violet-100">Consulte materiais, prazos e avaliações da sua turma.</p>
        </div>
      </aside>

      <section className="flex min-h-dvh items-center justify-center bg-[radial-gradient(ellipse_at_top_right,#ede9fe,transparent_58%)] px-5 py-8 dark:bg-[radial-gradient(ellipse_at_top_right,#251b3e,transparent_58%)] sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="grid size-10 place-items-center rounded-xl bg-violet-600 text-white"><GraduationCap size={22} aria-hidden="true" /></span>
            <span className="text-xl font-black tracking-tight">Class<span className="text-violet-600 dark:text-violet-300">Hub</span></span>
          </div>
          <form onSubmit={submit} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-violet-950/5 dark:border-slate-800 dark:bg-[#151827] dark:shadow-black/20 sm:p-8">
            <div className="mb-7">
              <h1 className="text-3xl font-bold tracking-tight">{needsCode ? 'Verifique sua identidade' : 'Entrar no ClassHub'}</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{needsCode ? 'Use seu aplicativo autenticador ou um código de backup.' : 'Acesse sua conta de aluno ou professor.'}</p>
            </div>

            {params.get('expired') === '1' && !error && (
              <p role="status" className="mb-5 rounded-xl bg-violet-50 p-3 text-sm text-violet-900 dark:bg-violet-950 dark:text-violet-100">
                Sua sessão expirou. Entre novamente para continuar.
              </p>
            )}
            {connecting && (
              <p role="status" className="mb-5 rounded-xl bg-violet-50 p-3 text-sm text-violet-900 dark:bg-violet-950 dark:text-violet-100">
                Conectando ao servidor. Se ele estiver iniciando, isso pode levar cerca de dois minutos.
              </p>
            )}
            {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">{error}</p>}

            <div className="space-y-4">
              <div>
                <label className="label" htmlFor="login-email">E-mail</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} aria-hidden="true" />
                  <input id="login-email" className="input min-h-11 pl-10" type="email" autoComplete="username"
                    value={email} onChange={(event) => setEmail(event.target.value)} required />
                </div>
              </div>
              <div>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <label className="label !mb-0" htmlFor="login-password">Senha</label>
                  <Link to="/resetar-senha" className="text-sm font-semibold text-violet-700 underline-offset-4 hover:underline dark:text-violet-300">Esqueci minha senha</Link>
                </div>
                <PasswordInput id="login-password" className="input min-h-11 pl-10 pr-10" autoComplete="current-password"
                  value={password} onChange={(event) => setPassword(event.target.value)} required />
              </div>

              {needsCode && (
                <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 dark:border-violet-900 dark:bg-violet-950/45">
                  <label className="label flex items-center gap-2" htmlFor="login-code"><ShieldCheck size={17} className="shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />Código de autenticação ou de backup</label>
                  <input id="login-code" className="input min-h-11" required autoComplete="one-time-code" value={code}
                    onChange={(event) => setCode(event.target.value)} />
                </div>
              )}

              <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)}
                  className="size-4 shrink-0 accent-violet-600" />
                Manter sessão por 30 dias
              </label>
            </div>

            <button type="submit" disabled={loading} className="btn-primary mt-4 min-h-11 w-full justify-center">
              {loading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
              {connecting ? 'Conectando...' : loading ? 'Verificando...' : needsCode ? 'Verificar código' : 'Entrar'}
            </button>
            <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
              Ainda não tem conta?{' '}
              <Link to="/cadastro" className="font-semibold text-violet-700 underline-offset-4 hover:underline dark:text-violet-300">Criar conta</Link>
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}

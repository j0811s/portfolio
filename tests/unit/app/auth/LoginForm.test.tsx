import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CredentialsSignInResult,
  fetchCsrfToken,
  navigateAfterSignIn,
  signInWithCredentials,
} from '@/src/libs/auth/credentialsSignIn';
import LoginForm from '@/src/app/(logout)/auth/LoginForm';

vi.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));

vi.mock('@/src/libs/auth/credentialsSignIn', () => ({
  fetchCsrfToken: vi.fn(),
  signInWithCredentials: vi.fn(),
  navigateAfterSignIn: vi.fn(),
}));

const submit = () => {
  fireEvent.change(screen.getByLabelText('ID'), { target: { value: 'user' } });
  fireEvent.change(screen.getByLabelText('パスワード'), { target: { value: 'pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'ログイン' }));
};

const button = () => screen.getByRole('button', { name: 'ログイン' }) as HTMLButtonElement;

describe('LoginForm', () => {
  beforeEach(() => {
    vi.mocked(fetchCsrfToken).mockReset().mockResolvedValue('token-1');
    vi.mocked(signInWithCredentials).mockReset();
    vi.mocked(navigateAfterSignIn).mockReset();
    window.history.replaceState(null, '', '/auth/?callbackUrl=%2Fblog%2F');
  });

  it('表示時に CSRF トークンを 1 回だけ先読みする（StrictMode で effect が 2 回実行されても並行して取得しない）', async () => {
    render(
      <StrictMode>
        <LoginForm />
      </StrictMode>,
    );

    await waitFor(() => expect(fetchCsrfToken).toHaveBeenCalledTimes(1));
  });

  it('先読みしたトークンと callbackUrl で送信し、成功したら NextAuth が返した URL へ遷移する', async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'success', url: 'http://localhost/blog/' });
    render(<LoginForm />);

    submit();

    await waitFor(() => expect(navigateAfterSignIn).toHaveBeenCalledWith('http://localhost/blog/'));
    expect(signInWithCredentials).toHaveBeenCalledWith({
      username: 'user',
      password: 'pass',
      callbackUrl: '/blog/',
      csrfToken: 'token-1',
    });
    // 送信時にトークンを取り直さない（callback の POST だけで済ませる）
    expect(fetchCsrfToken).toHaveBeenCalledTimes(1);
  });

  it('callbackUrl が無ければ / を送る', async () => {
    window.history.replaceState(null, '', '/auth/');
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'success', url: 'http://localhost/' });
    render(<LoginForm />);

    submit();

    await waitFor(() => expect(navigateAfterSignIn).toHaveBeenCalledWith('http://localhost/'));
    expect(vi.mocked(signInWithCredentials).mock.calls[0][0].callbackUrl).toBe('/');
  });

  // 先読みと callback の POST が並行すると、CSRF Cookie が別の値で発行されて検証に失敗するため
  it('先読みが終わる前に送信したら、先読みの完了を待ってから 1 回だけ送信する', async () => {
    let resolveToken: (token: string) => void = () => {};
    vi.mocked(fetchCsrfToken).mockReturnValue(new Promise((r) => (resolveToken = r)));
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'success', url: 'http://localhost/' });
    render(<LoginForm />);

    submit();
    await act(async () => {});
    expect(signInWithCredentials).not.toHaveBeenCalled();

    await act(async () => resolveToken('late-token'));

    await waitFor(() => expect(signInWithCredentials).toHaveBeenCalledTimes(1));
    expect(vi.mocked(signInWithCredentials).mock.calls[0][0].csrfToken).toBe('late-token');
    expect(fetchCsrfToken).toHaveBeenCalledTimes(1);
  });

  it('先読みに失敗していたら、送信時にトークンを取り直して送信する', async () => {
    vi.mocked(fetchCsrfToken).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce('token-2');
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'success', url: 'http://localhost/' });
    render(<LoginForm />);

    submit();

    await waitFor(() => expect(navigateAfterSignIn).toHaveBeenCalled());
    expect(fetchCsrfToken).toHaveBeenCalledTimes(2);
    expect(vi.mocked(signInWithCredentials).mock.calls[0][0].csrfToken).toBe('token-2');
  });

  it('認証に失敗するとエラーメッセージを表示し、遷移しない', async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'invalid-credentials' });
    render(<LoginForm />);

    submit();

    expect(await screen.findByText('IDまたはパスワードが間違っています')).toBeTruthy();
    expect(navigateAfterSignIn).not.toHaveBeenCalled();
    expect(button().disabled).toBe(false);
  });

  it('認証の失敗は role="alert" で通知し、両方の入力欄を aria-invalid にしてエラーと関連づける', async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'invalid-credentials' });
    render(<LoginForm />);

    submit();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('IDまたはパスワードが間違っています');
    for (const name of ['ID', 'パスワード']) {
      const input = screen.getByLabelText(name);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe(alert.id);
    }
  });

  it('一般的な失敗は role="alert" と aria-describedby だけを付け、aria-invalid は付けない', async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'error' });
    render(<LoginForm />);

    submit();

    const alert = await screen.findByRole('alert');
    for (const name of ['ID', 'パスワード']) {
      const input = screen.getByLabelText(name);
      expect(input.getAttribute('aria-invalid')).toBeNull();
      expect(input.getAttribute('aria-describedby')).toBe(alert.id);
    }
  });

  it('エラーが無いときは role="alert" も aria 属性も付けない', () => {
    render(<LoginForm />);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText('ID').getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByLabelText('ID').getAttribute('aria-describedby')).toBeNull();
  });

  it('CSRF 検証に失敗したら遷移せずエラーメッセージを表示し、次の送信ではトークンを取り直す', async () => {
    vi.mocked(fetchCsrfToken).mockResolvedValueOnce('stale').mockResolvedValueOnce('fresh');
    vi.mocked(signInWithCredentials)
      .mockResolvedValueOnce({ status: 'error' })
      .mockResolvedValueOnce({ status: 'success', url: 'http://localhost/' });
    render(<LoginForm />);

    submit();

    expect(await screen.findByText('ログインに失敗しました。もう一度お試しください')).toBeTruthy();
    expect(navigateAfterSignIn).not.toHaveBeenCalled();

    fireEvent.click(button());

    await waitFor(() => expect(navigateAfterSignIn).toHaveBeenCalledWith('http://localhost/'));
    expect(vi.mocked(signInWithCredentials).mock.calls[1][0].csrfToken).toBe('fresh');
  });

  it('送信が例外を投げたらエラーメッセージを表示し、再送信できる状態に戻す', async () => {
    vi.mocked(signInWithCredentials).mockRejectedValue(new TypeError('Failed to fetch'));
    render(<LoginForm />);

    submit();

    expect(await screen.findByText('ログインに失敗しました。もう一度お試しください')).toBeTruthy();
    expect(button().disabled).toBe(false);
  });

  it('認証に成功したら遷移完了まで再送信できない', async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({ status: 'success', url: 'http://localhost/' });
    render(<LoginForm />);

    submit();

    await waitFor(() => expect(navigateAfterSignIn).toHaveBeenCalled());
    expect(button().disabled).toBe(true);
  });

  // 並行して送信すると CSRF Cookie が複数発行されて検証に失敗するため、送信中は再送信させない
  it('送信中はボタンを押せず、重複して送信しない', async () => {
    let resolve: (value: CredentialsSignInResult) => void = () => {};
    vi.mocked(signInWithCredentials).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<LoginForm />);

    submit();
    await waitFor(() => expect(button().disabled).toBe(true));
    fireEvent.click(button());

    await waitFor(() => expect(signInWithCredentials).toHaveBeenCalledTimes(1));
    resolve({ status: 'invalid-credentials' });
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(signInWithCredentials).toHaveBeenCalledTimes(1);
  });
});

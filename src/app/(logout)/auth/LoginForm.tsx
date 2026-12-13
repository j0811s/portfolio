'use client';

import styles from '@/src/styles/pages/auth/login.module.css';
import { useEffect, useRef, useState } from 'react';
import { CtaActionButton, FormInput, SectionTitle } from '@/src/components';
import {
  fetchCsrfToken,
  navigateAfterSignIn,
  signInWithCredentials,
} from '@/src/libs/auth/credentialsSignIn';
import clsx from 'clsx';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock } from '@fortawesome/free-solid-svg-icons';

const ERROR_ID = 'login-error';
const GENERIC_ERROR = 'ログインに失敗しました。もう一度お試しください';

export default function LoginForm() {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  // ID・パスワードの誤りのときだけ、入力欄を無効（aria-invalid）として示す
  const [isCredentialsError, setIsCredentialsError] = useState(false);
  // 並行して /api/auth/* を取得すると CSRF Cookie が複数発行されて検証に失敗するため、送信中は再送信させない
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 入力中に CSRF トークンを取得しておき、送信時は callback の POST だけにする（本番では関数の起動待ちもここで済む）。
  // 失敗したら null にして、送信時に取り直す
  const csrfTokenRef = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    // StrictMode で effect が 2 回実行されても、CSRF Cookie を並行して発行させないよう 1 回だけ取得する
    csrfTokenRef.current ??= fetchCsrfToken().catch(() => null);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage('');
    setIsCredentialsError(false);

    // react-doctor-disable-next-line react-doctor/url-prefilled-privileged-action -- callbackUrl は遷移先に使うだけ。NextAuth の既定の redirect コールバックが同一オリジン以外を baseUrl に置き換え、成功時の url もその検証済みの値になる
    const callbackUrl = new URL(window.location.href).searchParams.get('callbackUrl') ?? '/';

    try {
      // 先読みが終わる前に送信された場合も、先読みの完了を待ってから送る（CSRF Cookie の発行を並行させない）
      const csrfToken = (await csrfTokenRef.current) ?? (await fetchCsrfToken());
      csrfTokenRef.current = Promise.resolve(csrfToken);

      const result = await signInWithCredentials({
        username: userId,
        password,
        callbackUrl,
        csrfToken,
      });

      if (result.status === 'success') {
        // 遷移が完了するまで再送信させないため、成功時は送信中のままにする
        navigateAfterSignIn(result.url);
        return;
      }
      if (result.status === 'invalid-credentials') {
        setIsCredentialsError(true);
        setErrorMessage('IDまたはパスワードが間違っています');
      } else {
        // Cookie とトークンが食い違っているので、次の送信では取り直す
        csrfTokenRef.current = null;
        setErrorMessage(GENERIC_ERROR);
      }
    } catch {
      // ネットワークエラーや 5xx の HTML 応答の場合。トークンが原因かもしれないので取り直す
      csrfTokenRef.current = null;
      setErrorMessage(GENERIC_ERROR);
    }
    setIsSubmitting(false);
  };

  return (
    <form className={clsx(styles.form, 'u-neumorphism')} onSubmit={handleSubmit}>
      <SectionTitle className={styles.title} title="ログイン" level={1}>
        <FontAwesomeIcon icon={faLock} />
      </SectionTitle>

      <label className={styles.label} htmlFor="login-id">
        <span>ID</span>
        <FormInput
          id="login-id"
          name="login-id"
          type="text"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          aria-invalid={isCredentialsError || undefined}
          aria-describedby={errorMessage ? ERROR_ID : undefined}
          required
        />
      </label>

      <label className={styles.label} htmlFor="login-pw">
        <span>パスワード</span>
        <FormInput
          id="login-pw"
          name="login-pw"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={isCredentialsError || undefined}
          aria-describedby={errorMessage ? ERROR_ID : undefined}
          required
        />
      </label>

      {errorMessage && (
        <p id={ERROR_ID} className={styles.error} role="alert">
          {errorMessage}
        </p>
      )}

      <CtaActionButton type="submit" variant="primary" disabled={isSubmitting}>
        ログイン
      </CtaActionButton>
    </form>
  );
}

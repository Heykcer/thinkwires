import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { googleAuthUser, clearAuthError } from '../../store/slices/authSlice';

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let gsiScriptPromise = null;
const loadGoogleIdentityScript = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load Google Sign-In script'))
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(new Error('Failed to load Google Sign-In script'));
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
};

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

const GoogleSignInButton = ({ mode = 'signin', onSuccess }) => {
  const dispatch = useDispatch();
  const { loading } = useSelector((state) => state.auth);
  const buttonContainerRef = useRef(null);
  const [gsiReady, setGsiReady] = useState(false);
  const [configNotice, setConfigNotice] = useState('');

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || '';

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !buttonContainerRef.current) {
          return;
        }

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response?.credential) return;
            dispatch(clearAuthError());
            const resultAction = await dispatch(
              googleAuthUser({ credential: response.credential })
            );
            if (googleAuthUser.fulfilled.match(resultAction) && onSuccess) {
              onSuccess();
            }
          },
        });

        const containerWidth = Math.min(
          Math.max(buttonContainerRef.current.offsetWidth || 360, 240),
          400
        );

        buttonContainerRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(buttonContainerRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: containerWidth,
        });

        setGsiReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setConfigNotice(
            'Unable to load Google Sign-In. Please check your network or use email & password.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, dispatch, mode, onSuccess]);

  const handleFallbackClick = () => {
    setConfigNotice(
      'Google Sign-In requires VITE_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_ID to be configured in .env.'
    );
  };

  return (
    <div className="tw-google-auth-wrapper">
      <div className="tw-auth-divider">
        <span>or</span>
      </div>

      {clientId ? (
        <div
          ref={buttonContainerRef}
          className={`tw-google-gsi-slot ${loading ? 'tw-google-disabled' : ''}`}
          aria-busy={!gsiReady}
        />
      ) : (
        <button
          type="button"
          className="tw-google-fallback-btn"
          onClick={handleFallbackClick}
          disabled={loading}
        >
          <GoogleIcon />
          <span>
            {mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
          </span>
        </button>
      )}

      {configNotice && (
        <p className="tw-google-notice" role="status">
          {configNotice}
        </p>
      )}
    </div>
  );
};

export default GoogleSignInButton;

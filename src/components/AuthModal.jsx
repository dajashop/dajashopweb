import { usePhoneVerification } from '../hooks/usePhoneVerification.js';
import PhoneVerificationPicker from './PhoneVerificationPicker.jsx';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import React, { useEffect, useLayoutEffect, useMemo, useState, useRef } from 'react';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'framer-motion';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  X,
  Smartphone,
  ShieldCheck,
  ArrowRightToLine,
  AlertCircle,
  ChevronDown,
  Fingerprint,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import './AuthModal.css';
import FlashModal from './modals/FlashModal.jsx';
import { getFlagUrl } from '../utils/flags.js';
import { PHONE_COUNTRIES as COUNTRY_CODES } from '../data/phoneCountries.js';
import { useConsent } from '../context/ConsentContext.jsx';
import PhoneCountryPicker from './ui/PhoneCountryPicker.jsx';
import { readStoredValue, writeStoredValue } from '../services/consentStorage.js';
import { PASSWORD_RULE } from '../data/validationRules.js';
import { authApi } from '../services/dajaPlatform.js';

const POPULAR_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'yahoo.co.uk',
];

const REGEX = {
  email: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
  phone: /^(\+|0)[0-9\s]{8,20}$/,
};

const LAST_LOGIN_STORAGE_KEY = 'daja_last_login';
const LAST_LOGIN_PROVIDERS = ['email-code', 'password', 'google', 'passkey'];

function readLastLogin() {
  try {
    const saved = JSON.parse(readStoredValue(LAST_LOGIN_STORAGE_KEY, 'preferences') || 'null');
    const email = String(saved?.email || '').trim().toLowerCase();
    if (!saved || !LAST_LOGIN_PROVIDERS.includes(saved.provider)) {
      return null;
    }
    if (saved.provider === 'password' && !REGEX.email.test(email)) return null;
    return { provider: saved.provider, ...(REGEX.email.test(email) ? { email } : {}) };
  } catch {
    return null;
  }
}

function saveLastLogin(provider, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!LAST_LOGIN_PROVIDERS.includes(provider)) return null;
  if (provider === 'password' && !REGEX.email.test(normalizedEmail)) return null;
  const value = {
    provider,
    ...(REGEX.email.test(normalizedEmail) ? { email: normalizedEmail } : {}),
  };
  try {
    return writeStoredValue(LAST_LOGIN_STORAGE_KEY, JSON.stringify(value), 'preferences')
      ? value
      : null;
  } catch {
    return null;
  }
}

const ErrorMessage = ({ message }) => {
  const { t: translateText } = useStorefront();
  return (<div className="auth-field-feedback" aria-live="polite">
    {message && <><AlertCircle size={13} aria-hidden="true" /><span>{translateText(message)}</span></>}
  </div>);
};

function PasswordResetRequest({
  email,
  error,
  status,
  onEmailChange,
  onSubmit,
  onCancel,
}) {
  const { t: translateText } = useStorefront();

  const isSending = status === 'sending';
  const isSent = status === 'sent';

  return (
    <form className="form auth-password-reset-request" onSubmit={onSubmit} noValidate>
      <div className="auth-password-reset-request__intro">
        <h2>{translateText("Zaboravili ste lozinku?")}</h2>
        <p>{translateText("Unesite email adresu i poslaćemo vam link za postavljanje nove lozinke.")}</p>
      </div>
      <label className="field">
        <span>{translateText("Email adresa")}</span>
        <div className={`input ${error ? 'input-error' : ''}`}>
          <Mail className="ico" size={18} />
          <input
            type="email"
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
            placeholder={translateText("ime@email.com")}
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={isSending || isSent}
          />
        </div>
        <AnimatePresence mode="wait">
          {error && <ErrorMessage message={error} />}
        </AnimatePresence>
      </label>
      {isSent && (
        <p className="auth-password-reset-request__notice" role="status">{translateText("Ako postoji nalog sa adresom ")}{translateText(email)}{translateText(", stići će poruka za promenu lozinke. Proverite i spam folder.")}</p>
      )}
      <Motion.button
        className="btn-primary w-full"
        disabled={isSending || isSent}
        whileTap={{ scale: 0.97 }}
      >
        {translateText(isSending ? 'Šaljemo link...' : isSent ? 'Link je poslat' : 'Pošalji link za promenu')}
      </Motion.button>
      <button type="button" className="auth-forgot-password" onClick={onCancel}>{translateText("Nazad na prijavu")}</button>
    </form>
  );
}

export default function AuthModal() {
  const { t: translateText } = useStorefront();
  const reduceMotion = useReducedMotion();
  const loginSizeRef = useRef(null);
  const registerSizeRef = useRef(null);
  const measuredHeightRef = useRef(null);
  const [formHeight, setFormHeight] = useState(null);
  const [resizing, setResizing] = useState(false);

  const {
    user,
    authOpen,
    hideAuth,
    mode,
    setMode,
    login,
    register,
    confirmPhoneCode,
    oauth,
    oauthJustSucceeded,
    dismissOauthSuccess,
    pendingEmailVerify,
    passkeyLogin,
  } = useAuth();
  const { preferencesAllowed } = useConsent();

  const isLogin = mode === 'login';

  useLayoutEffect(() => {
    const content = isLogin ? loginSizeRef.current : registerSizeRef.current;
    if (!authOpen || !content) {
      measuredHeightRef.current = null;
      setFormHeight(null);
      setResizing(false);
      return;
    }
    const measure = () => {
      // Measure layout height independently of the modal's opening transform.
      const height = content.offsetHeight;
      const previous = measuredHeightRef.current;
      if (previous === height) return;
      measuredHeightRef.current = height;
      setResizing(previous !== null && !reduceMotion);
      setFormHeight(height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [authOpen, isLogin, reduceMotion]);

  function go(next) {
    setPhoneRegistrationNotice(false);
    setMode(next);
  }

  // State
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [passwordFailures, setPasswordFailures] = useState(0);
  const [codeAddress, setCodeAddress] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const emailAddress = identity.trim().toLowerCase();
  const signInSession = useRef(0);
  useLayoutEffect(() => {
    signInSession.current += 1;
    setPasswordFailures(0);
    setCodeAddress('');
    setEmailCode('');
  }, [authOpen, mode, emailAddress]);
  const passwordRequirements = [
    { label: 'Min. 8 karaktera', met: password.trim().length >= 8 },
    { label: '1 veliko slovo', met: /[A-Z]/.test(password) },
    { label: '1 broj', met: /\d/.test(password) },
  ];
  const [name, setName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [lastLogin, setLastLogin] = useState(readLastLogin);
  const [isSuggestedEmail, setIsSuggestedEmail] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthWaking, setOauthWaking] = useState(false);
  const [oauthWakeupAttempt, setOauthWakeupAttempt] = useState(0);
  const [errors, setErrors] = useState({});
  const [, setSubmitCount] = useState(0);
  const [forgotPassword, setForgotPassword] = useState(false);
  const [passwordResetEmail, setPasswordResetEmail] = useState('');
  const [passwordResetError, setPasswordResetError] = useState('');
  const [passwordResetStatus, setPasswordResetStatus] = useState('idle');

  const [phoneRegistrationNotice, setPhoneRegistrationNotice] = useState(false);
  const [awaitPhoneCode, setAwaitPhoneCode] = useState(false);
  const [smsCode, setSmsCode] = useState('');
  const [phoneChannel, setPhoneChannel] = useState('sms');
  const [sentTo, setSentTo] = useState('');

  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [prediction, setPrediction] = useState('');

  // Dropdown States & Refs
  const loginWrapperRef = useRef(null);
  const regWrapperRef = useRef(null);
  const loginIdentityInputRef = useRef(null);
  const registerIdentityInputRef = useRef(null);
  const loginEmailSuggestionsRef = useRef(null);
  const registerEmailSuggestionsRef = useRef(null);
  const identityInputRef = isLogin ? loginIdentityInputRef : registerIdentityInputRef;
  const emailSuggestionsRef = isLogin ? loginEmailSuggestionsRef : registerEmailSuggestionsRef;
  const wasAuthOpenRef = useRef(false);

  const [flashOpen, setFlashOpen] = useState(false);
  const [flashTitle, setFlashTitle] = useState('');
  const [flashSub, setFlashSub] = useState('');

  const idType = useMemo(() => {
    if (/[a-zA-Z@]/.test(identity)) return 'email';
    if (/^(\+|[0-9]{2,})/.test(identity)) return 'phone';
    return 'email';
  }, [identity]);

  const currentCountry = useMemo(() => {
    if (idType !== 'phone') return null;
    const found = COUNTRY_CODES.find((c) => identity.startsWith(c.dial));
    if (found) return found;
    return COUNTRY_CODES.find((c) => c.code === 'RS');
  }, [identity, idType]);

  useEffect(() => {
    if (!authOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [authOpen]);

  useEffect(() => {
    const isOpening = authOpen && !wasAuthOpenRef.current;
    wasAuthOpenRef.current = authOpen;
    const savedLogin = readLastLogin();
    const shouldSuggestEmail = Boolean(
      authOpen && mode === 'login' && ['password', 'email-code'].includes(savedLogin?.provider),
    );

    setLastLogin(savedLogin);
    if (!authOpen || isOpening) {
      setPhoneRegistrationNotice(false);
      setIdentity(shouldSuggestEmail ? savedLogin.email : '');
      setIsSuggestedEmail(shouldSuggestEmail);
    }
    setPassword('');
    setName('');
    setShowPass(false);
    setSmsCode('');
    setAwaitPhoneCode(false);
    setSentTo('');
    setSuggestions([]);
    setShowSuggestions(false);
    setPrediction('');
    setErrors({});
    setSubmitCount(0);
    setOauthWaking(false);
    setOauthWakeupAttempt(0);
    setForgotPassword(false);
    setPasswordResetEmail('');
    setPasswordResetError('');
    setPasswordResetStatus('idle');
  }, [authOpen, mode, preferencesAllowed]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const inLogin =
        loginWrapperRef.current &&
        loginWrapperRef.current.contains(event.target);
      const inReg =
        regWrapperRef.current && regWrapperRef.current.contains(event.target);

      if (!inLogin && !inReg) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const phoneChannels = usePhoneVerification();
  const phoneAvailable = phoneChannels.sms || phoneChannels.whatsapp;
  const isPhone = phoneAvailable && isLogin && idType === 'phone';
  const showPassword = !isPhone;
  const offerEmailCode = isLogin && !isPhone && passwordFailures >= 2;

  // --- HANDLERS ---

  const handleCountrySelect = (country) => {
    let raw = identity.replace(/\s/g, '');
    let localPart = raw;

    if (currentCountry && raw.startsWith(currentCountry.dial)) {
      localPart = raw.substring(currentCountry.dial.length);
    } else if (raw.startsWith('0')) {
      localPart = raw.substring(1);
    }

    localPart = localPart.replace(/^0+/, '');

    // Formiramo novi string
    const newValue = `${country.dial} ${localPart}`;
    setIdentity(newValue);

    setErrors((prev) => ({ ...prev, identity: null }));

    const activeRef = isLogin ? loginWrapperRef : regWrapperRef;
    const inputEl = activeRef.current?.querySelector('input');

    if (inputEl) {
      setTimeout(() => {
        inputEl.focus();
        // --- FIX: Pomeri kursor na KRAJ teksta ---
        const len = newValue.length;
        inputEl.setSelectionRange(len, len);
      }, 10);
    }
  };

  const handleIdentityChange = (e) => {
    let val = e.target.value;
    setIsSuggestedEmail(false);

    if (/[a-zA-Z@]/.test(val)) {
      const detectedPrefix = COUNTRY_CODES.find((c) => val.startsWith(c.dial));
      if (detectedPrefix) {
        let stripped = val.replace(detectedPrefix.dial, '').trim();
        val = '0' + stripped;
      }
    } else {
      if (/^06/.test(val)) {
        val = '+381 ' + val.substring(1);
      } else if (/^[1-9][0-9]+/.test(val) && !val.startsWith('+')) {
        val = '+381 ' + val;
      }
    }

    setIdentity(val);
    setPrediction('');
    setErrors((prev) => ({
      ...prev,
      identity: null,
    }));

    const isPhoneStart = /^(\+?[\d]{2,})/.test(val) && !/[a-zA-Z@]/.test(val);

    if (isPhoneStart) {
      setShowSuggestions(false);
      return;
    }

    if (val.includes('@')) {
      const [prefix, suffix] = val.split('@');
      if (suffix === undefined || suffix === '') {
        const list = POPULAR_DOMAINS.map((d) => `${prefix}@${d}`);
        setSuggestions(list);
        setShowSuggestions(true);
      } else {
        setShowSuggestions(false);
        const match = POPULAR_DOMAINS.find((d) => d.startsWith(suffix));
        if (match) setPrediction(match.slice(suffix.length));
      }
    } else {
      if (val.length > 1) {
        const list = POPULAR_DOMAINS.map((d) => `${val}@${d}`);
        setSuggestions(list);
        setShowSuggestions(true);
      } else {
        setShowSuggestions(false);
      }
    }
  };

  const validateField = (fieldName, value) => {
    const cleanVal = value ? value.trim() : '';
    switch (fieldName) {
      case 'identity': {
        if (!cleanVal) return 'Unesite email adresu.';
        const cleanIdentity = cleanVal.replace(/\s/g, '');
        if (isPhone) {
          if (!REGEX.phone.test(cleanIdentity))
            return 'Neispravan format telefona.';
        } else {
          if (!REGEX.email.test(cleanIdentity))
            return 'Neispravan format email-a.';
        }
        return null;
      }
      case 'name':
        if (!isLogin) {
          if (!cleanVal) return 'Ovo polje je obavezno.';
          if (cleanVal.length < 2) return 'Ime mora imati bar 2 slova.';
        }
        return null;
      case 'password':
        if (isLogin) {
          if (!isPhone && !cleanVal) return 'Unesite lozinku.';
        } else {
          if (!isPhone && !PASSWORD_RULE.regex.test(cleanVal))
            return PASSWORD_RULE.message;
        }
        return null;
      default:
        return null;
    }
  };

  const handleFieldFocus = (e) => {
    const { name } = e.target;
    setErrors(previous => ({ ...previous, [name]: null }));
  };

  const handleBlur = (e) => {
    if (e.relatedTarget?.closest('.auth-dropdown')) return;
    if (e.relatedTarget?.closest('.phone-country-picker, .phone-country-picker__menu')) {
      return;
    }

    const { name, value } = e.target;
    let valToValidate = value;

    if (name === 'identity') {
      if (prediction) {
        valToValidate = value + prediction;
        setIdentity(valToValidate);
        setPrediction('');
      }
      setShowSuggestions(false);
    }

    const error = validateField(name, valToValidate);
    setErrors((prev) => ({ ...prev, [name]: error }));
  };

  const handlePasswordChange = (e) => {
    const { value } = e.target;
    setPassword(value);
    setErrors((prev) => ({
      ...prev,
      password: null,
    }));
  };

  const handleNameChange = (e) => {
    const val = e.target.value.replace(/(^\w|\s\w)/g, (m) => m.toUpperCase());
    setName(val);
    setErrors((prev) => ({
      ...prev,
      name: null,
    }));
  };

  const handleKeyDown = (e) => {
    if (((e.key === 'Tab' && !e.shiftKey) || e.key === 'ArrowDown') &&
      showSuggestions && !identity.includes('@')) {
      const firstOption = emailSuggestionsRef.current?.querySelector('button');
      if (!firstOption) return;
      e.preventDefault();
      firstOption.focus();
    }
  };

  const handleSuggestionKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setShowSuggestions(false);
      identityInputRef.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const options = [...emailSuggestionsRef.current.querySelectorAll('button')];
      const index = options.indexOf(e.currentTarget);
      options[(index + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length]?.focus();
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handleIdentityChange({ target: { value: identity + e.key } });
      identityInputRef.current?.focus();
    }
  };

  const keepSuggestionVisible = (e) => {
    const list = emailSuggestionsRef.current;
    if (!list) return;
    const option = e.currentTarget;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  };

  const handleSuggestedEmailFocus = (e) => {
    handleFieldFocus(e);
    if (!isSuggestedEmail) return;
    const input = e.currentTarget;
    window.requestAnimationFrame(() => input?.select());
    setIsSuggestedEmail(false);
  };

  const handleSuggestedEmailPointerDown = (e) => {
    if (!isSuggestedEmail) return;

    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.select();
    setIsSuggestedEmail(false);
  };

  const selectSuggestion = (val) => {
    setIdentity(val);
    setShowSuggestions(false);
    setPrediction('');
    if (errors.identity) setErrors((prev) => ({ ...prev, identity: null }));
  };

  const validateForm = () => {
    const identityErr = validateField('identity', identity);
    const nameErr = validateField('name', name);
    const passErr = validateField('password', password);
    const newErrors = {};
    if (identityErr) newErrors.identity = identityErr;
    if (nameErr && !isLogin) newErrors.name = nameErr;
    if (passErr && showPassword) newErrors.password = passErr;
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  function openFlash(msg, sub = '') {
    setFlashTitle(msg);
    setFlashSub(sub);
    setFlashOpen(true);
  }

  function openPasswordReset() {
    const email = identity.trim().toLowerCase();
    setPasswordResetEmail(REGEX.email.test(email) ? email : '');
    setPasswordResetError('');
    setPasswordResetStatus('idle');
    setForgotPassword(true);
  }

  function closePasswordReset() {
    setForgotPassword(false);
    setPasswordResetError('');
    setPasswordResetStatus('idle');
  }

  async function requestPasswordReset(event) {
    event.preventDefault();
    const email = passwordResetEmail.trim().toLowerCase();
    if (!REGEX.email.test(email)) {
      setPasswordResetError('Unesite ispravnu email adresu.');
      return;
    }

    setPasswordResetError('');
    setPasswordResetStatus('sending');
    try {
      const response = await authApi.requestPasswordReset(email);
      if (response?.status === 'not_found') {
        setPasswordResetError('Ne postoji nalog sa ovom email adresom.');
        setPasswordResetStatus('idle');
        return;
      }
      setPasswordResetStatus('sent');
    } catch (error) {
      console.error(error);
      setPasswordResetStatus('idle');
      setPasswordResetError('Slanje linka nije uspelo. Pokušajte ponovo za trenutak.');
    }
  }

  useEffect(() => {
    if (!oauthJustSucceeded || !user?.email) return;

    const savedLogin = saveLastLogin('google', user.email);
    if (savedLogin) setLastLogin(savedLogin);

    openFlash('Google prijava uspešna', 'Uspešno ste prijavljeni putem Google naloga.');
    dismissOauthSuccess();
  }, [oauthJustSucceeded, user?.email, dismissOauthSuccess]);

  async function sendSignInCode() {
    if (loading || !offerEmailCode) return;
    const session = signInSession.current;
    setLoading(true);
    setErrors({});
    try {
      await authApi.requestEmailCode(emailAddress);
      if (session !== signInSession.current) return;
      setCodeAddress(emailAddress);
      setEmailCode('');
    } catch (err) {
      if (session === signInSession.current) setErrors({ emailCode: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (loading) return;
    const session = signInSession.current;
    if (isLogin && codeAddress) {
      setLoading(true);
      setErrors({});
      try {
        await authApi.verifyEmailCode(codeAddress, emailCode);
        saveLastLogin('email-code', codeAddress);
        if (session !== signInSession.current) return;
        hideAuth();
        openFlash('Prijava uspešna', 'Dobro došli nazad! ⌚');
      } catch (err) {
        if (session === signInSession.current) setErrors({ emailCode: err.message });
      } finally { setLoading(false); }
      return;
    }
    if (!validateForm()) {
      setSubmitCount((prev) => prev + 1);
      return;
    }
    setLoading(true);
    try {
      if (isLogin) {
        const r = await login({ identity, password, phoneChannel });
        if (r === 'phone-code') {
          setAwaitPhoneCode(true);
          setSentTo(identity);
        } else {
          const savedLogin = saveLastLogin('password', r?.email || identity);
          if (savedLogin) setLastLogin(savedLogin);
          hideAuth();
          openFlash('Prijava uspešna', 'Dobro došli nazad! ⌚');
        }
      } else {
        const r = await register({ identity, password, name });
        if (r === 'phone-code') {
          setAwaitPhoneCode(true);
          setSentTo(identity);
        } else if (r === 'email-verify') {
          hideAuth();
          openFlash('Potvrdite email adresu', 'Nalog je napravljen. Proverite email i spam folder za link za potvrdu adrese.');
        } else {
          hideAuth();
          openFlash('Registracija uspešna', 'Srećna kupovina! 🛍️');
        }
      }
    } catch (err) {
      if (session !== signInSession.current) return;
      console.error(err);
      setSubmitCount((prev) => prev + 1);
      const newErrors = {};
      const invalidCredentials = err.code === 'INVALID_CREDENTIALS' ||
        err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password';
      if (!isPhone && (invalidCredentials || err.status === 401)) {
        newErrors.password = 'Email ili lozinka nisu tačni.';
        if (isLogin && invalidCredentials) setPasswordFailures(count => count + 1);
      } else if (err.code === 'auth/email-already-in-use')
        newErrors.identity = 'Ovaj email je već registrovan.';
      else if (!isLogin && err.status === 409 && err.code === 'CONFLICT')
        newErrors.identity = err.message;
      else if (err.code === 'auth/user-not-found')
        newErrors.identity = 'Korisnik nije pronađen.';
      else alert(translateText(err.message || 'Došlo je do greške.'));
      setErrors(newErrors);
    } finally {
      setLoading(false);
    }
  }

  async function onConfirmCode(e) {
    e.preventDefault();
    setLoading(true);
    try {
      await confirmPhoneCode(smsCode);
      hideAuth();
      openFlash(
        isLogin ? 'Prijava uspešna' : 'Registracija uspešna',
        'Broj telefona verifikovan ✅'
      );
    } catch (err) {
      if (isLogin && err.code === 'INVALID_CREDENTIALS') {
        setAwaitPhoneCode(false);
        setSmsCode('');
        setIdentity('');
        setPhoneRegistrationNotice(true);
        setMode('register');
      } else {
        alert(translateText(err.message || 'Nevažeći kod.'));
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleOauth(provider) {
    try {
      if (isLogin) {
        const savedLogin = saveLastLogin(
          provider,
          lastLogin?.provider === provider ? lastLogin.email : undefined,
        );
        if (savedLogin) setLastLogin(savedLogin);
      }
      setLoading(true);
      setOauthWakeupAttempt(1);
      setOauthWaking(true);
      await oauth(provider, ({ attempt }) => setOauthWakeupAttempt(attempt));
    } catch (err) {
      alert(translateText(err?.message || 'Greška pri OAuth prijavi.'));
    } finally {
      setLoading(false);
      setOauthWaking(false);
      setOauthWakeupAttempt(0);
    }
  }

  async function handlePasskey() {
    setLoading(true);
    try {
      await passkeyLogin();
      const savedLogin = saveLastLogin('passkey', undefined);
      if (savedLogin) setLastLogin(savedLogin);
      hideAuth();
      openFlash('Uspeh', 'Prijavljeni ste putem Passkey-a! 🔑');
    } catch (err) {
      alert(translateText(err.message));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <FlashModal
        open={flashOpen}
        title={translateText(flashTitle)}
        subtitle={flashSub}
        onClose={() => setFlashOpen(false)}
        duration={2000}
      />

      <AnimatePresence>
        {authOpen && (
          <Motion.div
            className="auth-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            data-lenis-prevent
          >
            <Motion.div
              className="auth-card glass"
              role="dialog"
              aria-modal="true"
              initial={{ y: reduceMotion ? 0 : 20, opacity: 0, scale: reduceMotion ? 1 : 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 20, opacity: 0, scale: 0.98 }}
              transition={{ duration: reduceMotion ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
              data-lenis-prevent
            >
              <button
                className="icon-btn close"
                onClick={hideAuth}
                aria-label={translateText("Zatvori")}
                disabled={oauthWaking}
              >
                <X size={20} />
              </button>

              <AnimatePresence>
                {oauthWaking && (
                  <Motion.div
                    className="oauth-wakeup"
                    role="status"
                    aria-live="polite"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <div className="oauth-wakeup-spinner" aria-hidden="true" />
                    <h2>{translateText("Pripremamo ")}{translateText('Google')}{translateText(" prijavu")}</h2>
                    <p>{translateText("DajaShop bezbedno uspostavlja vezu. Samo trenutak, zatim nastavljate na prijavu.")}</p>
                    {oauthWakeupAttempt > 1 && (
                      <span>{translateText("Server se pokreće, molimo sačekajte…")}</span>
                    )}
                  </Motion.div>
                )}
              </AnimatePresence>

              <div className="tabs">
                <Motion.button
                  className={`tab ${isLogin ? 'active' : ''}`}
                  onClick={() => go('login')}
                  whileTap={{ scale: 0.96 }}
                >
                  <span className="tab-label">{translateText("Prijava")}</span>
                  {isLogin && (
                    <Motion.span
                      layoutId="tabPill"
                      className="tab-pill"
                      transition={{
                        type: 'spring',
                        stiffness: 700,
                        damping: 40,
                      }}
                    />
                  )}
                </Motion.button>
                <Motion.button
                  className={`tab ${!isLogin ? 'active' : ''}`}
                  onClick={() => go('register')}
                  whileTap={{ scale: 0.96 }}
                  transition={{
                    type: 'spring',
                    stiffness: 800,

                    damping: 35,

                    mass: 0.35,
                  }}
                >
                  <span className="tab-label">{translateText("Registracija")}</span>
                  {!isLogin && (
                    <Motion.span
                      layoutId="tabPill"
                      className="tab-pill"
                      transition={{
                        type: 'spring',
                        stiffness: 700,
                        damping: 40,
                      }}
                    />
                  )}
                </Motion.button>
              </div>

              <Motion.div className="form-slider"
                initial={false}
                animate={{ height: formHeight ?? 'auto' }}
                transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                style={{ overflow: resizing ? 'hidden' : 'visible' }}
                onAnimationComplete={() => setResizing(false)}
              >
                <div className="track">
                  {[true, false].map((loginPane) => (
                    <Motion.div
                      key={loginPane ? 'login' : 'register'}
                      initial={false}
                      animate={{
                        opacity: isLogin === loginPane ? 1 : 0,
                        x: isLogin === loginPane || reduceMotion ? 0 : loginPane ? -10 : 10,
                      }}
                      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className={`pane ${
                        isLogin === loginPane ? 'active' : 'inactive'
                      }`}
                      aria-hidden={isLogin !== loginPane}
                      inert={isLogin !== loginPane}
                    >
                      <div className="pane-inner" ref={loginPane ? loginSizeRef : registerSizeRef}>
                        {translateText(loginPane && codeAddress ? (
                          <form className="form" onSubmit={onSubmit}>
                            <p role="status">{translateText('Ako je adresa potvrđena na nalogu, kod za prijavu stiže na')} <strong>{codeAddress}</strong>. {translateText('Kod važi 10 minuta.')}</p>
                            <label className="field"><span>{translateText('Kod iz mejla')}</span>
                              <div className="input"><input autoFocus value={emailCode} onChange={event => setEmailCode(event.target.value.replace(/\D/g, '').slice(0,6))} required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" /></div>
                            </label>
                            <ErrorMessage message={errors.emailCode} />
                            <button className="btn-primary w-full" disabled={loading || emailCode.length !== 6}>{translateText('Prijavi se')}</button>
                            <button type="button" className="auth-forgot-password" disabled={loading} onClick={() => { setCodeAddress(''); setEmailCode(''); setErrors({}); }}>{translateText('Nazad')}</button>
                          </form>
                        ) : loginPane && offerEmailCode ? (
                          <div className="form auth-password-reset-request">
                            <div className="auth-password-reset-request__intro" role="status">
                              <h2>{translateText('Želite li da se prijavite kodom?')}</h2>
                              <p>{translateText('Kod za prijavu možemo poslati na')} <strong>{emailAddress}</strong>.</p>
                            </div>
                            <ErrorMessage message={errors.emailCode} />
                            <button type="button" className="btn-primary w-full" disabled={loading} onClick={sendSignInCode}>{translateText('Pošalji kod na email')}</button>
                            <button type="button" className="auth-forgot-password" disabled={loading} onClick={() => {
                              setPasswordFailures(0);
                              setPassword('');
                              setErrors({});
                            }}>{translateText('Nastavi sa lozinkom')}</button>
                          </div>
                        ) : loginPane && forgotPassword ? (
                          <PasswordResetRequest
                            email={passwordResetEmail}
                            error={passwordResetError}
                            status={passwordResetStatus}
                            onEmailChange={(value) => {
                              setPasswordResetEmail(value);
                              if (passwordResetError) setPasswordResetError('');
                            }}
                            onSubmit={requestPasswordReset}
                            onCancel={closePasswordReset}
                          />
                        ) : !awaitPhoneCode &&
                        (!pendingEmailVerify || loginPane) ? (
                          <form className="form" onSubmit={onSubmit} noValidate>
                            {!loginPane && phoneRegistrationNotice && (
                              <div className="verify-box" role="status">
                                {translateText('Taj broj nije povezan sa nalogom za prijavu. Napravite nalog putem emaila, pa potvrdite broj u profilu da biste ubuduće mogli da se prijavite njime.')}
                              </div>
                            )}
                            {!loginPane && (
                              <label className="field">
                                <span>{translateText("Ime i prezime")}</span>
                                <div
                                  className={`input ${
                                    errors.name ? 'input-error' : ''
                                  }`}
                                >
                                  <User className="ico" size={18} />
                                  <input
                                    name="name"
                                    type="text"
                                    placeholder={translateText("npr. Marko Marković")}
                                    value={name}
                                    onChange={handleNameChange}
                                    onFocus={handleFieldFocus}
                                    onBlur={handleBlur}
                                    required
                                  />
                                </div>
                                <ErrorMessage message={errors.name} />
                              </label>
                            )}

                            <label
                              className="field"
                              ref={loginPane ? loginWrapperRef : regWrapperRef}
                            >
                              <span>{translateText(phoneAvailable && loginPane ? 'Email ili telefon' : 'Email adresa')}{loginPane && lastLogin?.provider === 'password' && (
                                  <small className="last-used-field-note">{translateText("Poslednje korišćeno")}</small>
                                )}
                              </span>
                              <div
                                className={`input ghost-container ${
                                  errors.identity ? 'input-error' : ''
                                }`}
                              >
                                <div
                                  className="ghost-overlay"
                                  style={{
                                    paddingLeft: isPhone ? '90px' : '42px',
                                  }}
                                >
                                  <span className="invisible-text">
                                    {translateText(identity)}
                                  </span>
                                  <span className="prediction-text">
                                    {translateText(prediction)}
                                  </span>
                                  {prediction && (
                                    <span className="tab-hint-inline">
                                      <ArrowRightToLine size={10} />{translateText(" Tab")}</span>
                                  )}
                                </div>

                                {isPhone && currentCountry ? (
                                  <PhoneCountryPicker
                                    className="flag-trigger-wrapper"
                                    country={currentCountry}
                                    onSelect={handleCountrySelect}
                                    renderTrigger={({ isOpen, toggle }) => (
                                      <button type="button" className="flag-btn" onClick={toggle}>
                                        <img
                                          src={getFlagUrl(currentCountry.code)}
                                          alt={translateText(currentCountry.code)}
                                          className="w-5 h-auto rounded-[2px]"
                                        />
                                        <ChevronDown
                                          size={12}
                                          className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                                        />
                                      </button>
                                    )}
                                  />
                                ) : (
                                  <Mail className="ico" size={18} />
                                )}

                                <input
                                  ref={loginPane ? loginIdentityInputRef : registerIdentityInputRef}
                                  id={loginPane ? 'auth-login-identity' : 'auth-register-identity'}
                                  name="identity"
                                  type="text"
                                  placeholder={translateText(phoneAvailable && loginPane ? "Email ili Broj telefona" : "Email adresa")}
                                  value={identity}
                                  onChange={handleIdentityChange}
                                  onKeyDown={handleKeyDown}
                                  onFocus={handleSuggestedEmailFocus}
                                  onPointerDown={handleSuggestedEmailPointerDown}
                                  onBlur={handleBlur}
                                  required
                                  autoComplete="username"
                                  inputMode={isPhone ? 'tel' : 'email'}
                                  autoCapitalize="none"
                                  autoCorrect="off"
                                  spellCheck={false}
                                  className="real-input"
                                  style={{
                                    paddingLeft: isPhone ? '55px' : '0',
                                  }}
                                />
                              </div>
                              <ErrorMessage message={errors.identity} />
                              <AnimatePresence>
                                {showSuggestions && isLogin === loginPane && (
                                  <Motion.ul
                                    ref={loginPane ? loginEmailSuggestionsRef : registerEmailSuggestionsRef}
                                    className="auth-dropdown"
                                    aria-label={translateText("Predlozi email adresa")}
                                    onBlur={(e) => {
                                      if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== identityInputRef.current) setShowSuggestions(false);
                                    }}
                                    initial={{ opacity: 0, y: -10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -10 }}
                                    transition={{ duration: 0.15 }}
                                    data-lenis-prevent
                                  >
                                    {suggestions.map((s) => (
                                      <li key={s}>
                                        <button
                                          type="button"
                                          className="auth-email-option"
                                          tabIndex={identity.includes('@') ? -1 : 0}
                                          onKeyDown={handleSuggestionKeyDown}
                                          onFocus={keepSuggestionVisible}
                                          onMouseDown={(e) => e.preventDefault()}
                                          onClick={() => { selectSuggestion(s); identityInputRef.current?.focus(); }}
                                        >
                                          {translateText(s.split('@')[0])}
                                          <span className="domain">
                                            @{translateText(s.split('@')[1])}
                                          </span>
                                        </button>
                                      </li>
                                    ))}
                                  </Motion.ul>
                                )}
                              </AnimatePresence>
                            </label>
                            {isPhone && loginPane && <PhoneVerificationPicker value={phoneChannel} onChange={setPhoneChannel} channels={phoneChannels} disabled={loading} />}

                            {(!loginPane || showPassword) && (
                              <label className="field">
                                <span>{translateText("Lozinka")}</span>
                                <div
                                  className={`input auth-password-control ${
                                    errors.password ? 'input-error' : ''
                                  }`}
                                  onFocus={() => setErrors(previous => ({ ...previous, password: null }))}
                                  onBlur={(e) => {
                                    if (!e.currentTarget.contains(e.relatedTarget)) {
                                      setErrors(previous => ({ ...previous, password: validateField('password', password) }));
                                    }
                                  }}
                                >
                                  <Lock className="ico" size={18} />
                                  <input
                                    name="password"
                                    type={showPass ? 'text' : 'password'}
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={handlePasswordChange}
                                    required
                                    minLength={loginPane ? undefined : 8}
                                    autoComplete={
                                      loginPane
                                        ? 'current-password'
                                        : 'new-password'
                                    }
                                  />
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    aria-label={translateText(showPass ? 'Sakrij lozinku' : 'Prikaži lozinku')}
                                    aria-pressed={showPass}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => setShowPass((p) => !p)}
                                  >
                                    {showPass ? (
                                      <EyeOff size={18} />
                                    ) : (
                                      <Eye size={18} />
                                    )}
                                  </button>
                                </div>
                                {loginPane && <ErrorMessage message={errors.password} />}
                                {!loginPane && (
                                  <ul className={`auth-password-requirements ${errors.password ? 'has-error' : ''}`} aria-label={translateText("Uslovi za lozinku")}>
                                    {passwordRequirements.map(requirement => (
                                      <li key={requirement.label} className={requirement.met ? 'is-met' : ''}>
                                        <span className="auth-requirement-mark" aria-hidden="true">{translateText(requirement.met ? '✓' : '○')}</span>
                                        {translateText(requirement.label)}
                                        <span className="sr-only">{translateText(requirement.met ? ' — ispunjeno' : ' — nije ispunjeno')}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {!loginPane && errors.password && errors.password !== PASSWORD_RULE.message && <ErrorMessage message={errors.password} />}
                              </label>
                            )}
                            {loginPane && showPassword && (
                              <button
                                type="button"
                                className="auth-forgot-password"
                                onClick={openPasswordReset}
                                disabled={loading}
                              >{translateText("Zaboravili ste lozinku?")}</button>
                            )}
                            <Motion.button
                              className="btn-primary w-full"
                              disabled={loading || (isPhone && !phoneChannels[phoneChannel])}
                              whileTap={{ scale: 0.97 }}
                            >
                              {translateText(loading
                                ? loginPane
                                  ? 'Prijavljivanje...'
                                  : 'Kreiranje naloga...'
                                : loginPane
                                ? 'Prijavi se'
                                : 'Napravi nalog')}
                            </Motion.button>
                            <div
                              className={`oauth-row ${!loginPane ? 'oauth-row--register' : ''} ${
                                loginPane &&
                                ['google', 'passkey'].includes(lastLogin?.provider)
                                  ? 'oauth-row--has-last-used'
                                  : ''
                              }`}
                            >
                              <button
                                type="button"
                                className={`btn-oauth ${
                                  loginPane && lastLogin?.provider === 'google'
                                    ? 'btn-oauth--last-used'
                                    : ''
                                }`}
                                onClick={() => handleOauth('google')}
                                disabled={loading}
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  width="18"
                                  height="18"
                                  aria-hidden="true"
                                >
                                  <path
                                    fill="#EA4335"
                                    d="M12 10.2v3.9h5.5c-.2 1.3-1.7 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.6C16.9 3.1 14.7 2 12 2 6.9 2 3 5.9 3 11s3.9 9 9 9c5.2 0 8.6-3.7 8.6-8.9 0-.6-.1-1-.1-1.4H12z"
                                  />
                                </svg>
                                <span>{translateText("Google")}</span>
                                {loginPane && lastLogin?.provider === 'google' && (
                                  <small className="last-used-badge">{translateText("Poslednje korišćeno")}</small>
                                )}
                              </button>
                              {loginPane && (
                              <button
                                type="button"
                                className={`btn-oauth ${
                                  loginPane && lastLogin?.provider === 'passkey'
                                    ? 'btn-oauth--last-used'
                                    : ''
                                }`}
                                onClick={handlePasskey}
                                aria-label={translateText('Prijavi se Passkey-om')}
                                disabled={loading}
                              >
                                <Fingerprint
                                  size={20}
                                  className="text-primary"
                                />
                                <span className="passkey-label-desktop" aria-hidden="true">
                                  {translateText('Prijavi se Passkey-om')}
                                </span>
                                <span className="passkey-label-mobile" aria-hidden="true">{translateText('Passkey')}</span>
                                {loginPane && lastLogin?.provider === 'passkey' && (
                                  <small className="last-used-badge">{translateText("Poslednje korišćeno")}</small>
                                )}
                              </button>
                              )}
                              {!loginPane && <small className="oauth-note">{translateText('Passkey možete dodati nakon prijave, u podešavanjima bezbednosti naloga.')}</small>}
                            </div>
                          </form>
                        ) : pendingEmailVerify && !loginPane ? (
                          <div className="verify-box">
                            <h3>{translateText("Proveri email 📬")}</h3>
                            <p>{translateText("Poslali smo link za verifikaciju.")}</p>
                          </div>
                        ) : (
                          <form className="form" onSubmit={onConfirmCode}>
                            <div className="verify-box">{translateText("Na broj ")}{translateText(sentTo || 'telefona')}{translateText(phoneChannel === 'whatsapp' ? " poslali smo WhatsApp kod." : " poslali smo SMS kod.")}</div>
                            <label className="field">
                              <span>{translateText(phoneChannel === 'whatsapp' ? "WhatsApp kod" : "SMS kod")}</span>
                              <div className="input">
                                <ShieldCheck className="ico" size={18} />
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="one-time-code"
                                  pattern="[0-9]{6}"
                                  placeholder="123456"
                                  value={smsCode}
                                  onChange={(e) => setSmsCode(e.target.value)}
                                  required
                                  minLength={6}
                                  maxLength={6}
                                />
                              </div>
                            </label>
                            <Motion.button
                              className="btn-primary w-full"
                              disabled={loading}
                              whileTap={{ scale: 0.97 }}
                            >{translateText("Potvrdi kod")}</Motion.button>
                          </form>
                        ))}
                      </div>
                    </Motion.div>
                  ))}
                </div>
              </Motion.div>
              <div id="recaptcha-container" />
            </Motion.div>
          </Motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

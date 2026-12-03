import ProgressiveImage from './ui/ProgressiveImage.jsx';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import './WatchFinder.css';
import { motion as Motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Mars,
  Venus,
  Users,
  BriefcaseBusiness,
  Sparkles,
  Dumbbell,
  CircleHelp,
  Watch,
  Gem,
  Tag,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ProductCard from './ProductCard.jsx';
import { sellingPrice } from '../utils/productPrice.js';
import { catalogInvalidationEvent } from '../services/catalogResourceCache.js';
import { catalogApi } from '../services/dajaPlatform.js';

const MotionLink = Motion(Link);

const QUESTIONS = [
  {
    key: 'gender',
    title: 'Pol',
    paramKey: 'gender',
    options: [
      { label: 'Muški', value: 'MUŠKI' },
      { label: 'Ženski', value: 'ŽENSKI' },
      { label: 'Unisex', value: 'Unisex' },
      { label: 'Svejedno', value: '' },
    ],
  },
  {
    key: 'stil',
    title: 'Stil',
    paramKey: 'spec_stil',
    options: [
      { label: 'Poslovni', value: 'Poslovni' },
      { label: 'Casual', value: 'Casual' },
      { label: 'Sport', value: 'Sportski' },
      { label: 'Svejedno', value: '' },
    ],
  },
  {
    key: 'budzet',
    title: 'Budžet',
    paramKey: 'budget',
    options: [
      { label: 'Do 10000', value: '0-10000', range: [0, 10000] },
      { label: 'Do 20000', value: '0-20000', range: [0, 20000] },
      { label: 'Do 40000', value: '0-40000', range: [0, 40000] },
      { label: 'Svejedno', value: '' },
    ],
  },
  {
    key: 'brand',
    title: 'Brend',
    paramKey: 'brand',
    options: [
      { label: 'Casio', value: 'CASIO' },
      { label: 'Daniel Klein', value: 'DANIEL KLEIN' },
      { label: 'Q&Q', value: 'Q&Q' },
      { label: 'Svejedno', value: '' },
    ],
  },
  {
    key: 'precnik',
    title: 'Prečnik',
    paramKey: 'spec_precnik',
    options: [
      { label: '<36mm', value: '<36mm' },
      { label: '36–40mm', value: '36-40mm' },
      { label: '40–44mm', value: '40-44mm' },
      { label: 'Svejedno', value: '' },
    ],
  },
  {
    key: 'narukvica',
    title: 'Narukvica',
    paramKey: 'spec_narukvica',
    options: [
      { label: 'Čelik', value: 'Čelik' },
      { label: 'Koža', value: 'Koža' },
      { label: 'Silikon', value: 'Silikon' },
      { label: 'Svejedno', value: '' },
    ],
  },
];

const OPTION_VISUALS = {
  gender: [
    { icon: Mars },
    { icon: Venus },
    { icon: Users },
    { icon: CircleHelp },
  ],
  stil: [
    { icon: BriefcaseBusiness },
    { icon: Sparkles },
    { icon: Dumbbell },
    { icon: CircleHelp },
  ],
  brand: [
    { icon: Watch, logoSrc: '/images/casio-logo.png' },
    { icon: Gem, logoSrc: '/images/151917.svg' },
    { icon: Tag, logoSrc: '/images/Q&Q-Logo.png' },
    { icon: CircleHelp },
  ],
  precnik: [
    { sizeScale: 'small' },
    { sizeScale: 'medium' },
    { sizeScale: 'large' },
    {},
  ],
};

const SECTION_VARIANTS = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -14 },
};

const SECTION_VARIANTS_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const OPTIONS_GRID_VARIANTS = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.025,
    },
  },
  exit: {
    opacity: 0,
    transition: {
      staggerChildren: 0.02,
      staggerDirection: -1,
    },
  },
};

const OPTIONS_GRID_VARIANTS_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const CHIP_ITEM_VARIANTS = {
  initial: { opacity: 0, y: 10, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.985 },
};

const CHIP_ITEM_VARIANTS_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const RESULTS_GRID_VARIANTS = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.03,
    },
  },
  exit: { opacity: 0, y: -8 },
};

const RESULTS_GRID_VARIANTS_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const RESULT_ITEM_VARIANTS = {
  initial: { opacity: 0, y: 10, scale: 0.99 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -10, scale: 0.99 },
};

const RESULT_ITEM_VARIANTS_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const NOTE_CONTENT_VARIANTS = {
  initial: { opacity: 0, x: 8 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -6 },
};

const NOTE_CONTENT_VARIANTS_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};



function getOptionVisualKey(questionKey, optionIndex) {
  return `${questionKey}::${optionIndex}`;
}

function buildSearchParams(answers) {
  const sp = new URLSearchParams();

  QUESTIONS.forEach((q) => {
    const val = answers[q.key];
    if (!val || (Array.isArray(val) && val.length === 0)) return;

    if (q.key === 'budzet') {
      const opt = q.options.find((o) => o.value === val);
      if (opt) {
        const [min, max] = opt.range;
        if (min != null) sp.set('min', String(min));
        if (max != null) sp.set('max', String(max));
      }
      return;
    }

    if (q.type === 'multi') {
      val.forEach((v) => sp.append(q.paramKey, v));
      return;
    }

    if (q.paramKey === 'brand' && val === '') return; // "Bez preference"
    if (q.paramKey) sp.append(q.paramKey, val);
  });

  return sp;
}

const HELPERS = {
  gender: {
    help: 'Pol najčešće utiče na proporcije sata, širinu kućišta, dužinu kaiša i ukupan vizuelni balans na ruci. Muški modeli su obično veći i izraženiji, ženski često elegantniji i uži, dok unisex ostavlja najviše prostora za neutralan izbor bez strogih pravila.',
    tip: 'Ako biraš poklon ili nisi siguran koliko upečatljiv sat treba da bude na zglobu, unisex je često najsigurnija opcija jer pokriva i klasične i modernije proporcije bez previše rizika.',
  },
  stil: {
    help: 'Stil je najbrži način da suziš izbor jer određuje da li tražiš sat za svakodnevicu, kancelariju, aktivniji ritam ili upečatljiv statement komad. Od njega zavise oblik kućišta, kontrast brojčanika, prisustvo dodatnih funkcija i koliko sat deluje formalno ili opušteno na ruci.',
    tip: 'Ako sat treba da radi u više situacija tokom dana, kreni od casual ili minimal/retro pravca. Poslovni je bolji kada želiš čist i uredan izgled, dok sport i outdoor imaju smisla kada su ti otpornost, čitljivost i robusniji karakter važniji od formalnosti.',
  },
  budzet: {
    help: 'Budžet ne menja samo cenu, već i nivo završne obrade, kvalitet materijala, osećaj na ruci i širinu izbora između jednostavnih i ozbiljnijih modela. U nižim rangovima fokus je na praktičnim i pouzdanim satovima, dok viši budžet obično otvara bolje kućište, detaljniji brojčanik, kvalitetniju narukvicu i premium prisustvo.',
    tip: 'Ako tražiš najbolji odnos uloženog i dobijenog, srednji raspon je često najzahvalniji. Ako želiš da sat deluje ozbiljnije, luksuznije ili kao poklon koji treba da ostavi jači utisak, idi stepen iznad onoga što si prvobitno planirao.',
  },
  brand: {
    help: 'Svaki brend nosi drugačiji dizajnerski potpis i očekivanje od proizvoda. Neki su poznati po funkcionalnosti i izdržljivosti, neki po elegantnijem izgledu, a neki po dobroj svakodnevnoj vrednosti. Kada izabereš brend, mnogo brže dolaziš do modela koji vizuelno i praktično liče na ono što tražiš.',
    tip: 'Ako već znaš da ti se dopada određeni karakter sata, izbor brenda može odmah preseći pola kataloga. Ako još vagaš između više pravaca, slobodno ostavi “Svejedno” i pusti da stil i budžet prvo odrade glavno sužavanje.',
  },
  precnik: {
    help: 'Prečnik govori koliko će sat biti prisutan na zglobu i da li će delovati diskretno, uravnoteženo ili naglašeno. Manji modeli su elegantniji i lakši za nošenje uz formalniji stil, srednji raspon je najsvestraniji, dok veći prečnici daju sportskiji i izraženiji utisak.',
    tip: 'Ako ne znaš odakle da kreneš, 36–40mm je najbezbedniji izbor za većinu ljudi i stilova. Veći prečnici imaju smisla kada želiš jači vizuelni efekat ili robusniji karakter sata, ali mogu delovati prenaglašeno na užem zglobu.',
  },
  narukvica: {
    help: 'Narukvica ili kaiš u velikoj meri određuju kako sat izgleda, koliko je udoban i u kojim situacijama ga je najprirodnije nositi. Čelik deluje ozbiljnije i traje dugo, koža je klasična i elegantna, silikon je praktičan za aktivniji ritam, a platno i mesh daju opušteniji ili stilizovaniji karakter.',
    tip: 'Ako ti je važna svakodnevna praktičnost i lakše održavanje, čelik i silikon su najjednostavniji izbor. Ako ti je važniji utisak i stil na ruci, koža i mesh često daju više karaktera čak i kada je sam sat vrlo jednostavan.',
  },
};

export default function WatchFinder({
  autoStart = false,
  showIntro = true,
  fullWidth = false,
  className = '',
  layout = 'stack',
  variant = 'light',
}) {
  const { t: translateText, money } = useStorefront();

  const isSplit = layout === 'split';
  const isDark = variant === 'dark';
  const isEditorial = variant === 'editorial';
  const [viewportWidth, setViewportWidth] = useState(1280);
  const isPhoneViewport = viewportWidth <= 700;
  const isIntroViewport = viewportWidth <= 1024;
  const hasIntro = (showIntro && !isSplit) || isIntroViewport;
  const initialMode = hasIntro ? 'intro' : 'quiz';
  const [mode, setMode] = useState(initialMode); // intro | quiz | loading | results
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [results, setResults] = useState([]);
  const [submittedAnswers, setSubmittedAnswers] = useState({});
  const [optionLogoFallbacks, setOptionLogoFallbacks] = useState({});
  const request = useRef(null);
  const lastConfirmed = useRef(0);
  const [hasHigher, setHasHigher] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const loading = mode === 'loading';

  const totalSteps = QUESTIONS.length;
  const current = QUESTIONS[step];
  const modeDescription = (() => {
    if (mode === 'quiz')
      return 'Odgovori na par pitanja i odmah dobijaš jasne preporuke.';
    if (mode === 'results')
      return 'Predlozi po tvojim kriterijumima. Možeš ih otvoriti ili otići u katalog.';
    return '6 kratkih pitanja za brze predloge po stilu, budžetu i funkcijama.';
  })();
  const twoLinePromptTitle = (
    <>
      <span>{translateText("Zbunjuje te")}</span>
      <span>{translateText("Previše izbora?")}</span>
    </>
  );
  const asideTitle = isEditorial ? twoLinePromptTitle : 'Pronađi sat koji ti stvarno leži.';
  const headingTitle =
    mode === 'quiz'
      ? current.title
      : mode === 'results'
        ? 'Rezultati'
        : isDark
          ? 'Watch Finder'
          : 'Nađi svoj sat';
  const shouldReduceMotion = useReducedMotion();
  const canGoBack = mode === 'quiz' && (step > 0 || hasIntro);
  const sectionVariants = shouldReduceMotion ? SECTION_VARIANTS_REDUCED : SECTION_VARIANTS;
  const optionsGridVariants = shouldReduceMotion
    ? OPTIONS_GRID_VARIANTS_REDUCED
    : OPTIONS_GRID_VARIANTS;
  const chipItemVariants = shouldReduceMotion ? CHIP_ITEM_VARIANTS_REDUCED : CHIP_ITEM_VARIANTS;
  const resultsGridVariants = shouldReduceMotion
    ? RESULTS_GRID_VARIANTS_REDUCED
    : RESULTS_GRID_VARIANTS;
  const resultItemVariants = shouldReduceMotion
    ? RESULT_ITEM_VARIANTS_REDUCED
    : RESULT_ITEM_VARIANTS;
  const noteContentVariants = shouldReduceMotion
    ? NOTE_CONTENT_VARIANTS_REDUCED
    : NOTE_CONTENT_VARIANTS;
  const sectionTransition = shouldReduceMotion
    ? { duration: 0.18, ease: 'linear' }
    : { duration: 0.28, ease: [0.22, 1, 0.36, 1] };
  const chipMotionTransition = shouldReduceMotion
    ? { duration: 0.14 }
    : { type: 'spring', stiffness: 280, damping: 24, mass: 0.84 };
  const cardMotionTransition = shouldReduceMotion
    ? { duration: 0.14 }
    : { type: 'spring', stiffness: 210, damping: 25, mass: 0.9 };
  const buttonMotionTransition = shouldReduceMotion
    ? { duration: 0.12 }
    : { type: 'spring', stiffness: 300, damping: 24, mass: 0.82 };
  const rootInitial = false;
  const rootAnimate = shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 };
  const rootTransition = shouldReduceMotion
    ? { duration: 0.22, ease: 'linear' }
    : { duration: 0.36, ease: [0.22, 1, 0.36, 1] };
  const noteTransition = shouldReduceMotion
    ? { duration: 0.14, ease: 'linear' }
    : { duration: 0.22, ease: [0.22, 1, 0.36, 1] };
  const chipHoverAnimation = shouldReduceMotion
    ? undefined
    : isEditorial
      ? { y: -3, scale: 1.02 }
      : { y: -2, scale: 1.016 };
  const chipTapAnimation = shouldReduceMotion ? undefined : { scale: 0.975 };
  const buttonHoverAnimation = shouldReduceMotion ? undefined : { y: -1, scale: 1.01 };
  const buttonTapAnimation = shouldReduceMotion ? undefined : { scale: 0.985 };
  const cardHoverAnimation = shouldReduceMotion ? undefined : { y: -3, scale: 1.01 };
  const editorialNoteMotionKey = mode === 'quiz' ? `quiz-${current.key}` : mode;
  const activeHelper = mode === 'quiz' ? HELPERS[current.key] : null;
  const editorialNoteCopy =
    mode === 'quiz'
      ? activeHelper?.help ||
        'Odaberi opciju koja ti je najbliža. Sve možeš ponovo da prođeš bez gubitka toka.'
      : mode === 'results'
        ? 'Predlozi su složeni prema tvom izboru brenda, budžeta i detalja koje si označio tokom kviza.'
        : 'Kviz je namenjen brzom sužavanju izbora bez komplikovanih filtera i bez suvišnog skrolovanja.';
  const editorialNoteTip =
    mode === 'quiz'
      ? activeHelper?.tip || 'Ako si između dve opcije, izaberi onu kojoj više naginješ.'
      : mode === 'results'
        ? 'Ako želiš širi pregled, otvori katalog i nastavi od već primenjenih kriterijuma.'
        : 'Ne tražimo savršen odgovor, već smer koji vodi do boljih preporuka.';
  const showPhoneIntroOnly = isPhoneViewport && mode === 'intro';
  const showEditorialNote =
    isEditorial &&
    mode !== 'results' &&
    !showPhoneIntroOnly &&
    !(isIntroViewport && mode === 'intro');
  const showSelectionScreen = mode === 'loading' || mode === 'results';

  const handleStart = () => {
    setMode('quiz');
    setStep(0);
  };

  const handlePrev = () => {
    if (mode === 'quiz' && step === 0) {
      if (hasIntro) {
        setMode('intro');
      }
      return;
    }
    setStep((s) => Math.max(s - 1, 0));
  };

  const submitQuiz = useCallback(async (payload, higher = false, background = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (!background) {
      setSubmittedAnswers(payload);
      setExpanded(higher);
      setHasHigher(false);
      setFailed(false);
      setMode('loading');
    }
    try {
      const response = await catalogApi.recommendations(payload, higher, controller.signal);
      if (controller.signal.aborted) return;
      lastConfirmed.current = Date.now();
      setResults(response.items);
      setHasHigher(response.hasHigher && !higher);
    } catch {
      if (controller.signal.aborted) return;
      lastConfirmed.current = 0;
      if (background) {
        setResults(previous => previous.map(item => ({ ...item, _catalogStale: true })));
        return;
      }
      setResults([]);
      setFailed(true);
    }
    setMode('results');
  }, []);

  useEffect(() => {
    if (mode !== 'results' || failed) return;
    let timer;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(timer);
      const previousRequest = request.current;
      timer = window.setTimeout(() => {
        if (request.current === previousRequest && document.visibilityState === 'visible') {
          submitQuiz(submittedAnswers, expanded, true);
        }
      }, 50);
    };
    const onCatalog = event => {
      const detail = event.detail;
      if (detail?.scope !== 'listings' || detail.ready || detail.recheck) return;
      if (detail.changes?.length && detail.changes.every(change => change.department && change.department !== 'satovi')) return;
      lastConfirmed.current = 0;
      refresh();
    };
    const now = Date.now();
    const boundaries = results.flatMap(item => [item.saleValidUntil, item.nextSaleStartsAt])
      .map(Date.parse).filter(time => time > now);
    const nextChange = Math.min(...boundaries);
    const onVisible = () => {
      if (Date.now() - lastConfirmed.current >= 60_000 || Date.now() >= nextChange) refresh();
    };
    const expiry = boundaries.length ? window.setTimeout(refresh, Math.min(2147483647, nextChange - now + 5)) : null;
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('online',refresh);
    window.addEventListener(catalogInvalidationEvent,onCatalog);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      document.removeEventListener('visibilitychange',onVisible);
      window.removeEventListener('online',refresh);
      window.removeEventListener(catalogInvalidationEvent,onCatalog);
    };
  }, [mode, failed, results, submittedAnswers, expanded, submitQuiz]);

  const handleSelect = (key, value) => {
    const nextAnswers = { ...answers, [key]: value };
    setAnswers(nextAnswers);
    const isLast = step >= totalSteps - 1;
    if (isLast) {
      submitQuiz(nextAnswers);
    } else {
      setStep((s) => Math.min(s + 1, totalSteps - 1));
    }
  };

  const emptyResults = <div className="wf-empty">
    <p>{failed ? translateText('Preporuke trenutno nisu dostupne.') : submittedAnswers.budzet && !expanded
      ? translateText('Nema modela do {budget} koji odgovaraju tvojim izborima.', { budget: money(Number(submittedAnswers.budzet.split('-')[1])) })
      : translateText("Još uvek nema predloga — probaj druga pitanja.")}</p>
    {failed && <button className="btn" type="button" onClick={() => submitQuiz(submittedAnswers, expanded)}>{translateText('Pokušaj ponovo')}</button>}
    {hasHigher && <button className="btn" type="button" onClick={() => submitQuiz(submittedAnswers, true)}>{translateText('Prikaži i skuplje modele')}</button>}
  </div>;

  const handleReset = () => {
    request.current?.abort();
    setAnswers({});
    setSubmittedAnswers({});
    setResults([]);
    setOptionLogoFallbacks({});
    setStep(0);
    setMode(initialMode);
  };

  const setOptionLogoFallback = (questionKey, optionIndex) => {
    const optionKey = getOptionVisualKey(questionKey, optionIndex);
    setOptionLogoFallbacks((prev) => {
      if (prev[optionKey]) return prev;
      return { ...prev, [optionKey]: true };
    });
  };

  const renderOptionChip = (opt, optionIndex) => {
    const optionLabel = Array.isArray(opt.range) ? `${translateText('Do')} ${money(opt.range[1])}` : translateText(opt.label);
    const active = answers[current.key] === opt.value;
    const visual = OPTION_VISUALS[current.key]?.[optionIndex] || {};
    const Icon = visual.icon || null;
    const optionKey = getOptionVisualKey(current.key, optionIndex);
    const showLogo = Boolean(visual.logoSrc) && !optionLogoFallbacks[optionKey];
    const sizeScale = visual.sizeScale || null;
    const hasVisual = showLogo || Boolean(Icon) || Boolean(sizeScale);
    const isBrandLogoOnly = current.key === 'brand' && showLogo;

    return (
      <Motion.button
        key={opt.value || opt.label}
        type="button"
        variants={chipItemVariants}
        transition={chipMotionTransition}
        whileHover={chipHoverAnimation}
        whileTap={chipTapAnimation}
        className={`wf-chip ${active ? 'is-active' : ''} ${
          isBrandLogoOnly ? 'wf-chip--brand-logo-only' : ''
        }`}
        aria-label={optionLabel}
        onClick={() => handleSelect(current.key, opt.value)}
      >
        {hasVisual && (
          <span className={`wf-chip__iconWrap ${showLogo ? 'is-logo' : 'is-icon'}`} aria-hidden="true">
            {translateText(showLogo ? (
              <ProgressiveImage
                className="wf-chip__logo"
                src={visual.logoSrc}
                loading="eager" width={66} height={32}
                alt=""
                decoding="async"
                onError={() => setOptionLogoFallback(current.key, optionIndex)}
              />
            ) : sizeScale ? (
              <span className={`wf-chip__sizeScale wf-chip__sizeScale--${sizeScale}`}>
                <span className="wf-chip__sizeDot wf-chip__sizeDot--sm" />
                <span className="wf-chip__sizeDot wf-chip__sizeDot--md" />
                <span className="wf-chip__sizeDot wf-chip__sizeDot--lg" />
              </span>
            ) : (
              <Icon className="wf-chip__icon" />
            ))}
          </span>
        )}
        <span className={`wf-chip__label ${isBrandLogoOnly ? 'wf-chip__label--srOnly' : ''}`}>
          {optionLabel}
        </span>
      </Motion.button>
    );
  };

  const catalogHref = (() => {
    const sp = buildSearchParams(Object.keys(submittedAnswers).length ? submittedAnswers : answers);
    const qs = sp.toString();
    return qs ? `/catalog?${qs}` : '/catalog';
  })();

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleResize = () => setViewportWidth(window.innerWidth);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (mode === 'intro' && !hasIntro) {
      setMode('quiz');
    }
  }, [hasIntro, mode]);

  // Auto start quiz when requested
  React.useEffect(() => {
    if (autoStart && hasIntro && mode === 'intro' && !isIntroViewport) {
      setMode('quiz');
    }
  }, [autoStart, hasIntro, isIntroViewport, mode]);

  const rootClasses = ['watchfinder', className];
  if (fullWidth) rootClasses.push('watchfinder--full');
  rootClasses.push(isSplit ? 'watchfinder--split' : 'watchfinder--stack');
  if (isDark) rootClasses.push('watchfinder--dark');
  if (isEditorial) rootClasses.push('watchfinder--editorial');
  if (isPhoneViewport) rootClasses.push('watchfinder--phone');
  if (isIntroViewport) rootClasses.push('watchfinder--intro-range');
  if (mode === 'intro') rootClasses.push('watchfinder--intro-active');
  if (showSelectionScreen) rootClasses.push('watchfinder--selection-only');
  if (isPhoneViewport && mode !== 'intro') rootClasses.push('watchfinder--phone-active');

  if (showSelectionScreen) {
    return (
      <Motion.div
        className={rootClasses.join(' ').trim()}
        initial={rootInitial}
        animate={rootAnimate}
        transition={rootTransition}
      >
        <Motion.div className="wf-card" layout transition={cardMotionTransition}>
          <AnimatePresence mode="wait">
            {mode === 'loading' ? (
              <Motion.div
                key="selection-loading"
                variants={sectionVariants}
                initial={false}
                animate="animate"
                exit="exit"
                transition={sectionTransition}
                className="wf-selectionState wf-selectionState--loading"
              >
                <h2 className="wf-selectionTitle">{translateText("Pravimo selekciju za tebe…")}</h2>
                <p className="wf-selectionCopy">{translateText("Samo trenutak, proveravamo modele koji se najbolje poklapaju sa tvojim odgovorima.")}</p>
                <div className="wf-selectionLoader" aria-hidden="true" />
              </Motion.div>
            ) : (
              <Motion.div
                key="selection-results"
                variants={sectionVariants}
                initial={false}
                animate="animate"
                exit="exit"
                transition={sectionTransition}
                className="wf-selectionState wf-selectionState--resultsOnly"
              >
                <div className="wf-selectionHead">
                  <h2>{translateText("Evo tvojih rezultata")}</h2>
                  <p className="wf-selectionCopy wf-selectionCopy--split">
                    <span className="wf-selectionCopy__line">{translateText("Izdvojili smo modele koji najbolje prate tvoj stil i budžet.")}</span>
                    <span className="wf-selectionCopy__line">{translateText("Prelistaj predloge ili otvori celu kolekciju.")}</span>
                  </p>
                </div>

                {results.length === 0 ? (
                  emptyResults
                ) : (
                  <Motion.div
                    className="wf-results__grid"
                    variants={resultsGridVariants}
                    initial={false}
                    animate="animate"
                    exit="exit"
                  >
                    {results.map((p) => (
                      <Motion.div
                        variants={resultItemVariants}
                        key={p.id}
                        className="wf-catalogCard"
                        layout
                        transition={cardMotionTransition}
                      >
                        <ProductCard p={p} />
                      </Motion.div>
                    ))}
                  </Motion.div>
                )}

                <div className="wf-selectionActions">
                  <MotionLink
                    className="btn btn--primary"
                    to={catalogHref}
                    whileHover={buttonHoverAnimation}
                    whileTap={buttonTapAnimation}
                    transition={buttonMotionTransition}
                  >{translateText("Pogledaj sve ")}<ArrowRight size={16} />
                  </MotionLink>
                  <Motion.button
                    className="btn btn--ghost wf-iconBtn wf-reset"
                    onClick={handleReset}
                    aria-label={translateText("Restart")}
                    title={translateText("Restart")}
                    whileHover={buttonHoverAnimation}
                    whileTap={buttonTapAnimation}
                    transition={buttonMotionTransition}
                  >
                    <RotateCcw size={18} />
                  </Motion.button>
                </div>
              </Motion.div>
            )}
          </AnimatePresence>
        </Motion.div>
      </Motion.div>
    );
  }

  const resultsContent = (
    <>
      {loading && <div className="wf-skeleton">{translateText("Učitavanje predloga…")}</div>}

      {!loading && results.length === 0 && (
        emptyResults
      )}

      {!loading && results.length > 0 && (
        <Motion.div
          className="wf-results__grid"
          variants={resultsGridVariants}
          initial={false}
          animate="animate"
          exit="exit"
        >
          {results.map((p) => (
            <Motion.div
              variants={resultItemVariants}
              key={p.id}
              className="wf-card-mini"
              layout
              whileHover={cardHoverAnimation}
              transition={cardMotionTransition}
            >
              <Link to={`/product/${p.slug}`} className="wf-card-mini__img">
                <ProgressiveImage src={p.thumbnailUrl || p.image} alt={translateText(p.name)} loading="lazy" />
              </Link>
              <div className="wf-card-mini__body">
                <div className="wf-card-mini__brand">{translateText(p.brand)}</div>
                <Link to={`/product/${p.slug}`} className="wf-card-mini__name">
                  {translateText(p.name)}
                </Link>
                <div className="wf-card-mini__price">{p._catalogStale && <small>{translateText('Poslednja poznata cena · čeka potvrdu')} </small>}{money(sellingPrice(p))}</div>
              </div>
            </Motion.div>
          ))}
        </Motion.div>
      )}

    </>
  );

  return (
    <Motion.div
      className={rootClasses.join(' ').trim()}
      initial={rootInitial}
      animate={rootAnimate}
      transition={rootTransition}
    >
      <Motion.div className="wf-card" layout transition={cardMotionTransition}>
        {translateText(showPhoneIntroOnly ? (
          <Motion.div
            key="phone-intro"
            variants={sectionVariants}
            initial={false}
            animate="animate"
            exit="exit"
            transition={sectionTransition}
            className="wf-introSimple"
          >
            <h2 className="wf-intro__title wf-twoLineTitle">{translateText(twoLinePromptTitle)}</h2>
            <p className="wf-intro__copy">{translateText("Odgovori na par kratkih pitanja i odmah dobijaš predloge koji su stvarno za tebe.")}</p>
            <Motion.button
              className="btn btn--primary"
              onClick={handleStart}
              whileHover={buttonHoverAnimation}
              whileTap={buttonTapAnimation}
              transition={buttonMotionTransition}
            >{translateText("Pokreni pitanja ")}<ArrowRight size={16} />
            </Motion.button>
          </Motion.div>
        ) : isSplit ? (
          <div className="wf-grid">
            <div className="wf-aside">
              <div>
                <h2 className={isEditorial ? 'wf-twoLineTitle' : undefined}>{translateText(asideTitle)}</h2>
                <p className="lede wf-aside__lede">{translateText(modeDescription)}</p>
              </div>
              <div className="wf-aside__actions">
                <Motion.button
                  className="btn btn--ghost wf-iconBtn wf-reset"
                  onClick={handleReset}
                  aria-label={translateText("Resetuj kviz")}
                  title={translateText("Resetuj kviz")}
                  whileHover={buttonHoverAnimation}
                  whileTap={buttonTapAnimation}
                  transition={buttonMotionTransition}
                >
                  <RotateCcw size={18} />
                </Motion.button>
                <MotionLink
                  className="btn btn--primary"
                  to={catalogHref}
                  whileHover={buttonHoverAnimation}
                  whileTap={buttonTapAnimation}
                  transition={buttonMotionTransition}
                >{translateText("Pogledaj sve ")}<ArrowRight size={16} />
                </MotionLink>
              </div>
            </div>

            <Motion.div className="wf-pane" layout transition={cardMotionTransition}>
              <AnimatePresence mode="wait">
                {hasIntro && mode === 'intro' && (
                  <Motion.div
                    key="intro"
                    variants={sectionVariants}
                    initial={false}
                    animate="animate"
                    exit="exit"
                    transition={sectionTransition}
                    className="wf-introSimple"
                  >
                    <h3 className="wf-intro__title wf-twoLineTitle">{translateText(twoLinePromptTitle)}</h3>
                    <p className="wf-intro__copy">{translateText("Odgovori na par kratkih pitanja i odmah dobijaš preporuke po stilu, budžetu i detaljima koje tražiš.")}</p>
                    <Motion.button
                      className="btn btn--primary"
                      onClick={handleStart}
                      whileHover={buttonHoverAnimation}
                      whileTap={buttonTapAnimation}
                      transition={buttonMotionTransition}
                    >{translateText("Pokreni pitanja ")}<ArrowRight size={16} />
                    </Motion.button>
                  </Motion.div>
                )}

                {mode === 'quiz' && (
                  <Motion.div
                    key={current.key}
                    variants={sectionVariants}
                    initial={false}
                    animate="animate"
                    exit="exit"
                    transition={sectionTransition}
                    className="wf-step wf-questionCard"
                  >
                    {!isDark && (
                      <div className="wf-step__head">
                        {translateText(isEditorial ? (
                          <div className="wf-step__topRow">
                            <button
                              className="wf-backInline"
                              aria-label={translateText("Nazad")}
                              onClick={handlePrev}
                              disabled={!canGoBack}
                            >
                              <ArrowLeft size={22} />
                            </button>
                            <div className="wf-step__question">{translateText(current.title)}</div>
                          </div>
                        ) : (
                          (isSplit || isEditorial) && (
                            <div className="wf-step__question">{translateText(current.title)}</div>
                          )
                        ))}
                        {isEditorial && (
                          <p className="wf-step__hint">{translateText("Odaberi opciju koja najbolje opisuje ono što tražiš.")}</p>
                        )}
                      </div>
                    )}
                    <Motion.div
                      className="wf-options"
                      variants={optionsGridVariants}
                      initial={false}
                      animate="animate"
                      exit="exit"
                    >
                      {current.options.map(renderOptionChip)}
                    </Motion.div>
                    {!isEditorial && (
                      <div className="wf-help">
                        <p className="wf-help__title">{translateText("Need help?")}</p>
                        <p className="wf-help__copy">
                          {translateText(HELPERS[current.key]?.help ||
                            'Odaberi najbližu opciju – sve se može promeniti u rezultatima.')}
                        </p>
                        <p className="wf-help__tip">{translateText("Watch tip:")}{translateText(' ')}
                          {translateText(HELPERS[current.key]?.tip ||
                            'Pogledaj predloge pa doradi filtere u katalogu.')}
                        </p>
                      </div>
                    )}

                    {!isEditorial && (
                      <div className="wf-actions">
                        <button
                          className="btn btn--ghost wf-backOnly"
                          aria-label={translateText("Nazad")}
                          onClick={handlePrev}
                        >
                          <ArrowLeft size={16} />
                        </button>
                        <div className="wf-actions__right" />
                      </div>
                    )}
                  </Motion.div>
                )}

              </AnimatePresence>
            </Motion.div>
            {isDark && <div className="wf-illustration" aria-hidden="true" />}
          </div>
        ) : (
          <div className="wf-inner">
            <div className="wf-head">
              <div>
                <h2>{translateText(headingTitle)}</h2>
                <p className="lede">{translateText(modeDescription)}</p>
              </div>
            </div>

            <div className="wf-body">
              <AnimatePresence mode="wait">
                {hasIntro && mode === 'intro' && (
                  <Motion.div
                    key="intro"
                    variants={sectionVariants}
                    initial={false}
                    animate="animate"
                    exit="exit"
                    transition={sectionTransition}
                    className="wf-introSimple"
                  >
                    <h3 className="wf-intro__title wf-twoLineTitle">{translateText(twoLinePromptTitle)}</h3>
                    <p className="wf-intro__copy">{translateText("Odgovori na par kratkih pitanja i odmah dobijaš preporuke po stilu, budžetu i detaljima koje tražiš.")}</p>
                    <Motion.button
                      className="btn btn--primary"
                      onClick={handleStart}
                      whileHover={buttonHoverAnimation}
                      whileTap={buttonTapAnimation}
                      transition={buttonMotionTransition}
                    >{translateText("Pokreni pitanja ")}<ArrowRight size={16} />
                    </Motion.button>
                  </Motion.div>
                )}

                {mode === 'quiz' && (
                  <Motion.div
                    key={current.key}
                    variants={sectionVariants}
                    initial={false}
                    animate="animate"
                    exit="exit"
                    transition={sectionTransition}
                    className="wf-step wf-questionCard"
                  >
                    {!isDark && isEditorial && (
                      <div className="wf-step__head">
                        <div className="wf-step__topRow">
                          <button
                            className="wf-backInline"
                            aria-label={translateText("Nazad")}
                            onClick={handlePrev}
                            disabled={!canGoBack}
                          >
                            <ArrowLeft size={22} />
                          </button>
                          <div className="wf-step__question">{translateText(current.title)}</div>
                        </div>
                        {isEditorial && (
                          <p className="wf-step__hint">{translateText("Odaberi opciju koja najbolje opisuje ono što tražiš.")}</p>
                        )}
                      </div>
                    )}
                    <Motion.div
                      className="wf-options"
                      variants={optionsGridVariants}
                      initial={false}
                      animate="animate"
                      exit="exit"
                    >
                      {current.options.map(renderOptionChip)}
                    </Motion.div>
                    {!isEditorial && (
                      <div className="wf-help">
                        <p className="wf-help__title">{translateText("Need help?")}</p>
                        <p className="wf-help__copy">
                          {translateText(HELPERS[current.key]?.help ||
                            'Odaberi najbližu opciju – sve se može promeniti u rezultatima.')}
                        </p>
                        <p className="wf-help__tip">{translateText("Watch tip:")}{translateText(' ')}
                          {translateText(HELPERS[current.key]?.tip ||
                            'Pogledaj predloge pa doradi filtere u katalogu.')}
                        </p>
                      </div>
                    )}

                    {!isEditorial && (
                      <div className="wf-actions">
                        <button
                          className="btn btn--ghost wf-backOnly"
                          aria-label={translateText("Nazad")}
                          onClick={handlePrev}
                        >
                          <ArrowLeft size={16} />
                        </button>
                        <div className="wf-actions__right" />
                      </div>
                    )}
                  </Motion.div>
                )}
              </AnimatePresence>
            </div>
            {isDark && <div className="wf-illustration" aria-hidden="true" />}
          </div>
        ))}

        {showEditorialNote && (
          <div className="wf-editorialNote wf-editorialNote--full">
            <div className="wf-editorialNote__lead">{translateText("Treba ti pomoć?")}</div>
            <AnimatePresence mode="wait" initial={false}>
              <Motion.div
                key={editorialNoteMotionKey}
                className="wf-editorialNote__content"
                variants={noteContentVariants}
                initial={false}
                animate="animate"
                exit="exit"
                transition={noteTransition}
              >
                <p className="wf-editorialNote__copy">{translateText(editorialNoteCopy)}</p>
                <p className="wf-editorialNote__tip">{translateText(editorialNoteTip)}</p>
              </Motion.div>
            </AnimatePresence>
          </div>
        )}

        {isEditorial && (
          <AnimatePresence>
            {mode === 'results' && (
              <Motion.div
                key="results-grid-editorial"
                className="wf-results wf-results--editorial wf-results--inline"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={sectionTransition}
              >
                {translateText(resultsContent)}
              </Motion.div>
            )}
          </AnimatePresence>
        )}
      </Motion.div>

      <AnimatePresence>
        {!isEditorial && mode === 'results' && (
          <Motion.div
            key="results-grid"
            className={`wf-results ${isDark ? 'wf-results--on-dark' : ''} ${
              isEditorial ? 'wf-results--editorial' : ''
            }`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={sectionTransition}
          >
            {translateText(resultsContent)}
          </Motion.div>
        )}
      </AnimatePresence>
    </Motion.div>
  );
}

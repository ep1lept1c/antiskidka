import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  ChallengePayload,
  GiftOfferRewrite,
  LeverId,
  NicheId,
  ScenarioAssumptions,
  ScenarioInputs,
} from './contracts';
import { NICHE_PRESETS, createInitialScenario, getPreset } from './content/presets';
import { buildChallengeQuestion, generateActionKit } from './core/actionKit';
import { decodeHash, encodeScenarioHash } from './core/codec';
import { calculateReport } from './core/finance';
import { formatPct, formatRub } from './core/format';
import { sanitizeScenario } from './core/validation';
import { ActionPlan } from './components/ActionPlan';
import { ChallengeBanner } from './components/ChallengeBanner';
import { DiscountReceipt } from './components/DiscountReceipt';
import { GrowthLevers } from './components/GrowthLevers';
import { Hero } from './components/Hero';
import { MethodologyFooter } from './components/MethodologyFooter';
import { RetentionTest } from './components/RetentionTest';
import { ScenarioControls } from './components/ScenarioControls';
import { SegmentedRadioGroup } from './components/SegmentedRadioGroup';
import { SharePanel } from './components/SharePanel';
import { Waterfall } from './components/Waterfall';

type AppAction =
  | { type: 'SELECT_NICHE'; niche: NicheId }
  | {
      type: 'SET_FIELD';
      key: keyof Omit<ScenarioInputs, 'niche' | 'assumptions' | 'enabledLevers'>;
      value: number;
    }
  | {
      type: 'SET_ASSUMPTION';
      key: keyof ScenarioAssumptions;
      value: ScenarioAssumptions[keyof ScenarioAssumptions];
    }
  | { type: 'APPLY_GIFT_REWRITE'; rewrite: GiftOfferRewrite }
  | { type: 'TOGGLE_LEVER'; id: LeverId }
  | { type: 'RESET_PRESET' }
  | { type: 'LOAD_FROM_HASH'; inputs: ScenarioInputs; isCustomEdited: boolean };

interface AppState {
  inputs: ScenarioInputs;
  isCustomEdited: boolean;
  needsHashSync: boolean;
}

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SELECT_NICHE':
      return {
        inputs: sanitizeScenario(createInitialScenario(action.niche)),
        isCustomEdited: false,
        needsHashSync: false,
      };
    case 'SET_FIELD': {
      const next = sanitizeScenario({
        ...state.inputs,
        [action.key]: Number.isFinite(action.value) ? action.value : state.inputs[action.key],
      });
      return {
        inputs: next,
        isCustomEdited: true,
        needsHashSync: true,
      };
    }
    case 'SET_ASSUMPTION': {
      const next = sanitizeScenario({
        ...state.inputs,
        assumptions: {
          ...state.inputs.assumptions,
          [action.key]: action.value,
        },
      });
      return {
        inputs: next,
        isCustomEdited: true,
        needsHashSync: true,
      };
    }
    case 'APPLY_GIFT_REWRITE': {
      const next = sanitizeScenario({
        ...state.inputs,
        discountRate: action.rewrite.promoDiscountRate,
        assumptions: {
          ...state.inputs.assumptions,
          giftCost: action.rewrite.giftCost,
          giftPerceivedValue: action.rewrite.perceivedValue,
          selectedRewriteId: action.rewrite.id,
        },
        enabledLevers: {
          ...state.inputs.enabledLevers,
          gift: true,
        },
      });
      return {
        inputs: next,
        isCustomEdited: true,
        needsHashSync: true,
      };
    }
    case 'TOGGLE_LEVER': {
      const next = sanitizeScenario({
        ...state.inputs,
        enabledLevers: {
          ...state.inputs.enabledLevers,
          [action.id]: !state.inputs.enabledLevers[action.id],
        },
      });
      return {
        inputs: next,
        isCustomEdited: true,
        needsHashSync: true,
      };
    }
    case 'RESET_PRESET':
      return {
        inputs: sanitizeScenario(createInitialScenario(state.inputs.niche)),
        isCustomEdited: false,
        needsHashSync: false,
      };
    case 'LOAD_FROM_HASH':
      return {
        inputs: sanitizeScenario(action.inputs),
        isCustomEdited: action.isCustomEdited,
        needsHashSync: false,
      };
  }
}

function parseLocationHash(rawHash: string): {
  initialState: AppState;
  incomingChallenge: ChallengePayload | null;
  warning: string | null;
} {
  const decoded = decodeHash(rawHash);
  if (decoded.kind === 'scenario') {
    return {
      initialState: {
        inputs: sanitizeScenario(decoded.inputs),
        isCustomEdited: true,
        needsHashSync: false,
      },
      incomingChallenge: null,
      warning: decoded.warning,
    };
  }
  if (decoded.kind === 'challenge') {
    const base = createInitialScenario(decoded.challenge.niche);
    // Align proportionalCostShare with the challenge quiz's unchanged-cost assumption (P2.11)
    const aligned = sanitizeScenario({
      ...base,
      discountRate: decoded.challenge.discountRate,
      marginRate: decoded.challenge.marginRate,
      avgCheck: decoded.challenge.avgCheck,
      assumptions: {
        ...base.assumptions,
        proportionalCostShare: 0,
        giftCost: decoded.challenge.giftCost,
      },
    });
    return {
      initialState: {
        inputs: aligned,
        isCustomEdited: false,
        needsHashSync: false,
      },
      incomingChallenge: decoded.challenge,
      warning: decoded.warning,
    };
  }
  if (decoded.kind === 'invalid') {
    return {
      initialState: {
        inputs: sanitizeScenario(createInitialScenario('salon')),
        isCustomEdited: false,
        needsHashSync: false,
      },
      incomingChallenge: null,
      warning: decoded.warning,
    };
  }
  return {
    initialState: {
      inputs: sanitizeScenario(createInitialScenario('salon')),
      isCustomEdited: false,
      needsHashSync: false,
    },
    incomingChallenge: null,
    warning: null,
  };
}

function initFromLocation() {
  if (typeof window === 'undefined') {
    return parseLocationHash('');
  }
  return parseLocationHash(window.location.hash);
}

function replaceUrlCleanHash(nextHash: string | null) {
  if (typeof window === 'undefined') return;
  if (nextHash) {
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  } else if (window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

function scrollToId(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function App() {
  const boot = useMemo(() => initFromLocation(), []);
  const [state, dispatch] = useReducer(reducer, boot.initialState);
  const [incomingChallenge, setIncomingChallenge] = useState<ChallengePayload | null>(
    boot.incomingChallenge,
  );
  const [previewChallenge, setPreviewChallenge] = useState<ChallengePayload | null>(null);
  const [warning, setWarning] = useState<string | null>(boot.warning);
  const [horizon, setHorizon] = useState<'monthly' | 'annual'>('annual');
  const [scenarioRevision, setScenarioRevision] = useState<number>(0);
  const [previewNonce, setPreviewNonce] = useState<number>(0);
  const syncTimer = useRef<number | null>(null);

  const cancelPendingHashSync = useCallback(() => {
    if (syncTimer.current !== null) {
      window.clearTimeout(syncTimer.current);
      syncTimer.current = null;
    }
  }, []);

  const report = useMemo(() => calculateReport(state.inputs), [state.inputs]);
  const sanitized = report.sanitizedInputs;
  const activePreset = useMemo(() => getPreset(sanitized.niche), [sanitized.niche]);
  const actionKit = useMemo(() => generateActionKit(sanitized, report), [sanitized, report]);

  const activeChallenge = previewChallenge ?? incomingChallenge;
  const challengeQuestion = useMemo(
    () => (activeChallenge ? buildChallengeQuestion(activeChallenge) : null),
    [activeChallenge],
  );
  const challengeKey = previewChallenge
    ? `preview-${previewNonce}-${previewChallenge.niche}-${previewChallenge.discountRate}-${previewChallenge.marginRate}-${previewChallenge.avgCheck}-${previewChallenge.giftCost}`
    : incomingChallenge
      ? `incoming-${scenarioRevision}-${incomingChallenge.niche}-${incomingChallenge.discountRate}-${incomingChallenge.marginRate}-${incomingChallenge.avgCheck}-${incomingChallenge.giftCost}`
      : 'none';

  // Sync local edits to URL hash (debounced 300ms, replaceState to avoid history spam)
  useEffect(() => {
    if (!state.needsHashSync || incomingChallenge) return;
    cancelPendingHashSync();
    syncTimer.current = window.setTimeout(() => {
      syncTimer.current = null;
      const nextHash = encodeScenarioHash(sanitized);
      replaceUrlCleanHash(nextHash);
    }, 300);
    return cancelPendingHashSync;
  }, [sanitized, state.needsHashSync, incomingChallenge, cancelPendingHashSync]);

  // React to external same-document hash navigation (P2.3)
  useEffect(() => {
    const handleHashChange = () => {
      cancelPendingHashSync();
      const parsed = parseLocationHash(window.location.hash);
      dispatch({
        type: 'LOAD_FROM_HASH',
        inputs: parsed.initialState.inputs,
        isCustomEdited: parsed.initialState.isCustomEdited,
      });
      setIncomingChallenge(parsed.incomingChallenge);
      setPreviewChallenge(null);
      setWarning(parsed.warning);
      setScenarioRevision((rev) => rev + 1);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [cancelPendingHashSync]);

  // Any local scenario edit exits incoming-challenge mode so edits synchronize to URL (P2.2)
  const dispatchLocalEdit = useCallback(
    (action: Extract<AppAction, { type: 'SET_FIELD' | 'SET_ASSUMPTION' | 'APPLY_GIFT_REWRITE' | 'TOGGLE_LEVER' }>) => {
      if (incomingChallenge) {
        setIncomingChallenge(null);
      }
      if (warning) {
        setWarning(null);
      }
      dispatch(action);
    },
    [incomingChallenge, warning],
  );

  const handleSelectNiche = useCallback(
    (niche: NicheId) => {
      cancelPendingHashSync();
      setIncomingChallenge(null);
      setPreviewChallenge(null);
      setWarning(null);
      setScenarioRevision((rev) => rev + 1);
      dispatch({ type: 'SELECT_NICHE', niche });
      // Replace any previous private hash with a clean preset hash (P1.6)
      const cleanPreset = createInitialScenario(niche);
      replaceUrlCleanHash(encodeScenarioHash(cleanPreset));
    },
    [cancelPendingHashSync],
  );

  const handleResetPreset = useCallback(() => {
    cancelPendingHashSync();
    setIncomingChallenge(null);
    setPreviewChallenge(null);
    setWarning(null);
    setScenarioRevision((rev) => rev + 1);
    dispatch({ type: 'RESET_PRESET' });
    // Clear previous private hash on reset (clean root for default salon, clean preset hash otherwise) (P1.6)
    if (sanitized.niche === 'salon') {
      replaceUrlCleanHash(null);
    } else {
      replaceUrlCleanHash(encodeScenarioHash(createInitialScenario(sanitized.niche)));
    }
  }, [cancelPendingHashSync, sanitized.niche]);

  const handleDismissChallenge = useCallback(
    (scrollToInputs: boolean) => {
      if (previewChallenge) {
        setPreviewChallenge(null);
      } else if (incomingChallenge) {
        cancelPendingHashSync();
        setIncomingChallenge(null);
        setWarning(null);
        // Replace #challenge hash so refresh does not reopen a dismissed banner (P2.2)
        replaceUrlCleanHash(encodeScenarioHash(sanitized));
      }
      if (scrollToInputs) {
        scrollToId('sec-inputs');
      }
    },
    [previewChallenge, incomingChallenge, cancelPendingHashSync, sanitized],
  );

  const handlePreviewChallenge = (niche: NicheId) => {
    const preset = getPreset(niche);
    const payload: ChallengePayload =
      niche === sanitized.niche
        ? {
            niche,
            discountRate: sanitized.discountRate,
            marginRate: sanitized.marginRate,
            avgCheck: sanitized.avgCheck,
            giftCost: sanitized.assumptions.giftCost,
          }
        : {
            niche,
            discountRate: preset.defaults.discountRate,
            marginRate: preset.defaults.marginRate,
            avgCheck: preset.defaults.avgCheck,
            giftCost: preset.defaults.assumptions.giftCost,
          };
    setPreviewNonce((n) => n + 1);
    setPreviewChallenge(payload);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  return (
    <>
      <header className="site-header">
        <div className="container site-header__inner">
          <div className="brand-mark">
            <span className="brand-mark__title">Антискидка</span>
            <span className="brand-mark__sub">
              инструмент для экосистемы{' '}
              <a href="https://world.svpanov.ru/" target="_blank" rel="noopener noreferrer">
                «Бизнес пА-новому»
              </a>
            </span>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="header-link-btn"
              onClick={() => scrollToId('sec-methodology')}
            >
              Как считаем
            </button>
            <button
              type="button"
              className="header-link-btn header-link-btn--accent"
              onClick={() => scrollToId('sec-share')}
            >
              Поделиться ↗
            </button>
          </div>
        </div>
      </header>

      {warning && (
        <div className="notice-bar" role="status">
          <div className="container notice-bar__inner">
            <span>{warning}</span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setWarning(null)}
            >
              Понятно
            </button>
          </div>
        </div>
      )}

      {challengeQuestion && (
        <ChallengeBanner
          key={challengeKey}
          question={challengeQuestion}
          onStartOwn={() => handleDismissChallenge(true)}
          onDismiss={() => handleDismissChallenge(false)}
        />
      )}

      <main>
        <Hero
          inputs={sanitized}
          report={report}
          presets={NICHE_PRESETS}
          isCustomEdited={state.isCustomEdited}
          resetKey={scenarioRevision}
          onSelectNiche={handleSelectNiche}
          onChangeDiscountRate={(rate) =>
            dispatchLocalEdit({ type: 'SET_FIELD', key: 'discountRate', value: rate })
          }
          onChangeMarginRate={(rate) =>
            dispatchLocalEdit({ type: 'SET_FIELD', key: 'marginRate', value: rate })
          }
          onScrollToInputs={() => scrollToId('sec-inputs')}
          onScrollToRetention={() => scrollToId('sec-retention')}
        />

        <ScenarioControls
          inputs={sanitized}
          report={report}
          resetKey={scenarioRevision}
          onUpdateField={(key, value) => dispatchLocalEdit({ type: 'SET_FIELD', key, value })}
          onUpdateAssumption={(key, value) =>
            dispatchLocalEdit({ type: 'SET_ASSUMPTION', key, value })
          }
          onResetPreset={handleResetPreset}
          onScrollToWaterfall={() => scrollToId('sec-levers')}
        />

        <DiscountReceipt
          inputs={sanitized}
          report={report}
          preset={activePreset}
          onApplyGiftRewrite={(rewrite) =>
            dispatchLocalEdit({ type: 'APPLY_GIFT_REWRITE', rewrite })
          }
        />

        <RetentionTest
          inputs={sanitized}
          report={report}
          onChangeRetentionShare={(share) =>
            dispatchLocalEdit({ type: 'SET_ASSUMPTION', key: 'retentionShare', value: share })
          }
        />

        <section id="sec-levers" className="section" aria-labelledby="levers-title">
          <div className="container">
            <div className="section__header" style={{ marginBottom: 24 }}>
              <p className="eyebrow">05&nbsp;— Рычаги без рекламы и&nbsp;скидок</p>
              <h2 id="levers-title" className="section__title">
                Где лежат скрытые деньги вашей клиентской базы
              </h2>
              <p className="section__lead">
                Включайте и&nbsp;выключайте механики&nbsp;— водопад пересчитает суммарный эффект без
                двойного счёта. Спящая база считается разовым касанием, а&nbsp;не&nbsp;умножается
                на&nbsp;12.
              </p>
            </div>

            <SegmentedRadioGroup
              ariaLabel="Горизонт расчёта"
              value={horizon}
              onChange={setHorizon}
              options={[
                { value: 'annual', label: 'За 12 когорт (год)' },
                { value: 'monthly', label: 'Первая когорта (мес)' },
              ]}
            />

            <div className="levers-layout">
              <GrowthLevers
                report={report}
                horizon={horizon}
                onToggleLever={(id) => dispatchLocalEdit({ type: 'TOGGLE_LEVER', id })}
              />
              <Waterfall report={report} horizon={horizon} />
            </div>
          </div>
        </section>

        <ActionPlan kit={actionKit} />

        <SharePanel
          inputs={sanitized}
          report={report}
          kit={actionKit}
          presets={NICHE_PRESETS}
          onPreviewChallenge={handlePreviewChallenge}
        />

        <MethodologyFooter />
      </main>

      {/* Mobile Sticky Summary Bar */}
      <div className="mobile-sticky-bar">
        <div>
          <div className="mobile-sticky-bar__val">
            {formatRub(report.totalFirstCohortDelta, { signed: true, approx: true })} (1-я когорта)
            {report.monthlyDeltaPct !== null
              ? ` · ${formatPct(report.monthlyDeltaPct, { signed: true, decimals: 0 })}`
              : ''}
          </div>
          <div className="mobile-sticky-bar__label tnum">
            {report.levers.reactivation.enabled && report.levers.reactivation.isApplicable
              ? 'Вкл. разовый возврат · за 12 когорт: '
              : 'За 12 когорт: '}
            {formatRub(report.totalTwelveCohortDelta, {
              signed: true,
              approx: true,
              compact: true,
            })}
          </div>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => scrollToId('sec-levers')}
        >
          Рычаги ↓
        </button>
      </div>
    </>
  );
}

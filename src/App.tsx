import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  ChallengePayload,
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
import { ActionPlan } from './components/ActionPlan';
import { ChallengeBanner } from './components/ChallengeBanner';
import { DiscountReceipt } from './components/DiscountReceipt';
import { GrowthLevers } from './components/GrowthLevers';
import { Hero } from './components/Hero';
import { MethodologyFooter } from './components/MethodologyFooter';
import { RetentionTest } from './components/RetentionTest';
import { ScenarioControls } from './components/ScenarioControls';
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
  | { type: 'APPLY_GIFT_REWRITE'; giftCost: number; perceivedValue: number }
  | { type: 'TOGGLE_LEVER'; id: LeverId }
  | { type: 'RESET_PRESET' }
  | { type: 'LOAD_SCENARIO'; inputs: ScenarioInputs };

interface AppState {
  inputs: ScenarioInputs;
  isCustomEdited: boolean;
}

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SELECT_NICHE':
      return {
        inputs: createInitialScenario(action.niche),
        isCustomEdited: false,
      };
    case 'SET_FIELD':
      return {
        inputs: {
          ...state.inputs,
          [action.key]: Number.isFinite(action.value) ? action.value : state.inputs[action.key],
        },
        isCustomEdited: true,
      };
    case 'SET_ASSUMPTION':
      return {
        inputs: {
          ...state.inputs,
          assumptions: {
            ...state.inputs.assumptions,
            [action.key]: action.value,
          },
        },
        isCustomEdited: true,
      };
    case 'APPLY_GIFT_REWRITE':
      return {
        inputs: {
          ...state.inputs,
          assumptions: {
            ...state.inputs.assumptions,
            giftCost: action.giftCost,
            giftPerceivedValue: action.perceivedValue,
          },
          enabledLevers: {
            ...state.inputs.enabledLevers,
            gift: true,
          },
        },
        isCustomEdited: true,
      };
    case 'TOGGLE_LEVER':
      return {
        inputs: {
          ...state.inputs,
          enabledLevers: {
            ...state.inputs.enabledLevers,
            [action.id]: !state.inputs.enabledLevers[action.id],
          },
        },
        isCustomEdited: true,
      };
    case 'RESET_PRESET':
      return {
        inputs: createInitialScenario(state.inputs.niche),
        isCustomEdited: false,
      };
    case 'LOAD_SCENARIO':
      return {
        inputs: action.inputs,
        isCustomEdited: true,
      };
  }
}

function initFromLocation(): {
  initialState: AppState;
  initialChallenge: ChallengePayload | null;
  initialWarning: string | null;
} {
  if (typeof window === 'undefined') {
    return {
      initialState: { inputs: createInitialScenario('salon'), isCustomEdited: false },
      initialChallenge: null,
      initialWarning: null,
    };
  }

  const decoded = decodeHash(window.location.hash);
  if (decoded.kind === 'scenario') {
    return {
      initialState: { inputs: decoded.inputs, isCustomEdited: true },
      initialChallenge: null,
      initialWarning: decoded.warning,
    };
  }
  if (decoded.kind === 'challenge') {
    const base = createInitialScenario(decoded.challenge.niche);
    return {
      initialState: {
        inputs: {
          ...base,
          discountRate: decoded.challenge.discountRate,
          marginRate: decoded.challenge.marginRate,
          avgCheck: decoded.challenge.avgCheck,
          assumptions: {
            ...base.assumptions,
            giftCost: decoded.challenge.giftCost,
          },
        },
        isCustomEdited: false,
      },
      initialChallenge: decoded.challenge,
      initialWarning: decoded.warning,
    };
  }
  if (decoded.kind === 'invalid') {
    return {
      initialState: { inputs: createInitialScenario('salon'), isCustomEdited: false },
      initialChallenge: null,
      initialWarning: decoded.warning,
    };
  }
  return {
    initialState: { inputs: createInitialScenario('salon'), isCustomEdited: false },
    initialChallenge: null,
    initialWarning: null,
  };
}

function scrollToId(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function App() {
  const boot = useMemo(() => initFromLocation(), []);
  const [state, dispatch] = useReducer(reducer, boot.initialState);
  const [challengePayload, setChallengePayload] = useState<ChallengePayload | null>(
    boot.initialChallenge,
  );
  const [warning, setWarning] = useState<string | null>(boot.initialWarning);
  const [horizon, setHorizon] = useState<'monthly' | 'annual'>('annual');
  const syncTimer = useRef<number | null>(null);

  const report = useMemo(() => calculateReport(state.inputs), [state.inputs]);
  const sanitized = report.sanitizedInputs;
  const activePreset = useMemo(() => getPreset(sanitized.niche), [sanitized.niche]);
  const actionKit = useMemo(() => generateActionKit(sanitized, report), [sanitized, report]);
  const challengeQuestion = useMemo(
    () => (challengePayload ? buildChallengeQuestion(challengePayload) : null),
    [challengePayload],
  );

  // Sync edited state to URL hash (debounced 300ms, replaceState to avoid history spam)
  useEffect(() => {
    if (!state.isCustomEdited || challengePayload) return;
    if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      const nextHash = encodeScenarioHash(sanitized);
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    }, 300);
    return () => {
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    };
  }, [sanitized, state.isCustomEdited, challengePayload]);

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
    setChallengePayload(payload);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
          question={challengeQuestion}
          onStartOwn={() => {
            setChallengePayload(null);
            scrollToId('sec-inputs');
          }}
          onDismiss={() => setChallengePayload(null)}
        />
      )}

      <main>
        <Hero
          inputs={sanitized}
          report={report}
          presets={NICHE_PRESETS}
          isCustomEdited={state.isCustomEdited}
          onSelectNiche={(niche) => dispatch({ type: 'SELECT_NICHE', niche })}
          onChangeDiscountPct={(pct) =>
            dispatch({ type: 'SET_FIELD', key: 'discountRate', value: pct / 100 })
          }
          onChangeMarginPct={(pct) =>
            dispatch({ type: 'SET_FIELD', key: 'marginRate', value: pct / 100 })
          }
          onScrollToInputs={() => scrollToId('sec-inputs')}
          onScrollToRetention={() => scrollToId('sec-retention')}
        />

        <ScenarioControls
          inputs={sanitized}
          report={report}
          onUpdateField={(key, value) => dispatch({ type: 'SET_FIELD', key, value })}
          onUpdateAssumption={(key, value) => dispatch({ type: 'SET_ASSUMPTION', key, value })}
          onResetPreset={() => dispatch({ type: 'RESET_PRESET' })}
          onScrollToWaterfall={() => scrollToId('sec-levers')}
        />

        <DiscountReceipt
          inputs={sanitized}
          report={report}
          preset={activePreset}
          onApplyGiftRewrite={(giftCost, perceivedValue) =>
            dispatch({ type: 'APPLY_GIFT_REWRITE', giftCost, perceivedValue })
          }
        />

        <RetentionTest
          inputs={sanitized}
          report={report}
          onChangeRetentionShare={(share) =>
            dispatch({ type: 'SET_ASSUMPTION', key: 'retentionShare', value: share })
          }
        />

        <section id="sec-levers" className="section" aria-labelledby="levers-title">
          <div className="container">
            <div className="section__header" style={{ marginBottom: 24 }}>
              <p className="eyebrow">05 — Рычаги без рекламы и скидок</p>
              <h2 id="levers-title" className="section__title">
                Где лежат скрытые деньги вашей клиентской базы
              </h2>
              <p className="section__lead">
                Включайте и&nbsp;выключайте механики — водопад пересчитает суммарный эффект без
                двойного счёта. Спящая база считается разовым касанием, а&nbsp;не&nbsp;умножается
                на&nbsp;12.
              </p>
            </div>

            <div className="horizon-switch" role="group" aria-label="Горизонт расчёта">
              <button
                type="button"
                className={`seg-btn${horizon === 'annual' ? ' seg-btn--active' : ''}`}
                onClick={() => setHorizon('annual')}
              >
                За 12 когорт (год)
              </button>
              <button
                type="button"
                className={`seg-btn${horizon === 'monthly' ? ' seg-btn--active' : ''}`}
                onClick={() => setHorizon('monthly')}
              >
                Первая когорта (мес)
              </button>
            </div>

            <div className="levers-layout">
              <GrowthLevers
                report={report}
                horizon={horizon}
                onToggleLever={(id) => dispatch({ type: 'TOGGLE_LEVER', id })}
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
            {formatRub(report.totalFirstCohortDelta, { signed: true, approx: true })}/когорта
            {report.monthlyDeltaPct !== null
              ? ` · ${formatPct(report.monthlyDeltaPct, { signed: true, decimals: 0 })}`
              : ''}
          </div>
          <div className="mobile-sticky-bar__label tnum">
            За 12 когорт:{' '}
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

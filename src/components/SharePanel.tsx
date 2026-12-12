import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActionKit,
  CardPrivacyMode,
  FinancialReport,
  NicheId,
  NichePreset,
  ScenarioInputs,
} from '../contracts';
import { buildChallengeQuestion, buildShareCardModel } from '../core/actionKit';
import { encodeChallengeHash, encodeScenarioHash } from '../core/codec';
import { formatInt } from '../core/format';
import { buildMarkdownReport, buildPlanAndScriptsMarkdown } from '../export/markdown';
import {
  buildAbsoluteUrlWithHash,
  buildTelegramShareUrl,
  copyTextWithFallback,
  downloadMarkdownFile,
  shareOrDownloadPng,
} from '../export/share';
import { renderShareCardDataUrlAndBlob } from '../export/shareCard';

interface SharePanelProps {
  inputs: ScenarioInputs;
  report: FinancialReport;
  kit: ActionKit;
  presets: readonly NichePreset[];
  onPreviewChallenge: (niche: NicheId) => void;
}

interface RenderedCardAsset {
  key: string;
  mode: CardPrivacyMode;
  dataUrl: string;
  blob: Blob | null;
}

export function SharePanel({
  inputs,
  report,
  kit,
  presets,
  onPreviewChallenge,
}: SharePanelProps) {
  const [privacyMode, setPrivacyMode] = useState<CardPrivacyMode>('percent-only');
  const [shareType, setShareType] = useState<'challenge' | 'xray'>('challenge');
  const [colleagueNiche, setColleagueNiche] = useState<NicheId>(inputs.niche);
  const [renderedAsset, setRenderedAsset] = useState<RenderedCardAsset | null>(null);
  const [renderFailed, setRenderFailed] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const renderSeqRef = useRef<number>(0);

  const cardModel = useMemo(
    () => buildShareCardModel(inputs, report, privacyMode),
    [inputs, report, privacyMode],
  );
  const cardKey = useMemo(() => JSON.stringify(cardModel), [cardModel]);

  const challengePayload = useMemo(() => {
    const preset = presets.find((p) => p.id === colleagueNiche) ?? presets[0];
    if (colleagueNiche === inputs.niche) {
      return {
        niche: inputs.niche,
        discountRate: inputs.discountRate,
        marginRate: inputs.marginRate,
        avgCheck: inputs.avgCheck,
        giftCost: inputs.assumptions.giftCost,
      };
    }
    return {
      niche: colleagueNiche,
      discountRate: preset?.defaults.discountRate ?? 0.15,
      marginRate: preset?.defaults.marginRate ?? 0.35,
      avgCheck: preset?.defaults.avgCheck ?? 3000,
      giftCost: preset?.defaults.assumptions.giftCost ?? 120,
    };
  }, [colleagueNiche, inputs, presets]);

  const challengePreview = useMemo(
    () => buildChallengeQuestion(challengePayload),
    [challengePayload],
  );

  // Immediately clear any stale preview/blob whenever cardModel or privacyMode changes (P1.1)
  useEffect(() => {
    const seq = ++renderSeqRef.current;
    setRenderedAsset(null);
    setRenderFailed(false);

    renderShareCardDataUrlAndBlob(cardModel)
      .then(({ dataUrl, blob }) => {
        if (seq !== renderSeqRef.current) return;
        setRenderedAsset({
          key: cardKey,
          mode: cardModel.mode,
          dataUrl,
          blob,
        });
      })
      .catch(() => {
        if (seq !== renderSeqRef.current) return;
        setRenderedAsset(null);
        setRenderFailed(true);
      });

    return () => {
      renderSeqRef.current += 1;
    };
  }, [cardModel, cardKey]);

  const isAssetCurrent =
    renderedAsset !== null &&
    renderedAsset.key === cardKey &&
    renderedAsset.mode === privacyMode;
  const canSavePng = isAssetCurrent && renderedAsset.blob !== null;

  const activeShareUrl = useMemo(() => {
    const hash =
      shareType === 'challenge'
        ? encodeChallengeHash(challengePayload)
        : encodeScenarioHash(inputs);
    // Strip arbitrary incoming query params from generated public/share URLs (P2.10)
    return buildAbsoluteUrlWithHash(hash, { stripQuery: true });
  }, [shareType, challengePayload, inputs]);

  const formattedChallengeOptions = useMemo(
    () => challengePreview.options.map((v) => formatInt(v)),
    [challengePreview.options],
  );

  const telegramText = useMemo(() => {
    if (shareType === 'challenge') {
      return `Коллега, проверь интуицию за 15 секунд: ${challengePreview.prompt} (варианты: ${formattedChallengeOptions.join(' / ')})`;
    }
    return `Вот мой расчёт скидок и точек роста бизнеса в Антискидке\u00A0— проверьте свои цифры за 30 секунд:`;
  }, [shareType, challengePreview.prompt, formattedChallengeOptions]);

  const telegramHref = useMemo(
    () => buildTelegramShareUrl(activeShareUrl, telegramText),
    [activeShareUrl, telegramText],
  );

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage((prev) => (prev === msg ? '' : prev)), 3500);
  };

  const handleCopyLink = async () => {
    const ok = await copyTextWithFallback(activeShareUrl);
    flashStatus(
      ok
        ? 'Ссылка скопирована\u00A0— её можно сразу вставить в Telegram или WhatsApp.'
        : 'Не удалось скопировать автоматически\u00A0— откройте кнопку «Отправить в Telegram».',
    );
  };

  const handleSavePng = async () => {
    if (!canSavePng || !renderedAsset?.blob) {
      flashStatus(
        renderFailed
          ? 'Не удалось подготовить PNG-карточку в этом браузере.'
          : 'Карточка ещё обновляется под выбранный режим\u00A0— попробуйте через секунду.',
      );
      return;
    }
    const outcome = await shareOrDownloadPng(
      renderedAsset.blob,
      `antiskidka-${inputs.niche}-${renderedAsset.mode}.png`,
      'Антискидка · Рентген скрытой прибыли',
    );
    if (outcome === 'shared') {
      flashStatus('Карточка передана в системное меню «Поделиться».');
    } else if (outcome === 'downloaded') {
      flashStatus(
        'PNG-карточка (1080×1350) сохранена. В Telegram-браузере можно также зажать картинку слева.',
      );
    } else {
      flashStatus('Нажмите и удерживайте превью карточки слева → «Сохранить изображение».');
    }
  };

  const handleCopyPlanAndScripts = async () => {
    const md = buildPlanAndScriptsMarkdown(inputs, report);
    const ok = await copyTextWithFallback(md);
    flashStatus(
      ok
        ? 'План на 7 дней и 5 скриптов скопированы (без ваших финансовых цифр).'
        : 'Не удалось скопировать текст.',
    );
  };

  const handleDownloadFullReport = () => {
    const md = buildMarkdownReport(inputs, report, kit);
    const ok = downloadMarkdownFile(md, `antiskidka-report-${inputs.niche}.md`);
    flashStatus(
      ok
        ? 'Полный финотчёт с цифрами, планом и скриптами скачан (.md).'
        : 'Не удалось скачать файл.',
    );
  };

  return (
    <section id="sec-share" className="section" aria-labelledby="share-title">
      <div className="container">
        <div className="section__header">
          <p className="eyebrow">07&nbsp;— Перешлите коллеге-предпринимателю</p>
          <h2 id="share-title" className="section__title">
            Поделитесь инсайтом, не&nbsp;раскрывая свою выручку
          </h2>
          <p className="section__lead">
            По&nbsp;умолчанию карточка показывает только проценты и&nbsp;порог удержания,
            а&nbsp;ссылка «Проверь интуицию друга» открывает короткий вопрос про скидки без ваших
            приватных цифр.
          </p>
        </div>

        <div className="share-layout">
          {/* Live PNG Preview (also serves as long-press fallback inside Telegram WebView) */}
          <div className="share-preview-frame">
            {isAssetCurrent && renderedAsset.dataUrl ? (
              <img
                src={renderedAsset.dataUrl}
                alt={`Предпросмотр PNG-карточки Антискидка (${
                  privacyMode === 'percent-only' ? 'только проценты' : 'с суммами в рублях'
                })`}
                className="share-preview-img"
              />
            ) : (
              <div
                style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}
                role="status"
              >
                {renderFailed
                  ? 'Не удалось сформировать превью карточки в этом браузере.'
                  : 'Готовим карточку 1080×1350…'}
              </div>
            )}
            <p className="share-preview-caption">
              Живое превью PNG 1080×1350 · в&nbsp;мобильном Telegram можно зажать картинку
              и&nbsp;сохранить
            </p>
          </div>

          {/* Controls */}
          <div className="share-controls-card">
            <div className="share-group">
              <p className="share-group__label" id="share-type-label">
                Формат пересылки
              </p>
              <div
                className="horizon-switch"
                role="radiogroup"
                aria-labelledby="share-type-label"
                style={{ marginBottom: 0 }}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={shareType === 'challenge'}
                  className={`seg-btn${shareType === 'challenge' ? ' seg-btn--active' : ''}`}
                  onClick={() => setShareType('challenge')}
                >
                  Проверь интуицию друга
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={shareType === 'xray'}
                  className={`seg-btn${shareType === 'xray' ? ' seg-btn--active' : ''}`}
                  onClick={() => setShareType('xray')}
                >
                  Мой рентген (ссылка с расчётом)
                </button>
              </div>

              {shareType === 'challenge' ? (
                <div style={{ marginTop: 14 }}>
                  <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Выберите нишу коллеги&nbsp;— он получит короткий финансовый квиз:
                  </p>
                  <div
                    className="niche-strip"
                    role="group"
                    aria-label="Ниша коллеги для вопроса"
                    style={{ marginBottom: 12 }}
                  >
                    {presets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={colleagueNiche === p.id}
                        className={`niche-chip${colleagueNiche === p.id ? ' niche-chip--active' : ''}`}
                        onClick={() => setColleagueNiche(p.id)}
                      >
                        {p.shortName}
                      </button>
                    ))}
                  </div>
                  <div className="rewrite-pane" style={{ padding: 14 }}>
                    <p className="rewrite-pane__label">Вопрос, который увидит коллега</p>
                    <p className="rewrite-pane__quote" style={{ marginBottom: 8 }}>
                      «{challengePreview.prompt}»&nbsp;— варианты:{' '}
                      <strong className="tnum">{formattedChallengeOptions.join(' · ')}</strong>
                    </p>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => onPreviewChallenge(colleagueNiche)}
                    >
                      Проверить, как это откроется у коллеги ↑
                    </button>
                  </div>
                </div>
              ) : (
                <p className="share-warning">
                  Внимание: ссылка «Мой рентген» кодирует введённые вами параметры прямо в&nbsp;адрес
                  страницы&nbsp;— отправляйте её партнёру или управляющему, которому доверяете цифры.
                </p>
              )}
            </div>

            <div className="share-group">
              <p className="share-group__label" id="privacy-mode-label">
                Приватность PNG-карточки
              </p>
              <div
                className="horizon-switch"
                role="radiogroup"
                aria-labelledby="privacy-mode-label"
                style={{ marginBottom: 0 }}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={privacyMode === 'percent-only'}
                  className={`seg-btn${privacyMode === 'percent-only' ? ' seg-btn--active' : ''}`}
                  onClick={() => setPrivacyMode('percent-only')}
                >
                  Только проценты (приватно)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={privacyMode === 'with-rubles'}
                  className={`seg-btn${privacyMode === 'with-rubles' ? ' seg-btn--active' : ''}`}
                  onClick={() => setPrivacyMode('with-rubles')}
                >
                  С суммами в ₽
                </button>
              </div>
            </div>

            <div className="share-buttons">
              <a
                href={telegramHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--primary"
                data-testid="telegram-share-link"
              >
                Отправить в Telegram ↗
              </a>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={!canSavePng}
                onClick={handleSavePng}
              >
                {isAssetCurrent ? 'Сохранить PNG-карточку' : 'Обновляем PNG…'}
              </button>
              <button type="button" className="btn btn--secondary" onClick={handleCopyLink}>
                Скопировать ссылку
              </button>
            </div>

            <div className="share-buttons" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleCopyPlanAndScripts}
              >
                Скопировать план и скрипты (без цифр)
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleDownloadFullReport}
              >
                Скачать полный финотчёт (.md, с цифрами)
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => window.print()}
              >
                Печать / PDF (A4)
              </button>
            </div>

            <p className="share-status" role="status" aria-live="polite">
              {statusMessage}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

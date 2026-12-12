import { useEffect, useMemo, useState } from 'react';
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
import { buildMarkdownReport } from '../export/markdown';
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
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string>('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const cardModel = useMemo(
    () => buildShareCardModel(inputs, report, privacyMode),
    [inputs, report, privacyMode],
  );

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

  useEffect(() => {
    let active = true;
    void renderShareCardDataUrlAndBlob(cardModel).then(({ dataUrl, blob }) => {
      if (!active) return;
      setCardPreviewUrl(dataUrl);
      setCardBlob(blob);
    });
    return () => {
      active = false;
    };
  }, [cardModel]);

  const activeShareUrl = useMemo(() => {
    const hash =
      shareType === 'challenge'
        ? encodeChallengeHash(challengePayload)
        : encodeScenarioHash(inputs);
    return buildAbsoluteUrlWithHash(hash);
  }, [shareType, challengePayload, inputs]);

  const telegramText = useMemo(() => {
    if (shareType === 'challenge') {
      return `Коллега, проверь интуицию за 15 секунд: ${challengePreview.prompt} (варианты: ${challengePreview.options.join(' / ')})`;
    }
    return `Вот мой расчёт скидок и точек роста бизнеса в Антискидке — проверьте свои цифры за 30 секунд:`;
  }, [shareType, challengePreview]);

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
        ? 'Ссылка скопирована — её можно сразу вставить в Telegram или WhatsApp.'
        : 'Не удалось скопировать автоматически — откройте кнопку «Отправить в Telegram».',
    );
  };

  const handleSavePng = async () => {
    if (!cardBlob) {
      flashStatus('Карточка ещё отрисовывается — попробуйте через секунду.');
      return;
    }
    const outcome = await shareOrDownloadPng(
      cardBlob,
      `antiskidka-${inputs.niche}-${privacyMode}.png`,
      'Антискидка · Рентген скрытой прибыли',
    );
    if (outcome === 'shared') {
      flashStatus('Карточка передана в системное меню «Поделиться».');
    } else if (outcome === 'downloaded') {
      flashStatus('PNG-карточка (1080×1350) сохранена. В Telegram-браузере можно также зажать картинку слева.');
    } else {
      flashStatus('Нажмите и удерживайте превью карточки слева → «Сохранить изображение».');
    }
  };

  const handleDownloadMd = () => {
    const md = buildMarkdownReport(inputs, report, kit);
    const ok = downloadMarkdownFile(md, `antiskidka-plan-${inputs.niche}.md`);
    flashStatus(
      ok ? 'План на 7 дней и скрипты скачаны в формате Markdown (.md).' : 'Не удалось скачать файл.',
    );
  };

  const handleCopyMd = async () => {
    const md = buildMarkdownReport(inputs, report, kit);
    const ok = await copyTextWithFallback(md);
    flashStatus(ok ? 'Полный план и 5 скриптов скопированы в буфер.' : 'Не удалось скопировать текст.');
  };

  return (
    <section id="sec-share" className="section" aria-labelledby="share-title">
      <div className="container">
        <div className="section__header">
          <p className="eyebrow">07 — Перешлите коллеге-предпринимателю</p>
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
            {cardPreviewUrl ? (
              <img
                src={cardPreviewUrl}
                alt="Предпросмотр PNG-карточки Антискидка для пересылки"
                className="share-preview-img"
              />
            ) : (
              <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
                Готовим карточку 1080×1350…
              </div>
            )}
            <p className="share-preview-caption">
              Живое превью PNG 1080×1350 · в мобильном Telegram можно зажать картинку и&nbsp;сохранить
            </p>
          </div>

          {/* Controls */}
          <div className="share-controls-card">
            <div className="share-group">
              <p className="share-group__label">Формат пересылки</p>
              <div className="horizon-switch" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className={`seg-btn${shareType === 'challenge' ? ' seg-btn--active' : ''}`}
                  onClick={() => setShareType('challenge')}
                >
                  Проверь интуицию друга
                </button>
                <button
                  type="button"
                  className={`seg-btn${shareType === 'xray' ? ' seg-btn--active' : ''}`}
                  onClick={() => setShareType('xray')}
                >
                  Мой рентген (ссылка с расчётом)
                </button>
              </div>

              {shareType === 'challenge' ? (
                <div style={{ marginTop: 14 }}>
                  <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Выберите нишу коллеги — он получит короткий финансовый квиз:
                  </p>
                  <div className="niche-strip" style={{ marginBottom: 12 }}>
                    {presets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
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
                      «{challengePreview.prompt}» — варианты:{' '}
                      <strong className="tnum">{challengePreview.options.join(' · ')}</strong>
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
                  страницы — отправляйте её партнёру или управляющему, которому доверяете цифры.
                </p>
              )}
            </div>

            <div className="share-group">
              <p className="share-group__label">Приватность PNG-карточки</p>
              <div className="horizon-switch" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className={`seg-btn${privacyMode === 'percent-only' ? ' seg-btn--active' : ''}`}
                  onClick={() => setPrivacyMode('percent-only')}
                >
                  Только проценты (приватно)
                </button>
                <button
                  type="button"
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
              <button type="button" className="btn btn--secondary" onClick={handleSavePng}>
                Сохранить PNG-карточку
              </button>
              <button type="button" className="btn btn--secondary" onClick={handleCopyLink}>
                Скопировать ссылку
              </button>
            </div>

            <div className="share-buttons" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn--ghost btn--sm" onClick={handleCopyMd}>
                Скопировать план и скрипты (текст)
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={handleDownloadMd}>
                Скачать план (.md)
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

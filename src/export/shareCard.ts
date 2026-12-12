import type { ShareCardModel } from '../contracts';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export async function renderShareCardCanvas(
  model: ShareCardModel,
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Base warm espresso background
  ctx.fillStyle = '#100e0d';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle editorial border frame
  ctx.strokeStyle = 'rgba(255, 246, 236, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, CARD_WIDTH - 96, CARD_HEIGHT - 96);

  // Top amber accent rule
  ctx.fillStyle = '#ff7900';
  ctx.fillRect(96, 108, 72, 4);

  // Header brand + niche tag
  ctx.fillStyle = '#ff9b43';
  ctx.font = '600 22px Inter, -apple-system, sans-serif';
  ctx.fillText('АНТИСКИДКА · РЕНТГЕН ПРИБЫЛИ', 96, 162);

  ctx.fillStyle = 'rgba(248, 245, 239, 0.65)';
  ctx.font = '500 24px Inter, -apple-system, sans-serif';
  ctx.fillText(model.nicheLabel.toUpperCase(), 96, 206);

  // Oversized stat hero
  const bigStat =
    model.lossSharePct !== null
      ? `${model.lossSharePct}\u00A0%`
      : `${model.discountPct}\u00A0%`;

  ctx.fillStyle = '#fff6ec';
  ctx.font = '600 176px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(bigStat, 92, 412);

  // Primary headline fact
  ctx.fillStyle = '#fff6ec';
  ctx.font = '600 54px "Cormorant Garamond", Georgia, serif';
  const headLines = wrapLines(ctx, model.headlineFact, CARD_WIDTH - 192, 3);
  let y = 496;
  for (const line of headLines) {
    ctx.fillText(line, 96, y);
    y += 66;
  }

  // Sub-fact
  ctx.fillStyle = '#c4b4a5';
  ctx.font = '400 28px Inter, -apple-system, sans-serif';
  const subLines = wrapLines(ctx, model.subFact, CARD_WIDTH - 192, 3);
  y += 18;
  for (const line of subLines) {
    ctx.fillText(line, 96, y);
    y += 40;
  }

  // Divider hairline
  const boxY = Math.max(y + 42, 760);
  ctx.strokeStyle = 'rgba(255, 246, 236, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(96, boxY);
  ctx.lineTo(CARD_WIDTH - 96, boxY);
  ctx.stroke();

  // Structured KPI rows inside elevated warm surface
  const cardTop = boxY + 34;
  const cardHeight = model.mode === 'with-rubles' ? 320 : 250;
  ctx.fillStyle = '#181412';
  ctx.fillRect(96, cardTop, CARD_WIDTH - 192, cardHeight);
  ctx.strokeStyle = '#645448';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(96, cardTop, CARD_WIDTH - 192, cardHeight);

  const drawRow = (label: string, value: string, rowY: number, accent = false) => {
    ctx.fillStyle = 'rgba(248, 245, 239, 0.68)';
    ctx.font = '400 24px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 132, rowY);

    ctx.fillStyle = accent ? '#ff9b43' : '#fff6ec';
    ctx.font = '600 28px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, CARD_WIDTH - 132, rowY);
    ctx.textAlign = 'left';
  };

  let rowY = cardTop + 62;
  drawRow(
    'Скидка и маржинальность',
    `${model.discountPct}\u00A0% при марже ${model.marginPct}\u00A0%`,
    rowY,
  );
  rowY += 58;
  drawRow(
    'Нужно больше продаж, чтобы отбить скидку',
    model.requiredLiftPct !== null ? `+${model.requiredLiftPct}\u00A0%` : 'В минус',
    rowY,
    true,
  );
  rowY += 58;
  drawRow(
    'Порог при замене скидки на комплимент',
    model.minRetainedOf100 !== null
      ? `${model.minRetainedOf100} из 100 клиентов`
      : 'См. расчёт',
    rowY,
  );

  if (model.mode === 'with-rubles') {
    rowY += 58;
    drawRow(
      'Уходит на скидки / потенциал 12 когорт',
      `${model.monthlyDiscountDrainFormatted} / ${model.twelveCohortPotentialFormatted}`,
      rowY,
      true,
    );
  }

  // Top lever callout
  const leverY = cardTop + cardHeight + 56;
  ctx.fillStyle = '#ff9b43';
  ctx.font = '600 20px Inter, -apple-system, sans-serif';
  ctx.fillText('ТОЧКА РОСТА № 1 БЕЗ РЕКЛАМЫ И СКИДОК', 96, leverY);

  ctx.fillStyle = '#fff6ec';
  ctx.font = '600 32px Inter, -apple-system, sans-serif';
  const leverLines = wrapLines(ctx, model.topLeverTitle, CARD_WIDTH - 192, 2);
  let ly = leverY + 44;
  for (const line of leverLines) {
    ctx.fillText(line, 96, ly);
    ly += 40;
  }

  // Footer
  ctx.fillStyle = 'rgba(248, 245, 239, 0.52)';
  ctx.font = '500 22px Inter, -apple-system, sans-serif';
  ctx.fillText(model.footerLabel, 96, CARD_HEIGHT - 96);

  ctx.fillStyle = '#ff7900';
  ctx.textAlign = 'right';
  ctx.fillText('svpanov.ru', CARD_WIDTH - 96, CARD_HEIGHT - 96);
  ctx.textAlign = 'left';

  return canvas;
}

export async function renderShareCardDataUrlAndBlob(
  model: ShareCardModel,
): Promise<{ dataUrl: string; blob: Blob | null }> {
  const canvas = await renderShareCardCanvas(model);
  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png');
  });
  return { dataUrl, blob };
}

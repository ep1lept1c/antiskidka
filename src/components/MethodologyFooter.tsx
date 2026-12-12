export function MethodologyFooter() {
  return (
    <>
      <section id="sec-methodology" className="section" aria-labelledby="method-title">
        <div className="container">
          <div className="section__header" style={{ marginBottom: 24 }}>
            <p className="eyebrow">08&nbsp;— Методика и&nbsp;прозрачность</p>
            <h2 id="method-title" className="section__title">
              Никаких «чёрных ящиков»&nbsp;— все формулы открыты
            </h2>
          </div>

          <details className="methodology-box">
            <summary>
              <span>Как устроен расчёт маржинального дохода, порога удержания и 12 когорт</span>
              <span className="tag-pill">Формулы CVP</span>
            </summary>
            <div className="methodology-box__body">
              <ul>
                <li>
                  <strong>Маржинальный доход (а не «чистая прибыль»):</strong> из&nbsp;шести
                  параметров честно считается вклад визита до&nbsp;постоянных расходов{' '}
                  <code>C = P × m</code>. При неизменных постоянных расходах прирост маржинального
                  дохода равен приросту операционной прибыли до&nbsp;налогов.
                </li>
                <li>
                  <strong>Учёт доли мастера и&nbsp;эквайринга:</strong> потеря на&nbsp;скидке равна{' '}
                  <code>L = P × d × (1 − s)</code>. Если мастер получает процент с&nbsp;фактического
                  чека, часть скидки он разделяет с&nbsp;бизнесом&nbsp;— задайте <code>s</code> в&nbsp;блоке
                  «Уточнить расчёт».
                </li>
                <li>
                  <strong>Порог удержания при замене скидки на&nbsp;подарок:</strong>{' '}
                  <code>(B + r × C) / (H + r × C)</code>&nbsp;— учитывается и&nbsp;первый визит,
                  и&nbsp;ожидаемый повторный визит по&nbsp;полной цене.
                </li>
                <li>
                  <strong>Спящая база считается разово:</strong> база <code>D</code>&nbsp;— это накопленный
                  запас контактов, а&nbsp;не&nbsp;ежемесячный поток. В&nbsp;проекции 12 когорт
                  возврат спящей базы прибавляется ровно один раз:{' '}
                  <code>12 × (G + W + U + F) + R</code>.
                </li>
                <li>
                  <strong>Локальная приватность:</strong> все расчёты и&nbsp;генерация PNG-карточки
                  происходят прямо в&nbsp;вашем браузере. Цифры никуда не&nbsp;отправляются.
                </li>
              </ul>
            </div>
          </details>
        </div>
      </section>

      <footer className="site-footer">
        <div className="container site-footer__inner">
          <div>
            <strong>Антискидка · Рентген скрытой прибыли</strong>&nbsp;— прототип интерактивного
            инструмента для экосистемы{' '}
            <a href="https://world.svpanov.ru/" target="_blank" rel="noopener noreferrer">
              «Бизнес пА-новому»
            </a>
            .
          </div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <a
              href="https://instrumenty-world.svpanov.ru/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Каталог 13 инструментов ↗
            </a>
            <a href="https://world.svpanov.ru/" target="_blank" rel="noopener noreferrer">
              svpanov.ru ↗
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}

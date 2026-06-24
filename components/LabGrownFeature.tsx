import Link from 'next/link';

/**
 * "Same fire. Same forever." — the lab-grown diamonds editorial feature.
 * Shown on the homepage and at the top of the Lab-Grown collection page.
 *
 * `hideCta` drops the bottom CTA row (used on the collection page, where the
 * products sit directly below so a "Shop Lab-Grown" link would be redundant).
 */
export default function LabGrownFeature({ hideCta = false }: { hideCta?: boolean }) {
  return (
    <section className="labgrown" id="labgrown-section">
      <div className="labgrown-bg" aria-hidden="true" />
      <div className="container labgrown-container">
        <div className="labgrown-grid">
          <div className="labgrown-visual reveal">
            <div className="labgrown-diamond" aria-hidden="true">
              <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="dia-grad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#FAF7F2" stopOpacity=".95" />
                    <stop offset="0.5" stopColor="#E0CE9C" stopOpacity=".7" />
                    <stop offset="1" stopColor="#334F65" stopOpacity=".4" />
                  </linearGradient>
                </defs>
                <polygon
                  points="100,40 160,80 100,170 40,80"
                  fill="url(#dia-grad)"
                  stroke="#FAF7F2"
                  strokeWidth="1"
                  strokeOpacity=".7"
                />
                <line x1="40" y1="80" x2="160" y2="80" stroke="#FAF7F2" strokeWidth="1" strokeOpacity=".5" />
                <line x1="100" y1="40" x2="100" y2="170" stroke="#FAF7F2" strokeWidth="1" strokeOpacity=".3" />
                <line x1="40" y1="80" x2="100" y2="170" stroke="#FAF7F2" strokeWidth="1" strokeOpacity=".4" />
                <line x1="160" y1="80" x2="100" y2="170" stroke="#FAF7F2" strokeWidth="1" strokeOpacity=".4" />
                <line x1="70" y1="60" x2="100" y2="80" stroke="#FAF7F2" strokeWidth=".5" strokeOpacity=".5" />
                <line x1="130" y1="60" x2="100" y2="80" stroke="#FAF7F2" strokeWidth=".5" strokeOpacity=".5" />
              </svg>
            </div>
          </div>
          <div className="labgrown-text reveal" data-delay="1">
            <span className="label" style={{ color: 'var(--gold-soft)' }}>
              Lab-Grown Diamonds
            </span>
            <h2 className="h-display">
              Same fire. Same forever.
              <br />
              <em>None of the cost.</em>
            </h2>
            <p className="labgrown-lede">
              Lab-grown diamonds are chemically, optically, and physically identical to mined ones
              — only the origin differs. Grown in a controlled environment over weeks instead of
              formed over a billion years underground. Same carbon. Same brilliance. Less than
              half the price.
            </p>

            <div className="labgrown-points">
              <div className="labgrown-point">
                <div className="labgrown-point-num">01</div>
                <div>
                  <h4>Identical, by chemistry</h4>
                  <p>
                    Pure crystallised carbon. Indistinguishable from mined diamonds without
                    specialised equipment.
                  </p>
                </div>
              </div>
              <div className="labgrown-point">
                <div className="labgrown-point-num">02</div>
                <div>
                  <h4>Lighter on the earth</h4>
                  <p>
                    No mining, dramatically less land disturbed and water consumed per carat.
                  </p>
                </div>
              </div>
              <div className="labgrown-point">
                <div className="labgrown-point-num">03</div>
                <div>
                  <h4>IGI &amp; GIA certified</h4>
                  <p>
                    Every stone above 0.30ct ships with an independent grading report — clarity,
                    colour, cut, carat.
                  </p>
                </div>
              </div>
              <div className="labgrown-point">
                <div className="labgrown-point-num">04</div>
                <div>
                  <h4>Better value, lasting</h4>
                  <p>
                    Roughly 40–60% less than a comparable mined diamond. The savings stay with
                    you.
                  </p>
                </div>
              </div>
            </div>

            {!hideCta && (
              <div className="labgrown-cta-row">
                <Link className="btn btn--on-dark-fill" href="/shop/lab-diamond">
                  Shop Lab-Grown <span className="arrow">→</span>
                </Link>
                <a
                  className="btn btn--on-dark"
                  href="mailto:hello@aneira.co?subject=Lab-Grown%20Diamond%20Consultation"
                >
                  Talk to a Consultant
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

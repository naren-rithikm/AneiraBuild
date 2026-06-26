'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { submitFeedbackAction } from '@/actions/feedback';

export default function Footer() {
  const [sent, setSent] = useState(false);
  const [submitting, startSubmit] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot

  return (
    <footer>
      <div className="footer-inner">
        <div className="footer-top">
          <div className="footer-brand">
            <Link href="/" className="logo" aria-label="Aneira">
              <span className="logo-img logo-img--footer is-white" />
            </Link>
            <p>A Chennai atelier of fine jewellery, crafted by master artisans since 1986.</p>
          </div>
          <div className="footer-col">
            <h5>Explore</h5>
            <ul>
              <li><Link href="/shop">Collections</Link></li>
              <li><Link href="/shop/lab-diamond">Lab-Grown Diamonds</Link></li>
              <li><Link href="/#story">Our Story</Link></li>
              <li><Link href="/#atelier-section">Atelier Visits</Link></li>
              <li><Link href="/#trust-section">Reviews &amp; Trust</Link></li>
            </ul>
          </div>
          <div className="footer-col">
            <h5>Help</h5>
            <ul>
              <li><Link href="/shipping">Shipping</Link></li>
              <li><Link href="/returns">Returns &amp; Exchange</Link></li>
              <li><Link href="/care">Jewellery Care</Link></li>
              <li><Link href="/contact">Contact</Link></li>
              <li><Link href="/faq">FAQ</Link></li>
            </ul>
          </div>
          <div className="footer-col">
            <h5>Visit Us</h5>
            <ul>
              <li><a target="_blank" rel="noreferrer" href="https://maps.google.com/?q=Adambakkam+Chennai">Adambakkam (Flagship)</a></li>
              <li><a target="_blank" rel="noreferrer" href="https://maps.google.com/?q=Alandhur+Chennai">Alandhur</a></li>
              <li><a target="_blank" rel="noreferrer" href="https://maps.google.com/?q=Kovilambakkam+Chennai">Kovilambakkam</a></li>
              <li><a href="tel:+919000000000">+91 90000 00000</a></li>
              <li><a href="mailto:hello@aneira.co">hello@aneira.co</a></li>
            </ul>
          </div>
          <div className="footer-col footer-newsletter">
            <h5>Your Feedback</h5>
            {sent ? (
              <div role="status" aria-live="polite">
                <h5 style={{ color: 'var(--gold-soft)' }}>Thank you.</h5>
                <p style={{ marginTop: 16, color: 'rgba(250,247,242,.85)', fontSize: 14, lineHeight: 1.6 }}>
                  We&apos;ve received your feedback and read every word.
                </p>
              </div>
            ) : (
              <>
                <p style={{ marginBottom: 14 }}>
                  Write your feedback — tell us what you love, or what we can do better.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setError(null);
                    startSubmit(async () => {
                      const r = await submitFeedbackAction({ message, email, website });
                      if (r.ok) {
                        setSent(true);
                        setMessage('');
                        setEmail('');
                      } else {
                        setError(r.error);
                      }
                    });
                  }}
                >
                  <label htmlFor="footer-feedback" className="sr-only">
                    Your feedback
                  </label>
                  <textarea
                    id="footer-feedback"
                    className="footer-feedback-input"
                    placeholder="Write your feedback…"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={4}
                    required
                    minLength={5}
                    maxLength={4000}
                    disabled={submitting}
                  />
                  <label htmlFor="footer-feedback-email" className="sr-only">
                    Email (optional)
                  </label>
                  <input
                    id="footer-feedback-email"
                    type="email"
                    placeholder="Email (optional, so we can reply)"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                  />
                  {/* Honeypot — hidden; bots fill it, we no-op server-side. */}
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    style={{ display: 'none' }}
                    aria-hidden="true"
                  />
                  <button type="submit" disabled={submitting}>
                    {submitting ? 'Sending…' : <>Send <span aria-hidden="true">→</span></>}
                  </button>
                </form>
                {error && (
                  <p
                    role="alert"
                    style={{ marginTop: 8, color: '#fca5a5', fontSize: 13 }}
                  >
                    {error}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <div className="footer-bottom">
          <div>© 2026 Aneira by Lalitha Thanga Maaligai. All rights reserved.</div>
          <div className="footer-policies">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/cookies">Cookies</Link>
          </div>
          <div className="footer-social">
            <a target="_blank" rel="noreferrer" href="https://instagram.com/aneirabyltm" aria-label="Instagram">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <rect x="1.5" y="1.5" width="13" height="13" rx="3" stroke="currentColor" strokeWidth="1.2" />
                <circle cx="8" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.2" />
                <circle cx="12" cy="4" r=".8" fill="currentColor" />
              </svg>
            </a>
            {process.env.NEXT_PUBLIC_WHATSAPP_E164 && (
              <a
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_E164}?text=Hello%20Aneira`}
                aria-label="WhatsApp"
              >
                <svg width="16" height="16" viewBox="0 0 26 26" fill="currentColor" aria-hidden="true">
                  <path d="M13 2C6.9 2 2 6.9 2 13c0 2.1.6 4.2 1.8 6L2 24l5.3-1.7c1.7 1 3.7 1.5 5.7 1.5 6.1 0 11-4.9 11-11S19.1 2 13 2Zm0 20c-1.8 0-3.5-.5-4.9-1.4l-.4-.2-3.1 1 1-3.1-.2-.4C4.6 16.5 4 14.8 4 13c0-5 4-9 9-9s9 4 9 9-4 9-9 9Zm5-6.8c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.2-.7.1s-.7.9-.9 1.1c-.2.2-.3.2-.6.1-.3-.2-1.2-.4-2.3-1.4-.8-.7-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6.1-.1.3-.3.4-.5.1-.1.2-.3.3-.5.1-.2 0-.4 0-.5 0-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s1 2.6 1.1 2.8c.1.2 2 3 4.8 4.1.7.3 1.2.5 1.5.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 1.9-1.3.2-.7.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3Z" />
                </svg>
              </a>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}

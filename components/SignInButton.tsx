import Link from 'next/link';

export default function SignInButton() {
  return (
    <Link href="/api/auth/login" prefetch={false} className="nav-sign-in" aria-label="Sign in">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="9" cy="6" r="3.5" stroke="currentColor" strokeWidth="1.2" />
        <path d="M2 17c0-3.5 3-6 7-6s7 2.5 7 6" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      <span>Sign in</span>
    </Link>
  );
}

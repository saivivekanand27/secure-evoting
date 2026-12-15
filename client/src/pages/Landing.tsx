import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

const steps = [
  { icon: '👤', title: 'Register', desc: 'Create your voter account with verified identity' },
  { icon: '🔐', title: 'Verify Identity', desc: 'Facial recognition + OTP authentication' },
  { icon: '🛡️', title: 'Risk Assessment', desc: 'AI-powered suspicious activity detection' },
  { icon: '🔑', title: 'Anonymous Token', desc: 'Voting credential separated from identity' },
  { icon: '✅', title: 'Cast Vote', desc: 'Select your candidate with encrypted ballot' },
  { icon: '⛓️', title: 'Blockchain Record', desc: 'Encrypted ballots are anchored for tamper-evident verification' },
  { icon: '📄', title: 'Device-held Receipt', desc: 'Keep a local receipt and verify its public status' },
];

const securityFeatures = [
  { icon: '🔒', title: 'Face Recognition Auth', desc: 'Face matching is one step in voter authentication; it compares camera-captured faces with encrypted enrollment templates.' },
  { icon: '🔐', title: 'End-to-End Encryption', desc: 'Ballots are encrypted before transmission and remain secure throughout the entire voting process.' },
  { icon: '⛓️', title: 'Blockchain Anchoring', desc: 'Published elections can anchor encrypted ballot hashes and expose integrity status without revealing choices.' },
  { icon: '🎭', title: 'Anonymous Voting Tokens', desc: 'Your identity is completely separated from your vote, ensuring total ballot secrecy.' },
  { icon: '🛡️', title: 'Risk-Based Authentication', desc: 'Deterministic rule-based risk signals protect authentication with step-up verification and temporary blocks.' },
  { icon: '📋', title: 'Tamper-Evident Records', desc: 'Cryptographic hashes ensure any modification attempt is immediately detectable.' },
];

const roadmap = [
  { phase: 1, title: 'Foundation & Authentication', status: 'complete' as const },
  { phase: 2, title: 'Election Management', status: 'complete' as const },
  { phase: 3, title: 'Facial Recognition', status: 'complete' as const },
  { phase: 4, title: 'OTP & Risk Engine', status: 'complete' as const },
  { phase: 5, title: 'Voting & Anonymity', status: 'complete' as const },
  { phase: 6, title: 'Blockchain Integration', status: 'complete' as const },
  { phase: 7, title: 'Receipts, Verified Results & Dashboard', status: 'complete' as const },
  { phase: 8, title: 'Help Assistant (local FAQ; optional Dialogflow)', status: 'complete' as const },
  { phase: 9, title: 'Deployment', status: 'upcoming' as const },
];

export default function Landing() {
  useDocumentTitle('Home');
  const stepsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('opacity-100', 'translate-y-0');
            entry.target.classList.remove('opacity-0', 'translate-y-4');
          }
        });
      },
      { threshold: 0.1 },
    );

    const items = stepsRef.current?.querySelectorAll('.step-item');
    items?.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="gradient-primary relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-20 left-10 w-72 h-72 bg-accent-500 rounded-full blur-3xl" />
          <div className="absolute bottom-10 right-10 w-96 h-96 bg-primary-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 sm:py-32 lg:py-40">
          <div className="max-w-3xl">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-tight mb-6">
              Secure &amp; Transparent{' '}
              <span className="text-accent-400">Digital Voting</span>
            </h1>
            <p className="text-lg sm:text-xl text-primary-200 mb-10 max-w-2xl leading-relaxed">
              A privacy-aware electronic voting platform combining facial recognition, blockchain verification,
              and anonymous tokens to deliver elections you can trust.
            </p>
            <div className="flex flex-wrap gap-4">
              <Link to="/voter/register">
                <Button size="lg" variant="primary" className="bg-accent-600 hover:bg-accent-700 shadow-lg shadow-accent-600/25">
                  Register as Voter
                </Button>
              </Link>
              <a href="#how-it-works">
                <Button size="lg" variant="outline" className="border-white/30 text-white hover:bg-white/10">
                  Learn More
                </Button>
              </a>
              <Link to="/verify-receipt">
                <Button size="lg" variant="outline" className="border-white/30 text-white hover:bg-white/10">
                  Verify a receipt
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="section-padding bg-white" ref={stepsRef}>
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-4">How It Works</h2>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto">
              A seven-step process designed to make voting secure, private, and verifiable.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-4">
            {steps.map((step, i) => (
              <div
                key={step.title}
                className="step-item opacity-0 translate-y-4 btn-transition flex flex-col items-center text-center p-4"
                style={{ transitionDelay: `${i * 100}ms` }}
              >
                <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center text-2xl mb-3 shadow-sm">
                  {step.icon}
                </div>
                <div className="w-6 h-6 rounded-full bg-primary-600 text-white text-xs font-bold flex items-center justify-center mb-2">
                  {i + 1}
                </div>
                <h3 className="text-sm font-semibold text-slate-900 mb-1">{step.title}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security Features */}
      <section id="security" className="section-padding bg-slate-50">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-4">Security First</h2>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto">
              Built with multiple layers of security to protect every aspect of the voting process.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {securityFeatures.map((feature) => (
              <Card key={feature.title} hover padding="lg">
                <div className="text-3xl mb-4">{feature.icon}</div>
                <h3 className="text-base font-semibold text-slate-900 mb-2">{feature.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{feature.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Roadmap */}
      <section id="roadmap" className="section-padding bg-white">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-4">Development Roadmap</h2>
            <p className="text-lg text-slate-600">Phased development for a comprehensive voting platform.</p>
          </div>
          <div className="relative">
            <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-slate-200" />
            <div className="space-y-6">
              {roadmap.map((item) => (
                <div key={item.phase} className="relative flex items-start gap-6 pl-14">
                  <div
                    className={`absolute left-4 w-5 h-5 rounded-full border-2 ${
                      item.status === 'complete'
                        ? 'bg-accent-500 border-accent-500'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    {item.status === 'complete' && (
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-full h-full text-white p-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                    )}
                  </div>
                  <div className="flex-1 pb-2">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-xs font-bold text-slate-400 uppercase">Phase {item.phase}</span>
                      {item.status === 'complete' ? (
                        <Badge variant="success">Complete</Badge>
                      ) : (
                        <Badge variant="neutral">Planned</Badge>
                      )}
                    </div>
                    <h3 className="text-base font-medium text-slate-900 mt-1">{item.title}</h3>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

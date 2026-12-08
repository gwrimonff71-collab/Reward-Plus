import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck, Wallet } from 'lucide-react';
import { PWAInstallButton } from '../../shared/usePWA';

interface Props {
  appName: string;
  onComplete: () => void;
}

const SLIDES = [
  {
    title: 'Complete Verified Tasks & Surveys',
    description:
      'Explore legitimate tasks, reading activities, and partner surveys. Rewards are credited strictly after backend verification.',
    icon: CheckCircle2,
  },
  {
    title: 'Export Earnings to Google Sheets',
    description:
      'Sign in securely with Google and export your complete earnings ledger and payout history directly to Google Sheets.',
    icon: ShieldCheck,
  },
  {
    title: 'Transparent Coin Wallet & Payouts',
    description:
      'Track every coin in an immutable ledger and request withdrawals via bKash, Nagad, or admin-approved payout methods.',
    icon: Wallet,
  },
];

export const SplashAndOnboarding: React.FC<Props> = ({ appName, onComplete }) => {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const Icon = current.icon;

  return (
    <div className="min-h-screen bg-[#060A17] text-slate-100 flex flex-col justify-between p-6 max-w-2xl mx-auto">
      <div className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/cashorbit_app_icon_1796723887174.jpg"
            alt={appName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border border-slate-800"
          />
          <span className="font-display text-lg font-bold tracking-tight text-white">{appName}</span>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            onClick={onComplete}
            className="min-h-[44px] px-3 text-sm font-medium text-slate-400 hover:text-white transition-colors"
          >
            Skip
          </button>
        </div>
      </div>

      <div className="my-8 space-y-8">
        <div className="relative rounded-3xl overflow-hidden border border-slate-800/80 bg-[#0E1629]">
          <img
            src="/src/assets/images/onboarding_rewards_art_1796723888777.jpg"
            alt="CashOrbit verified rewards"
            referrerPolicy="no-referrer"
            className="w-full h-56 sm:h-64 object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060A17] via-[#060A17]/30 to-transparent" />
          <div className="absolute bottom-4 left-4 w-11 h-11 rounded-2xl bg-blue-600/90 text-white flex items-center justify-center shadow-lg">
            <Icon className="w-5 h-5" />
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium text-blue-400">
            Step {step + 1} of {SLIDES.length}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
            {current.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            {current.description}
          </p>
        </div>
      </div>

      <div className="space-y-5 pb-4">
        <div className="flex items-center gap-2">
          {SLIDES.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setStep(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={`h-2 rounded-full transition-all ${
                idx === step ? 'w-8 bg-blue-500' : 'w-2 bg-slate-700 hover:bg-slate-600'
              }`}
            />
          ))}
        </div>

        <button
          onClick={() => {
            if (step < SLIDES.length - 1) setStep(step + 1);
            else onComplete();
          }}
          className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
        >
          {step < SLIDES.length - 1 ? 'Continue' : `Get Started with ${appName}`}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Globe, Languages, AlertCircle, Lock, ChevronDown, ChevronUp } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { DEMO_ACCOUNTS } from '../data/demoData';

export default function LoginScreen() {
  const { state, t, isDemoMode, setLang, setPortalView, loginWithAccount, loginWithCredentials } = useCampaign();
  const lang = state.lang;
  const lt = t.login;

  const [email, setEmail] = useState(isDemoMode ? 'admin@kirtipur2084.org.np' : '');
  const [password, setPassword] = useState(isDemoMode ? 'demo-admin-2084' : '');
  const [otpCode, setOtpCode] = useState(isDemoMode ? '208401' : '');
  const [needsOtp, setNeedsOtp] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showAllDemos, setShowAllDemos] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await loginWithCredentials(email, password, otpCode);
      if (!res.ok) {
        if (res.requires2FA) setNeedsOtp(true);
        setErrorMsg(res.reason);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickFill = async (acc) => {
    setErrorMsg('');
    setEmail(acc.email);
    setPassword(acc.password);
    if (acc.requires2FA) setOtpCode('208401');
    const res = await loginWithAccount(acc, true);
    if (res && !res.ok && res.reason) {
      setErrorMsg(res.reason);
    }
  };

  const adminDemo = DEMO_ACCOUNTS.find((a) => a.id === 'ACC-MGR');
  const otherDemos = DEMO_ACCOUNTS.filter((a) => a.id !== 'ACC-MGR' && a.id !== 'ACC-PLT');

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-[#181a1c] flex flex-col">
      {/* Quiet Top Bar */}
      <div className="px-6 py-4 flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-[#9e1b24] text-white flex items-center justify-center font-editorial font-bold text-base">
            नि
          </div>
          <span className="text-sm font-semibold text-[#111315]">
            {lang === 'ne'
              ? state.config.campaignNameNe
              : isDemoMode
                ? 'Kirtipur 2084 · Campaign Desk'
                : state.config.campaignNameEn}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPortalView('public')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white hover:bg-[#faf9f6] border border-[#dcdad2] text-xs font-medium text-[#181a1c] cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#156f4b]" />
            {lang === 'ne' ? 'सार्वजनिक वेबसाइट' : 'Public Campaign Website'}
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white hover:bg-[#faf9f6] border border-[#dcdad2] text-xs font-medium text-[#5b6168] cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            {lang === 'en' ? 'नेपाली' : 'EN'}
          </button>
        </div>
      </div>

      {/* Centered, Grounded Staff Sign-In */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[420px] space-y-5">
          <div className="bg-white border border-[#e3e1da] rounded-lg p-7 shadow-xs space-y-5">
            <div className="space-y-1">
              <h1 className="font-editorial text-2xl font-semibold text-[#111315]">
                {lt.title}
              </h1>
              <p className="text-xs text-[#666b70]">
                {lt.subtitle}
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded bg-[#fdf2f2] border border-[#f2c4c4] text-xs text-[#82141c] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">{lt.email}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d4d2c9] rounded text-sm bg-white focus:outline-none focus:border-[#19232f]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#2d3136] mb-1">{lt.password}</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d4d2c9] rounded text-sm bg-white focus:outline-none focus:border-[#19232f]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#2d3136] mb-1">
                  {lt.twoFactor} ({needsOtp ? lt.twoFactorRequired : lt.twoFactorHint})
                </label>
                <input
                  type="text"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d4d2c9] rounded font-mono text-sm bg-white focus:outline-none focus:border-[#19232f]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded bg-[#19232f] hover:bg-[#101720] disabled:opacity-60 text-white text-sm font-medium cursor-pointer transition"
              >
                {lang === 'ne' ? 'प्रवेश गर्नुहोस्' : 'Sign In'}
              </button>
            </form>

            {/* Primary Demo Admin Button + Other Roles Toggle (shown in Demo Mode) */}
            {isDemoMode && (
              <div className="pt-4 border-t border-[#eceae3] space-y-2.5">
              {adminDemo && (
                <button
                  type="button"
                  onClick={() => handleQuickFill(adminDemo)}
                  className="w-full py-2 px-3 rounded bg-[#f4f3ef] hover:bg-[#eae8e1] border border-[#dcdad2] text-xs font-semibold text-[#181a1c] cursor-pointer transition"
                >
                  {lt.enterAsAdmin} ({adminDemo.email})
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAllDemos(!showAllDemos)}
                className="w-full flex items-center justify-center gap-1 text-[11px] text-[#666b70] hover:text-[#181a1c] cursor-pointer"
              >
                <span>{lt.otherRoles}</span>
                {showAllDemos ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showAllDemos && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {otherDemos.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => handleQuickFill(acc)}
                      className="px-2.5 py-1.5 rounded bg-white hover:bg-[#f4f3ef] border border-[#e3e1da] text-left text-[11px] text-[#2d3136] cursor-pointer"
                    >
                      <span className="font-semibold block">{lang === 'ne' ? acc.badgeNe : acc.badgeEn}</span>
                      <span className="font-mono text-[10px] text-[#666b70] truncate block">{acc.email}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPortalView('platform')}
                    className="col-span-2 px-2.5 py-1.5 rounded bg-[#faf9f6] border border-[#e3e1da] text-left text-[11px] text-[#666b70] flex items-center justify-between cursor-pointer"
                  >
                    <span>Platform Operator Console (/platform/)</span>
                    <span className="inline-flex items-center gap-1 text-[#9e1b24] font-medium">
                      <Lock className="w-3 h-3" /> Operator Only
                    </span>
                  </button>
                </div>
              )}
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-[#767b80]">
            {lt.privacyNote}
          </p>
        </div>
      </main>
    </div>
  );
}

import React from 'react';
import { Lock, ArrowLeft, Globe, ShieldAlert } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';

export default function PlatformLockedScreen() {
  const { state, setPortalView } = useCampaign();
  const lang = state.lang;

  return (
    <div className="min-h-screen bg-[#f5f5f2] text-[#14171a] flex flex-col">
      <header className="bg-white border-b border-[#e5e5e0] px-4 sm:px-8 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#162a45] text-white flex items-center justify-center font-editorial font-bold text-lg">
              नि
            </div>
            <div>
              <p className="text-sm font-semibold text-[#111315]">NirvachanOps · Platform Console</p>
              <p className="text-[11px] font-mono text-[#5b6168]">/platform/ · Restricted</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPortalView('public')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#d6d6d0] bg-white hover:bg-[#fafaf8] text-xs font-semibold text-[#14171a] cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#156f4b]" />
            Public Candidate Website
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="surface-card max-w-md w-full p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-[#fdf2f2] border border-[#f5c2c2] text-[#9e1b24] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9e1b24]">
              Access Locked · Operator Only
            </p>
            <h1 className="font-editorial text-2xl font-semibold text-[#111315]">
              {lang === 'ne'
                ? 'यो खण्ड प्लेटफर्म अपरेटरका लागि मात्र हो'
                : 'This section is for the operator only'}
            </h1>
            <p className="text-sm text-[#4a4f55] leading-relaxed">
              {lang === 'ne'
                ? 'यो प्लेटफर्म र बिलिङ प्यानल हाल बन्द गरिएको छ। डेभलपरले यसलाई पछि सक्षम गर्नेछन्।'
                : 'The platform customer and billing console is currently locked. The developer will enable this later.'}
            </p>
          </div>

          <div className="surface-subtle p-3 text-left text-xs text-[#5b6168] flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-[#78490c] shrink-0 mt-0.5" />
            <span>
              Campaign managers, coordinators, volunteers, finance officers, and polling desk staff should sign in to the private campaign workspace.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setPortalView('private')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md btn-primary text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {state.authUser ? 'Back to Campaign Dashboard' : 'Go to Campaign Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setPortalView('public')}
              className="px-4 py-2.5 rounded-md border border-[#d6d6d0] bg-white hover:bg-[#fafaf8] text-xs font-semibold text-[#14171a] cursor-pointer"
            >
              Public Site
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

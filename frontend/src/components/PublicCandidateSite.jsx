import React, { useState, useMemo, useEffect } from 'react';
import { Lock, Languages, CheckCircle2, ArrowRight, MapPin, Search } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { CANDIDATE_PUBLIC_PROFILE, CONSENT_TEXT_NE } from '../data/demoData';
import { formatDualDate, formatNPR } from '../utils/bsDate';
import { apiClient } from '../api/client';

const STATUS_LABEL = {
  reported: { en: 'Logged', ne: 'दर्ता', cls: 'text-[#666b70] bg-[#f4f3ef]' },
  verified: { en: 'Field Verified', ne: 'फिल्ड प्रमाणित', cls: 'text-[#78490c] bg-[#fdf5e6]' },
  escalated: { en: 'With Ward / Utility', ne: 'निकायमा पठाइएको', cls: 'text-[#162a45] bg-[#edf1f6]' },
  resolved: { en: 'Resolved', ne: 'समाधान भयो', cls: 'text-[#155739] bg-[#edf5f0]' },
};

export default function PublicCandidateSite() {
  const { state, t, isDemoMode, metrics, setLang, setPortalView, addIssue, addFollowUp, notify } = useCampaign();
  const lang = state.lang;
  const profile = state.publicCandidateProfile || CANDIDATE_PUBLIC_PROFILE;
  const consentTextNe = state.publicConsentTextNe || CONSENT_TEXT_NE;
  const ps = t.publicSite;

  const [stationQuery, setStationQuery] = useState('');
  const [remoteMatches, setRemoteMatches] = useState([]);
  const [selectedWardId, setSelectedWardId] = useState('W3');
  const [issueText, setIssueText] = useState('');
  const [wantFollowUp, setWantFollowUp] = useState(false);
  const [residentName, setResidentName] = useState('');
  const [residentPhone, setResidentPhone] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [submittedNote, setSubmittedNote] = useState('');

  useEffect(() => {
    if (isDemoMode) return;
    const q = stationQuery.trim();
    if (q.length < 2) {
      setRemoteMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get(
          `/public/station-lookup?q=${encodeURIComponent(q)}`,
          { skipAuth: true }
        );
        setRemoteMatches(res.matches || []);
      } catch {
        setRemoteMatches([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [stationQuery, isDemoMode]);

  const stationMatches = useMemo(() => {
    const q = stationQuery.trim();
    if (q.length < 2) return [];
    if (!isDemoMode) return remoteMatches;
    const lower = q.toLowerCase();
    return state.voters
      .filter(
        (v) =>
          v.nameEn.toLowerCase().includes(lower) ||
          v.nameNe.includes(q) ||
          v.voterNumber.includes(q)
      )
      .slice(0, 6);
  }, [stationQuery, state.voters, isDemoMode, remoteMatches]);

  const handlePublicSubmit = async (e) => {
    e.preventDefault();
    if (!issueText.trim()) return;
    const firstTole = state.toles.find((tl) => tl.wardId === selectedWardId) || state.toles[0];

    if (!isDemoMode) {
      try {
        await apiClient.post(
          '/public/issues',
          {
            tenantId: state.config?.campaignId,
            wardId: selectedWardId,
            toleId: firstTole?.id,
            summaryEn: issueText.trim(),
            wantFollowUp,
            residentName: wantFollowUp ? residentName.trim() : null,
            residentPhone: wantFollowUp ? residentPhone.trim() : null,
            consentGiven: wantFollowUp ? consentChecked : false,
            consentTextNe: wantFollowUp ? consentTextNe : null,
          },
          { skipAuth: true }
        );
      } catch (err) {
        notify(err.detail || 'Could not submit issue.', 'error');
        return;
      }
    } else {
      addIssue({
        wardId: selectedWardId,
        toleId: firstTole?.id || `${selectedWardId}-GEN`,
        topicEn: 'Resident Website Submission',
        topicNe: 'वेबसाइटबाट प्राप्त नागरिक सुझाव',
        summaryEn: issueText.trim(),
      });

      if (wantFollowUp) {
        if (!residentName.trim() || !residentPhone.trim() || !consentChecked) return;
        addFollowUp({
          name: residentName.trim(),
          phone: residentPhone.trim(),
          wardId: selectedWardId,
          toleId: firstTole?.id || `${selectedWardId}-GEN`,
          topic: issueText.trim(),
          consentGiven: consentChecked,
          consentTextNe,
        });
      }
    }

    setSubmittedNote(
      lang === 'ne'
        ? 'तपाईंको टोलको समस्या वडा टोलीमा पठाइयो। धन्यवाद।'
        : 'Recorded. Your neighborhood note has been sent to the ward coordinator.'
    );
    setIssueText('');
    setResidentName('');
    setResidentPhone('');
    setConsentChecked(false);
    setWantFollowUp(false);
  };

  return (
    <div className="min-h-screen bg-[#faf9f5] text-[#181a1c] flex flex-col">
      {/* Masthead Navigation */}
      <header className="bg-white border-b border-[#e5e3dc] sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-[#9e1b24] text-white flex items-center justify-center font-editorial font-bold text-sm">
              क
            </div>
            <div>
              <p className="text-sm font-semibold text-[#111315]">
                {lang === 'ne' ? state.config.campaignNameNe : state.config.campaignNameEn}
              </p>
              <p className="text-[11px] text-[#666b70]">
                {lang === 'ne' ? profile.officeNe : profile.officeEn}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a href="#work" className="hidden sm:inline text-xs font-medium text-[#4a4f55] hover:text-[#111315] px-2">
              {lang === 'ne' ? 'वडा कार्य' : 'Ward Work'}
            </a>
            <a href="#events" className="hidden sm:inline text-xs font-medium text-[#4a4f55] hover:text-[#111315] px-2">
              {lang === 'ne' ? 'संवाद' : 'Meetings'}
            </a>
            <a href="#report" className="hidden sm:inline text-xs font-medium text-[#4a4f55] hover:text-[#111315] px-2">
              {lang === 'ne' ? 'समस्या पठाउनुहोस्' : 'Report Issue'}
            </a>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#dcdad2] bg-white hover:bg-[#f4f3ef] text-xs font-medium cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-[#666b70]" />
              {lang === 'en' ? 'नेपाली' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => setPortalView('private')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-medium cursor-pointer"
            >
              <Lock className="w-3 h-3" />
              {state.authUser ? ps.teamDesk : ps.staffLogin}
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Candidate Introduction */}
      <section className="bg-white border-b border-[#e5e3dc]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9e1b24]">
              {lang === 'ne' ? 'स्थानीय तह निर्वाचन २०८४ · कीर्तिपुर' : 'Kirtipur Municipal Election · Baisakh 2084'}
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#111315] leading-[1.15]">
              {lang === 'ne' ? profile.candidateNameNe : profile.candidateNameEn}
              <span className="block text-[#4a4f55] text-xl sm:text-2xl mt-2 font-normal">
                {lang === 'ne' ? profile.taglineNe : profile.taglineEn}
              </span>
            </h1>
            <p className="text-sm text-[#4a4f55] leading-relaxed max-w-xl">
              {lang === 'ne' ? profile.bioNe : profile.bioEn}
            </p>
            <div className="flex flex-wrap gap-3 pt-2 text-xs">
              <a
                href="#report"
                className="px-4 py-2.5 rounded bg-[#9e1b24] hover:bg-[#82141c] text-white font-semibold inline-flex items-center gap-1.5"
              >
                {lang === 'ne' ? 'तपाईंको टोलको समस्या पठाउनुहोस्' : 'Report a Neighborhood Problem'}{' '}
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
              <a
                href="#work"
                className="px-4 py-2.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#f4f3ef] text-[#181a1c] font-semibold"
              >
                {lang === 'ne' ? 'वडागत काम हेर्नुहोस्' : 'See What We’re Fixing'}
              </a>
            </div>
          </div>

          {/* 7-Vote Ballot Slate */}
          <div className="lg:col-span-5 bg-[#faf9f5] border border-[#e5e3dc] rounded-lg p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#4a4f55]">
              {lang === 'ne' ? 'कीर्तिपुर नागरिक प्यानल (७ मत)' : 'Municipal & Ward Slate (7 Ballot Votes)'}
            </h2>
            <div className="divide-y divide-[#e8e6df] text-xs">
              {profile.slateMembers.map((m) => (
                <div key={m.ward} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-semibold text-[#111315]">{lang === 'ne' ? m.nameNe : m.nameEn}</p>
                    <p className="text-[11px] text-[#666b70]">{lang === 'ne' ? m.roleNe : m.roleEn}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#4a4f55] font-medium">{m.ward}</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#666b70] pt-1 border-t border-[#e8e6df]">
              Each voter casts 7 votes: Mayor, Deputy Mayor, Ward Chair, Woman Member, Dalit Woman Member, and 2 Open Members.
            </p>
          </div>
        </div>
      </section>

      {/* Commitments */}
      <section className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-10 space-y-5">
        <div className="border-b border-[#e5e3dc] pb-3">
          <h2 className="font-editorial text-2xl font-semibold text-[#111315]">
            {lang === 'ne' ? '४ मुख्य प्रतिबद्धता' : 'Four Commitments for Kirtipur'}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {profile.manifestoPillars.map((p, idx) => (
            <div key={p.id} className="flex gap-4">
              <span className="font-editorial text-2xl font-semibold text-[#9e1b24] leading-none pt-0.5">
                0{idx + 1}
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#111315]">{lang === 'ne' ? p.titleNe : p.titleEn}</h3>
                <p className="text-xs text-[#5b6168] leading-relaxed">{lang === 'ne' ? p.descNe : p.descEn}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Ground Work Tracker */}
      <section id="work" className="max-w-5xl mx-auto w-full px-4 sm:px-6 pb-10 space-y-4">
        <div className="border-b border-[#e5e3dc] pb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#111315]">
              {lang === 'ne' ? 'वडा र टोल स्तरमा भइरहेको काम' : 'Live Ground Issues & Ward Follow-up'}
            </h2>
            <p className="text-xs text-[#666b70]">
              Real neighborhood issues raised during door-to-door walks and their current follow-up status.
            </p>
          </div>
        </div>

        <div className="bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3]">
          {state.issues.slice(0, 6).map((iss) => {
            const st = STATUS_LABEL[iss.status || 'reported'];
            const latestNote = iss.notes && iss.notes.length > 0 ? iss.notes[iss.notes.length - 1] : null;
            return (
              <div key={iss.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-semibold text-[#9e1b24]">
                      {iss.wardId} · {iss.toleId}
                    </span>
                    <span className="font-semibold text-[#111315]">
                      {lang === 'ne' ? iss.topicNe : iss.topicEn}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${st.cls}`}>
                      {lang === 'ne' ? st.ne : st.en}
                    </span>
                  </div>
                  <p className="text-[#2d3136]">{iss.summaryEn}</p>
                  {latestNote && (
                    <p className="text-[11px] text-[#666b70]">
                      Latest update ({latestNote.time.slice(0, 10)}): {latestNote.text}
                    </p>
                  )}
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="font-mono font-semibold text-[#111315]">{iss.countCurrent} households</p>
                  <p className="text-[11px] text-[#666b70]">{iss.escalatedAgency}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Meetings, Expense Transparency, & Issue Form */}
      <section className="max-w-5xl mx-auto w-full px-4 sm:px-6 pb-14 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 space-y-6">
          <div id="events" className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2">
              {lang === 'ne' ? 'सार्वजनिक संवाद कार्यक्रम' : 'Upcoming Listening Circles & Townhalls'}
            </h3>
            <div className="divide-y divide-[#eceae3]">
              {state.events.map((ev) => (
                <div key={ev.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#111315]">{lang === 'ne' ? ev.titleNe : ev.titleEn}</span>
                    <span className="font-mono text-[11px] text-[#666b70] flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {ev.wardId}
                    </span>
                  </div>
                  <p className="text-[#666b70]">
                    {formatDualDate(ev.date, lang)} · {ev.time} · {ev.type}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2">
              {ps.stationFinderTitle}
            </h3>
            <p className="text-[#666b70]">{ps.stationFinderSubtitle}</p>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#767b80] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stationQuery}
                onChange={(e) => setStationQuery(e.target.value)}
                placeholder={ps.stationFinderPh}
                className="w-full pl-8 pr-3 py-2 text-xs border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white focus:outline-none focus:border-[#19232f]"
              />
            </div>
            {stationQuery.trim().length < 2 ? (
              <p className="text-[11px] text-[#666b70]">{ps.stationFinderMinHint}</p>
            ) : stationMatches.length === 0 ? (
              <p className="text-[11px] text-[#666b70]">{t.voters.noMatch} "{stationQuery}".</p>
            ) : (
              <div className="divide-y divide-[#eceae3] border border-[#e5e3dc] rounded">
                {stationMatches.map((v) => {
                  const st = v.pollingStation || state.pollingStations.find((p) => p.id === v.pollingStationId);
                  return (
                    <div key={v.id} className="p-2.5 flex items-center justify-between gap-2 bg-[#faf9f5]">
                      <div>
                        <p className="font-semibold text-[#111315]">{lang === 'ne' ? v.nameNe : v.nameEn}</p>
                        <p className="text-[11px] font-mono text-[#666b70]">{v.voterNumber} · {v.wardId}</p>
                      </div>
                      <span className="text-right font-medium text-[#155739] flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        {st ? `${st.code} · ${lang === 'ne' ? st.nameNe : st.nameEn}` : v.pollingStationId}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2">
              {lang === 'ne' ? 'खर्च र विज्ञापन पारदर्शिता' : 'Campaign Spending & Ad Disclosures'}
            </h3>
            <div className="grid grid-cols-2 gap-4 py-1">
              <div>
                <p className="text-[#666b70]">{ps.mayorLimitUsed}</p>
                <p className="text-xl font-semibold font-mono text-[#111315]">{metrics.mayorLimitPct}%</p>
                <p className="text-[11px] text-[#666b70]">{t.finance.ceiling}: {formatNPR(state.config.mayorLimit, lang)}</p>
              </div>
              <div>
                <p className="text-[#666b70]">{ps.paidOnlineAds}</p>
                <p className="text-xl font-semibold font-mono text-[#111315]">{formatNPR(metrics.totalAdsSpend, lang)}</p>
                <p className="text-[11px] text-[#666b70]">{state.publicFinanceSummary?.adsCount ?? state.ads.length} {ps.disclosedAds}</p>
              </div>
            </div>
            <p className="text-[11px] text-[#666b70] pt-2 border-t border-[#eceae3]">
              {ps.privacyCommit}
            </p>
          </div>
        </div>

        <div id="report" className="lg:col-span-6">
          <form onSubmit={handlePublicSubmit} className="bg-white border border-[#e5e3dc] rounded-lg p-6 space-y-4">
            <div className="border-b border-[#eceae3] pb-3">
              <h3 className="text-sm font-semibold text-[#111315]">
                {lang === 'ne' ? 'तपाईंको टोलको समस्या पठाउनुहोस्' : 'Report a Neighborhood Issue'}
              </h3>
              <p className="text-xs text-[#666b70] mt-0.5">
                {ps.reportSubtitle}
              </p>
            </div>

            {submittedNote && (
              <div className="p-3 rounded bg-[#edf5f0] border border-[#c6dfd0] text-xs text-[#155739] flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{submittedNote}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#2d3136] mb-1">{t.common.ward}</label>
              <select
                value={selectedWardId}
                onChange={(e) => setSelectedWardId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
              >
                {state.wards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {lang === 'ne' ? w.nameNe : w.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2d3136] mb-1">
                {ps.whatNeedsFixing}
              </label>
              <textarea
                rows={3}
                required
                value={issueText}
                onChange={(e) => setIssueText(e.target.value)}
                placeholder={ps.issuePh}
                className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white focus:outline-none focus:border-[#19232f]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2d3136] cursor-pointer">
              <input
                type="checkbox"
                checked={wantFollowUp}
                onChange={(e) => setWantFollowUp(e.target.checked)}
                className="rounded border-[#d4d2c9]"
              />
              {ps.wantFollowUp}
            </label>

            {wantFollowUp && (
              <div className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder={ps.yourNamePh}
                    value={residentName}
                    onChange={(e) => setResidentName(e.target.value)}
                    className="px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder={ps.yourPhonePh}
                    value={residentPhone}
                    onChange={(e) => setResidentPhone(e.target.value)}
                    className="px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
                  />
                </div>
                <p className="text-[11px] text-[#2d3136] bg-white p-2.5 rounded border border-[#e5e3dc]">
                  {CONSENT_TEXT_NE}
                </p>
                <label className="flex items-start gap-2 text-xs text-[#4a4f55] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 rounded border-[#d4d2c9]"
                  />
                  <span>{ps.consentLabel}</span>
                </label>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded bg-[#156f4b] hover:bg-[#115a3c] text-white text-xs font-semibold cursor-pointer"
            >
              {ps.sendBtn}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

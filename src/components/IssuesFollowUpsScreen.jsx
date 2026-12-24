import React, { useState, useMemo } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
  X,
  MessageSquare,
} from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { CONSENT_TEXT_NE } from '../data/demoData';

const ISSUE_TOPICS = [
  { en: 'Drinking Water Supply', ne: 'खानेपानी आपूर्ति' },
  { en: 'Roads & Drainage', ne: 'सडक र ढल निकास' },
  { en: 'Waste Management', ne: 'फोहोर व्यवस्थापन' },
  { en: 'Streetlights & Safety', ne: 'सडक बत्ती र सुरक्षा' },
  { en: 'Heritage & Tourism Infra', ne: 'सम्पदा र पर्यटन पूर्वाधार' },
  { en: 'Health Post Medicine', ne: 'स्वास्थ्य चौकी औषधि' },
];

const STATUS_OPTIONS = [
  { id: 'reported', label: 'Reported', pill: 'bg-[#f4f3ef] text-[#5b6168]' },
  { id: 'verified', label: 'Field Verified', pill: 'bg-[#fdf5e6] text-[#78490c]' },
  { id: 'escalated', label: 'Escalated to Agency', pill: 'bg-[#edf1f6] text-[#162a45]' },
  { id: 'resolved', label: 'Resolved', pill: 'bg-[#edf5f0] text-[#155739]' },
];

const AGENCIES = [
  'Pending Triage',
  'KUKL Kirtipur Branch',
  'NEA Kirtipur Sub-station',
  'Kirtipur Municipality Engineering Desk',
  'Municipal Sanitation Unit',
  'Municipal Health Section',
  'Ward Maintenance Team',
];

export default function IssuesFollowUpsScreen() {
  const {
    state,
    activeRole,
    addIssue,
    updateIssueCase,
    addIssueNote,
    incrementIssueCount,
    addFollowUp,
    updateFollowUpStatus,
    deleteFollowUpOnRequest,
  } = useCampaign();
  const lang = state.lang;

  const availableToles = useMemo(
    () =>
      activeRole.wardRestricted
        ? state.toles.filter((tl) => tl.wardId === activeRole.assignedWardId)
        : state.toles,
    [state.toles, activeRole]
  );

  const [viewMode, setViewMode] = useState('cases'); // 'cases' | 'followups'
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [wardFilter, setWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [selectedIssueId, setSelectedIssueId] = useState(state.issues[0]?.id || null);
  const [noteInput, setNoteInput] = useState('');
  const [showNewIssueModal, setShowNewIssueModal] = useState(false);

  // New issue form
  const [issueToleId, setIssueToleId] = useState(availableToles[0]?.id || 'T301');
  const [issueTopicIdx, setIssueTopicIdx] = useState(0);
  const [issuePriority, setIssuePriority] = useState('normal');
  const [issueSummary, setIssueSummary] = useState('');

  // Follow-up form
  const [fuName, setFuName] = useState('');
  const [fuPhone, setFuPhone] = useState('');
  const [fuToleId, setFuToleId] = useState(availableToles[0]?.id || 'T301');
  const [fuTopic, setFuTopic] = useState('');
  const [fuConsent, setFuConsent] = useState(false);

  const visibleIssues = useMemo(() => {
    return state.issues.filter((i) => {
      if (activeRole.wardRestricted && i.wardId !== activeRole.assignedWardId) return false;
      if (wardFilter !== 'ALL' && i.wardId !== wardFilter) return false;
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      return true;
    });
  }, [state.issues, activeRole, wardFilter, statusFilter]);

  const selectedIssue =
    visibleIssues.find((i) => i.id === selectedIssueId) || visibleIssues[0] || null;

  const visibleFollowUps = state.followUps.filter((f) =>
    activeRole.wardRestricted ? f.wardId === activeRole.assignedWardId : true
  );

  const handleAddIssue = (e) => {
    e.preventDefault();
    const tole = availableToles.find((tl) => tl.id === issueToleId) || availableToles[0];
    const topic = ISSUE_TOPICS[issueTopicIdx];
    if (!tole || !issueSummary.trim()) return;
    addIssue({
      wardId: tole.wardId,
      toleId: tole.id,
      topicEn: topic.en,
      topicNe: topic.ne,
      summaryEn: issueSummary.trim(),
      priority: issuePriority,
    });
    setIssueSummary('');
    setShowNewIssueModal(false);
  };

  const handleAddNote = (e) => {
    e.preventDefault();
    if (!selectedIssue || !noteInput.trim()) return;
    addIssueNote(selectedIssue.id, noteInput);
    setNoteInput('');
  };

  const handleAddFollowUp = (e) => {
    e.preventDefault();
    const tole = availableToles.find((tl) => tl.id === fuToleId) || availableToles[0];
    if (!tole || !fuName.trim() || !fuPhone.trim() || !fuTopic.trim()) return;
    const ok = addFollowUp({
      name: fuName.trim(),
      phone: fuPhone.trim(),
      wardId: tole.wardId,
      toleId: tole.id,
      topic: fuTopic.trim(),
      consentGiven: fuConsent,
      consentTextNe: CONSENT_TEXT_NE,
    });
    if (ok) {
      setFuName('');
      setFuPhone('');
      setFuTopic('');
      setFuConsent(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Filters */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-[#f4f3ef] p-1 rounded">
          <button
            type="button"
            onClick={() => setViewMode('cases')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              viewMode === 'cases' ? 'bg-white text-[#111315] shadow-2xs' : 'text-[#5b6168]'
            }`}
          >
            Ground Cases ({visibleIssues.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('followups')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              viewMode === 'followups' ? 'bg-white text-[#111315] shadow-2xs' : 'text-[#5b6168]'
            }`}
          >
            Resident Callbacks ({visibleFollowUps.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'cases' && (
            <>
              <select
                value={wardFilter}
                disabled={activeRole.wardRestricted}
                onChange={(e) => setWardFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded bg-white disabled:bg-[#f4f3ef]"
              >
                {!activeRole.wardRestricted && <option value="ALL">All Wards</option>}
                {state.wards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {lang === 'ne' ? w.nameNe : w.nameEn}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded bg-white"
              >
                <option value="ALL">All Stages</option>
                {STATUS_OPTIONS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowNewIssueModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Log Ground Issue
          </button>
        </div>
      </div>

      {/* VIEW 1: MASTER-DETAIL GROUND CASE WORKSPACE */}
      {viewMode === 'cases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Case List (5 cols) */}
          <div className="lg:col-span-5 bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3] h-fit">
            {visibleIssues.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#666b70]">No ground issues match this filter.</p>
            ) : (
              visibleIssues.map((iss) => {
                const isSelected = selectedIssue?.id === iss.id;
                const stMeta = STATUS_OPTIONS.find((s) => s.id === iss.status) || STATUS_OPTIONS[0];
                const hasPrev = iss.countPrev !== null && iss.countPrev !== undefined;
                const delta = hasPrev ? iss.countCurrent - iss.countPrev : 0;

                return (
                  <button
                    key={iss.id}
                    type="button"
                    onClick={() => setSelectedIssueId(iss.id)}
                    className={`w-full text-left p-4 transition cursor-pointer ${
                      isSelected ? 'bg-[#f4f3ef]' : 'hover:bg-[#faf9f5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#9e1b24]">
                          {iss.wardId} · {iss.toleId}
                        </span>
                        {iss.priority === 'urgent' && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#9e1b24]">
                            Urgent
                          </span>
                        )}
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${stMeta.pill}`}>
                        {stMeta.label}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-[#111315] mt-1">
                      {lang === 'ne' ? iss.topicNe : iss.topicEn}
                    </p>
                    <p className="text-xs text-[#5b6168] mt-0.5 line-clamp-2">{iss.summaryEn}</p>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#666b70]">
                      <span>{iss.assignedTo}</span>
                      <span className="font-mono font-semibold text-[#111315] inline-flex items-center gap-1">
                        {iss.countCurrent} reports
                        {hasPrev && delta !== 0 && (
                          <span className={delta > 0 ? 'text-[#9e1b24]' : 'text-[#155739]'}>
                            {delta > 0 ? <ArrowUpRight className="w-3 h-3 inline" /> : <ArrowDownRight className="w-3 h-3 inline" />}
                            {delta > 0 ? `+${delta}` : delta}
                          </span>
                        )}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Case Resolution Workspace (7 cols) */}
          <div className="lg:col-span-7">
            {selectedIssue ? (
              <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-5">
                {/* Case Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eceae3] pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#9e1b24]">{selectedIssue.id}</span>
                      <span className="text-[#666b70]">·</span>
                      <span className="font-mono text-[#5b6168]">
                        {selectedIssue.wardId} / {selectedIssue.toleId}
                      </span>
                      <span className="text-[#666b70]">·</span>
                      <span className="text-[#666b70]">Logged {selectedIssue.date}</span>
                    </div>
                    <h2 className="font-editorial text-xl font-semibold text-[#111315] mt-1">
                      {lang === 'ne' ? selectedIssue.topicNe : selectedIssue.topicEn}
                    </h2>
                    <p className="text-xs text-[#2d3136] mt-1 leading-relaxed">{selectedIssue.summaryEn}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => incrementIssueCount(selectedIssue.id)}
                    className="px-3 py-1.5 rounded border border-[#d4d2c9] bg-[#faf9f5] hover:bg-[#f0eee6] text-xs font-semibold text-[#181a1c] cursor-pointer shrink-0"
                  >
                    +1 Household Mention ({selectedIssue.countCurrent})
                  </button>
                </div>

                {/* Stage Progression Stepper */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666b70]">
                    Resolution Stage
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {STATUS_OPTIONS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => updateIssueCase(selectedIssue.id, { status: st.id })}
                        className={`py-2 px-2.5 rounded text-xs font-semibold border transition cursor-pointer ${
                          selectedIssue.status === st.id
                            ? 'bg-[#19232f] text-white border-[#19232f]'
                            : 'bg-white text-[#4a4f55] border-[#dcdad2] hover:bg-[#faf9f5]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Assignment & Escalation Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                  <div>
                    <label className="block font-medium text-[#5b6168] mb-1">Assigned Coordinator</label>
                    <select
                      value={selectedIssue.assignedTo}
                      onChange={(e) => updateIssueCase(selectedIssue.id, { assignedTo: e.target.value })}
                      className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white"
                    >
                      {state.wards.map((w) => {
                        const label = `${w.coordinatorName} (${w.id})`;
                        return (
                          <option key={w.id} value={label}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-[#5b6168] mb-1">Ward / Utility Desk</label>
                    <select
                      value={selectedIssue.escalatedAgency}
                      onChange={(e) => updateIssueCase(selectedIssue.id, { escalatedAgency: e.target.value })}
                      className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white"
                    >
                      {AGENCIES.map((ag) => (
                        <option key={ag} value={ag}>
                          {ag}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-[#5b6168] mb-1">Priority & Manifesto</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateIssueCase(selectedIssue.id, {
                            priority: selectedIssue.priority === 'urgent' ? 'normal' : 'urgent',
                          })
                        }
                        className={`flex-1 py-2 px-2 rounded border text-xs font-semibold cursor-pointer ${
                          selectedIssue.priority === 'urgent'
                            ? 'bg-[#9e1b24] text-white border-[#9e1b24]'
                            : 'bg-white text-[#4a4f55] border-[#d4d2c9]'
                        }`}
                      >
                        {selectedIssue.priority === 'urgent' ? 'Urgent' : 'Normal'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateIssueCase(selectedIssue.id, {
                            manifestoPledge: !selectedIssue.manifestoPledge,
                          })
                        }
                        className={`flex-1 py-2 px-2 rounded border text-xs font-semibold cursor-pointer ${
                          selectedIssue.manifestoPledge
                            ? 'bg-[#155739] text-white border-[#155739]'
                            : 'bg-white text-[#4a4f55] border-[#d4d2c9]'
                        }`}
                      >
                        {selectedIssue.manifestoPledge ? 'In Pledge' : 'Pledge?'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Field Action Timeline */}
                <div className="pt-4 border-t border-[#eceae3] space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5b6168] flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    Field Verification & Resolution Log ({(selectedIssue.notes || []).length})
                  </h3>

                  <div className="space-y-2.5 max-h-56 overflow-y-auto">
                    {(selectedIssue.notes || []).length === 0 ? (
                      <p className="text-xs text-[#767b80] italic">
                        No field updates logged yet. Add a verification or agency follow-up note below.
                      </p>
                    ) : (
                      selectedIssue.notes.map((n) => (
                        <div key={n.id} className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-[#666b70]">
                            <span className="font-semibold text-[#111315]">{n.author}</span>
                            <span className="font-mono">{n.time}</span>
                          </div>
                          <p className="text-[#2d3136] leading-relaxed">{n.text}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleAddNote} className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add field update (e.g., Inspected valve with ward plumber, parts ordered)..."
                      className="flex-1 px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white focus:outline-none focus:border-[#19232f]"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold cursor-pointer"
                    >
                      Post Note
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[#e5e3dc] rounded-lg p-8 text-center text-xs text-[#666b70]">
                Select a ground issue from the left to work on resolution.
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: RESIDENT CALLBACKS WITH NEPALI CONSENT */}
      {viewMode === 'followups' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3] h-fit">
            <div className="px-4 py-3 border-b border-[#eceae3]">
              <h2 className="text-sm font-semibold text-[#111315]">
                Residents Requesting Follow-up ({visibleFollowUps.length})
              </h2>
              <p className="text-[11px] text-[#666b70]">
                Deleting a record removes it locally and queues removal from all field phones on next sync.
              </p>
            </div>
            {visibleFollowUps.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#666b70]">No resident callback requests.</p>
            ) : (
              visibleFollowUps.map((f) => (
                <div key={f.id} className="p-4 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#111315]">
                        {f.name} · <span className="font-mono text-[#5b6168]">{f.phone}</span>
                      </p>
                      <p className="text-[11px] font-mono text-[#666b70]">
                        {f.wardId} / {f.toleId} · {f.date}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Follow-up status"
                        value={f.status}
                        onChange={(e) => updateFollowUpStatus(f.id, e.target.value)}
                        className="px-2 py-1 rounded border border-[#d4d2c9] bg-white text-[11px] font-medium"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">Calling / Active</option>
                        <option value="resolved">Resolved</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => deleteFollowUpOnRequest(f.id)}
                        title="Delete on resident request"
                        className="p-1.5 rounded bg-[#fdf2f2] hover:bg-[#f9e1e1] text-[#9e1b24] border border-[#f2c4c4] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[#2d3136]">{f.topic}</p>
                  <p className="text-[10px] text-[#155739] flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Nepali consent recorded on {f.date}
                  </p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddFollowUp} className="lg:col-span-5 bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2">
              Add Resident Callback Request
            </h3>
            <div className="p-3 rounded bg-[#faf9f5] border border-[#e5e3dc] text-xs text-[#2d3136]">
              <p className="font-semibold mb-1">मञ्जुरी विवरण (Show to resident in Nepali):</p>
              <p className="leading-relaxed">{CONSENT_TEXT_NE}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Resident Name"
                value={fuName}
                onChange={(e) => setFuName(e.target.value)}
                className="px-3 py-2 text-xs border border-[#d4d2c9] rounded"
              />
              <input
                type="text"
                required
                placeholder="Phone"
                value={fuPhone}
                onChange={(e) => setFuPhone(e.target.value)}
                className="px-3 py-2 text-xs border border-[#d4d2c9] rounded font-mono"
              />
            </div>
            <select
              value={fuToleId}
              onChange={(e) => setFuToleId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
            >
              {availableToles.map((tl) => (
                <option key={tl.id} value={tl.id}>
                  {tl.wardId} · {lang === 'ne' ? tl.nameNe : tl.nameEn}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="What do they need followed up?"
              value={fuTopic}
              onChange={(e) => setFuTopic(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded"
            />
            <label className="flex items-start gap-2 text-xs text-[#2d3136] cursor-pointer">
              <input
                type="checkbox"
                checked={fuConsent}
                onChange={(e) => setFuConsent(e.target.checked)}
                className="mt-0.5 rounded border-[#d4d2c9]"
              />
              <span>Resident read and agreed to the Nepali consent text above.</span>
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded bg-[#156f4b] hover:bg-[#115a3c] text-white text-xs font-semibold cursor-pointer"
            >
              Save Callback Request
            </button>
          </form>
        </div>
      )}

      {/* Modal: Log New Ground Issue */}
      {showNewIssueModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddIssue}
            className="bg-white rounded-lg border border-[#d4d2c9] shadow-xl max-w-md w-full p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#eceae3] pb-2.5">
              <h3 className="text-sm font-semibold text-[#111315]">Log Ground Issue</h3>
              <button
                type="button"
                onClick={() => setShowNewIssueModal(false)}
                className="text-[#666b70] hover:text-[#111315] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium mb-1">Tole</label>
                <select
                  value={issueToleId}
                  onChange={(e) => setIssueToleId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white"
                >
                  {availableToles.map((tl) => (
                    <option key={tl.id} value={tl.id}>
                      {tl.wardId} · {lang === 'ne' ? tl.nameNe : tl.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Topic</label>
                <select
                  value={issueTopicIdx}
                  onChange={(e) => setIssueTopicIdx(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white"
                >
                  {ISSUE_TOPICS.map((tp, idx) => (
                    <option key={tp.en} value={idx}>
                      {lang === 'ne' ? tp.ne : tp.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Priority</label>
              <select
                value={issuePriority}
                onChange={(e) => setIssuePriority(e.target.value)}
                className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white"
              >
                <option value="normal">Normal</option>
                <option value="urgent">Urgent (Safety / Water / Health)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Location & Problem Description (No Resident Names)</label>
              <textarea
                rows={3}
                required
                value={issueSummary}
                onChange={(e) => setIssueSummary(e.target.value)}
                placeholder="e.g., Broken water main near Pipal Bot turning..."
                className="w-full px-3 py-2 border border-[#d4d2c9] rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewIssueModal(false)}
                className="px-3 py-1.5 rounded border border-[#d4d2c9] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-[#19232f] text-white font-semibold cursor-pointer"
              >
                Log Issue
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import { Lock, CheckCircle2 } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { formatDualDate } from '../utils/bsDate';

export default function EventsNoticesScreen() {
  const { state, activeRole, addEvent, sendVolunteerNotice } = useCampaign();
  const lang = state.lang;

  const availableToles = useMemo(
    () =>
      activeRole.wardRestricted
        ? state.toles.filter((tl) => tl.wardId === activeRole.assignedWardId)
        : state.toles,
    [state.toles, activeRole]
  );

  const [titleEn, setTitleEn] = useState('');
  const [toleId, setToleId] = useState(availableToles[0]?.id || 'T301');
  const [evtDate, setEvtDate] = useState('2027-04-21');
  const [evtTime, setEvtTime] = useState('15:00');
  const [headcount, setHeadcount] = useState('80');
  const [permissionStatus, setPermissionStatus] = useState('Approved (DAO / Local Police)');
  const [evtType, setEvtType] = useState('Corner Meeting');
  const [evtError, setEvtError] = useState('');

  const [noticeText, setNoticeText] = useState('');
  const [noticeChannel, setNoticeChannel] = useState('App + SMS');

  const activeVolunteers = state.volunteers.filter((v) => v.status === 'active');

  const handleAddEvent = (e) => {
    e.preventDefault();
    setEvtError('');
    const tl = availableToles.find((tItem) => tItem.id === toleId) || availableToles[0];
    if (!tl || !titleEn.trim()) return;
    const res = addEvent({
      titleEn: titleEn.trim(),
      titleNe: titleEn.trim(),
      wardId: tl.wardId,
      toleId: tl.id,
      date: evtDate,
      time: evtTime,
      headcount,
      permissionStatus,
      type: evtType,
    });
    if (!res.ok) setEvtError(res.reason);
    else setTitleEn('');
  };

  const handleSendNotice = (e) => {
    e.preventDefault();
    if (!noticeText.trim()) return;
    sendVolunteerNotice(noticeText.trim(), noticeChannel);
    setNoticeText('');
  };

  const visibleEvents = state.events.filter((ev) =>
    activeRole.wardRestricted ? ev.wardId === activeRole.assignedWardId : true
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-5">
        <form onSubmit={handleAddEvent} className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-2.5">
            <h2 className="text-sm font-semibold text-[#111315]">Schedule Meeting or Rally</h2>
            <span className="font-mono text-[11px] text-[#666b70]">Poll: {state.config.electionDateAd}</span>
          </div>

          {evtError && (
            <div className="p-2.5 rounded bg-[#fdf2f2] border border-[#f2c4c4] text-xs text-[#82141c] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" /> <span>{evtError}</span>
            </div>
          )}

          <input
            type="text"
            required
            placeholder="Event title (e.g. Nagaon Listening Circle)"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded"
          />

          <div className="grid grid-cols-3 gap-2">
            <select value={toleId} onChange={(e) => setToleId(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              {availableToles.map((tl) => (
                <option key={tl.id} value={tl.id}>{tl.wardId} · {lang === 'ne' ? tl.nameNe : tl.nameEn}</option>
              ))}
            </select>
            <select value={evtType} onChange={(e) => setEvtType(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option>Corner Meeting</option>
              <option>Townhall</option>
              <option>Rally</option>
              <option>Door-to-Door</option>
            </select>
            <input type="number" min="1" value={headcount} onChange={(e) => setHeadcount(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded font-mono" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input type="date" value={evtDate} onChange={(e) => setEvtDate(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded font-mono" />
            <input type="time" value={evtTime} onChange={(e) => setEvtTime(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded font-mono" />
            <select value={permissionStatus} onChange={(e) => setPermissionStatus(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option>Approved (DAO / Local Police)</option>
              <option>Approved (Election Office)</option>
              <option>Pending Permission</option>
              <option>Notified (Team ≤ 25)</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-1">
            <button type="button" onClick={() => { setEvtDate('2027-04-27'); setEvtTime('10:00'); }} className="text-[11px] text-[#9e1b24] underline cursor-pointer">
              Try silence-period date
            </button>
            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              Schedule Event
            </button>
          </div>
        </form>

        <div className="bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3]">
          <div className="px-4 py-3">
            <h3 className="text-sm font-semibold text-[#111315]">Scheduled Events ({visibleEvents.length})</h3>
          </div>
          {visibleEvents.map((ev) => (
            <div key={ev.id} className="p-4 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111315]">{lang === 'ne' ? ev.titleNe : ev.titleEn}</span>
                <span className="text-[11px] text-[#155739] font-medium">{ev.type}</span>
              </div>
              <p className="text-[#666b70]">
                {ev.wardId}/{ev.toleId} · {formatDualDate(ev.date, lang)} at {ev.time} · Headcount: {ev.headcount}
              </p>
              <p className="text-[11px] text-[#155739] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {ev.permissionStatus}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-6 space-y-5">
        <form onSubmit={handleSendNotice} className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-2.5">
            <h2 className="text-sm font-semibold text-[#111315]">Volunteer Team Notices</h2>
            <span className="text-[11px] font-medium text-[#155739]">{activeVolunteers.length} active volunteers</span>
          </div>
          <p className="text-xs text-[#666b70]">
            Sends instructions only to active campaign volunteers. Never messages voters.
          </p>
          <textarea
            rows={3}
            required
            value={noticeText}
            onChange={(e) => setNoticeText(e.target.value)}
            placeholder="Dispatch message for today’s walk teams..."
            className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded"
          />
          <div className="flex items-center justify-between gap-2">
            <select value={noticeChannel} onChange={(e) => setNoticeChannel(e.target.value)} className="px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option>App + SMS</option>
              <option>App Push</option>
              <option>Local SMS Gateway</option>
            </select>
            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              Send to Active Team
            </button>
          </div>
        </form>

        <div className="bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3]">
          <div className="px-4 py-3">
            <h3 className="text-sm font-semibold text-[#111315]">Sent Notices ({state.notices.length})</h3>
          </div>
          {state.notices.map((n) => (
            <div key={n.id} className="p-4 text-xs space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#666b70]">
                <span className="font-semibold text-[#19232f]">{n.channel} · {n.recipientsCount} volunteers</span>
                <span className="font-mono">{n.sentAt}</span>
              </div>
              <p className="text-[#2d3136]">{n.message}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

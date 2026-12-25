import React, { useState, useMemo } from 'react';
import { Lock, CheckCircle2, Search } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { formatDualDate } from '../utils/bsDate';

export default function EventsNoticesScreen() {
  const { state, t, activeRole, addEvent, sendVolunteerNotice } = useCampaign();
  const lang = state.lang;
  const et = t.events;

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

  const [eventWardFilter, setEventWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [eventTypeFilter, setEventTypeFilter] = useState('ALL');
  const [eventQuery, setEventQuery] = useState('');
  const [noticeChannelFilter, setNoticeChannelFilter] = useState('ALL');
  const [noticeQuery, setNoticeQuery] = useState('');

  const activeVolunteers = state.volunteers.filter((v) => v.status === 'active');

  const handleAddEvent = async (e) => {
    e.preventDefault();
    setEvtError('');
    const tl = availableToles.find((tItem) => tItem.id === toleId) || availableToles[0];
    if (!tl || !titleEn.trim()) return;
    const res = await addEvent({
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

  const visibleEvents = state.events.filter((ev) => {
    if (activeRole.wardRestricted && ev.wardId !== activeRole.assignedWardId) return false;
    if (eventWardFilter !== 'ALL' && ev.wardId !== eventWardFilter) return false;
    if (eventTypeFilter !== 'ALL' && ev.type !== eventTypeFilter) return false;
    if (eventQuery.trim()) {
      const q = eventQuery.trim().toLowerCase();
      if (
        !ev.titleEn.toLowerCase().includes(q) &&
        !ev.titleNe.includes(eventQuery.trim()) &&
        !ev.toleId.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const visibleNotices = state.notices.filter((n) => {
    if (noticeChannelFilter !== 'ALL' && n.channel !== noticeChannelFilter) return false;
    if (noticeQuery.trim() && !n.message.toLowerCase().includes(noticeQuery.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-5">
        <form onSubmit={handleAddEvent} className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-2.5">
            <h2 className="text-sm font-semibold text-[#111315]">{et.scheduleTitle}</h2>
            <span className="font-mono text-[11px] text-[#666b70]">{et.pollLabel}: {state.config.electionDateAd}</span>
          </div>

          {evtError && (
            <div className="p-2.5 rounded bg-[#fdf2f2] border border-[#f2c4c4] text-xs text-[#82141c] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" /> <span>{evtError}</span>
            </div>
          )}

          <input
            type="text"
            required
            placeholder={et.eventTitlePh}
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
              {et.trySilenceDate}
            </button>
            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              {et.scheduleBtn}
            </button>
          </div>
        </form>

        <div className="bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3]">
          <div className="px-4 py-3 space-y-2">
            <h3 className="text-sm font-semibold text-[#111315]">{et.scheduledTitle} ({visibleEvents.length})</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-3.5 h-3.5 text-[#767b80] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={eventQuery}
                  onChange={(e) => setEventQuery(e.target.value)}
                  placeholder={t.filters.searchEventsPh}
                  className="w-full pl-7 pr-2.5 py-1 border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white"
                />
              </div>
              <select
                aria-label={t.common.ward}
                disabled={activeRole.wardRestricted}
                value={eventWardFilter}
                onChange={(e) => setEventWardFilter(e.target.value)}
                className="px-2 py-1 border border-[#d4d2c9] rounded bg-white disabled:bg-[#f4f3ef]"
              >
                {!activeRole.wardRestricted && <option value="ALL">{t.common.allWards}</option>}
                {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
              </select>
              <select
                aria-label="Event type"
                value={eventTypeFilter}
                onChange={(e) => setEventTypeFilter(e.target.value)}
                className="px-2 py-1 border border-[#d4d2c9] rounded bg-white"
              >
                <option value="ALL">{t.filters.allEventTypes}</option>
                <option>Corner Meeting</option>
                <option>Townhall</option>
                <option>Rally</option>
                <option>Door-to-Door</option>
              </select>
            </div>
          </div>
          {visibleEvents.map((ev) => (
            <div key={ev.id} className="p-4 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111315]">{lang === 'ne' ? ev.titleNe : ev.titleEn}</span>
                <span className="text-[11px] text-[#155739] font-medium">{ev.type}</span>
              </div>
              <p className="text-[#666b70]">
                {ev.wardId}/{ev.toleId} · {formatDualDate(ev.date, lang)} · {ev.time} · {ev.headcount} {et.attendees}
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
            <h2 className="text-sm font-semibold text-[#111315]">{et.noticeTitle}</h2>
            <span className="text-[11px] font-medium text-[#155739]">{activeVolunteers.length} {t.activeVolunteers}</span>
          </div>
          <textarea
            rows={3}
            required
            value={noticeText}
            onChange={(e) => setNoticeText(e.target.value)}
            placeholder={et.noticePh}
            className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded"
          />
          <div className="flex items-center justify-between gap-2">
            <select value={noticeChannel} onChange={(e) => setNoticeChannel(e.target.value)} className="px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option>App + SMS</option>
              <option>App Push</option>
              <option>Local SMS Gateway</option>
            </select>
            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              {et.sendNoticeBtn}
            </button>
          </div>
        </form>

        <div className="bg-white border border-[#e5e3dc] rounded-lg divide-y divide-[#eceae3]">
          <div className="px-4 py-3 space-y-2">
            <h3 className="text-sm font-semibold text-[#111315]">{et.recentNotices} ({visibleNotices.length})</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-3.5 h-3.5 text-[#767b80] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={noticeQuery}
                  onChange={(e) => setNoticeQuery(e.target.value)}
                  placeholder={t.filters.searchNoticesPh}
                  className="w-full pl-7 pr-2.5 py-1 border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white"
                />
              </div>
              <select
                aria-label="Notice channel"
                value={noticeChannelFilter}
                onChange={(e) => setNoticeChannelFilter(e.target.value)}
                className="px-2 py-1 border border-[#d4d2c9] rounded bg-white"
              >
                <option value="ALL">{t.filters.allChannels}</option>
                <option>App + SMS</option>
                <option>App Push</option>
                <option>Local SMS Gateway</option>
              </select>
            </div>
          </div>
          {visibleNotices.map((n) => (
            <div key={n.id} className="p-4 text-xs space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#666b70]">
                <span className="font-semibold text-[#19232f]">{n.channel} · {n.recipientsCount} {et.recipients}</span>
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

/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Empty, Radio, Switch, Tag } from '@arco-design/web-react';
import { buildLogView } from './Activity/sceneText';
import type { SceneTexts } from './Activity/sceneText';
import { useManagedAgentRuntimeCatalog } from '@renderer/hooks/agent/useManagedAgents';
import { useOfficeActivity } from './Activity/useOfficeActivity';
import EmployeePanel from './Employee/EmployeePanel';
import SessionsDrawer from './Employee/SessionsDrawer';
import { importClaudeSession } from './Employee/assignTask';
import type { IClaudeSession } from '@/common/adapter/ipcBridge';
import { EMPTY_PROFILE } from './Employee/employeeProfile';
import HireModal from './Employee/HireModal';
import type { NewEmployee } from './Employee/HireModal';
import {
  changeStaff,
  dismiss,
  hire,
  linkConversation,
  markBriefed,
  ownerOf,
  updateMember,
  useStaff,
} from './Employee/staff';
import OfficeDesk from './List/OfficeDesk';
import ApprovalCard from './Boss/ApprovalCard';
import BossDrawer from './Boss/BossDrawer';
import { useApprovals } from './Boss/approvals';
import MeetingModal from './Boss/MeetingModal';
import { meetingRequest } from './Boss/meeting';
import { useMeetings } from './Boss/meetingStore';
import { useMeetingRoom } from './Boss/useMeetingRoom';
import { summarizeEmployee } from './Boss/summary';
import { startOfDay, totalTokens, useUsage } from './Boss/usageLedger';
import OfficeSceneSection from './OfficeSceneSection';
import DeliveryLine from './Report/DeliveryLine';
import ReportDrawer from './Report/ReportDrawer';
import ReportsFeed from './Report/ReportsFeed';
import { latestReportByOwner } from './Report/reportList';
import { toExcerpt } from './Report/reportText';
import { markOfficeReportRead, useOfficeReports } from './Report/reportStore';
import { useOfficeEmployees } from './hooks/useOfficeEmployees';
import { useOfficeRooms } from './hooks/useOfficeRooms';
import { backendOf, isOfficeEmployeeAgent, markFailedEmployees, summarizeCards } from './officeRoster';
import { useConversationListSync } from '@renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { resolveConversationBackend } from '@renderer/pages/conversation/utils/conversationAssistantIdentity';
import type { OfficeDesk as OfficeDeskData, OfficeDeskState, OfficeEmployee } from './officeRoster';
import type { HandoffTarget } from './Report/ReportDrawer';
import type { OfficeReport } from './Report/reportTypes';

const SUMMARY_STATES = ['working', 'waiting', 'error'] as const satisfies readonly OfficeDeskState[];
const SUMMARY_TAG_COLOR: Record<(typeof SUMMARY_STATES)[number], string> = {
  working: 'green',
  waiting: 'orange',
  error: 'red',
};
const DESK_GRID_STYLE: React.CSSProperties = { gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' };
const CLOCK_TICK_MS = 30_000;

/** Remember which member the team page should open on, then go there. Storage can be blocked; that is not fatal. */
const rememberActiveSlot = (team_id: string, slot_id: string): void => {
  try {
    localStorage.setItem(`team-active-slot-${team_id}`, slot_id);
  } catch {
    // The team page falls back to its default member.
  }
};

type OfficeView = 'scene' | 'list';
const VIEW_STORAGE_KEY = 'ai-office:view';

/** The picture of the office is the default; the plain list stays one click away and is remembered. */
const useStoredView = (): [OfficeView, (view: OfficeView) => void] => {
  const [view, setView] = useState<OfficeView>(() => {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'scene';
    } catch {
      return 'scene';
    }
  });
  const change = useCallback((next: OfficeView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Not remembered; the choice still applies until the page closes.
    }
  }, []);
  return [view, change];
};

const ANIMATE_STORAGE_KEY = 'ai-office:animate';

/**
 * The living office is on unless the user turns it off here. It does not follow the Windows animation
 * setting: many computers have that off, and the office would be a still picture without saying why.
 */
const useStoredAnimate = (): [boolean, (value: boolean) => void] => {
  const [animate, setAnimate] = useState(() => {
    try {
      return localStorage.getItem(ANIMATE_STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const change = useCallback((value: boolean) => {
    setAnimate(value);
    try {
      localStorage.setItem(ANIMATE_STORAGE_KEY, value ? 'on' : 'off');
    } catch {
      // Not remembered; the choice still applies until the page closes.
    }
  }, []);
  return [animate, change];
};

/** Below this width the picture of the office is too small to read, so the list takes its place. */
const SCENE_MIN_WIDTH = 600;

/** Width of an element, kept up to date as the window or the sidebar is resized. 0 until measured. */
const useElementWidth = (ref: React.RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};

/** Current time, refreshed on a slow tick so "5 minutes ago" keeps up without re-rendering constantly. */
const useNow = (): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
};

const OfficePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { rooms } = useOfficeRooms();
  const found = useOfficeEmployees();
  const agents = useManagedAgentRuntimeCatalog();
  const stored = useOfficeReports();
  const { members, boss_name: bossName } = useStaff();
  const { conversations } = useConversationListSync();
  const reports = useMemo(
    () => stored.map((report) => ({ ...report, owner: ownerOf(members, report.conversation_id, report.backend) })),
    [stored, members]
  );
  const employees = useMemo(() => {
    const failed = reports.filter((report) => !report.read && report.status === 'error');
    return markFailedEmployees(found, new Set(failed.map((report) => report.owner)));
  }, [found, reports]);
  const now = useNow();
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [chosenView, changeView] = useStoredView();
  const [animate, changeAnimate] = useStoredAnimate();
  const pageRef = useRef<HTMLDivElement>(null);
  const pageWidth = useElementWidth(pageRef);
  // The width is 0 until measured; only a measured narrow page falls back to the list.
  const narrow = pageWidth > 0 && pageWidth < SCENE_MIN_WIDTH;
  const view: OfficeView = narrow ? 'list' : chosenView;

  const summary = useMemo(
    () => summarizeCards([...employees, ...rooms.flatMap((room) => room.desks)]),
    [employees, rooms]
  );
  const activity = useOfficeActivity(summary.working);
  const [atDesk, setAtDesk] = useState(false);
  const waitingIds = useMemo(() => employees.flatMap((employee) => employee.waiting_ids), [employees]);
  const { approvals, refresh: refreshApprovals } = useApprovals(waitingIds);
  const usage = useUsage();
  const meetings = useMeetings();
  const holdMeeting = useMeetingRoom(members);
  const [calling, setCalling] = useState<{ topic?: string; people?: string[] } | null>(null);
  const meetingIds = useMemo(
    () => new Set(meetings.filter((item) => item.status === 'running').flatMap((item) => item.participants)),
    [meetings]
  );
  const decisions = useMemo(
    () => meetings.filter((item) => item.status === 'done').map((item) => item.decision),
    [meetings]
  );
  const latestByOwner = useMemo(() => latestReportByOwner(reports), [reports]);
  const openReport = useMemo(
    () => reports.find((report) => report.id === openReportId) ?? null,
    [reports, openReportId]
  );

  const nameOf = useCallback(
    (owner: string) => employees.find((employee) => employee.staff_id === owner)?.name ?? owner,
    [employees]
  );

  // Other employees that can receive a report: every one except the author.
  const handoffTargets = useMemo<HandoffTarget[]>(
    () =>
      employees
        .filter((employee) => employee.staff_id !== openReport?.owner)
        .map((employee) => ({
          id: employee.staff_id,
          name: employee.name,
          latest_conversation_id: employee.latest_conversation_id,
        })),
    [employees, openReport?.owner]
  );

  const showReport = useCallback((report: OfficeReport) => {
    markOfficeReportRead(report.id);
    setOpenReportId(report.id);
  }, []);

  const openTeamDesk = useCallback(
    (desk: OfficeDeskData) => {
      rememberActiveSlot(desk.team_id, desk.slot_id);
      void navigate(`/team/${desk.team_id}`);
    },
    [navigate]
  );

  const whoOwns = useCallback(
    (conversationId: string, backend: string) => ownerOf(members, conversationId, backend),
    [members]
  );

  const sentences = useMemo(
    () =>
      new Map(
        employees.map((employee) => {
          const id = employee.staff_id;
          const doing = activity.current.get(id);
          const asking = approvals.find((item) => employee.waiting_ids.includes(item.conversation_id));
          const { key, values } = summarizeEmployee({
            state: employee.state,
            task: members.find((member) => member.id === id)?.last_task,
            detail: asking ? asking.detail || asking.title : doing?.kind === 'action' ? doing.text : undefined,
            report: latestReportByOwner(reports).get(id),
          });
          const sentence = t(`team.office.boss.summary.${key}`, {
            task: values.task ?? '',
            detail: values.detail ?? '',
          });
          return [id, sentence.replace(/[\s:·—]+$/, '')];
        })
      ),
    [employees, members, activity, approvals, reports, t]
  );

  const namedApprovals = useMemo(
    () =>
      approvals.map((approval) => {
        const owner = employees.find((employee) => employee.waiting_ids.includes(approval.conversation_id));
        return { ...approval, who: owner?.name ?? approval.title };
      }),
    [approvals, employees]
  );

  const bossRows = employees.map((employee) => {
    const own = usage.filter((entry) => whoOwns(entry.conversation_id, entry.backend) === employee.staff_id);
    return {
      id: employee.staff_id,
      name: employee.name,
      sentence: sentences.get(employee.staff_id) ?? '',
      today: totalTokens(own, startOfDay(now)),
      total: totalTokens(own),
      onOpen: () => {
        setAtDesk(false);
        setOpenKey(employee.key);
      },
    };
  });

  const [openKey, setOpenKey] = useState<string | null>(null);
  const openedEmployee = useMemo(() => employees.find((item) => item.key === openKey) ?? null, [employees, openKey]);
  const openEmployee = useCallback((employee: OfficeEmployee) => setOpenKey(employee.key), []);

  const openedMember = members.find((member) => member.id === openedEmployee?.staff_id);
  const chats = useMemo(
    () =>
      conversations
        .filter((conversation) => resolveConversationBackend(conversation) === openedEmployee?.backend)
        .toSorted((a, b) => b.modified_at - a.modified_at)
        .map((conversation) => ({
          id: conversation.id,
          title: conversation.name || conversation.id,
          folder: (conversation.extra as { workspace?: string } | undefined)?.workspace,
        })),
    [conversations, openedEmployee?.backend]
  );

  const [browsing, setBrowsing] = useState(false);
  // Opening the same session twice goes to the copy already made, unless the terminal moved on since.
  const openSession = async (session: IClaudeSession): Promise<void> => {
    const existing = conversations.find(
      (conversation) =>
        (conversation.extra as { resume_session_id?: string } | undefined)?.resume_session_id === session.id &&
        conversation.modified_at >= session.updated_at
    );
    const conversationId = existing?.id ?? (await importClaudeSession(session, i18n.language));
    const claude = members.find((member) => member.backend === 'claude');
    if (claude && !members.some((member) => member.conversation_ids.includes(conversationId))) {
      changeStaff((staff) => linkConversation(staff, claude.id, conversationId, false));
    }
    setBrowsing(false);
    void navigate(`/conversation/${conversationId}`);
  };

  const [hiring, setHiring] = useState(false);
  const hirable = useMemo(
    () =>
      agents.filter(
        (agent, index) =>
          isOfficeEmployeeAgent(agent) && agents.findIndex((other) => backendOf(other) === backendOf(agent)) === index
      ),
    [agents]
  );
  const hireEmployee = useCallback((employee: NewEmployee) => {
    const id = crypto.randomUUID();
    changeStaff((staff) => hire(staff, { id, ...employee }));
    setHiring(false);
    setOpenKey(`staff:${id}`);
  }, []);

  const texts = useMemo<SceneTexts>(
    () => ({
      working: t('team.office.scene.bubble.working'),
      workingTask: (task) => t('team.office.scene.bubble.workingTask', { task }),
      writing: t('team.office.scene.bubble.writing'),
      waiting: t('team.office.scene.bubble.waiting'),
      error: t('team.office.scene.bubble.error'),
      done: t('team.office.scene.bubble.done'),
      logWriting: t('team.office.scene.log.writing'),
      logApproval: t('team.office.scene.log.approval'),
      logDelivered: t('team.office.scene.log.delivered'),
      logFailed: t('team.office.scene.log.failed'),
    }),
    [t]
  );

  const openedId = openedEmployee?.staff_id;
  const openedLines = useMemo(
    () =>
      openedId
        ? buildLogView(
            activity.log.filter((line) => line.owner === openedId),
            reports.filter((report) => report.owner === openedId),
            nameOf,
            texts,
            i18n.language
          )
        : [],
    [openedId, activity.log, reports, nameOf, texts, i18n.language]
  );
  const openedDelivery = openedId ? latestByOwner.get(openedId) : undefined;

  const isEmpty = employees.length === 0 && rooms.length === 0;

  return (
    // box-border: without it the side padding is added to the 100% width and the page spills out of its panel.
    <div ref={pageRef} className='size-full box-border overflow-y-auto px-16px py-20px' data-testid='office-page'>
      <div className='flex flex-wrap items-center gap-12px mb-20px'>
        <div className='min-w-0'>
          <h1 className='m-0 text-20px font-[600] text-t-primary'>{t('team.office.title')}</h1>
          <div className='text-13px text-t-secondary'>{t('team.office.subtitle')}</div>
        </div>
        <div className='flex flex-wrap items-center gap-8px ms-auto'>
          {waitingIds.length > 0 && (
            <Button type='primary' status='warning' onClick={() => setAtDesk(true)} data-testid='office-to-approve'>
              {t('team.office.boss.pending', { count: waitingIds.length })}
            </Button>
          )}
          {SUMMARY_STATES.filter((state) => summary[state] > 0).map((state) => (
            <Tag key={state} color={SUMMARY_TAG_COLOR[state]}>
              {t(`team.office.summary.${state}`, { count: summary[state] })}
            </Tag>
          ))}
          <Button onClick={() => void navigate('/settings/model')} data-testid='office-apis-button'>
            {t('team.office.staff.configureApis')}
          </Button>
          <Button onClick={() => setBrowsing(true)} data-testid='office-sessions-button'>
            {t('team.office.chats.mine')}
          </Button>
          <Button onClick={() => setCalling({})} disabled={employees.length < 2} data-testid='office-meeting-button'>
            {t('team.office.meeting.button')}
          </Button>
          <Button type='primary' onClick={() => setHiring(true)} data-testid='office-hire-button'>
            {t('team.office.staff.hire')}
          </Button>
          <label className='flex items-center gap-6px text-13px text-t-secondary cursor-pointer'>
            <Switch size='small' checked={animate} onChange={changeAnimate} data-testid='office-animate' />
            {t('team.office.scene.animate')}
          </label>
          <Radio.Group
            type='button'
            value={view}
            onChange={(value: string) => changeView(value === 'list' ? 'list' : 'scene')}
          >
            <Radio value='scene' disabled={narrow}>
              {t('team.office.scene.viewOffice')}
            </Radio>
            <Radio value='list'>{t('team.office.scene.viewList')}</Radio>
          </Radio.Group>
        </div>
      </div>

      {isEmpty ? (
        <Empty
          className='mt-60px'
          description={
            <div>
              <div className='text-t-primary'>{t('team.office.empty.title')}</div>
              <div className='text-t-secondary'>{t('team.office.empty.description')}</div>
            </div>
          }
        />
      ) : (
        <div className='flex flex-col gap-24px'>
          {view === 'scene' && (
            <OfficeSceneSection
              employees={employees}
              rooms={rooms}
              reports={reports}
              activity={activity}
              summary={summary}
              members={members}
              texts={texts}
              animate={animate}
              onOpenEmployee={openEmployee}
              onOpenTeamDesk={openTeamDesk}
              onOpenBoss={() => setAtDesk(true)}
              sentences={sentences}
              bossName={bossName?.trim() || t('team.office.scene.bossDefault')}
              meetingIds={meetingIds}
              decisions={decisions.slice(0, 3)}
            />
          )}
          <ReportsFeed reports={reports} now={now} nameOf={nameOf} onOpen={showReport} />
          {view === 'list' && employees.length > 0 && (
            <section data-testid='office-employees'>
              <div className='mb-10px text-14px font-[500] text-t-secondary'>{t('team.office.employees')}</div>
              <div className='grid gap-12px' style={DESK_GRID_STYLE}>
                {employees.map((employee) => {
                  const delivery = latestByOwner.get(employee.staff_id);
                  return (
                    <OfficeDesk
                      key={employee.key}
                      desk={employee}
                      onOpen={() => openEmployee(employee)}
                      footer={
                        delivery && <DeliveryLine report={delivery} now={now} onOpen={() => showReport(delivery)} />
                      }
                    />
                  );
                })}
              </div>
            </section>
          )}
          {view === 'list' &&
            rooms.map((room) => (
              <section key={room.team_id} data-testid={`office-room-${room.team_id}`}>
                <div className='mb-10px text-14px font-[500] text-t-secondary'>{room.team_name}</div>
                <div className='grid gap-12px' style={DESK_GRID_STYLE}>
                  {room.desks.map((desk) => (
                    <OfficeDesk key={desk.key} desk={desk} onOpen={() => openTeamDesk(desk)} />
                  ))}
                </div>
              </section>
            ))}
        </div>
      )}

      <EmployeePanel
        employee={openedEmployee}
        profile={openedMember?.profile ?? EMPTY_PROFILE}
        name={openedMember?.name ?? ''}
        chats={chats}
        pinnedId={openedMember?.pinned_id}
        briefed={openedMember?.pinned_id ? openedMember.briefed?.[openedMember.pinned_id] : undefined}
        onBriefed={(conversationId, briefing) =>
          openedId && changeStaff((staff) => markBriefed(staff, openedId, conversationId, briefing))
        }
        onRename={(name) => openedId && changeStaff((staff) => updateMember(staff, openedId, { name }))}
        onPickChat={(conversationId) => {
          if (!openedId) return;
          changeStaff((staff) =>
            conversationId
              ? linkConversation(staff, openedId, conversationId, true)
              : updateMember(staff, openedId, { pinned_id: undefined })
          );
        }}
        onLink={(conversationId, pin) =>
          openedId && changeStaff((staff) => linkConversation(staff, openedId, conversationId, pin))
        }
        meetingNote={[t('team.office.boss.rules'), employees.length > 1 && t('team.office.meeting.note')]
          .filter(Boolean)
          .join('\n')}
        onSent={(task) => openedId && changeStaff((staff) => updateMember(staff, openedId, { last_task: task }))}
        approvals={
          <div className='flex flex-col gap-8px'>
            {namedApprovals
              .filter((approval) => openedEmployee?.waiting_ids.includes(approval.conversation_id))
              .map((approval) => (
                <ApprovalCard
                  key={approval.call_id}
                  approval={approval}
                  who={approval.who}
                  onAnswered={refreshApprovals}
                />
              ))}
          </div>
        }
        onDismiss={() => {
          setOpenKey(null);
          if (openedId) changeStaff((staff) => dismiss(staff, openedId));
        }}
        agent={agents.find((agent) => agent.id === openedEmployee?.agent_id)}
        lines={openedLines}
        lastDelivery={openedDelivery && toExcerpt(openedDelivery.result || openedDelivery.request)}
        onProfileChange={(profile) => openedId && changeStaff((staff) => updateMember(staff, openedId, { profile }))}
        onOpenChat={(conversationId) => void navigate(`/conversation/${conversationId}`)}
        onOpenDelivery={() => {
          setOpenKey(null);
          if (openedDelivery) showReport(openedDelivery);
        }}
        onClose={() => setOpenKey(null)}
      />

      <SessionsDrawer visible={browsing} onOpen={openSession} onClose={() => setBrowsing(false)} />

      <MeetingModal
        visible={calling !== null}
        people={employees.map((employee) => ({ id: employee.staff_id, name: employee.name }))}
        initialTopic={calling?.topic}
        initialPeople={calling?.people}
        onStart={(topic, participants) => {
          setCalling(null);
          void holdMeeting(topic, participants);
        }}
        onClose={() => setCalling(null)}
      />

      <HireModal visible={hiring} agents={hirable} onHire={hireEmployee} onClose={() => setHiring(false)} />

      <BossDrawer
        visible={atDesk}
        name={bossName ?? ''}
        defaultName={t('team.office.scene.bossDefault')}
        onRename={(name) => changeStaff((staff) => ({ ...staff, boss_name: name }))}
        approvals={namedApprovals}
        stuck={employees
          .filter(
            (employee) =>
              employee.state === 'waiting' &&
              !approvals.some((approval) => employee.waiting_ids.includes(approval.conversation_id))
          )
          .map((employee) => ({
            id: employee.staff_id,
            name: employee.name,
            onOpenChat: () => void navigate(`/conversation/${employee.waiting_ids[0]}`),
          }))}
        rows={bossRows}
        unread={reports
          .filter((report) => !report.read)
          .map((report) => ({
            id: report.id,
            line: `: ${toExcerpt(report.result || report.request)}`,
            onOpen: () => {
              setAtDesk(false);
              showReport(report);
            },
          }))}
        onAnswered={refreshApprovals}
        onClose={() => setAtDesk(false)}
        requests={reports
          .filter((report) => !report.read && meetingRequest(report.result))
          .map((report) => ({
            id: report.id,
            line: t('team.office.meeting.asks', { name: nameOf(report.owner), topic: meetingRequest(report.result) }),
            onCall: () => {
              setAtDesk(false);
              setCalling({ topic: meetingRequest(report.result), people: [report.owner] });
            },
          }))}
        decisions={meetings
          .filter((item) => item.status === 'done')
          .slice(0, 5)
          .map((item) => ({
            id: item.id,
            sentence: item.decision,
            discussion: [item.topic, ...item.transcript.map((said) => `: ${said.text}`)].join('\n\n'),
          }))}
      />

      <ReportDrawer
        report={openReport}
        agentName={openReport ? nameOf(openReport.owner) : ''}
        targets={handoffTargets}
        onClose={() => setOpenReportId(null)}
      />
    </div>
  );
};

export default OfficePage;

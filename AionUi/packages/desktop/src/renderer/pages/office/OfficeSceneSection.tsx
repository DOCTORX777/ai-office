/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { bubbleFor, buildLogView } from './Activity/sceneText';
import { tieColor } from './Scene/palette';
import type { SceneTexts } from './Activity/sceneText';
import type { OfficeActivityState } from './Activity/useOfficeActivity';
import type { StaffMember } from './Employee/staff';
import { modelLabel } from './Employee/apiModels';
import { countUnread } from './Report/reportList';
import type { OfficeReport } from './Report/reportTypes';
import { OfficeLogWindow, OfficePanelWindow, OfficeTeamWindow } from './Scene/OfficeWindows';
import type { TeamRow } from './Scene/OfficeWindows';
import SceneView from './Scene/SceneView';
import type { SceneDeskView } from './Scene/SceneView';
import styles from './Scene/SceneView.module.css';
import type { OfficeDesk, OfficeEmployee, OfficeRoom, OfficeSummary } from './officeRoster';

type Props = {
  employees: readonly OfficeEmployee[];
  rooms: readonly OfficeRoom[];
  reports: readonly OfficeReport[];
  activity: OfficeActivityState;
  summary: OfficeSummary;
  members: readonly StaffMember[];
  texts: SceneTexts;
  animate: boolean;
  onOpenEmployee: (employee: OfficeEmployee) => void;
  onOpenTeamDesk: (desk: OfficeDesk) => void;
  onOpenBoss: () => void;
  /** One sentence per employee, by staff id. */
  sentences: ReadonlyMap<string, string>;
  /** Staff ids in the meeting going on. */
  meetingIds: ReadonlySet<string>;
  /** Latest decisions, newest first, shown by the meeting room. */
  decisions: readonly string[];
  /** What the boss is called; chosen by the user. */
  bossName: string;
};

/**
 * The office fed with real data: every employee walking between desk, boss room and break rooms according
 * to what it is doing right now, plus the activity window and the control panel under the map.
 */
const OfficeSceneSection: React.FC<Props> = ({
  employees,
  rooms,
  reports,
  activity,
  summary,
  members,
  texts,
  animate,
  onOpenEmployee,
  onOpenTeamDesk,
  onOpenBoss,
  sentences,
  meetingIds,
  decisions,
  bossName,
}) => {
  const { t, i18n } = useTranslation();

  const nameOf = useMemo(() => {
    const names = new Map(employees.map((employee) => [employee.staff_id, employee.name]));
    return (owner: string): string => names.get(owner) ?? owner;
  }, [employees]);

  const roleOf = useCallback(
    (id: string): string => members.find((member) => member.id === id)?.profile.role.trim() ?? '',
    [members]
  );

  const desks = useMemo<SceneDeskView[]>(() => {
    const stateLabel = (state: SceneDeskView['state']): string => t(`team.office.state.${state}`);
    const unreadOwners = new Set(reports.filter((report) => !report.read).map((report) => report.owner));

    const standalone = employees.map<SceneDeskView>((employee) => ({
      key: employee.key,
      name: employee.name,
      role: roleOf(employee.staff_id) || undefined,
      desk: employee.desk,
      tie: tieColor(employee.backend, members.find((member) => member.id === employee.staff_id)?.profile.model),
      meeting: meetingIds.has(employee.staff_id),
      seed: employee.staff_id,
      state: employee.state,
      unread: unreadOwners.has(employee.staff_id),
      inTeam: false,
      bubble: meetingIds.has(employee.staff_id)
        ? t('team.office.meeting.bubble')
        : bubbleFor(employee.state, activity.current.get(employee.staff_id), employee.last_message, texts),
      ariaLabel: t('team.office.scene.deskAria', { name: employee.name, state: stateLabel(employee.state) }),
      onOpen: () => onOpenEmployee(employee),
    }));

    const inTeams = rooms.flatMap((room) =>
      room.desks.map<SceneDeskView>((desk) => ({
        key: desk.key,
        name: desk.name,
        seed: desk.backend,
        tie: tieColor(desk.backend),
        state: desk.state,
        unread: false,
        inTeam: true,
        bubble: bubbleFor(desk.state, undefined, desk.last_message, texts),
        ariaLabel: t('team.office.scene.deskAria', { name: desk.name, state: stateLabel(desk.state) }),
        onOpen: () => onOpenTeamDesk(desk),
      }))
    );

    return [...standalone, ...inTeams];
  }, [employees, rooms, reports, roleOf, meetingIds, activity, texts, t, onOpenEmployee, onOpenTeamDesk]);

  // Who belongs to each sector right now, with the one-line summary of each.
  const sectors = useMemo(() => {
    const line = (employee: OfficeEmployee): string => `: ${sentences.get(employee.staff_id) ?? ''}`;
    const busy = employees.filter((employee) => employee.state === 'working');
    const free = employees.filter((employee) => employee.state === 'idle');
    const asking = employees.filter((employee) => employee.state === 'waiting');
    return {
      boss: { name: t('team.office.map.boss'), lines: asking.map(line) },
      lounge: { name: t('team.office.map.lounge'), lines: free.map(line) },
      copa: { name: t('team.office.map.copa'), lines: [] as string[] },
      ops: { name: t('team.office.map.ops'), lines: busy.map(line) },
      meeting: {
        name: t('team.office.map.meeting'),
        lines: [...employees.filter((employee) => meetingIds.has(employee.staff_id)).map(line), ...decisions],
      },
    };
  }, [employees, rooms, sentences, roleOf, t, meetingIds, decisions]);

  const unread = countUnread(reports);
  const logLines = useMemo(
    () => buildLogView(activity.log, reports, nameOf, texts, i18n.language),
    [activity.log, reports, nameOf, texts, i18n.language]
  );

  const teamRows: TeamRow[] = employees.map((employee) => {
    const profile = members.find((member) => member.id === employee.staff_id)?.profile;
    const tone = ({ working: 'busy', waiting: 'warn', error: 'error' } as const)[
      employee.state as 'working' | 'waiting' | 'error'
    ];
    return {
      key: employee.key,
      name: [employee.name, profile?.model && modelLabel(profile.model)].filter(Boolean).join(' · '),
      detail: sentences.get(employee.staff_id) ?? '',
      state: t(`team.office.state.${employee.state}`),
      tone: tone ?? 'info',
      onOpen: () => onOpenEmployee(employee),
    };
  });

  return (
    <div className={styles.office}>
      <div className={styles.layout}>
        <div className={styles.map}>
          <SceneView
            desks={desks}
            unreadReports={unread}
            sectors={sectors}
            emptySector={t('team.office.map.empty')}
            bossName={bossName}
            bossAriaLabel={t('team.office.scene.bossAria', { count: unread })}
            onBossOpen={onOpenBoss}
            animate={animate}
          />
        </div>
        <div className={styles.dock}>
          <OfficeTeamWindow title={t('team.office.employees')} rows={teamRows} />
          <OfficeLogWindow
            title={t('team.office.scene.log.title')}
            emptyText={t('team.office.scene.log.empty')}
            lines={logLines}
          />
          <OfficePanelWindow
            title={t('team.office.scene.panel.title')}
            chartLabel={t('team.office.scene.panel.chart')}
            history={activity.history}
            rows={[
              { label: t('team.office.scene.panel.working'), value: String(summary.working) },
              {
                label: t('team.office.scene.panel.waiting'),
                value: String(summary.waiting),
                warn: summary.waiting > 0,
              },
              { label: t('team.office.scene.panel.unread'), value: String(unread), warn: unread > 0 },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

export default OfficeSceneSection;

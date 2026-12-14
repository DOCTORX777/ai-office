/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { ipcBridge } from '@/common';
import { normalizeTeamStatus } from '@/common/adapter/teamMapper';
import { useTeamList } from '@renderer/pages/team/hooks/useTeamList';
import { buildOfficeRooms, getDeskKey, summarizeRooms } from '../officeRoster';
import type { OfficeLiveStatus, OfficeLiveStatusMap, OfficeRoom, OfficeSummary } from '../officeRoster';

type OfficeRooms = {
  rooms: OfficeRoom[];
  summary: OfficeSummary;
};

/**
 * Rooms and desks for the Office page.
 *
 * Teams come from the existing team list (which already refetches on created/removed/renamed events).
 * Status changes arrive on `team.agentStatusChanged` and are layered on top, so a desk reacts
 * immediately without refetching the whole list.
 */
export function useOfficeRooms(): OfficeRooms {
  const { teams } = useTeamList();
  const [live, setLive] = useState<OfficeLiveStatusMap>(() => new Map());

  useEffect(() => {
    const unsubscribe = ipcBridge.team.agentStatusChanged.on((event) => {
      const next: OfficeLiveStatus = {
        status: normalizeTeamStatus(event.status),
        last_message: event.last_message,
      };
      setLive((prev) => new Map(prev).set(getDeskKey(event.team_id, event.slot_id), next));
    });
    return unsubscribe;
  }, []);

  return useMemo(() => {
    const rooms = buildOfficeRooms(teams, live);
    return { rooms, summary: summarizeRooms(rooms) };
  }, [teams, live]);
}

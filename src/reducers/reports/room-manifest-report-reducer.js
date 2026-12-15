/**
 * Copyright 2026 OpenStack Foundation
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 * http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 * */

import { LOGOUT_USER } from "openstack-uicore-foundation/lib/security/actions";
import { epochToMomentTimeZone } from "openstack-uicore-foundation/lib/utils/methods";
import {
  RECEIVE_ROOM_MANIFEST_REPORT,
  REQUEST_ROOM_MANIFEST_REPORT
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import { DEFAULT_ORDER_DIR } from "../../utils/constants";

const DAY_FORMAT = "dddd Do";
const TIME_FORMAT = "h:mm a";

const DEFAULT_STATE = {
  events: [],
  term: "",
  trackIds: [],
  roomIds: [],
  order: "start_date",
  orderDir: DEFAULT_ORDER_DIR,
  summitTZ: "",
  speakerTotal: 1,
  totalCount: 0
};

const roomManifestReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    case REQUEST_ROOM_MANIFEST_REPORT: {
      const { term, trackIds, roomIds, order, orderDir, summitTZ } = payload;
      return { ...state, term, trackIds, roomIds, order, orderDir, summitTZ };
    }
    case RECEIVE_ROOM_MANIFEST_REPORT: {
      // stale: no REQUEST since a summit switch or logout
      if (!state.summitTZ) return state;

      const { total, data } = payload.response;

      const events = data.map((e) => {
        const start = epochToMomentTimeZone(e.start_date, state.summitTZ);
        const end = epochToMomentTimeZone(e.end_date, state.summitTZ);
        return {
          ...e,
          day: start.format(DAY_FORMAT),
          time: `${start.format(TIME_FORMAT)} - ${end.format(TIME_FORMAT)}`
        };
      });

      // one speaker column per speaker of the largest session, at least one
      const speakerTotal = Math.max(
        1,
        ...events.map((e) => e.speakers?.length ?? 0)
      );

      return { ...state, events, speakerTotal, totalCount: total };
    }
    default:
      return state;
  }
};

export default roomManifestReportReducer;

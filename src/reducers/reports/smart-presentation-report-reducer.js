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
import {
  RECEIVE_SMART_PRESENTATION_REPORT,
  RECEIVE_SMART_PRESENTATION_TRACK_COUNTS,
  REQUEST_SMART_PRESENTATION_REPORT,
  REQUEST_SMART_PRESENTATION_TRACK_COUNTS
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const DEFAULT_STATE = {
  events: [],
  term: "",
  trackIds: [],
  published: "",
  status: "",
  columns: ["track"],
  order: "id",
  orderDir: DEFAULT_ORDER_DIR,
  currentPage: DEFAULT_CURRENT_PAGE,
  perPage: DEFAULT_PER_PAGE,
  totalCount: 0,
  trackCounts: {},
  summitId: null
};

const smartPresentationReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    case REQUEST_SMART_PRESENTATION_REPORT: {
      const {
        term,
        trackIds,
        published,
        status,
        columns,
        order,
        orderDir,
        perPage,
        summitId
      } = payload;
      return {
        ...state,
        term,
        trackIds,
        published,
        status,
        columns,
        order,
        orderDir,
        perPage,
        summitId
      };
    }
    case RECEIVE_SMART_PRESENTATION_REPORT: {
      // stale: no REQUEST since a summit switch or logout
      if (!state.summitId) return state;

      const {
        current_page: currentPage,
        total,
        data: events
      } = payload.response;

      return { ...state, events, currentPage, totalCount: total };
    }
    // a new load starts empty, so the old filters' counts never show
    case REQUEST_SMART_PRESENTATION_TRACK_COUNTS: {
      const { summitId } = payload;
      return { ...state, trackCounts: {}, summitId };
    }
    case RECEIVE_SMART_PRESENTATION_TRACK_COUNTS: {
      if (!state.summitId) return state;

      const trackCounts = {};
      payload.events.forEach((e) => {
        trackCounts[e.track_id] = (trackCounts[e.track_id] ?? 0) + 1;
      });

      return { ...state, trackCounts };
    }
    default:
      return state;
  }
};

export default smartPresentationReportReducer;

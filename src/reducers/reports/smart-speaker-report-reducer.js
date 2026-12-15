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
  RECEIVE_SMART_SPEAKER_REPORT,
  REQUEST_SMART_SPEAKER_REPORT
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const DEFAULT_STATE = {
  speakers: [],
  term: "",
  trackIds: [],
  selectionPlanIds: [],
  selectionStatuses: [],
  // the old report opened with "only on schedule" ticked
  onlyPublished: true,
  columns: ["email"],
  order: "id",
  orderDir: DEFAULT_ORDER_DIR,
  currentPage: DEFAULT_CURRENT_PAGE,
  perPage: DEFAULT_PER_PAGE,
  totalCount: 0,
  summitId: null
};

const smartSpeakerReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    case REQUEST_SMART_SPEAKER_REPORT: {
      const {
        term,
        trackIds,
        selectionPlanIds,
        selectionStatuses,
        onlyPublished,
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
        selectionPlanIds,
        selectionStatuses,
        onlyPublished,
        columns,
        order,
        orderDir,
        perPage,
        summitId
      };
    }
    case RECEIVE_SMART_SPEAKER_REPORT: {
      // stale: no REQUEST since a summit switch or logout
      if (!state.summitId) return state;

      const {
        current_page: currentPage,
        total,
        data: speakers
      } = payload.response;

      return { ...state, speakers, currentPage, totalCount: total };
    }
    default:
      return state;
  }
};

export default smartSpeakerReportReducer;

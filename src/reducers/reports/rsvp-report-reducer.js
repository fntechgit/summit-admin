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
  RECEIVE_RSVP_REPORT,
  REQUEST_RSVP_REPORT
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import {
  DATETIME_FORMAT,
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const DEFAULT_STATE = {
  events: [],
  term: "",
  order: "start_date",
  orderDir: DEFAULT_ORDER_DIR,
  currentPage: DEFAULT_CURRENT_PAGE,
  lastPage: DEFAULT_CURRENT_PAGE,
  perPage: DEFAULT_PER_PAGE,
  totalCount: 0,
  summitTZ: ""
};

const rsvpReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    case REQUEST_RSVP_REPORT: {
      const { term, order, orderDir, perPage, summitTZ } = payload;
      return { ...state, term, order, orderDir, perPage, summitTZ };
    }
    case RECEIVE_RSVP_REPORT: {
      const {
        current_page: currentPage,
        total,
        last_page: lastPage
      } = payload.response;

      const events = payload.response.data.map((e) => ({
        ...e,
        start_date: e.start_date
          ? epochToMomentTimeZone(e.start_date, state.summitTZ).format(
              DATETIME_FORMAT
            )
          : "",
        end_date: e.end_date
          ? epochToMomentTimeZone(e.end_date, state.summitTZ).format(
              DATETIME_FORMAT
            )
          : ""
      }));

      return {
        ...state,
        events,
        currentPage,
        totalCount: total,
        lastPage
      };
    }
    default:
      return state;
  }
};

export default rsvpReportReducer;

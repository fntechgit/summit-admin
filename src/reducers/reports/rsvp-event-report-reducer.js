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
  RECEIVE_RSVP_EVENT_REPORT,
  RECEIVE_RSVP_EVENT_TEMPLATE,
  REQUEST_RSVP_EVENT_REPORT,
  REQUEST_RSVP_EVENT_TEMPLATE
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import { DEFAULT_CURRENT_PAGE, DEFAULT_PER_PAGE } from "../../utils/constants";

const DEFAULT_STATE = {
  rsvps: [],
  questions: [],
  term: "",
  currentPage: DEFAULT_CURRENT_PAGE,
  lastPage: DEFAULT_CURRENT_PAGE,
  perPage: DEFAULT_PER_PAGE,
  totalCount: 0
};

const rsvpEventReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    // a new event: drop the previous event's columns and rows
    case REQUEST_RSVP_EVENT_TEMPLATE: {
      return { ...state, questions: [], rsvps: [], totalCount: 0 };
    }
    case RECEIVE_RSVP_EVENT_TEMPLATE: {
      const { rsvp_template: rsvpTemplate } = payload.response;
      // literal content questions are display text and never get answers
      const questions = (rsvpTemplate?.questions ?? [])
        .filter((q) => q.class_name !== "RSVPLiteralContentQuestionTemplate")
        .sort((a, b) => a.order - b.order);

      return { ...state, questions };
    }
    case REQUEST_RSVP_EVENT_REPORT: {
      const { term, perPage } = payload;
      return { ...state, term, perPage };
    }
    case RECEIVE_RSVP_EVENT_REPORT: {
      const {
        current_page: currentPage,
        total,
        last_page: lastPage
      } = payload.response;

      // "#" is the row's position on the page, as in the old report
      const rsvps = payload.response.data.map((r, idx) => ({
        ...r,
        pos: idx + 1
      }));

      return {
        ...state,
        rsvps,
        currentPage,
        totalCount: total,
        lastPage
      };
    }
    default:
      return state;
  }
};

export default rsvpEventReportReducer;

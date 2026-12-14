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
  RECEIVE_FEEDBACK_GROUP_REPORT,
  REQUEST_FEEDBACK_GROUP_REPORT
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";

const DEFAULT_STATE = {
  feedback: [],
  summitId: null
};

// summit-api leaves out last_name for critics who hide their full name
const fullName = (person) =>
  [person.first_name, person.last_name].filter(Boolean).join(" ");

const feedbackGroupReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    // a new group starts empty, so another group's rows never show
    case REQUEST_FEEDBACK_GROUP_REPORT: {
      return { ...DEFAULT_STATE, summitId: payload.summitId };
    }
    case RECEIVE_FEEDBACK_GROUP_REPORT: {
      // stale: no REQUEST since a summit switch or logout
      if (!state.summitId) return state;

      const feedback = payload.feedback.map((f) => ({
        id: f.id,
        rate: f.rate,
        note: f.note,
        presentation: f.event.title,
        // moderator last, as the old report listed them
        speakers: [...(f.event.speakers ?? []), f.event.moderator]
          .filter(Boolean)
          .map(fullName)
          .join(", "),
        critic: f.owner ? fullName(f.owner) : ""
      }));

      return { ...state, feedback };
    }
    default:
      return state;
  }
};

export default feedbackGroupReportReducer;

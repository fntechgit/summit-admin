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
  RECEIVE_TAG_REPORT,
  REQUEST_TAG_REPORT
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";

const DEFAULT_STATE = {
  tags: [],
  summitId: null
};

const tagReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    // a new load starts empty, so the previous load's tags never show
    case REQUEST_TAG_REPORT: {
      return { ...DEFAULT_STATE, summitId: payload.summitId };
    }
    case RECEIVE_TAG_REPORT: {
      // stale: no REQUEST since a summit switch or logout
      if (!state.summitId) return state;

      // one row per tag, counting the published events that use it
      const tags = new Map();
      payload.events
        .flatMap((e) => e.tags ?? [])
        .forEach((t) => {
          const row = tags.get(t.id) ?? { id: t.id, tag: t.tag, count: 0 };
          tags.set(t.id, { ...row, count: row.count + 1 });
        });

      return { ...state, tags: [...tags.values()] };
    }
    default:
      return state;
  }
};

export default tagReportReducer;

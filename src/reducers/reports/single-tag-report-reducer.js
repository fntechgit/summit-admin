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
  RECEIVE_SINGLE_TAG_REPORT,
  RECEIVE_SINGLE_TAG_REPORT_TAG,
  REQUEST_SINGLE_TAG_REPORT,
  REQUEST_SINGLE_TAG_REPORT_TAG
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const DEFAULT_STATE = {
  tag: "",
  events: [],
  term: "",
  order: "id",
  orderDir: DEFAULT_ORDER_DIR,
  currentPage: DEFAULT_CURRENT_PAGE,
  lastPage: DEFAULT_CURRENT_PAGE,
  perPage: DEFAULT_PER_PAGE,
  totalCount: 0
};

const singleTagReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    // a new tag: drop the previous tag's name and rows
    case REQUEST_SINGLE_TAG_REPORT_TAG: {
      return { ...state, tag: "", events: [], totalCount: 0 };
    }
    case RECEIVE_SINGLE_TAG_REPORT_TAG: {
      const { tag } = payload.response;
      return { ...state, tag };
    }
    case REQUEST_SINGLE_TAG_REPORT: {
      const { term, order, orderDir, perPage } = payload;
      return { ...state, term, order, orderDir, perPage };
    }
    case RECEIVE_SINGLE_TAG_REPORT: {
      const {
        current_page: currentPage,
        total,
        last_page: lastPage,
        data: events
      } = payload.response;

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

export default singleTagReportReducer;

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
  RECEIVE_PRESENTATION_VIDEO_REPORT,
  REQUEST_PRESENTATION_VIDEO_REPORT
} from "../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../actions/summit-actions";
import { DEFAULT_ORDER_DIR } from "../../utils/constants";

const DATE_TIME_FORMAT = "ddd, MMM D YYYY h:mm a";
const TIME_FORMAT = "h:mm a";

const DEFAULT_STATE = {
  events: [],
  term: "",
  trackIds: [],
  roomIds: [],
  order: "start_date",
  orderDir: DEFAULT_ORDER_DIR,
  summitTZ: ""
};

const presentationVideoReportReducer = (state = DEFAULT_STATE, action) => {
  const { type, payload } = action;

  switch (type) {
    case SET_CURRENT_SUMMIT:
    case LOGOUT_USER: {
      return DEFAULT_STATE;
    }
    case REQUEST_PRESENTATION_VIDEO_REPORT: {
      const { term, trackIds, roomIds, order, orderDir, summitTZ } = payload;
      return { ...state, term, trackIds, roomIds, order, orderDir, summitTZ };
    }
    case RECEIVE_PRESENTATION_VIDEO_REPORT: {
      // the old report's rule: has a video, or is still to be recorded
      const events = payload.response.data
        .filter((e) => e.to_record || e.videos?.length > 0)
        .map((e) => {
          const start = epochToMomentTimeZone(e.start_date, state.summitTZ);
          const end = epochToMomentTimeZone(e.end_date, state.summitTZ);
          const [video] = e.videos ?? [];

          return {
            ...e,
            // unpublished presentations have no dates
            time: start
              ? `${start.format(DATE_TIME_FORMAT)} - ${end.format(TIME_FORMAT)}`
              : "",
            tagNames: (e.tags ?? []).map((t) => t.tag).join(", "),
            youtubeId: video?.youtube_id ?? "",
            externalUrl: video?.external_url ?? ""
          };
        });

      return { ...state, events };
    }
    default:
      return state;
  }
};

export default presentationVideoReportReducer;

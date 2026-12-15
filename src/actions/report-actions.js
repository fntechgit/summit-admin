/*
 * Copyright 2018 OpenStack Foundation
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

import {
  getRequest,
  createAction,
  stopLoading,
  startLoading,
  authErrorHandler,
  fetchResponseHandler,
  fetchErrorHandler,
  downloadFileByContent,
  snackbarErrorHandler
} from "openstack-uicore-foundation/lib/utils/actions";
import pLimit from "p-limit";
import T from "i18n-react/dist/i18n-react";
import {
  escapeFilterValue,
  getAccessTokenSafely,
  groupByDate,
  isNumericString,
  range,
  sequenced,
  toCSV
} from "../utils/methods";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DUMMY_ACTION,
  MAX_PER_PAGE,
  ONE_HUNDRED,
  TEN,
  TWO
} from "../utils/constants";

export const REQUEST_REPORT = "REQUEST_REPORT";
export const RECEIVE_REPORT = "RECEIVE_REPORT";
export const REQUEST_EXPORT_REPORT = "REQUEST_EXPORT_REPORT";
export const RECEIVE_EXPORT_REPORT = "RECEIVE_EXPORT_REPORT";
export const RESET_EXPORT_REPORT = "RESET_EXPORT_REPORT";
export const LOADING_EXPORT_REPORT = "LOADING_EXPORT_REPORT";
export const REQUEST_ROOM_MANIFEST_REPORT = "REQUEST_ROOM_MANIFEST_REPORT";
export const RECEIVE_ROOM_MANIFEST_REPORT = "RECEIVE_ROOM_MANIFEST_REPORT";
export const REQUEST_FEEDBACK_REPORT = "REQUEST_FEEDBACK_REPORT";
export const RECEIVE_FEEDBACK_REPORT = "RECEIVE_FEEDBACK_REPORT";

const TIMEOUT = 300; // secs

export const getReport = (query, reportName, page) => async (dispatch) => {
  const accessToken = await getAccessTokenSafely();

  dispatch(startLoading());

  const params = {
    access_token: accessToken,
    query
  };

  return getRequest(
    createAction(REQUEST_REPORT),
    createAction(RECEIVE_REPORT),
    `${window.REPORT_API_BASE_URL}/reports`,
    authErrorHandler,
    { name: reportName, page },
    TIMEOUT,
    TIMEOUT
  )(params)(dispatch).then(() => {
    dispatch(stopLoading());
  });
};

export const getMetricRaw = (query) => async (dispatch) => {
  const accessToken = await getAccessTokenSafely();

  dispatch(startLoading());

  return fetch(
    `${
      window.REPORT_API_BASE_URL
    }/reports?access_token=${accessToken}&query=${encodeURIComponent(query)}`
  )
    .then(fetchResponseHandler)
    .then((response) => {
      dispatch(stopLoading());
      return response?.data?.reportData?.results || [];
    })
    .catch(fetchErrorHandler);
};

export const exportReport =
  (buildQuery, reportName, grouped, preProcessData = null) =>
  async (dispatch, getState) => {
    const { currentReportState } = getState();
    const { totalCount } = currentReportState;
    const perPage = 100;
    const accessToken = await getAccessTokenSafely();
    // grouped reports don't use pagination, we pull all the records
    const totalPages = grouped ? 1 : Math.ceil(totalCount / perPage);
    let reportData = [];
    let rawData = [];
    let extraData = null;

    const params = {
      access_token: accessToken,
      query: null
    };

    try {
      for (let i = 1; i <= totalPages; i++) {
        params.query = buildQuery(i, perPage);

        dispatch(
          createAction(LOADING_EXPORT_REPORT)({ exportProgress: i * perPage })
        );

        await getRequest(
          createAction(REQUEST_EXPORT_REPORT),
          createAction(DUMMY_ACTION),
          `${window.REPORT_API_BASE_URL}/reports`,
          authErrorHandler,
          {},
          TIMEOUT,
          TIMEOUT
        )(params)(dispatch)
          // eslint-disable-next-line no-loop-func
          .then(({ response }) => {
            const data = response.data?.reportData || {};
            extraData = response.data?.extraData || null;

            if (data.results) {
              rawData = [...rawData, ...data.results];
            } else {
              rawData = data;
            }
          });
      }

      if (preProcessData) {
        const procData = preProcessData(rawData, extraData, true);
        const labels = procData.tableColumns.map((col) => col.value);
        const keys = procData.tableColumns.map((col) => col.columnKey);

        // replace labels
        if (grouped) {
          for (const groupName in procData.reportData) {
            const newSheet = { name: groupName, data: [] };
            const groupData = procData.reportData[groupName];
            for (const item in groupData) {
              const newData = {};

              for (const a in labels) {
                newData[labels[a]] = groupData[item][keys[a]];
              }
              newSheet.data.push(newData);
            }
            reportData.push(newSheet);
          }
        } else {
          for (const item in procData.reportData) {
            const newData = {};

            for (const a in labels) {
              newData[labels[a]] = procData.reportData[item][keys[a]];
            }
            reportData.push(newData);
          }
          reportData = [{ name: "Data", data: reportData }];
        }
      } else {
        reportData = [{ name: "Data", data: flattenData(rawData) }];
      }
    } catch (error) {
      console.log("ERROR EXPORTING REPORT: ", error);
      dispatch(createAction(RESET_EXPORT_REPORT)({}));
    }

    // dispatch(stopLoading());
    dispatch(createAction(RECEIVE_EXPORT_REPORT)({ reportData }));

    // cleanup, file already created
    dispatch(createAction(RESET_EXPORT_REPORT)({}));
  };

// search for the presentation-based reports
const buildPresentationSearchFilter = (term) => {
  const escapedTerm = escapeFilterValue(term);
  let searchString =
    `title=@${escapedTerm},` +
    `abstract=@${escapedTerm},` +
    `speaker=@${escapedTerm},` +
    `speaker_email=@${escapedTerm}`;
  if (isNumericString(term)) searchString += `,id==${term}`;
  return searchString;
};

// the BOM makes Excel read the file as UTF-8
const downloadCSV = (filename, rows) =>
  downloadFileByContent(
    filename,
    `\uFEFF${toCSV(rows)}`,
    "text/csv;charset=utf-8"
  );

// every row of an unpaged report: page 1, then the rest in parallel
const fetchAllRows = (endpoint, params, guardedDispatch, isCurrent) => {
  const limit = pLimit(TEN);
  const fetchPage = (page) =>
    getRequest(
      null,
      createAction(DUMMY_ACTION),
      endpoint,
      snackbarErrorHandler
    )({ ...params, per_page: MAX_PER_PAGE, page })(guardedDispatch);

  return fetchPage(DEFAULT_CURRENT_PAGE).then(({ response }) => {
    // range() includes its stop: [2..last_page]
    const restPages = range(TWO, response.last_page, 1);

    // a superseded call's queued pages must not fire
    return Promise.all(
      restPages.map((p) =>
        limit(() =>
          isCurrent()
            ? fetchPage(p)
            : Promise.resolve({ response: { data: [] } })
        )
      )
    ).then((rest) => ({
      ...response,
      data: rest.reduce((acc, r) => acc.concat(r.response.data), response.data)
    }));
  });
};

// the plain company plus the current affiliations, without repeats
const getSpeakerCompanies = (speaker) =>
  [
    ...new Set(
      [
        speaker.company,
        ...(speaker.affiliations ?? [])
          .filter((a) => a.is_current)
          .map((a) => a.organization?.name)
      ].filter(Boolean)
    )
  ].join(" / ");

// public_url only comes for types with public storage
export const getMaterialUrl = (mediaUpload) =>
  mediaUpload.public_url || mediaUpload.private_url;

// name, title and company, email, phone: one line each, as the old report listed them
export const getRoomManifestSpeaker = (speaker) =>
  speaker
    ? [
        `${speaker.first_name} ${speaker.last_name}`,
        [speaker.title, getSpeakerCompanies(speaker)]
          .filter(Boolean)
          .join(", "),
        speaker.email,
        speaker.phone_number
      ]
        .filter(Boolean)
        .join("\n")
    : "";

const buildRoomManifestReportParams = (
  term,
  trackIds,
  roomIds,
  order,
  orderDir
) => {
  const filter = ["published==1", "class_name==Presentation"];
  const speakerFields = [
    "first_name",
    "last_name",
    "title",
    "company",
    "email",
    "phone_number"
  ];
  const params = {
    expand: [
      "type,location,location.venue,media_uploads",
      "speakers,speakers.affiliations.organization",
      "moderator,moderator.affiliations.organization"
    ].join(","),
    relations: [
      "none,type.none,location.none,location.venue.none,media_uploads.none",
      "speakers.affiliations,moderator.affiliations"
    ].join(","),
    fields: [
      "id,title,start_date,end_date,type.name",
      "location.name,location.capacity,location.venue.name",
      "media_uploads.id,media_uploads.filename,media_uploads.public_url,media_uploads.private_url",
      ...speakerFields.map((f) => `speakers.${f}`),
      ...speakerFields.map((f) => `moderator.${f}`)
    ].join(",")
  };

  if (trackIds.length > 0) filter.push(`track_id==${trackIds.join("||")}`);
  if (roomIds.length > 0) filter.push(`location_id==${roomIds.join("||")}`);
  if (term) filter.push(buildPresentationSearchFilter(term));

  params["filter[]"] = filter;

  // within a title or room, sessions stay in time order
  const sign = orderDir === DEFAULT_ORDER_DIR ? "+" : "-";
  params.order =
    order === "start_date"
      ? `${sign}start_date`
      : `${sign}${order},+start_date`;

  return params;
};

// see sequenced(): search, sort and filters can overlap
const roomManifestReportSeq = sequenced();

export const getRoomManifestReport =
  (
    term = "",
    trackIds = [],
    roomIds = [],
    order = "start_date",
    orderDir = DEFAULT_ORDER_DIR
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { isCurrent, guardedDispatch } = roomManifestReportSeq(dispatch);
    const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`;

    guardedDispatch(startLoading());
    guardedDispatch(
      createAction(REQUEST_ROOM_MANIFEST_REPORT)({
        term,
        trackIds,
        roomIds,
        order,
        orderDir,
        summitTZ: currentSummit.time_zone_id
      })
    );

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildRoomManifestReportParams(
        term,
        trackIds,
        roomIds,
        order,
        orderDir
      ),
      access_token: accessToken
    };

    return fetchAllRows(endpoint, params, guardedDispatch, isCurrent)
      .then((response) => {
        guardedDispatch(
          createAction(RECEIVE_ROOM_MANIFEST_REPORT)({ response })
        );
      })
      .catch(() => {
        // a failed load shows no rows, not the previous search's
        guardedDispatch(
          createAction(RECEIVE_ROOM_MANIFEST_REPORT)({
            response: { total: 0, data: [] }
          })
        );
      })
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

// the page already holds every row, so build the file from state
export const exportRoomManifestReport = () => (dispatch, getState) => {
  const { currentSummitState, roomManifestReportState } = getState();
  const { currentSummit } = currentSummitState;
  const { events, speakerTotal } = roomManifestReportState;

  if (events.length === 0) return;

  const speakerHeaders = Array.from({ length: speakerTotal }, (_, i) =>
    T.translate("reports.columns.speaker", { number: i + 1 })
  );
  const header = [
    T.translate("reports.columns.date"),
    T.translate("reports.columns.event_id"),
    T.translate("reports.columns.time"),
    T.translate("reports.columns.activity"),
    T.translate("reports.columns.room"),
    T.translate("reports.columns.venue"),
    T.translate("reports.columns.capacity"),
    T.translate("reports.columns.speaker_count"),
    T.translate("reports.columns.session_type"),
    T.translate("reports.columns.materials"),
    T.translate("reports.columns.moderator"),
    ...speakerHeaders
  ];
  // same day order as the page
  const rows = Object.values(groupByDate(events, "day", "start_date"))
    .flat()
    .map((e) => [
      e.day,
      e.id,
      e.time,
      e.title,
      e.location?.name,
      e.location?.venue?.name,
      e.location?.capacity,
      e.speakers?.length ?? 0,
      e.type?.name,
      (e.media_uploads ?? []).map(getMaterialUrl).filter(Boolean).join(", "),
      getRoomManifestSpeaker(e.moderator),
      ...speakerHeaders.map((_, i) => getRoomManifestSpeaker(e.speakers?.[i]))
    ]);

  downloadCSV(`${currentSummit.id}-room-manifest-report.csv`, [
    header,
    ...rows
  ]);
};

// see sequenced(): leaving and reopening the page can overlap
const feedbackReportSeq = sequenced();

// summit-api has no summit-wide feedback route, so load every event with its feedback.
// the four views are built from these rows here
export const getFeedbackReport = () => async (dispatch, getState) => {
  const { currentSummitState } = getState();
  const { currentSummit } = currentSummitState;
  const { isCurrent, guardedDispatch } = feedbackReportSeq(dispatch);

  guardedDispatch(startLoading());
  guardedDispatch(
    createAction(REQUEST_FEEDBACK_REPORT)({ summitId: currentSummit.id })
  );

  const accessToken = await getAccessTokenSafely();
  const params = {
    expand: "feedback,feedback.owner,speakers,moderator",
    relations: "none,speakers.none,moderator.none",
    fields: [
      "id,title,class_name,track_id",
      "speakers.id,speakers.first_name,speakers.last_name",
      "moderator.id,moderator.first_name,moderator.last_name",
      "feedback.id,feedback.rate,feedback.note"
    ].join(","),
    access_token: accessToken
  };

  return fetchAllRows(
    `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`,
    params,
    guardedDispatch,
    isCurrent
  )
    .then(({ data }) => {
      guardedDispatch(createAction(RECEIVE_FEEDBACK_REPORT)({ events: data }));
    })
    .catch(() => {
      // a failed load shows no rows, not the previous summit's
      guardedDispatch(createAction(RECEIVE_FEEDBACK_REPORT)({ events: [] }));
    })
    .finally(() => {
      guardedDispatch(stopLoading());
    });
};

// the old report's averages: rounded to 2 decimals, 0 with no feedback
const getFeedbackStats = (rates) => ({
  count: rates.length,
  rate:
    rates.length > 0
      ? Math.round(
          (rates.reduce((sum, r) => sum + r, 0) / rates.length) * ONE_HUNDRED
        ) / ONE_HUNDRED
      : 0
});

// rows per key, with the count and average of their rates
const groupFeedback = (entries) => {
  const groups = new Map();

  entries.forEach(({ id, name, rates }) => {
    const group = groups.get(id) ?? { id, name, rates: [] };
    group.rates.push(...rates);
    groups.set(id, group);
  });

  return [...groups.values()].map(({ id, name, rates }) => ({
    id,
    name,
    ...getFeedbackStats(rates)
  }));
};

// each view's columns, in the old report's order; link columns open the group's feedback
export const FEEDBACK_REPORT_COLUMNS = {
  feedback: ["rate", "presentation", "speakers", "critic", "note"],
  presentation: ["rate", "name", "speakers", "count"],
  track: ["rate", "name", "count"],
  // the old overall average and count spanned every summit
  speaker: ["rate", "count", "name"]
};

const FEEDBACK_REPORT_NAME_LABELS = {
  presentation: "reports.columns.presentation",
  track: "reports.columns.track",
  speaker: "reports.columns.speaker_name"
};

const buildFeedbackReportRows = (events, group, tracks) => {
  const withFeedback = events.filter((e) => e.feedback.length > 0);
  const ratesOf = (e) => e.feedback.map((f) => f.rate);

  switch (group) {
    case "presentation":
      return withFeedback
        .filter((e) => e.isPresentation)
        .map((e) => ({
          id: e.id,
          name: e.title,
          speakers: e.speakerNames,
          ...getFeedbackStats(ratesOf(e))
        }));
    case "track":
      return groupFeedback(
        withFeedback
          .filter((e) => e.trackId)
          .map((e) => ({
            id: e.trackId,
            name: tracks.find((t) => t.id === e.trackId)?.name ?? "",
            rates: ratesOf(e)
          }))
      );
    // like the old report, moderators don't count
    case "speaker":
      return groupFeedback(
        withFeedback.flatMap((e) =>
          e.speakers.map((sp) => ({ ...sp, rates: ratesOf(e) }))
        )
      );
    default:
      return withFeedback.flatMap((e) =>
        e.feedback.map((f) => ({
          ...f,
          presentation: e.title,
          speakers: e.speakerNames
        }))
      );
  }
};

// every row is loaded, so search and sort by rate run here, for the page and the export
export const getFeedbackReportRows = (
  events,
  group,
  tracks,
  term,
  orderDir
) => {
  const search = term.toLowerCase();
  const sign = orderDir === DEFAULT_ORDER_DIR ? 1 : -1;

  return buildFeedbackReportRows(events, group, tracks)
    .filter((row) =>
      [row.name, row.presentation, row.speakers, row.critic].some((text) =>
        text?.toLowerCase().includes(search)
      )
    )
    .sort((a, b) => sign * (a.rate - b.rate));
};

export const getFeedbackReportColumnLabel = (group, key) =>
  key === "name"
    ? FEEDBACK_REPORT_NAME_LABELS[group]
    : `reports.columns.${key}`;

// the page already holds every row, so build the file from state
export const exportFeedbackReport =
  (group, term, orderDir) => (dispatch, getState) => {
    const { currentSummitState, feedbackReportState } = getState();
    const { currentSummit } = currentSummitState;
    const rows = getFeedbackReportRows(
      feedbackReportState.events,
      group,
      currentSummit.tracks,
      term,
      orderDir
    );

    if (rows.length === 0) return;

    const columns = FEEDBACK_REPORT_COLUMNS[group];
    const suffix = group === "feedback" ? "" : `-by-${group}`;

    downloadCSV(`${currentSummit.id}-feedback-report${suffix}.csv`, [
      columns.map((key) =>
        T.translate(getFeedbackReportColumnLabel(group, key))
      ),
      ...rows.map((row) => columns.map((key) => row[key]))
    ]);
  };

export const flattenData = (data) => {
  const flatData = [];
  const rawData = JSON.parse(JSON.stringify(data));

  for (let idx = 0; idx < rawData.length; idx++) {
    const idxRef = { idx };
    const flatItem = {};
    flattenItem(flatItem, rawData[idx], idxRef);
    idx = idxRef.idx;
    flatData.push(flatItem);
  }

  return flatData;
};

export const flattenItem = (flatData, item, idxRef, ctx = "") => {
  if (typeof item !== "object") {
    flatData[ctx] = item;
  } else {
    for (const property in item) {
      const flatName = ctx ? `${ctx}_${property}` : property;

      if (item[property] == null) {
        flatData[flatName] = "";
      } else if (Array.isArray(item[property]) && item[property].length > 0) {
        flattenItem(flatData, item[property].shift(), idxRef, flatName);
        if (item[property].length > 0 && typeof item[property] !== "string") {
          idxRef.idx--; // redo this item
        }
      } else if (
        typeof item[property] === "object" &&
        typeof item[property] !== "string"
      ) {
        flattenItem(flatData, item[property], idxRef, flatName);
      } else {
        flatData[flatName] = item[property];
      }
    }
  }
};

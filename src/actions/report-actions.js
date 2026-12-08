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
  getRawCSV,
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
  joinCVSChunksAndNormalizeHeaders,
  sequenced,
  toCSV
} from "../utils/methods";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE,
  DUMMY_ACTION,
  EXPORT_PAGE_SIZE_200,
  MAX_PER_PAGE,
  TEN
} from "../utils/constants";

export const REQUEST_REPORT = "REQUEST_REPORT";
export const RECEIVE_REPORT = "RECEIVE_REPORT";
export const REQUEST_EXPORT_REPORT = "REQUEST_EXPORT_REPORT";
export const RECEIVE_EXPORT_REPORT = "RECEIVE_EXPORT_REPORT";
export const RESET_EXPORT_REPORT = "RESET_EXPORT_REPORT";
export const LOADING_EXPORT_REPORT = "LOADING_EXPORT_REPORT";
export const REQUEST_RSVP_REPORT = "REQUEST_RSVP_REPORT";
export const RECEIVE_RSVP_REPORT = "RECEIVE_RSVP_REPORT";
export const REQUEST_RSVP_EVENT_TEMPLATE = "REQUEST_RSVP_EVENT_TEMPLATE";
export const RECEIVE_RSVP_EVENT_TEMPLATE = "RECEIVE_RSVP_EVENT_TEMPLATE";
export const REQUEST_RSVP_EVENT_REPORT = "REQUEST_RSVP_EVENT_REPORT";
export const RECEIVE_RSVP_EVENT_REPORT = "RECEIVE_RSVP_EVENT_REPORT";
export const REQUEST_SINGLE_TAG_REPORT_TAG = "REQUEST_SINGLE_TAG_REPORT_TAG";
export const RECEIVE_SINGLE_TAG_REPORT_TAG = "RECEIVE_SINGLE_TAG_REPORT_TAG";
export const REQUEST_SINGLE_TAG_REPORT = "REQUEST_SINGLE_TAG_REPORT";
export const RECEIVE_SINGLE_TAG_REPORT = "RECEIVE_SINGLE_TAG_REPORT";
export const REQUEST_ROOM_MANIFEST_REPORT = "REQUEST_ROOM_MANIFEST_REPORT";
export const RECEIVE_ROOM_MANIFEST_REPORT = "RECEIVE_ROOM_MANIFEST_REPORT";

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

// shared by the RSVP, single tag and room manifest reports' search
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

// shared by the RSVP report list and its CSV export
const buildRsvpReportParams = (term, order, orderDir) => {
  const filter = ["rsvp_type<>None", "class_name==Presentation"];
  const params = {
    fields: "id,title,start_date,end_date,rsvp_regular_count,rsvp_wait_count",
    relations: "none"
  };

  if (term) filter.push(buildPresentationSearchFilter(term));

  params["filter[]"] = filter;

  if (order != null && orderDir != null) {
    params.order = `${orderDir === DEFAULT_ORDER_DIR ? "+" : "-"}${order}`;
  }

  return params;
};

// see sequenced(): search, sort and paging can overlap
const rsvpReportSeq = sequenced();

export const getRsvpReport =
  (
    term = "",
    page = DEFAULT_CURRENT_PAGE,
    perPage = DEFAULT_PER_PAGE,
    order = "start_date",
    orderDir = DEFAULT_ORDER_DIR
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { guardedDispatch } = rsvpReportSeq(dispatch);

    guardedDispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildRsvpReportParams(term, order, orderDir),
      page,
      per_page: perPage,
      access_token: accessToken
    };

    return getRequest(
      createAction(REQUEST_RSVP_REPORT),
      createAction(RECEIVE_RSVP_REPORT),
      `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`,
      snackbarErrorHandler,
      { term, order, orderDir, perPage, summitTZ: currentSummit.time_zone_id }
    )(params)(guardedDispatch)
      .catch(() => {})
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

export const exportRsvpReport =
  (term, order, orderDir) => async (dispatch, getState) => {
    const { currentSummitState, rsvpReportState } = getState();
    const { currentSummit } = currentSummitState;
    const { totalCount } = rsvpReportState;
    const totalPages = Math.ceil(totalCount / EXPORT_PAGE_SIZE_200);
    const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events/csv`;
    const limit = pLimit(TEN);

    dispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildRsvpReportParams(term, order, orderDir),
      per_page: EXPORT_PAGE_SIZE_200,
      access_token: accessToken
    };

    // the CSV endpoint is paged, so fetch every page and join them
    return Promise.all(
      Array.from({ length: totalPages }, (_, i) =>
        limit(() =>
          getRawCSV(endpoint, { ...params, page: i + DEFAULT_CURRENT_PAGE })
        )
      )
    )
      .then((files) => {
        if (files.length > 0) {
          downloadFileByContent(
            `${currentSummit.id}-rsvp-report.csv`,
            joinCVSChunksAndNormalizeHeaders(files),
            "text/csv;charset=utf-8"
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        dispatch(stopLoading());
      });
  };

// multi-choice answers hold comma-separated value ids
export const getRsvpAnswerValue = (answers, question) => {
  const answer = answers.find(
    (a) => String(a.question_id) === String(question.id)
  );
  const value = answer?.value ?? "";

  if (!question.values?.length) return value;

  return value
    .split(",")
    .map((id) => question.values.find((v) => String(v.id) === id)?.value)
    .filter(Boolean)
    .join(", ");
};

// see sequenced(): leaving one event and opening another can overlap
const rsvpEventTemplateSeq = sequenced();

export const getRsvpEventTemplate = (eventId) => async (dispatch, getState) => {
  const { currentSummitState } = getState();
  const { currentSummit } = currentSummitState;
  const { guardedDispatch } = rsvpEventTemplateSeq(dispatch);

  guardedDispatch(startLoading());

  const accessToken = await getAccessTokenSafely();
  const params = {
    expand: "rsvp_template",
    access_token: accessToken
  };

  return getRequest(
    createAction(REQUEST_RSVP_EVENT_TEMPLATE),
    createAction(RECEIVE_RSVP_EVENT_TEMPLATE),
    `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events/${eventId}`,
    snackbarErrorHandler
  )(params)(guardedDispatch)
    .catch(() => {})
    .finally(() => {
      guardedDispatch(stopLoading());
    });
};

// shared by the RSVP event report list and its CSV export
const buildRsvpEventReportParams = (term) => {
  const params = {
    expand: "answers",
    order: "+id"
  };

  if (term) {
    const escapedTerm = escapeFilterValue(term);
    params["filter[]"] = [
      `owner_full_name=@${escapedTerm},owner_email=@${escapedTerm}`
    ];
  }

  return params;
};

// see sequenced(): search and paging can overlap
const rsvpEventReportSeq = sequenced();

export const getRsvpEventReport =
  (
    eventId,
    term = "",
    page = DEFAULT_CURRENT_PAGE,
    perPage = DEFAULT_PER_PAGE
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { guardedDispatch } = rsvpEventReportSeq(dispatch);

    guardedDispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildRsvpEventReportParams(term),
      page,
      per_page: perPage,
      access_token: accessToken
    };

    return getRequest(
      createAction(REQUEST_RSVP_EVENT_REPORT),
      createAction(RECEIVE_RSVP_EVENT_REPORT),
      `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events/${eventId}/rsvps`,
      snackbarErrorHandler,
      { term, perPage }
    )(params)(guardedDispatch)
      .catch(() => {})
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

export const exportRsvpEventReport =
  (eventId, term) => async (dispatch, getState) => {
    const { currentSummitState, rsvpEventReportState } = getState();
    const { currentSummit } = currentSummitState;
    const { totalCount, questions } = rsvpEventReportState;
    const totalPages = Math.ceil(totalCount / EXPORT_PAGE_SIZE_200);
    const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events/${eventId}/rsvps`;
    const limit = pLimit(TEN);

    dispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildRsvpEventReportParams(term),
      per_page: EXPORT_PAGE_SIZE_200,
      access_token: accessToken
    };

    // the CSV endpoint has no answers, so build the file from the JSON pages
    return Promise.all(
      Array.from({ length: totalPages }, (_, i) =>
        limit(() =>
          getRequest(
            null,
            createAction(DUMMY_ACTION),
            endpoint,
            snackbarErrorHandler
          )({ ...params, page: i + DEFAULT_CURRENT_PAGE })(dispatch)
        )
      )
    )
      .then((pages) => {
        const rsvps = pages.flatMap(({ response }) => response.data);
        if (rsvps.length > 0) {
          const header = ["#", ...questions.map((q) => q.label)];
          const rows = rsvps.map((rsvp, idx) => [
            idx + 1,
            ...questions.map((q) => getRsvpAnswerValue(rsvp.answers, q))
          ]);
          // the BOM makes Excel read the file as UTF-8
          downloadFileByContent(
            `${currentSummit.id}-rsvp-report-${eventId}.csv`,
            `\uFEFF${toCSV([header, ...rows])}`,
            "text/csv;charset=utf-8"
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        dispatch(stopLoading());
      });
  };

// speakers then the moderator, as the old report listed them
export const getSingleTagSpeakerNames = ({ speakers = [], moderator }) =>
  [...speakers, moderator]
    .filter(Boolean)
    .map((s) => `${s.first_name} ${s.last_name}`)
    .join(", ");

// see sequenced(): leaving one tag and opening another can overlap
const singleTagReportTagSeq = sequenced();

export const getSingleTagReportTag = (tagId) => async (dispatch) => {
  const { guardedDispatch } = singleTagReportTagSeq(dispatch);

  guardedDispatch(startLoading());

  const accessToken = await getAccessTokenSafely();
  const params = {
    access_token: accessToken
  };

  return getRequest(
    createAction(REQUEST_SINGLE_TAG_REPORT_TAG),
    createAction(RECEIVE_SINGLE_TAG_REPORT_TAG),
    `${window.API_BASE_URL}/api/v1/tags/${tagId}`,
    snackbarErrorHandler
  )(params)(guardedDispatch)
    .catch(() => {})
    .finally(() => {
      guardedDispatch(stopLoading());
    });
};

// shared by the single tag report list and its CSV export
const buildSingleTagReportParams = (tag, term, order, orderDir) => {
  // summit-api filters events by tag name, not id
  const filter = [
    `tags==${escapeFilterValue(tag)}`,
    "published==1",
    "class_name==Presentation"
  ];
  const params = {
    expand: "speakers,moderator",
    relations: "none,speakers.none,moderator.none",
    fields:
      "id,title,attending_media,speakers.first_name,speakers.last_name,moderator.first_name,moderator.last_name"
  };

  if (term) filter.push(buildPresentationSearchFilter(term));

  params["filter[]"] = filter;

  if (order != null && orderDir != null) {
    params.order = `${orderDir === DEFAULT_ORDER_DIR ? "+" : "-"}${order}`;
  }

  return params;
};

// see sequenced(): search, sort and paging can overlap
const singleTagReportSeq = sequenced();

export const getSingleTagReport =
  (
    term = "",
    page = DEFAULT_CURRENT_PAGE,
    perPage = DEFAULT_PER_PAGE,
    order = "id",
    orderDir = DEFAULT_ORDER_DIR
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState, singleTagReportState } = getState();
    const { currentSummit } = currentSummitState;
    const { tag } = singleTagReportState;

    // the tag lookup failed, so there is no name to filter by
    if (!tag) return Promise.resolve();

    const { guardedDispatch } = singleTagReportSeq(dispatch);

    guardedDispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildSingleTagReportParams(tag, term, order, orderDir),
      page,
      per_page: perPage,
      access_token: accessToken
    };

    return getRequest(
      createAction(REQUEST_SINGLE_TAG_REPORT),
      createAction(RECEIVE_SINGLE_TAG_REPORT),
      `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`,
      snackbarErrorHandler,
      { term, order, orderDir, perPage }
    )(params)(guardedDispatch)
      .catch(() => {})
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

export const exportSingleTagReport =
  (tagId, term, order, orderDir) => async (dispatch, getState) => {
    const { currentSummitState, singleTagReportState } = getState();
    const { currentSummit } = currentSummitState;
    const { tag, totalCount } = singleTagReportState;
    const totalPages = Math.ceil(totalCount / EXPORT_PAGE_SIZE_200);
    const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`;
    const limit = pLimit(TEN);

    dispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildSingleTagReportParams(tag, term, order, orderDir),
      per_page: EXPORT_PAGE_SIZE_200,
      access_token: accessToken
    };

    // the events CSV joins speakers with "|" and has no moderator, so build the file from the JSON pages
    return Promise.all(
      Array.from({ length: totalPages }, (_, i) =>
        limit(() =>
          getRequest(
            null,
            createAction(DUMMY_ACTION),
            endpoint,
            snackbarErrorHandler
          )({ ...params, page: i + DEFAULT_CURRENT_PAGE })(dispatch)
        )
      )
    )
      .then((pages) => {
        const events = pages.flatMap(({ response }) => response.data);
        if (events.length > 0) {
          const header = [
            T.translate("reports.columns.event_id"),
            T.translate("reports.columns.title"),
            T.translate("reports.columns.speakers"),
            T.translate("reports.columns.att_media")
          ];
          const rows = events.map((e) => [
            e.id,
            e.title,
            getSingleTagSpeakerNames(e),
            e.attending_media
          ]);
          // the BOM makes Excel read the file as UTF-8
          downloadFileByContent(
            `${currentSummit.id}-tag-report-${tagId}.csv`,
            `\uFEFF${toCSV([header, ...rows])}`,
            "text/csv;charset=utf-8"
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        dispatch(stopLoading());
      });
  };

// name, title and company, email, phone: one line each, as the old report listed them
export const getRoomManifestSpeaker = (speaker) =>
  speaker
    ? [
        `${speaker.first_name} ${speaker.last_name}`,
        [speaker.title, speaker.company].filter(Boolean).join(", "),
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
    expand: "type,location,location.venue,speakers,moderator,media_uploads",
    relations:
      "none,type.none,location.none,location.venue.none,speakers.none,moderator.none,media_uploads.none",
    fields: [
      "id,title,start_date,end_date,type.name",
      "location.name,location.capacity,location.venue.name",
      "media_uploads.id,media_uploads.filename,media_uploads.public_url",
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
    const limit = pLimit(TEN);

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
      per_page: MAX_PER_PAGE,
      access_token: accessToken
    };
    const fetchPage = (page) =>
      getRequest(
        null,
        createAction(DUMMY_ACTION),
        endpoint,
        snackbarErrorHandler
      )({ ...params, page })(guardedDispatch);

    // the report has no paging: load page 1, then the rest in parallel
    return fetchPage(DEFAULT_CURRENT_PAGE)
      .then(({ response }) => {
        const restPages = Array.from(
          { length: response.last_page },
          (_, i) => i + DEFAULT_CURRENT_PAGE
        ).slice(DEFAULT_CURRENT_PAGE);

        // a superseded call's queued pages must not fire
        return Promise.all(
          restPages.map((p) =>
            limit(() =>
              isCurrent()
                ? fetchPage(p)
                : Promise.resolve({ response: { data: [] } })
            )
          )
        ).then((rest) => {
          const data = rest.reduce(
            (acc, r) => acc.concat(r.response.data),
            response.data
          );
          guardedDispatch(
            createAction(RECEIVE_ROOM_MANIFEST_REPORT)({
              response: { ...response, data }
            })
          );
        });
      })
      .catch(() => {})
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
      (e.media_uploads ?? [])
        .map((m) => m.public_url)
        .filter(Boolean)
        .join(", "),
      getRoomManifestSpeaker(e.moderator),
      ...speakerHeaders.map((_, i) => getRoomManifestSpeaker(e.speakers?.[i]))
    ]);

  // the BOM makes Excel read the file as UTF-8
  downloadFileByContent(
    `${currentSummit.id}-room-manifest-report.csv`,
    `\uFEFF${toCSV([header, ...rows])}`,
    "text/csv;charset=utf-8"
  );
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

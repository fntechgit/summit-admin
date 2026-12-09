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
  snackbarErrorHandler,
  snackbarErrorMsg
} from "openstack-uicore-foundation/lib/utils/actions";
import pLimit from "p-limit";
import T from "i18n-react/dist/i18n-react";
import {
  escapeFilterValue,
  getAccessTokenSafely,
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

// shared by the RSVP report list and its CSV export
const buildRsvpReportParams = (term, order, orderDir) => {
  const filter = ["rsvp_type<>None", "class_name==Presentation"];
  const params = {
    fields: "id,title,start_date,end_date,rsvp_regular_count,rsvp_wait_count",
    relations: "none"
  };

  if (term) {
    const escapedTerm = escapeFilterValue(term);
    let searchString =
      `title=@${escapedTerm},` +
      `abstract=@${escapedTerm},` +
      `speaker=@${escapedTerm},` +
      `speaker_email=@${escapedTerm}`;
    if (isNumericString(term)) searchString += `,id==${term}`;
    filter.push(searchString);
  }

  params["filter[]"] = filter;

  if (order != null && orderDir != null) {
    const orderDirSign = orderDir === DEFAULT_ORDER_DIR ? "+" : "-";
    params.order = `${orderDirSign}${order}`;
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
    const { isCurrent, guardedDispatch } = rsvpReportSeq(dispatch);

    guardedDispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    if (!isCurrent()) return Promise.resolve();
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
      .catch(() =>
        dispatch(
          snackbarErrorMsg({
            title: T.translate("general.error"),
            html: T.translate("errors.server_error")
          })
        )
      )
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
// see sequenced(): search and paging can overlap
const rsvpEventReportSeq = sequenced();

export const getRsvpEventTemplate = (eventId) => async (dispatch, getState) => {
  const { currentSummitState } = getState();
  const { currentSummit } = currentSummitState;
  const { isCurrent, guardedDispatch } = rsvpEventTemplateSeq(dispatch);
  // a new event drops the previous event's late RSVPs
  rsvpEventReportSeq(dispatch);

  guardedDispatch(startLoading());

  const accessToken = await getAccessTokenSafely();
  if (!isCurrent()) return Promise.resolve();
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
    const { isCurrent, guardedDispatch } = rsvpEventReportSeq(dispatch);

    guardedDispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    if (!isCurrent()) return Promise.resolve();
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

    const fetchPage = (page) =>
      getRequest(
        null,
        createAction(DUMMY_ACTION),
        endpoint,
        snackbarErrorHandler
      )({ ...params, page })(dispatch);

    // the CSV endpoint has no answers, so build the file from the JSON pages
    return Promise.all(
      Array.from({ length: totalPages }, (_, i) =>
        limit(() => fetchPage(i + DEFAULT_CURRENT_PAGE))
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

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
  setSnackbarMessage,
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
  ERROR_CODE_401,
  ERROR_CODE_403,
  FIVE_PER_PAGE,
  MAX_PER_PAGE,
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
export const REQUEST_TAG_REPORT = "REQUEST_TAG_REPORT";
export const RECEIVE_TAG_REPORT = "RECEIVE_TAG_REPORT";
export const REQUEST_ROOM_REPORT = "REQUEST_ROOM_REPORT";
export const RECEIVE_ROOM_REPORT = "RECEIVE_ROOM_REPORT";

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

// the track, room and search filters both room reports offer
const buildRoomFilters = (term, trackIds, roomIds) => {
  const filter = [];
  if (trackIds.length > 0) filter.push(`track_id==${trackIds.join("||")}`);
  if (roomIds.length > 0) filter.push(`location_id==${roomIds.join("||")}`);
  if (term) filter.push(buildPresentationSearchFilter(term));
  return filter;
};

// within a title or room, sessions stay in time order
const buildRoomOrder = (order, orderDir) => {
  const sign = orderDir === DEFAULT_ORDER_DIR ? "+" : "-";
  return order === "start_date"
    ? `${sign}start_date`
    : `${sign}${order},+start_date`;
};

const buildRoomManifestReportParams = (
  term,
  trackIds,
  roomIds,
  order,
  orderDir
) => {
  const speakerFields = [
    "first_name",
    "last_name",
    "title",
    "company",
    "email",
    "phone_number"
  ];
  return {
    "filter[]": [
      "published==1",
      "class_name==Presentation",
      ...buildRoomFilters(term, trackIds, roomIds)
    ],
    order: buildRoomOrder(order, orderDir),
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
const tagReportSeq = sequenced();

// summit-api has no per-tag counts, so load every published event's tags and count them
export const getTagReport = () => async (dispatch, getState) => {
  const { currentSummitState } = getState();
  const { currentSummit } = currentSummitState;
  const { isCurrent, guardedDispatch } = tagReportSeq(dispatch);
  const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`;

  guardedDispatch(startLoading());
  guardedDispatch(createAction(REQUEST_TAG_REPORT)({}));

  const accessToken = await getAccessTokenSafely();
  const params = {
    "filter[]": ["published==1"],
    expand: "tags",
    relations: "none,tags.none",
    fields: "id,tags.id,tags.tag",
    access_token: accessToken
  };

  return fetchAllRows(endpoint, params, guardedDispatch, isCurrent)
    .then(({ data }) => {
      guardedDispatch(createAction(RECEIVE_TAG_REPORT)({ events: data }));
    })
    .catch(() => {})
    .finally(() => {
      guardedDispatch(stopLoading());
    });
};

// every row is loaded, so search and sort run here, for the page and the export
export const getTagReportRows = (tags, term, order, orderDir) => {
  const search = term.toLowerCase();
  const sign = orderDir === DEFAULT_ORDER_DIR ? 1 : -1;
  const byTag = (a, b) => a.tag.localeCompare(b.tag);

  return tags
    .filter((t) => t.tag.toLowerCase().includes(search))
    .sort((a, b) =>
      order === "count"
        ? sign * (a.count - b.count) || byTag(a, b)
        : sign * byTag(a, b)
    );
};

// the page already holds every row, so build the file from state
export const exportTagReport =
  (term, order, orderDir) => (dispatch, getState) => {
    const { currentSummitState, tagReportState } = getState();
    const { currentSummit } = currentSummitState;
    const rows = getTagReportRows(tagReportState.tags, term, order, orderDir);

    if (rows.length === 0) return;

    const header = [
      T.translate("reports.columns.tag"),
      T.translate("reports.columns.count")
    ];

    downloadCSV(`${currentSummit.id}-tag-report.csv`, [
      header,
      ...rows.map((t) => [t.tag, t.count])
    ]);
  };

// auth errors still send the user to log in; other failures become one warning
const authOnlyErrorHandler = (err, res) => (dispatch, state) => {
  if (err.status === ERROR_CODE_401 || err.status === ERROR_CODE_403) {
    snackbarErrorHandler(err, res)(dispatch, state);
  }
};

// see sequenced(): search, sort and filters can overlap
const roomReportSeq = sequenced();

// summit-api has no schedule count on events, so ask the members route once per event
export const getRoomReport =
  (
    term = "",
    trackIds = [],
    roomIds = [],
    typeIds = [],
    order = "start_date",
    orderDir = DEFAULT_ORDER_DIR
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { isCurrent, guardedDispatch } = roomReportSeq(dispatch);
    const summitEndpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}`;
    const limit = pLimit(TEN);

    guardedDispatch(startLoading());
    guardedDispatch(
      createAction(REQUEST_ROOM_REPORT)({
        term,
        trackIds,
        roomIds,
        typeIds,
        order,
        orderDir,
        summitTZ: currentSummit.time_zone_id
      })
    );

    const accessToken = await getAccessTokenSafely();
    const filter = [
      "published==1",
      ...buildRoomFilters(term, trackIds, roomIds)
    ];
    if (typeIds.length > 0) filter.push(`event_type_id==${typeIds.join("||")}`);
    const params = {
      "filter[]": filter,
      order: buildRoomOrder(order, orderDir),
      expand: "track,location,location.venue,speakers",
      relations:
        "none,track.none,location.none,location.venue.none,speakers.none",
      fields: [
        "id,title,start_date,end_date,attendance_count,track.code",
        "location.name,location.capacity,location.venue.name,speakers.id"
      ].join(","),
      access_token: accessToken
    };
    // only the total is read, so ask for the smallest page
    const fetchScheduledCount = (event) =>
      getRequest(
        null,
        createAction(DUMMY_ACTION),
        `${summitEndpoint}/members`,
        authOnlyErrorHandler
      )({
        "filter[]": [`schedule_event_id==${event.id}`],
        fields: "id",
        relations: "none",
        per_page: FIVE_PER_PAGE,
        access_token: accessToken
      })(guardedDispatch).then(({ response }) => response.total);

    return fetchAllRows(
      `${summitEndpoint}/events`,
      params,
      guardedDispatch,
      isCurrent
    )
      .then(({ data }) =>
        Promise.all(
          data.map((event) =>
            limit(() =>
              isCurrent()
                ? fetchScheduledCount(event)
                    // one failed count only blanks its own cell; null marks it
                    .catch(() => null)
                    .then((scheduled) => ({ ...event, scheduled }))
                : Promise.resolve(event)
            )
          )
        )
      )
      .then((events) => {
        const failedCount = events.filter((e) => e.scheduled === null).length;

        guardedDispatch(createAction(RECEIVE_ROOM_REPORT)({ events }));
        if (failedCount > 0) {
          guardedDispatch(
            setSnackbarMessage({
              html: T.translate("reports.scheduled_incomplete", {
                count: failedCount
              }),
              type: "warning"
            })
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

// the page already holds every row, so build the file from state
export const exportRoomReport = () => (dispatch, getState) => {
  const { currentSummitState, roomReportState } = getState();
  const { currentSummit } = currentSummitState;
  const { events } = roomReportState;

  if (events.length === 0) return;

  const header = [
    T.translate("reports.columns.date"),
    T.translate("reports.columns.event_id"),
    T.translate("reports.columns.time"),
    T.translate("reports.columns.code"),
    T.translate("reports.columns.event"),
    T.translate("reports.columns.room"),
    T.translate("reports.columns.venue"),
    T.translate("reports.columns.capacity"),
    T.translate("reports.columns.speakers"),
    T.translate("reports.columns.scheduled"),
    T.translate("reports.columns.total_entries")
  ];
  // same day order as the page
  const rows = Object.values(groupByDate(events, "day", "start_date"))
    .flat()
    .map((e) => [
      e.day,
      e.id,
      e.time,
      e.track?.code,
      e.title,
      e.location?.name,
      e.location?.venue?.name,
      e.location?.capacity,
      e.speakers?.length ?? 0,
      e.scheduled,
      e.attendance_count
    ]);

  downloadCSV(`${currentSummit.id}-room-report.csv`, [header, ...rows]);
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

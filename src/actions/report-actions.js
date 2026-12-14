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
import { epochToMomentTimeZone } from "openstack-uicore-foundation/lib/utils/methods";
import pLimit from "p-limit";
import T from "i18n-react/dist/i18n-react";
import {
  boolToStr,
  escapeFilterValue,
  getAccessTokenSafely,
  groupByDate,
  htmlToPlainText,
  isNumericString,
  range,
  sequenced,
  toCSV
} from "../utils/methods";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE,
  DUMMY_ACTION,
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
export const REQUEST_SMART_PRESENTATION_REPORT =
  "REQUEST_SMART_PRESENTATION_REPORT";
export const RECEIVE_SMART_PRESENTATION_REPORT =
  "RECEIVE_SMART_PRESENTATION_REPORT";
export const REQUEST_SMART_PRESENTATION_TRACK_COUNTS =
  "REQUEST_SMART_PRESENTATION_TRACK_COUNTS";
export const RECEIVE_SMART_PRESENTATION_TRACK_COUNTS =
  "RECEIVE_SMART_PRESENTATION_TRACK_COUNTS";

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

const SMART_PRESENTATION_DATE_FORMAT = "MM/DD/YYYY h:mma";

const formatSummitDate = (epoch, summit) =>
  epoch
    ? epochToMomentTimeZone(epoch, summit.time_zone_id).format(
        SMART_PRESENTATION_DATE_FORMAT
      )
    : "";

// speakers then the moderator, as the old report listed them
const getPresentationSpeakers = ({ speakers = [], moderator }) =>
  [...speakers, moderator].filter(Boolean);

const getSpeakerName = (speaker) =>
  `${speaker.first_name} ${speaker.last_name}`;

// the old report's selectable columns: what each needs from summit-api and how it reads
export const SMART_PRESENTATION_COLUMNS = [
  {
    key: "start_date",
    label: "reports.columns.start_date",
    fields: ["start_date"],
    value: (e, summit) => formatSummitDate(e.start_date, summit)
  },
  {
    key: "end_date",
    label: "reports.columns.end_date",
    fields: ["end_date"],
    value: (e, summit) => formatSummitDate(e.end_date, summit)
  },
  {
    key: "abstract",
    label: "reports.columns.abstract",
    fields: ["description"],
    value: (e) => htmlToPlainText(e.description)
  },
  {
    key: "social_summary",
    label: "reports.columns.social_summary",
    fields: ["social_description"],
    value: (e) => htmlToPlainText(e.social_description)
  },
  {
    key: "expect_to_learn",
    label: "reports.columns.expect_to_learn",
    fields: ["attendees_expected_learnt"],
    value: (e) => htmlToPlainText(e.attendees_expected_learnt)
  },
  {
    key: "speakers",
    label: "reports.columns.speakers",
    speakerFields: ["first_name", "last_name"],
    value: (e) => getPresentationSpeakers(e).map(getSpeakerName).join(", ")
  },
  {
    key: "speaker_companies",
    label: "reports.columns.company",
    speakerFields: ["first_name", "last_name", "company"],
    speakerExpand: ["affiliations.organization"],
    speakerRelations: ["affiliations"],
    value: (e) =>
      getPresentationSpeakers(e)
        .filter((s) => getSpeakerCompanies(s))
        .map((s) => `${getSpeakerName(s)} (${getSpeakerCompanies(s)})`)
        .join(", ")
  },
  {
    // summit-api's email is the member's, else the registration's; the old report put the registration's first
    key: "speaker_emails",
    label: "reports.columns.speaker_emails",
    speakerFields: ["first_name", "last_name", "email"],
    value: (e) =>
      getPresentationSpeakers(e)
        .filter((s) => s.email)
        .map((s) => `${getSpeakerName(s)} (${s.email})`)
        .join(", ")
  },
  {
    // with a member, summit-api's email is the member's
    key: "member_emails",
    label: "reports.columns.member_emails",
    speakerFields: ["first_name", "last_name", "email", "member_id"],
    value: (e) =>
      getPresentationSpeakers(e)
        .filter((s) => s.member_id && s.email)
        .map((s) => `${getSpeakerName(s)} (${s.email})`)
        .join(", ")
  },
  {
    key: "track",
    label: "reports.columns.track",
    sortable: true,
    expand: ["track"],
    relations: ["track.none"],
    fields: ["track.name"],
    value: (e) => e.track?.name
  },
  {
    key: "tags",
    label: "reports.columns.tags",
    expand: ["tags"],
    relations: ["tags.none"],
    fields: ["tags.tag"],
    value: (e) => (e.tags ?? []).map((t) => t.tag).join(", ")
  },
  {
    key: "type",
    label: "reports.columns.event_type",
    sortable: true,
    expand: ["type"],
    relations: ["type.none"],
    fields: ["type.name"],
    value: (e) => e.type?.name
  },
  {
    key: "head_count",
    label: "reports.columns.head_count",
    fields: ["head_count"],
    value: (e) => e.head_count
  },
  {
    key: "attending_media",
    label: "reports.columns.attending_media",
    fields: ["attending_media"],
    value: (e) => boolToStr(e.attending_media)
  },
  {
    key: "to_record",
    label: "reports.columns.to_record",
    fields: ["to_record"],
    value: (e) => boolToStr(e.to_record)
  },
  {
    key: "status",
    label: "reports.columns.status",
    fields: ["status"],
    value: (e) => e.status
  },
  {
    key: "level",
    label: "reports.columns.level",
    fields: ["level"],
    value: (e) => e.level
  },
  {
    key: "published",
    label: "reports.columns.published",
    fields: ["is_published"],
    value: (e) => boolToStr(e.is_published)
  },
  {
    key: "materials",
    label: "reports.columns.all_materials",
    expand: ["media_uploads", "media_uploads.media_upload_type"],
    relations: ["media_uploads.none", "media_uploads.media_upload_type.none"],
    fields: ["media_uploads.filename", "media_uploads.media_upload_type.name"],
    value: (e) =>
      (e.media_uploads ?? [])
        .map((m) => `${m.filename} (${m.media_upload_type?.name})`)
        .join(", ")
  },
  {
    key: "streaming_url",
    label: "reports.columns.streaming_url",
    fields: ["streaming_url"],
    value: (e) => e.streaming_url
  },
  {
    key: "meeting_url",
    label: "reports.columns.meeting_url",
    fields: ["meeting_url"],
    value: (e) => e.meeting_url
  },
  {
    key: "etherpad_link",
    label: "reports.columns.etherpad_link",
    fields: ["etherpad_link"],
    value: (e) => e.etherpad_link
  },
  {
    key: "created",
    label: "reports.columns.created",
    sortable: true,
    fields: ["created"],
    value: (e, summit) => formatSummitDate(e.created, summit)
  }
];

export const getSmartPresentationColumns = (keys) =>
  SMART_PRESENTATION_COLUMNS.filter((c) => keys.includes(c.key));

// shared by the list, the track counts and the export
const buildSmartPresentationFilter = (term, trackIds, published, status) => {
  const filter = ["class_name==Presentation"];

  if (trackIds.length > 0) filter.push(`track_id==${trackIds.join("||")}`);
  if (published) filter.push(`published==${published}`);
  // the old "not received" meant no status at all
  if (status === "received") filter.push("status==Received");
  if (status === "not_received") filter.push("submission_status==NonReceived");
  if (term) filter.push(buildPresentationSearchFilter(term));

  return filter;
};

// only what the shown columns need
const buildSmartPresentationParams = (
  term,
  trackIds,
  published,
  status,
  columns,
  order,
  orderDir
) => {
  const picked = getSmartPresentationColumns(columns);
  const collect = (prop) => picked.flatMap((c) => c[prop] ?? []);
  const unique = (list) => [...new Set(list)];
  const expand = collect("expand");
  const relations = ["none", ...collect("relations")];
  const fields = ["id", "title", ...collect("fields")];
  const speakerFields = unique(collect("speakerFields"));

  if (speakerFields.length > 0) {
    const speakerExpand = collect("speakerExpand");
    const speakerRelations = collect("speakerRelations");
    ["speakers", "moderator"].forEach((p) => {
      expand.push(p, ...speakerExpand.map((x) => `${p}.${x}`));
      relations.push(
        ...(speakerRelations.length > 0
          ? speakerRelations.map((r) => `${p}.${r}`)
          : [`${p}.none`])
      );
      fields.push(...speakerFields.map((f) => `${p}.${f}`));
    });
  }

  const sign = orderDir === DEFAULT_ORDER_DIR ? "+" : "-";
  const params = {
    "filter[]": buildSmartPresentationFilter(term, trackIds, published, status),
    relations: unique(relations).join(","),
    fields: unique(fields).join(","),
    order: `${sign}${order}`
  };

  if (expand.length > 0) params.expand = unique(expand).join(",");

  return params;
};

// see sequenced(): search, filters, sort and paging can overlap
const smartPresentationReportSeq = sequenced();

export const getSmartPresentationReport =
  (
    term = "",
    trackIds = [],
    published = "",
    status = "",
    columns = ["track"],
    page = DEFAULT_CURRENT_PAGE,
    perPage = DEFAULT_PER_PAGE,
    order = "id",
    orderDir = DEFAULT_ORDER_DIR
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { guardedDispatch } = smartPresentationReportSeq(dispatch);

    guardedDispatch(startLoading());
    guardedDispatch(
      createAction(REQUEST_SMART_PRESENTATION_REPORT)({
        term,
        trackIds,
        published,
        status,
        columns,
        order,
        orderDir,
        perPage,
        summitId: currentSummit.id
      })
    );

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildSmartPresentationParams(
        term,
        trackIds,
        published,
        status,
        columns,
        order,
        orderDir
      ),
      page,
      per_page: perPage,
      access_token: accessToken
    };

    return getRequest(
      null,
      createAction(RECEIVE_SMART_PRESENTATION_REPORT),
      `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`,
      snackbarErrorHandler
    )(params)(guardedDispatch)
      .catch(() => {
        // a failed load shows no rows, not the previous filters'
        guardedDispatch(
          createAction(RECEIVE_SMART_PRESENTATION_REPORT)({
            response: {
              current_page: DEFAULT_CURRENT_PAGE,
              total: 0,
              data: []
            }
          })
        );
      })
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

// see sequenced(): search and filters can overlap
const smartPresentationTrackCountsSeq = sequenced();

// summit-api has no per-track counts, so load every matching presentation's track and count them
export const getSmartPresentationTrackCounts =
  (term = "", trackIds = [], published = "", status = "") =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { isCurrent, guardedDispatch } =
      smartPresentationTrackCountsSeq(dispatch);
    const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`;

    guardedDispatch(startLoading());
    guardedDispatch(
      createAction(REQUEST_SMART_PRESENTATION_TRACK_COUNTS)({
        summitId: currentSummit.id
      })
    );

    const accessToken = await getAccessTokenSafely();
    const params = {
      "filter[]": buildSmartPresentationFilter(
        term,
        trackIds,
        published,
        status
      ),
      relations: "none",
      fields: "id,track_id",
      access_token: accessToken
    };

    return fetchAllRows(endpoint, params, guardedDispatch, isCurrent)
      .then(({ data }) => {
        guardedDispatch(
          createAction(RECEIVE_SMART_PRESENTATION_TRACK_COUNTS)({
            events: data
          })
        );
      })
      .catch(() => {})
      .finally(() => {
        guardedDispatch(stopLoading());
      });
  };

// the page holds one page of rows, so load them all with the shown columns
export const exportSmartPresentationReport =
  () => async (dispatch, getState) => {
    const { currentSummitState, smartPresentationReportState } = getState();
    const { currentSummit } = currentSummitState;
    const { term, trackIds, published, status, columns, order, orderDir } =
      smartPresentationReportState;
    const endpoint = `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/events`;

    dispatch(startLoading());

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildSmartPresentationParams(
        term,
        trackIds,
        published,
        status,
        columns,
        order,
        orderDir
      ),
      access_token: accessToken
    };

    return fetchAllRows(endpoint, params, dispatch, () => true)
      .then(({ data }) => {
        if (data.length === 0) return;

        const picked = getSmartPresentationColumns(columns);
        const header = [
          T.translate("reports.columns.event_id"),
          T.translate("reports.columns.title"),
          ...picked.map((c) => T.translate(c.label))
        ];
        const rows = data.map((e) => [
          e.id,
          e.title,
          ...picked.map((c) => c.value(e, currentSummit))
        ]);

        downloadCSV(`${currentSummit.id}-presentation-report.csv`, [
          header,
          ...rows
        ]);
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

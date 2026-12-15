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
  // unlike the methods.js copy, it keeps a literal + (summit-api decodes filters twice)
  escapeFilterValue,
  setSnackbarMessage,
  snackbarErrorHandler
} from "openstack-uicore-foundation/lib/utils/actions";
import pLimit from "p-limit";
import T from "i18n-react/dist/i18n-react";
import {
  boolToStr,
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
  ERROR_CODE_401,
  ERROR_CODE_403,
  FIFTY_PER_PAGE,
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
export const REQUEST_SMART_SPEAKER_REPORT = "REQUEST_SMART_SPEAKER_REPORT";
export const RECEIVE_SMART_SPEAKER_REPORT = "RECEIVE_SMART_SPEAKER_REPORT";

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
const fetchAllRows = (
  endpoint,
  params,
  guardedDispatch,
  isCurrent,
  errorHandler = snackbarErrorHandler
) => {
  const limit = pLimit(TEN);
  const fetchPage = (page) =>
    getRequest(
      null,
      createAction(DUMMY_ACTION),
      endpoint,
      errorHandler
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

// as the old report: the summit's presentations, then the ones moderated
const getSpeakerRole = (speaker) =>
  [
    speaker.all_presentations?.length > 0 &&
      T.translate("reports.roles.speaker"),
    speaker.all_moderated_presentations?.length > 0 &&
      T.translate("reports.roles.moderator")
  ]
    .filter(Boolean)
    .join(" / ");

// the old report's names: published is accepted, else received or not
const getSubmissionStatus = (event) => {
  if (event.is_published) return "accepted";
  return event.status === "Received" ? "received" : "nonreceived";
};

// the old status columns: one "status (presentation id)" per presentation
const listPresentationStatuses = (presentations, getStatus) =>
  presentations
    .filter((p) => getStatus(p))
    .map((p) => `${getStatus(p)} (${p.id})`)
    .join(", ");

// always shown, as in the old report
export const SMART_SPEAKER_FIXED_COLUMNS = [
  {
    key: "id",
    label: "reports.columns.id",
    sortable: true,
    value: (s) => s.id
  },
  {
    key: "full_name",
    label: "reports.columns.speaker_name",
    sortable: true,
    value: (s) => `${s.first_name} ${s.last_name}`
  },
  {
    key: "role",
    label: "reports.columns.role",
    value: getSpeakerRole
  },
  {
    // blank when the lookup failed
    key: "registered",
    label: "reports.columns.registered",
    value: (s) => (s.registered === undefined ? "" : boolToStr(s.registered))
  }
];

// the old report's selectable columns: what each needs from summit-api and how it reads.
// eventFields come from the presentations lookup
export const SMART_SPEAKER_COLUMNS = [
  {
    // summit-api's email is the member's, else the registration's; the old report listed both
    key: "email",
    label: "reports.columns.emails",
    sortable: true,
    value: (s) => s.email
  },
  {
    key: "title",
    label: "reports.columns.title",
    fields: ["title"],
    value: (s) => s.title
  },
  {
    key: "company",
    label: "reports.columns.company",
    fields: ["company"],
    expand: ["affiliations.organization"],
    relations: ["affiliations"],
    value: getSpeakerCompanies
  },
  {
    key: "job_title",
    label: "reports.columns.job_title",
    fields: ["title"],
    expand: ["affiliations.organization"],
    relations: ["affiliations"],
    value: (s) =>
      s.title || s.affiliations?.find((a) => a.is_current)?.job_title
  },
  {
    key: "bio",
    label: "reports.columns.bio",
    fields: ["bio"],
    value: (s) => htmlToPlainText(s.bio)
  },
  {
    key: "irc",
    label: "reports.columns.irc",
    fields: ["irc"],
    value: (s) => s.irc
  },
  {
    key: "twitter",
    label: "reports.columns.twitter",
    fields: ["twitter"],
    value: (s) => s.twitter
  },
  {
    key: "member_id",
    label: "reports.columns.member_id",
    value: (s) => s.member_id
  },
  {
    key: "promo_code",
    label: "reports.columns.promo_code",
    relations: ["registration_code"],
    value: (s) => s.registration_code?.code
  },
  {
    key: "promo_code_type",
    label: "reports.columns.promo_code_type",
    relations: ["registration_code"],
    value: (s) => s.registration_code?.type
  },
  {
    key: "confirmed",
    label: "reports.columns.willing_to_speak",
    relations: ["summit_assistance"],
    value: (s) =>
      s.summit_assistance ? boolToStr(s.summit_assistance.is_confirmed) : ""
  },
  {
    key: "attendance_registered",
    label: "reports.columns.attendance_registered",
    relations: ["summit_assistance"],
    value: (s) =>
      s.summit_assistance ? boolToStr(s.summit_assistance.registered) : ""
  },
  {
    key: "checked_in",
    label: "reports.columns.attendance_checked_in",
    relations: ["summit_assistance"],
    value: (s) =>
      s.summit_assistance ? boolToStr(s.summit_assistance.checked_in) : ""
  },
  {
    key: "phone",
    label: "reports.columns.phone",
    relations: ["summit_assistance"],
    value: (s) => s.summit_assistance?.on_site_phone
  },
  {
    key: "presentations",
    label: "reports.columns.presentations",
    eventFields: ["title"],
    value: (s) =>
      [...s.presentations, ...s.moderatedPresentations]
        .map((p) => p.title)
        .join(", ")
  },
  {
    // like the old report, the status columns skip moderated presentations
    key: "selection_plan",
    label: "reports.columns.selection_plan",
    eventFields: ["selection_plan_id"],
    value: (s, summit) =>
      [...new Set(s.presentations.map((p) => p.selection_plan_id))]
        .map((id) => summit.selection_plans.find((sp) => sp.id === id)?.name)
        .filter(Boolean)
        .join(", ")
  },
  {
    key: "submission_status",
    label: "reports.columns.submission_status",
    eventFields: ["status", "is_published"],
    value: (s) => listPresentationStatuses(s.presentations, getSubmissionStatus)
  },
  {
    key: "selection_status",
    label: "reports.columns.selection_status",
    eventFields: ["selection_status"],
    value: (s) =>
      listPresentationStatuses(s.presentations, (p) => p.selection_status)
  }
];

export const getSmartSpeakerColumns = (keys) =>
  SMART_SPEAKER_COLUMNS.filter((c) => keys.includes(c.key));

const unique = (list) => [...new Set(list)];

// shared by the list and the export; only what the shown columns need
const buildSmartSpeakerReportParams = (
  term,
  trackIds,
  selectionPlanIds,
  selectionStatuses,
  onlyPublished,
  columns,
  order,
  orderDir
) => {
  const picked = getSmartSpeakerColumns(columns);
  const collect = (prop) => picked.flatMap((c) => c[prop] ?? []);
  const expand = unique(collect("expand"));
  const filter = [];

  if (term) {
    const escapedTerm = escapeFilterValue(term);
    filter.push(
      `last_name=@${escapedTerm},email=@${escapedTerm},presentations_title=@${escapedTerm}`
    );
  }
  if (trackIds.length > 0)
    filter.push(`presentations_track_id==${trackIds.join("||")}`);
  if (selectionPlanIds.length > 0)
    filter.push(
      `presentations_selection_plan_id==${selectionPlanIds.join("||")}`
    );
  if (selectionStatuses.length > 0)
    filter.push(
      selectionStatuses.map((s) => `has_${s}_presentations==true`).join(",")
    );
  // as before: "rejected" alone skips "only on schedule", since rejected ones aren't published
  if (
    onlyPublished &&
    !(selectionStatuses.length === 1 && selectionStatuses[0] === "rejected")
  )
    filter.push("has_published_presentations==true");

  const sign = orderDir === DEFAULT_ORDER_DIR ? "+" : "-";
  const params = {
    // role and the lookups need every presentation id, published or not
    relations: unique([
      "all_presentations",
      "all_moderated_presentations",
      ...collect("relations")
    ]).join(","),
    fields: unique([
      "id,first_name,last_name,email,member_id",
      ...collect("fields")
    ]).join(","),
    // ties need a fixed order, or a row can repeat or go missing across pages
    order: order === "id" ? `${sign}id` : `${sign}${order},+id`
  };

  if (filter.length > 0) params["filter[]"] = filter;
  if (expand.length > 0) params.expand = expand.join(",");

  return params;
};

const isAuthError = (err) =>
  err?.status === ERROR_CODE_401 || err?.status === ERROR_CODE_403;

// auth errors still send the user to log in; other failures become one warning
const authOnlyErrorHandler = (err, res) => (dispatch, state) => {
  if (isAuthError(err)) {
    snackbarErrorHandler(err, res)(dispatch, state);
  }
};

// a filter per FIFTY_PER_PAGE items keeps each lookup URL short.
// a failed chunk loses only its own rows: data is null for it
const fetchInChunks = (
  endpoint,
  params,
  items,
  filterFor,
  guardedDispatch,
  isCurrent
) => {
  const limit = pLimit(TEN);
  const chunks = [];

  for (let i = 0; i < items.length; i += FIFTY_PER_PAGE) {
    chunks.push(items.slice(i, i + FIFTY_PER_PAGE));
  }

  return Promise.all(
    chunks.map((chunk) =>
      limit(() =>
        fetchAllRows(
          endpoint,
          { ...params, "filter[]": [filterFor(chunk)] },
          guardedDispatch,
          isCurrent,
          authOnlyErrorHandler
        )
          .then(({ data }) => ({ chunk, data }))
          .catch((e) => ({
            chunk,
            data: null,
            authError: isAuthError(e?.err)
          }))
      )
    )
  );
};

// attendees by member, or by email for speakers without one, as the old report matched them
const buildSpeakerAttendeeFilter = (speakers) => {
  const memberIds = speakers.filter((s) => s.member_id).map((s) => s.member_id);
  const emails = speakers
    .filter((s) => !s.member_id && s.email)
    .map((s) => escapeFilterValue(s.email));

  return [
    memberIds.length > 0 && `member_id==${memberIds.join("||")}`,
    emails.length > 0 && `email==${emails.join("||")}`
  ]
    .filter(Boolean)
    .join(",");
};

// summit-api's speakers have no paid-ticket flag and no titles for unpublished presentations,
// so look both up for the loaded speakers. a failed lookup leaves its own cells blank
// and counts in failedCount, unless it was an auth error, which showed its own message
const addSmartSpeakerDetails = (
  speakers,
  summitId,
  columns,
  accessToken,
  guardedDispatch,
  isCurrent
) => {
  const endpoint = `${window.API_BASE_URL}/api/v1/summits/${summitId}`;
  const eventFields = unique(
    getSmartSpeakerColumns(columns).flatMap((c) => c.eventFields ?? [])
  );
  const presentationIds =
    eventFields.length > 0
      ? unique(
          speakers.flatMap((s) => [
            ...(s.all_presentations ?? []),
            ...(s.all_moderated_presentations ?? [])
          ])
        )
      : [];
  const withTicketSpeakers = speakers.filter((s) => s.member_id || s.email);

  return Promise.all([
    fetchInChunks(
      `${endpoint}/attendees`,
      {
        relations: "ticket_types",
        fields: "id,member_id,email",
        access_token: accessToken
      },
      withTicketSpeakers,
      buildSpeakerAttendeeFilter,
      guardedDispatch,
      isCurrent
    ),
    fetchInChunks(
      `${endpoint}/events`,
      {
        relations: "none",
        fields: ["id", ...eventFields].join(","),
        access_token: accessToken
      },
      presentationIds,
      (ids) => `id==${ids.join("||")}`,
      guardedDispatch,
      isCurrent
    )
  ]).then(([attendeeChunks, eventChunks]) => {
    const attendees = attendeeChunks.flatMap((c) => c.data ?? []);
    const unknownRegistration = new Set(
      attendeeChunks.filter((c) => !c.data).flatMap((c) => c.chunk)
    );
    const eventsById = Object.fromEntries(
      eventChunks.flatMap((c) => c.data ?? []).map((e) => [e.id, e])
    );
    const failedCount = [...attendeeChunks, ...eventChunks].filter(
      (c) => !c.data && !c.authError
    ).length;
    const toEvents = (ids = []) =>
      ids.map((id) => eventsById[id]).filter(Boolean);
    // ticket_types only lists paid, active tickets
    const isRegistered = (speaker) =>
      attendees.some(
        (a) =>
          a.ticket_types.length > 0 &&
          (speaker.member_id
            ? a.member_id === speaker.member_id
            : a.email?.toLowerCase() === speaker.email?.toLowerCase())
      );

    return {
      speakers: speakers.map((s) => ({
        ...s,
        registered: unknownRegistration.has(s) ? undefined : isRegistered(s),
        presentations: toEvents(s.all_presentations),
        moderatedPresentations: toEvents(s.all_moderated_presentations)
      })),
      failedCount
    };
  });
};

const smartSpeakerIncompleteWarning = () =>
  setSnackbarMessage({
    html: T.translate("reports.speaker_details_incomplete"),
    type: "warning"
  });

// see sequenced(): search, filters, sort and paging can overlap
const smartSpeakerReportSeq = sequenced();

export const getSmartSpeakerReport =
  (
    term = "",
    trackIds = [],
    selectionPlanIds = [],
    selectionStatuses = [],
    onlyPublished = false,
    columns = ["email"],
    page = DEFAULT_CURRENT_PAGE,
    perPage = DEFAULT_PER_PAGE,
    order = "id",
    orderDir = DEFAULT_ORDER_DIR
  ) =>
  async (dispatch, getState) => {
    const { currentSummitState } = getState();
    const { currentSummit } = currentSummitState;
    const { isCurrent, guardedDispatch } = smartSpeakerReportSeq(dispatch);

    guardedDispatch(startLoading());
    guardedDispatch(
      createAction(REQUEST_SMART_SPEAKER_REPORT)({
        term,
        trackIds,
        selectionPlanIds,
        selectionStatuses,
        onlyPublished,
        columns,
        order,
        orderDir,
        perPage,
        summitId: currentSummit.id
      })
    );

    const accessToken = await getAccessTokenSafely();
    const params = {
      ...buildSmartSpeakerReportParams(
        term,
        trackIds,
        selectionPlanIds,
        selectionStatuses,
        onlyPublished,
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
      createAction(DUMMY_ACTION),
      `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/speakers`,
      snackbarErrorHandler
    )(params)(guardedDispatch)
      .then(({ response }) =>
        addSmartSpeakerDetails(
          response.data,
          currentSummit.id,
          columns,
          accessToken,
          guardedDispatch,
          isCurrent
        ).then(({ speakers, failedCount }) => {
          guardedDispatch(
            createAction(RECEIVE_SMART_SPEAKER_REPORT)({
              response: { ...response, data: speakers }
            })
          );
          if (failedCount > 0) guardedDispatch(smartSpeakerIncompleteWarning());
        })
      )
      .catch(() => {
        // a failed load shows no rows, not the previous filters'
        guardedDispatch(
          createAction(RECEIVE_SMART_SPEAKER_REPORT)({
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

// the page holds one page of rows, so load them all with the shown columns
export const exportSmartSpeakerReport = () => async (dispatch, getState) => {
  const { currentSummitState, smartSpeakerReportState } = getState();
  const { currentSummit } = currentSummitState;
  const {
    term,
    trackIds,
    selectionPlanIds,
    selectionStatuses,
    onlyPublished,
    columns,
    order,
    orderDir
  } = smartSpeakerReportState;

  dispatch(startLoading());

  const accessToken = await getAccessTokenSafely();
  const params = {
    ...buildSmartSpeakerReportParams(
      term,
      trackIds,
      selectionPlanIds,
      selectionStatuses,
      onlyPublished,
      columns,
      order,
      orderDir
    ),
    access_token: accessToken
  };

  return fetchAllRows(
    `${window.API_BASE_URL}/api/v1/summits/${currentSummit.id}/speakers`,
    params,
    dispatch,
    () => true
  )
    .then(({ data }) =>
      addSmartSpeakerDetails(
        data,
        currentSummit.id,
        columns,
        accessToken,
        dispatch,
        () => true
      )
    )
    .then(({ speakers, failedCount }) => {
      if (speakers.length === 0) return;
      if (failedCount > 0) dispatch(smartSpeakerIncompleteWarning());

      const shown = [
        ...SMART_SPEAKER_FIXED_COLUMNS,
        ...getSmartSpeakerColumns(columns)
      ];
      const header = shown.map((c) => T.translate(c.label));
      const rows = speakers.map((s) =>
        shown.map((c) => c.value(s, currentSummit))
      );

      downloadCSV(`${currentSummit.id}-speaker-report.csv`, [header, ...rows]);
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

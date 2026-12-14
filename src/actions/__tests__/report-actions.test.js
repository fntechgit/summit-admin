import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import flushPromises from "flush-promises";
import {
  downloadFileByContent,
  getRequest,
  START_LOADING,
  STOP_LOADING
} from "openstack-uicore-foundation/lib/utils/actions";
import * as methods from "../../utils/methods";
import {
  exportRoomManifestReport,
  exportRoomReport,
  exportTagReport,
  getRoomManifestReport,
  getRoomReport,
  getTagReport,
  RECEIVE_ROOM_MANIFEST_REPORT,
  RECEIVE_ROOM_REPORT,
  RECEIVE_TAG_REPORT,
  REQUEST_ROOM_MANIFEST_REPORT,
  REQUEST_ROOM_REPORT,
  REQUEST_TAG_REPORT
} from "../report-actions";

jest.mock("openstack-uicore-foundation/lib/utils/actions", () => ({
  __esModule: true,
  ...jest.requireActual("openstack-uicore-foundation/lib/utils/actions"),
  getRequest: jest.fn(),
  downloadFileByContent: jest.fn()
}));

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

const mockStore = configureStore([thunk]);

describe("report actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.API_BASE_URL = "https://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("TOKEN");
  });

  it("loads every page of the filtered room manifest, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(() => (params) => () => {
      sentParams.push(params);
      if (sentParams.length === 1) {
        return new Promise((resolve) => {
          releaseStale = () =>
            resolve({ response: { last_page: 1, data: [{ id: "stale" }] } });
        });
      }
      return Promise.resolve({
        response: { last_page: 2, data: [{ id: `fresh-${params.page}` }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });
    const stalePromise = store.dispatch(getRoomManifestReport());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_ROOM_MANIFEST_REPORT
    ]);
    await flushPromises();

    await store.dispatch(
      getRoomManifestReport("ann", [3, 4], [7], "location", -1)
    );
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[1]["filter[]"]).toEqual([
      "published==1",
      "class_name==Presentation",
      "track_id==3||4",
      "location_id==7",
      "title=@ann,abstract=@ann,speaker=@ann,speaker_email=@ann"
    ]);
    expect(sentParams.map((p) => [p.page, p.order])).toEqual([
      [1, "+start_date"],
      [1, "-location,+start_date"],
      [2, "-location,+start_date"]
    ]);
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_ROOM_MANIFEST_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([
      { id: "fresh-1" },
      { id: "fresh-2" }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("clears the rows when the room manifest fails to load", async () => {
    getRequest.mockImplementation(
      () => () => () => Promise.reject(new Error("500"))
    );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });

    await store.dispatch(getRoomManifestReport("ann"));

    const actions = store.getActions();
    expect(actions.slice(-2)).toEqual([
      {
        type: RECEIVE_ROOM_MANIFEST_REPORT,
        payload: { response: { total: 0, data: [] } }
      },
      expect.objectContaining({ type: STOP_LOADING })
    ]);
  });

  it("exports the loaded room manifest with a column per speaker of the largest session", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const event = {
      day: "Tuesday 13th",
      start_date: 1791903600,
      time: "10:00 am - 11:00 am",
      location: { name: "Room A", capacity: 50, venue: { name: "Hall" } },
      type: { name: "Panel" }
    };
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      roomManifestReportState: {
        speakerTotal: 2,
        events: [
          {
            ...event,
            id: 1,
            title: "Keynote",
            speakers: [
              {
                first_name: "Ann",
                last_name: "Lee",
                title: "CTO",
                company: "Acme",
                email: "ann@acme.com",
                phone_number: "555",
                affiliations: [
                  { is_current: true, organization: { name: "Acme" } },
                  { is_current: true, organization: { name: "OCP" } },
                  { is_current: false, organization: { name: "Old Co" } }
                ]
              },
              {
                first_name: "Bo",
                last_name: "Kim",
                affiliations: [
                  { is_current: true, organization: { name: "Beta" } }
                ]
              }
            ],
            moderator: {
              first_name: "Cy",
              last_name: "Ray",
              email: "cy@x.com"
            },
            media_uploads: [
              { id: 8, filename: "a.pdf", public_url: "https://cdn/a.pdf" },
              { id: 9, filename: "b.pdf", private_url: "https://s3/b.pdf" }
            ]
          },
          { ...event, id: 2, title: "Panel", speakers: [], moderator: null }
        ]
      }
    });

    store.dispatch(exportRoomManifestReport());

    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.date",
        "reports.columns.event_id",
        "reports.columns.time",
        "reports.columns.activity",
        "reports.columns.room",
        "reports.columns.venue",
        "reports.columns.capacity",
        "reports.columns.speaker_count",
        "reports.columns.session_type",
        "reports.columns.materials",
        "reports.columns.moderator",
        "reports.columns.speaker",
        "reports.columns.speaker"
      ],
      [
        "Tuesday 13th",
        1,
        "10:00 am - 11:00 am",
        "Keynote",
        "Room A",
        "Hall",
        50,
        2,
        "Panel",
        "https://cdn/a.pdf, https://s3/b.pdf",
        "Cy Ray\ncy@x.com",
        "Ann Lee\nCTO, Acme / OCP\nann@acme.com\n555",
        "Bo Kim\nBeta"
      ],
      [
        "Tuesday 13th",
        2,
        "10:00 am - 11:00 am",
        "Panel",
        "Room A",
        "Hall",
        50,
        0,
        "Panel",
        "",
        "",
        "",
        ""
      ]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-room-manifest-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });

  it("loads every published event's tags, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(() => (params) => () => {
      sentParams.push(params);
      if (sentParams.length === 1) {
        return new Promise((resolve) => {
          releaseStale = () =>
            resolve({ response: { last_page: 1, data: [{ id: "stale" }] } });
        });
      }
      return Promise.resolve({
        response: { last_page: 2, data: [{ id: `fresh-${params.page}` }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getTagReport());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_TAG_REPORT
    ]);
    await flushPromises();

    await store.dispatch(getTagReport());
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[1]).toMatchObject({
      "filter[]": ["published==1"],
      expand: "tags",
      fields: "id,tags.id,tags.tag"
    });
    const actions = store.getActions();
    const receives = actions.filter((a) => a.type === RECEIVE_TAG_REPORT);
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.events).toEqual([
      { id: "fresh-1" },
      { id: "fresh-2" }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports the searched tags in the page's count order, ties by name", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      tagReportState: {
        tags: [
          { id: 1, tag: "Cloud", count: 2 },
          { id: 2, tag: "AI", count: 5 },
          { id: 3, tag: "cloud native", count: 2 },
          { id: 4, tag: "Security", count: 9 }
        ]
      }
    });

    store.dispatch(exportTagReport("CLOUD", "count", -1));

    expect(toCSVSpy).toHaveBeenCalledWith([
      ["reports.columns.tag", "reports.columns.count"],
      ["Cloud", 2],
      ["cloud native", 2]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-tag-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });

  it("loads the filtered events with each one's schedule count, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const eventParams = [];
    const countFilters = [];
    let releaseStale;
    getRequest.mockImplementation((req, rec, endpoint) => (params) => () => {
      if (endpoint.endsWith("/members")) {
        const [filter] = params["filter[]"];
        countFilters.push(filter);
        const eventId = Number(filter.split("==")[1]);
        return Promise.resolve({ response: { total: eventId * 10 } });
      }
      eventParams.push(params);
      if (eventParams.length === 1) {
        return new Promise((resolve) => {
          releaseStale = () =>
            resolve({ response: { last_page: 1, data: [{ id: 99 }] } });
        });
      }
      return Promise.resolve({
        response: { last_page: 1, data: [{ id: 5 }, { id: 6 }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });
    const stalePromise = store.dispatch(getRoomReport());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_ROOM_REPORT
    ]);
    await flushPromises();

    await store.dispatch(getRoomReport("ann", [3], [7, 8], [2], "title", -1));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(eventParams[1]).toMatchObject({
      "filter[]": [
        "published==1",
        "track_id==3",
        "location_id==7||8",
        "title=@ann,abstract=@ann,speaker=@ann,speaker_email=@ann",
        "event_type_id==2"
      ],
      order: "-title,+start_date"
    });
    expect(countFilters).toEqual([
      "schedule_event_id==5",
      "schedule_event_id==6"
    ]);
    const actions = store.getActions();
    const receives = actions.filter((a) => a.type === RECEIVE_ROOM_REPORT);
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.events).toEqual([
      { id: 5, scheduled: 50 },
      { id: 6, scheduled: 60 }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("blanks only the failed schedule counts and shows one incomplete warning", async () => {
    getRequest.mockImplementation((req, rec, endpoint) => (params) => () => {
      if (endpoint.endsWith("/members")) {
        return params["filter[]"][0] === "schedule_event_id==5"
          ? Promise.resolve({ response: { total: 4 } })
          : Promise.reject();
      }
      return Promise.resolve({
        response: { last_page: 1, data: [{ id: 5 }, { id: 6 }, { id: 7 }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });
    await store.dispatch(getRoomReport());

    const actions = store.getActions();
    const receive = actions.find((a) => a.type === RECEIVE_ROOM_REPORT);
    expect(receive.payload.events).toEqual([
      { id: 5, scheduled: 4 },
      { id: 6, scheduled: null },
      { id: 7, scheduled: null }
    ]);
    const warnings = actions.filter((a) => a.payload?.type === "warning");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].payload.html).toBe("reports.scheduled_incomplete");
  });

  it("exports one row per loaded event, blank where a value is missing", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      roomReportState: {
        events: [
          {
            id: 1,
            day: "Tuesday 13th",
            start_date: 1791903600,
            time: "10:00 am - 11:00 am",
            title: "Keynote",
            track: { code: "KEY" },
            location: { name: "Room A", capacity: 50, venue: { name: "Hall" } },
            speakers: [{ id: 3 }, { id: 4 }],
            scheduled: 12,
            attendance_count: 30
          },
          {
            id: 2,
            day: "Wednesday 14th",
            start_date: 1791988200,
            time: "9:30 am - 10:30 am",
            title: "Lunch",
            attendance_count: 0,
            scheduled: null
          }
        ]
      }
    });

    store.dispatch(exportRoomReport());

    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.date",
        "reports.columns.event_id",
        "reports.columns.time",
        "reports.columns.code",
        "reports.columns.event",
        "reports.columns.room",
        "reports.columns.venue",
        "reports.columns.capacity",
        "reports.columns.speakers",
        "reports.columns.scheduled",
        "reports.columns.total_entries"
      ],
      [
        "Tuesday 13th",
        1,
        "10:00 am - 11:00 am",
        "KEY",
        "Keynote",
        "Room A",
        "Hall",
        50,
        2,
        12,
        30
      ],
      [
        "Wednesday 14th",
        2,
        "9:30 am - 10:30 am",
        undefined,
        "Lunch",
        undefined,
        undefined,
        undefined,
        0,
        null,
        0
      ]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-room-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });
});

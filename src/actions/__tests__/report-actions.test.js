import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import flushPromises from "flush-promises";
import {
  downloadFileByContent,
  getRawCSV,
  getRequest,
  START_LOADING,
  STOP_LOADING
} from "openstack-uicore-foundation/lib/utils/actions";
import * as methods from "../../utils/methods";
import {
  exportRoomManifestReport,
  exportRsvpEventReport,
  exportRsvpReport,
  exportSingleTagReport,
  getRoomManifestReport,
  getRsvpEventReport,
  getRsvpEventTemplate,
  getRsvpReport,
  getSingleTagReport,
  getSingleTagReportTag,
  RECEIVE_ROOM_MANIFEST_REPORT,
  RECEIVE_RSVP_EVENT_REPORT,
  RECEIVE_RSVP_EVENT_TEMPLATE,
  RECEIVE_RSVP_REPORT,
  RECEIVE_SINGLE_TAG_REPORT,
  RECEIVE_SINGLE_TAG_REPORT_TAG,
  REQUEST_ROOM_MANIFEST_REPORT
} from "../report-actions";

jest.mock("openstack-uicore-foundation/lib/utils/actions", () => ({
  __esModule: true,
  ...jest.requireActual("openstack-uicore-foundation/lib/utils/actions"),
  getRequest: jest.fn(),
  getRawCSV: jest.fn(),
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

  it("filters RSVP events, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC) => (params) => (dispatch) => {
        sentParams.push(params);
        if (sentParams.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { data: [{ id: "stale" }] } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { data: [{ id: "fresh" }] } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getRsvpReport());
    expect(store.getActions()[0].type).toBe(START_LOADING);
    await flushPromises();

    await store.dispatch(getRsvpReport("42", 1, 50, "title", -1));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams.map((p) => p["filter[]"])).toEqual([
      ["rsvp_type<>None", "class_name==Presentation"],
      [
        "rsvp_type<>None",
        "class_name==Presentation",
        "title=@42,abstract=@42,speaker=@42,speaker_email=@42,id==42"
      ]
    ]);
    expect(sentParams.map((p) => p.order)).toEqual(["+start_date", "-title"]);
    const actions = store.getActions();
    const receives = actions.filter((a) => a.type === RECEIVE_RSVP_REPORT);
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports every page of the events CSV with the same filter and order", async () => {
    getRawCSV
      .mockResolvedValueOnce("id,title\n1,a")
      .mockResolvedValueOnce("id,title\n2,b");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      rsvpReportState: { totalCount: 201 }
    });

    await store.dispatch(exportRsvpReport("keynote", "title", 1));

    expect(getRawCSV.mock.calls.map(([, p]) => p.page)).toEqual([1, 2]);
    const [url, params] = getRawCSV.mock.calls[0];
    expect(url).toBe("https://api.test/api/v1/summits/1/events/csv");
    expect(params["filter[]"]).toEqual([
      "rsvp_type<>None",
      "class_name==Presentation",
      "title=@keynote,abstract=@keynote,speaker=@keynote,speaker_email=@keynote"
    ]);
    expect(params.order).toBe("+title");
    expect(params.per_page).toBe(200);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-rsvp-report.csv",
      "id,title\n1,a\n2,b",
      "text/csv;charset=utf-8"
    );
  });

  it("searches an event's RSVPs by owner, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sent = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => (params) => (dispatch) => {
        sent.push({ url, params });
        if (sent.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { data: [{ id: "stale" }] } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { data: [{ id: "fresh" }] } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getRsvpEventReport(7));
    expect(store.getActions()[0].type).toBe(START_LOADING);
    await flushPromises();

    await store.dispatch(getRsvpEventReport(7, "ann", 1, 50));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sent[1].url).toBe(
      "https://api.test/api/v1/summits/1/events/7/rsvps"
    );
    expect(sent.map(({ params }) => params["filter[]"])).toEqual([
      undefined,
      ["owner_full_name=@ann,owner_email=@ann"]
    ]);
    expect(sent[1].params).toMatchObject({
      expand: "answers",
      order: "+id",
      page: 1,
      per_page: 50
    });
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_RSVP_EVENT_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("drops the previous event's late RSVP template", async () => {
    const urls = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => () => (dispatch) => {
        urls.push(url);
        if (urls.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { id: 7 } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { id: 8 } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getRsvpEventTemplate(7));
    await flushPromises();

    await store.dispatch(getRsvpEventTemplate(8));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(urls[1]).toBe("https://api.test/api/v1/summits/1/events/8");
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_RSVP_EVENT_TEMPLATE
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response).toEqual({ id: 8 });
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports every page of an event's RSVPs with one column per question and multi-choice ids as values", async () => {
    const pageOf = (data) => () => () =>
      Promise.resolve({ response: { data } });
    getRequest
      .mockImplementationOnce(() =>
        pageOf([
          {
            id: 1,
            answers: [
              { question_id: "10", value: "Ann" },
              { question_id: "11", value: "100,102" }
            ]
          }
        ])
      )
      .mockImplementationOnce(() =>
        pageOf([{ id: 2, answers: [{ question_id: "11", value: "999" }] }])
      );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      rsvpEventReportState: {
        totalCount: 201,
        questions: [
          { id: 10, label: "Name" },
          {
            id: 11,
            label: "Diet",
            values: [
              { id: 100, value: "Vegan" },
              { id: 102, value: "Halal" }
            ]
          }
        ]
      }
    });

    const toCSVSpy = jest.spyOn(methods, "toCSV");

    await store.dispatch(exportRsvpEventReport(7, "ann"));

    expect(getRequest.mock.calls[0][2]).toBe(
      "https://api.test/api/v1/summits/1/events/7/rsvps"
    );
    expect(toCSVSpy).toHaveBeenCalledWith([
      ["#", "Name", "Diet"],
      [1, "Ann", "Vegan, Halal"],
      [2, "", ""]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-rsvp-report-7.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });

  it("filters published presentations by the escaped tag name, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC) => (params) => (dispatch) => {
        sentParams.push(params);
        if (sentParams.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { data: [{ id: "stale" }] } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { data: [{ id: "fresh" }] } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      singleTagReportState: { tag: "AI, ML" }
    });
    const stalePromise = store.dispatch(getSingleTagReport());
    expect(store.getActions()[0].type).toBe(START_LOADING);
    await flushPromises();

    await store.dispatch(getSingleTagReport("ann", 1, 50, "id", -1));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams.map((p) => p["filter[]"])).toEqual([
      ["tags==AI\\, ML", "published==1", "class_name==Presentation"],
      [
        "tags==AI\\, ML",
        "published==1",
        "class_name==Presentation",
        "title=@ann,abstract=@ann,speaker=@ann,speaker_email=@ann"
      ]
    ]);
    expect(sentParams.map((p) => p.order)).toEqual(["+id", "-id"]);
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_SINGLE_TAG_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("doesn't load events when the tag lookup failed", async () => {
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      singleTagReportState: { tag: "" }
    });

    await store.dispatch(getSingleTagReport());

    expect(getRequest).not.toHaveBeenCalled();
    expect(store.getActions()).toEqual([]);
  });

  it("drops the previous tag's late lookup", async () => {
    const urls = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => () => (dispatch) => {
        urls.push(url);
        if (urls.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { tag: "AI" } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { tag: "ML" } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({});
    const stalePromise = store.dispatch(getSingleTagReportTag(5));
    expect(store.getActions()[0].type).toBe(START_LOADING);
    await flushPromises();

    await store.dispatch(getSingleTagReportTag(6));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(urls[1]).toBe("https://api.test/api/v1/tags/6");
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_SINGLE_TAG_REPORT_TAG
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response).toEqual({ tag: "ML" });
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports every page of the tag's events with speakers then the moderator", async () => {
    const pageOf = (data) => () => () =>
      Promise.resolve({ response: { data } });
    getRequest
      .mockImplementationOnce(() =>
        pageOf([
          {
            id: 1,
            title: "Keynote",
            attending_media: true,
            speakers: [
              { first_name: "Ann", last_name: "Lee" },
              { first_name: "Bo", last_name: "Kim" }
            ],
            moderator: { first_name: "Cy", last_name: "Ray" }
          }
        ])
      )
      .mockImplementationOnce(() =>
        pageOf([{ id: 2, title: "Panel", attending_media: false }])
      );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      singleTagReportState: { tag: "AI", totalCount: 201 }
    });

    const toCSVSpy = jest.spyOn(methods, "toCSV");

    await store.dispatch(exportSingleTagReport(5, "", "id", 1));

    expect(getRequest.mock.calls[0][2]).toBe(
      "https://api.test/api/v1/summits/1/events"
    );
    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.event_id",
        "reports.columns.title",
        "reports.columns.speakers",
        "reports.columns.att_media"
      ],
      [1, "Keynote", "Ann Lee, Bo Kim, Cy Ray", true],
      [2, "Panel", "", false]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-tag-report-5.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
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
                phone_number: "555"
              },
              { first_name: "Bo", last_name: "Kim" }
            ],
            moderator: {
              first_name: "Cy",
              last_name: "Ray",
              email: "cy@x.com"
            },
            media_uploads: [
              { id: 8, filename: "a.pdf", public_url: "https://cdn/a.pdf" },
              { id: 9, filename: "b.pdf", public_url: "https://cdn/b.pdf" }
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
        "https://cdn/a.pdf, https://cdn/b.pdf",
        "Cy Ray\ncy@x.com",
        "Ann Lee\nCTO, Acme\nann@acme.com\n555",
        "Bo Kim"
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
});

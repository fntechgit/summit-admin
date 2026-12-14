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
  exportFeedbackGroupReport,
  exportRoomManifestReport,
  exportSingleTagReport,
  getRoomManifestReport,
  getSingleTagReport,
  getSingleTagReportTag,
  getFeedbackGroupReport,
  RECEIVE_ROOM_MANIFEST_REPORT,
  RECEIVE_SINGLE_TAG_REPORT,
  RECEIVE_SINGLE_TAG_REPORT_TAG,
  RECEIVE_FEEDBACK_GROUP_REPORT,
  REQUEST_FEEDBACK_GROUP_REPORT,
  REQUEST_ROOM_MANIFEST_REPORT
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

// call 1 waits until released, so call 2 finishes first
const mockSupersededFirstCall = (freshResponse) => {
  const sentParams = [];
  let release;
  getRequest.mockImplementation(() => (params) => () => {
    sentParams.push(params);
    if (sentParams.length === 1) {
      return new Promise((resolve) => {
        release = () =>
          resolve({ response: { last_page: 1, data: [{ id: "stale" }] } });
      });
    }
    return Promise.resolve({ response: freshResponse(params) });
  });
  return { sentParams, releaseStale: () => release() };
};

describe("report actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.API_BASE_URL = "https://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("TOKEN");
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

  it("drops the previous tag's late events once a new tag lookup starts", async () => {
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => () => (dispatch) => {
        if (url.endsWith("/events")) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { data: [{ id: "stale" }] } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { tag: "ML" } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      singleTagReportState: { tag: "AI" }
    });
    const stalePromise = store.dispatch(getSingleTagReport());
    await flushPromises();

    await store.dispatch(getSingleTagReportTag(6));
    releaseStale();
    await stalePromise;
    await flushPromises();

    const types = store.getActions().map((a) => a.type);
    expect(types).toContain(RECEIVE_SINGLE_TAG_REPORT_TAG);
    expect(types).not.toContain(RECEIVE_SINGLE_TAG_REPORT);
  });

  it("exports every page the first response reports, not the stale list count, with speakers then the moderator", async () => {
    const pageOf = (data, lastPage) => () => () =>
      Promise.resolve({ response: { data, last_page: lastPage } });
    getRequest
      .mockImplementationOnce(() =>
        pageOf(
          [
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
          ],
          2
        )
      )
      .mockImplementationOnce(() =>
        pageOf([{ id: 2, title: "Panel", attending_media: false }], 2)
      );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      singleTagReportState: { tag: "AI", totalCount: 0 }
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

  it("loads the group's published events, then each event's feedback, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const { sentParams, releaseStale } = mockSupersededFirstCall((params) =>
      params.expand === "owner"
        ? { last_page: 1, data: [{ id: 7, rate: 4 }] }
        : { last_page: 1, data: [{ id: 10, title: "Keynote" }] }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getFeedbackGroupReport("speaker", "1"));
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_FEEDBACK_GROUP_REPORT
    ]);
    await flushPromises();

    await store.dispatch(getFeedbackGroupReport("track", "3"));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[0]["filter[]"]).toEqual([
      "published==1",
      "speaker_id==1"
    ]);
    expect(sentParams[1]["filter[]"]).toEqual(["published==1", "track_id==3"]);
    expect(getRequest.mock.calls[2][2]).toBe(
      "https://api.test/api/v1/summits/1/events/10/feedback"
    );
    expect(sentParams[2].expand).toBe("owner");
    // the stale call's events never load their feedback
    expect(sentParams).toHaveLength(3);
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_FEEDBACK_GROUP_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.feedback).toEqual([
      { id: 7, rate: 4, event: { id: 10, title: "Keynote" } }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("keeps the other events' feedback when one event fails and shows one incomplete warning", async () => {
    getRequest.mockImplementation((req, rec, endpoint) => (params) => () => {
      if (endpoint.endsWith("/11/feedback")) return Promise.reject();
      return Promise.resolve({
        response:
          params.expand === "owner"
            ? { last_page: 1, data: [{ id: 7, rate: 4 }] }
            : { last_page: 1, data: [{ id: 10 }, { id: 11 }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    await store.dispatch(getFeedbackGroupReport("track", "3"));

    const actions = store.getActions();
    const receive = actions.find(
      (a) => a.type === RECEIVE_FEEDBACK_GROUP_REPORT
    );
    expect(receive.payload.feedback).toEqual([
      { id: 7, rate: 4, event: { id: 10 } }
    ]);
    const warnings = actions.filter((a) => a.payload?.type === "warning");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].payload.html).toBe("reports.feedback_incomplete");
  });

  it("doesn't show the incomplete warning over an auth error", async () => {
    getRequest.mockImplementation((req, rec, endpoint) => () => () => {
      if (endpoint.endsWith("/feedback"))
        // eslint-disable-next-line prefer-promise-reject-errors
        return Promise.reject({ err: { status: 403 } });
      return Promise.resolve({
        response: { last_page: 1, data: [{ id: 10 }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    await store.dispatch(getFeedbackGroupReport("track", "3"));

    const warnings = store
      .getActions()
      .filter((a) => a.payload?.type === "warning");
    expect(warnings).toHaveLength(0);
  });

  it("exports the searched feedback in the page's rate order", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      feedbackGroupReportState: {
        feedback: [
          {
            rate: 2,
            presentation: "Keynote",
            speakers: "Ann Lee",
            critic: "Bob Ray",
            note: "ok"
          },
          {
            rate: 5,
            presentation: "Panel",
            speakers: "Joe Doe",
            critic: "Ann Hill",
            note: "great"
          },
          {
            rate: 1,
            presentation: "Demo",
            speakers: "Joe Doe",
            critic: "Cy Fox",
            note: "meh"
          }
        ]
      }
    });

    store.dispatch(exportFeedbackGroupReport("speaker", "9", "ANN", -1));

    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.rate",
        "reports.columns.presentation",
        "reports.columns.speakers",
        "reports.columns.critic",
        "reports.columns.note"
      ],
      [5, "Panel", "Joe Doe", "Ann Hill", "great"],
      [2, "Keynote", "Ann Lee", "Bob Ray", "ok"]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-speaker-9-feedback-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });
});
